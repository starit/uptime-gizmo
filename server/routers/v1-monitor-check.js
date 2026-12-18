const { R } = require("redbean-node");
const net = require("node:net");
const https = require("node:https");
const axios = require("axios");
const { Proxy } = require("../proxy");
const { assertSafeLlmBaseUrl } = require("../utils/llm-base-url");

const HTTP_TYPES = [ "http", "keyword", "json-query" ];
const TCP_TYPES = [ "port", "smtp", "mqtt" ];
const TIMEOUT = 5000;

/**
 * Validate a complete draft, including older transports for which the
 * persisted monitor model historically accepted incomplete configuration.
 * @param {object} bean merged monitor
 * @returns {void}
 * @throws {Error} when the target or schedule cannot be used
 */
function checkDraft(bean) {
    if (!bean.name?.trim() || bean.name.length > 150) {
        throw new Error("name must contain 1 to 150 characters");
    }
    if (!bean.type || !(bean.interval >= 1 && bean.retry_interval >= 1)) {
        throw new Error("A type and positive check and retry intervals are required");
    }
    if (HTTP_TYPES.includes(bean.type) || (bean.type === "llm" && !bean.llm_credential_id)) {
        if (!URL.canParse(bean.url) || ![ "http:", "https:" ].includes(new URL(bean.url).protocol)) {
            throw new Error("An HTTP or HTTPS URL is required");
        }
    }
    if ([ bean.timeout, bean.maxretries, bean.maxredirects, bean.resend_interval ].some((value) => value < 0)) {
        throw new Error("Timeout, retry, redirect and resend settings cannot be negative");
    }
    if (bean.accepted_statuscodes_json) {
        const codes = JSON.parse(bean.accepted_statuscodes_json);
        if (!codes.length || codes.some((entry) => {
            const [ from, to = from ] = String(entry).split("-");
            return typeof entry !== "string" || !/^[1-5]\d{2}(-[1-5]\d{2})?$/.test(entry) || from > to;
        })) {
            throw new Error("Invalid acceptedStatuscodes range");
        }
    }
    if (bean.type === "dns" && (!bean.dns_resolve_server?.trim() || !bean.dns_resolve_type || !(bean.port >= 1 && bean.port <= 65535))) {
        throw new Error("DNS requires dnsResolveServer, dnsResolveType and port");
    }
    if (bean.type === "llm" && !bean.llm_credential_id) {
        assertSafeLlmBaseUrl(bean.url);
    }
    if (bean.type === "keyword" && !bean.keyword) {
        throw new Error("keyword is required");
    }
    if ([ "ping", "port", "dns" ].includes(bean.type) && !bean.hostname?.trim()) {
        throw new Error("hostname is required");
    }
    if (bean.type === "port" && !(bean.port >= 1 && bean.port <= 65535)) {
        throw new Error("Invalid port");
    }
    if (bean.type === "llm" && !bean.llm_credential_id && !bean.llm_model) {
        throw new Error("llmModel or llmCredentialId is required");
    }
    if (bean.type.startsWith("web3-") && !bean.web3_network_id) {
        throw new Error("web3NetworkId is required");
    }
    if (bean.type === "web3-balance" && !/^0x[0-9a-f]{40}$/i.test(bean.web3_address)) {
        throw new Error("Invalid web3Address");
    }
}

/**
 * Open and close a socket without sending protocol commands.
 * @param {string} host TCP host
 * @param {number} port TCP port
 * @param {AbortSignal} signal whole-operation deadline
 * @returns {Promise<void>}
 */
function handshake(host, port, signal) {
    return new Promise((resolve, reject) => {
        const socket = net.connect({ host, port, signal });
        socket.once("error", reject);
        socket.once("connect", () => {
            socket.destroy();
            resolve();
        });
    });
}

/**
 * Transport reachability only. Never call monitor.start, send application
 * credentials, follow redirects, or return upstream content or error details.
 * @param {object} bean validated monitor draft
 * @returns {Promise<object|null>} safe result or null for unsupported types
 */
async function testConnection(bean) {
    const http = HTTP_TYPES.includes(bean.type);
    const web3 = bean.type.startsWith("web3-");
    if (!http && !web3 && !TCP_TYPES.includes(bean.type)) {
        return null;
    }
    const signal = AbortSignal.timeout(TIMEOUT);
    const start = Date.now();
    const result = { method: http ? "HEAD" : web3 ? "eth_chainId" : "TCP", connected: false };
    try {
        if (web3) {
            const network = await R.findOne("web3_network", "id = ? AND user_id = ?", [ bean.web3_network_id, bean.user_id ]);
            if (!network?.active) {
                return { ...result, reason: "network_unavailable" };
            }
            // An identity check only. Do not execute the configured contract
            // call or follow redirects carrying a provider URL to another host.
            const { data } = await axios.post(network.rpc_url, {
                jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [],
            }, { signal, proxy: false, maxRedirects: 0, maxContentLength: 16384 });
            if (!/^0x[0-9a-f]+$/i.test(data?.result) || BigInt(data.result).toString() !== String(network.chain_id)) {
                return { ...result, reason: "unexpected_chain" };
            }
        } else if (http) {
            const target = new URL(bean.url);
            target.username = "";
            target.password = "";
            const httpsAgentOptions = { rejectUnauthorized: !bean.ignore_tls };
            const proxy = bean.proxy_id && await R.findOne("proxy", "id = ? AND user_id = ?", [ bean.proxy_id, bean.user_id ]);
            if (bean.proxy_id && !proxy?.active) {
                return { ...result, reason: "proxy_unavailable" };
            }
            const agents = proxy ? Proxy.createAgents(proxy, { httpsAgentOptions }) : { httpsAgent: new https.Agent(httpsAgentOptions) };
            try {
                const response = await axios.head(target.href, {
                    ...agents, signal, proxy: false, maxRedirects: 0, validateStatus: () => true,
                });
                result.status = response.status;
            } finally {
                agents.httpAgent?.destroy();
                agents.httpsAgent?.destroy();
            }
        } else {
            const host = bean.type === "mqtt" ? bean.hostname.replace(/^(mqtts?|wss?|https?):\/\//, "") : bean.hostname;
            await handshake(host, bean.port, signal);
        }
        result.connected = true;
    } catch {
        result.reason = signal.aborted ? "timeout" : "connection_failed";
    }
    return { ...result, durationMs: Date.now() - start };
}

module.exports = { checkDraft, testConnection };
