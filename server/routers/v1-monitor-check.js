const { R } = require("redbean-node");
const net = require("node:net");
const https = require("node:https");
const httpModule = require("node:http");
const { cloudPublicTargetPolicyEnabled, assertPublicTargetShape, applyCloudPublicTargetPolicy } = require("../cloud-target-policy");
const axios = require("axios");
const { Proxy } = require("../proxy");
const { assertSafeLlmBaseUrl } = require("../utils/llm-base-url");

const HTTP_TYPES = [ "http", "keyword", "json-query" ];
const { tcpTarget } = require("./v1-monitor-target");
const { Resolver } = require("node:dns/promises");
const { DNS_RESOLVE_TYPES } = require("../monitor-types/dns");
const TIMEOUT = 5000;

/**
 * Apply the existing public HTTP policy only on opted-in shared instances.
 * Passive monitors never initiate a network check.
 * @param {object} bean merged or saved monitor
 * @returns {void}
 * @throws {Error} when the monitor would bypass the public HTTP policy
 */
function assertCloudMonitor(bean) {
    if (!cloudPublicTargetPolicyEnabled() || [ "group", "manual", "push" ].includes(bean.type)) {
        return;
    }
    if (!HTTP_TYPES.includes(bean.type) || bean.proxy_id || bean.auth_method === "oauth2-cc" ||
        ![ "GET", "HEAD" ].includes(bean.method)) {
        throw new Error("This instance only allows direct public HTTP GET or HEAD monitors");
    }
    assertPublicTargetShape(bean.url);
}

/**
 * Validate a complete draft or the fields affected by a partial edit.
 * A metadata edit must still work on older, incomplete transport settings.
 * @param {object} bean merged monitor
 * @param {object|null} changes changed database columns, or null for a full check
 * @returns {void}
 * @throws {Error} when the target or schedule cannot be used
 */
function checkDraft(bean, changes = null) {
    const full = !changes || [
        "type", "url", "port", "hostname", "web3_network_id", "web3_address", "llm_credential_id",
        "llm_model", "keyword", "dns_resolve_server", "dns_resolve_type",
    ].some((key) => key in changes);
    const check = (key) => full || key in changes;
    if (check("name") && (!bean.name?.trim() || bean.name.length > 150)) {
        throw new Error("name must contain 1 to 150 characters");
    }
    if (!bean.type || (check("interval") && !(bean.interval >= 1)) || (check("retry_interval") && !(bean.retry_interval >= 1))) {
        throw new Error("A type and positive check and retry intervals are required");
    }
    if ([ "timeout", "maxretries", "maxredirects", "resend_interval" ].some((key) => check(key) && bean[key] < 0)) {
        throw new Error("Timeout, retry, redirect and resend settings cannot be negative");
    }
    if (check("accepted_statuscodes_json") && bean.accepted_statuscodes_json) {
        const codes = JSON.parse(bean.accepted_statuscodes_json);
        if (!Array.isArray(codes) || !codes.length || codes.some((entry) => {
            const [ from, to = from ] = String(entry).split("-");
            return typeof entry !== "string" || !/^[1-5]\d{2}(-[1-5]\d{2})?$/.test(entry) || from > to;
        })) {
            throw new Error("Invalid acceptedStatuscodes range");
        }
    }
    if (!full) {
        return;
    }
    if (HTTP_TYPES.includes(bean.type) || (bean.type === "llm" && !bean.llm_credential_id)) {
        if (!URL.canParse(bean.url) || ![ "http:", "https:" ].includes(new URL(bean.url).protocol)) {
            throw new Error("An HTTP or HTTPS URL is required");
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
 * Push ingestion accepts every HTTP verb, including HEAD. Avoid triggering
 * a heartbeat even on instances served from a subpath.
 * @param {URL} target parsed HTTP destination
 * @returns {boolean} whether an HTTP request could reach a push handler
 */
function isPushTarget(target) {
    return /\/api\/push\/[^/]+\/?$/i.test(decodeURIComponent(target.pathname).replace(/\/+/g, "/"));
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
    const dns = bean.type === "dns";
    const resolverIP = dns && bean.dns_resolve_server.trim().split(",")[0].trim();
    if (dns && (!net.isIP(resolverIP) || !DNS_RESOLVE_TYPES.includes(bean.dns_resolve_type))) {
        return null;
    }
    const signal = AbortSignal.timeout(TIMEOUT);
    const start = Date.now();
    const result = { method: http ? "HEAD" : web3 ? "eth_chainId" : dns ? "DNS" : "TCP", connected: false };
    try {
        if (dns) {
            // Never invoke the scheduled DNS check: it persists the last answer.
            const resolver = new Resolver({ timeout: TIMEOUT, tries: 1 });
            const host = net.isIPv6(resolverIP) ? "[" + resolverIP + "]" : resolverIP;
            resolver.setServers([ host + ":" + bean.port ]);
            const cancel = () => resolver.cancel();
            signal.addEventListener("abort", cancel, { once: true });
            try {
                if (bean.dns_resolve_type === "PTR") {
                    await resolver.reverse(bean.hostname);
                } else {
                    await resolver.resolve(bean.hostname, bean.dns_resolve_type);
                }
                result.scope = "first_resolver";
            } finally {
                signal.removeEventListener("abort", cancel);
            }
        } else if (web3) {
            const network = await R.findOne("web3_network", "id = ? AND user_id = ?", [ bean.web3_network_id, bean.user_id ]);
            if (network && isPushTarget(new URL(network.rpc_url))) {
                return null;
            }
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
            if (isPushTarget(target)) {
                return null;
            }
            target.username = "";
            target.password = "";
            const httpsAgentOptions = { rejectUnauthorized: !bean.ignore_tls };
            const proxy = bean.proxy_id && await R.findOne("proxy", "id = ? AND user_id = ?", [ bean.proxy_id, bean.user_id ]);
            if (bean.proxy_id && !proxy?.active) {
                return { ...result, reason: "proxy_unavailable" };
            }
            const agents = proxy ? Proxy.createAgents(proxy, { httpsAgentOptions }) : {
                httpAgent: new httpModule.Agent(),
                httpsAgent: new https.Agent(httpsAgentOptions),
            };
            try {
                const options = {
                    ...agents, url: target.href, signal, proxy: false, maxRedirects: 0, validateStatus: () => true,
                };
                // Validate DNS at connection time, including every address returned.
                applyCloudPublicTargetPolicy(options, bean);
                const response = await axios.head(target.href, options);
                result.status = response.status;
            } finally {
                agents.httpAgent?.destroy();
                agents.httpsAgent?.destroy();
            }
        } else {
            const target = await tcpTarget(bean);
            if (!target) {
                return null;
            }
            result.scope = target.scope;
            await handshake(target.host, target.port, signal);
        }
        result.connected = true;
    } catch {
        result.reason = signal.aborted ? "timeout" : "connection_failed";
    }
    return { ...result, durationMs: Date.now() - start };
}

module.exports = { checkDraft, testConnection, isPushTarget, assertCloudMonitor };
