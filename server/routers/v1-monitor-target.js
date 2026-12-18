const { R } = require("redbean-node");
const { isIP } = require("node:net");
const { chatCompletionsEndpoint, readLlmCredentials } = require("../utils/llm-credentials");
const { assertSafeLlmBaseUrl } = require("../utils/llm-base-url");

const WEB_PORTS = { "http:": 80, "https:": 443, "ws:": 80, "wss:": 443 };
const DATABASE_PORTS = {
    mysql: { "mysql:": 3306 },
    postgres: { "postgres:": 5432, "postgresql:": 5432 },
    mongodb: { "mongodb:": 27017 },
    redis: { "redis:": 6379, "rediss:": 6379 },
};

/**
 * Extract only a network address. Never pass a DSN, path or driver options
 * into the socket API, even for connections configured with a local socket.
 * @param {string} raw host
 * @param {number|string} rawPort numeric port
 * @param {string} scope what the socket actually reaches
 * @returns {object|null} one TCP target or no unambiguous network address
 */
function address(raw, rawPort, scope = "target") {
    const host = raw.replace(/^\[(.*)\]$/, "$1");
    const port = Number(rawPort);
    if ((!isIP(host) && !/^[a-z0-9_][a-z0-9._-]*$/i.test(host)) || !Number.isInteger(port) || port < 1 || port > 65535) {
        return null;
    }
    return { host, port, scope };
}

/**
 * Parse a single endpoint without loading drivers or reading referenced files.
 * @param {string} raw URL
 * @param {object} defaults allowed protocols and default ports
 * @param {string} scope returned probe scope
 * @returns {object|null} one TCP target
 */
function urlAddress(raw, defaults, scope = "target") {
    if (!URL.canParse(raw)) {
        return null;
    }
    const url = new URL(raw);
    if (!Object.hasOwn(defaults, url.protocol)) {
        return null;
    }
    if (scope === "database") {
        for (const key of url.searchParams.keys()) {
            if (/^(host|hostaddr|port|socketPath|service|stream|path|uri)$/i.test(key)) {
                return null;
            }
        }
    }
    return address(url.hostname, url.port || defaults[url.protocol], scope);
}

/**
 * Resolve just the first configured TCP destination. A successful handshake
 * never certifies an entire cluster, authentication, or application health.
 * @param {object} bean validated draft
 * @returns {Promise<object|null>} TCP destination, or null for unsupported forms
 */
async function tcpTarget(bean) {
    const dsn = bean.database_connection_string?.trim();
    if (Object.hasOwn(DATABASE_PORTS, bean.type)) {
        return urlAddress(dsn, DATABASE_PORTS[bean.type], "database");
    }
    switch (bean.type) {
        case "port":
        case "smtp":
            return address(bean.hostname, bean.port);
        case "mqtt":
            return address(bean.hostname.replace(/^(mqtts?|wss?|https?):\/\//, ""), bean.port);
        case "websocket-upgrade":
            return urlAddress(bean.url, WEB_PORTS);
        case "real-browser": {
            if (!bean.remote_browser) {
                return urlAddress(bean.url, WEB_PORTS);
            }
            const remote = await R.findOne("remote_browser", "id = ? AND user_id = ?", [ bean.remote_browser, bean.user_id ]);
            return urlAddress(remote?.url, WEB_PORTS, "remote_browser");
        }
        case "docker": {
            const docker = await R.findOne("docker_host", "id = ? AND user_id = ?", [ bean.docker_host, bean.user_id ]);
            return docker?.docker_type === "tcp"
                ? urlAddress(docker.docker_daemon, { "tcp:": 80, "http:": 80, "https:": 443 }, "docker_daemon")
                : null;
        }
        case "llm": {
            let endpoint = bean.url;
            if (bean.llm_credential_id) {
                const credential = (await readLlmCredentials()).find((item) => item.id === bean.llm_credential_id);
                endpoint = credential && chatCompletionsEndpoint(credential);
            }
            return urlAddress(assertSafeLlmBaseUrl(endpoint), WEB_PORTS, "model_endpoint");
        }
        case "rabbitmq":
            return urlAddress(JSON.parse(bean.rabbitmq_nodes)[0], { "http:": 80, "https:": 443 }, "first_node");
        case "grpc-keyword":
        case "kafka-producer": {
            const kafka = bean.type === "kafka-producer";
            const raw = kafka ? JSON.parse(bean.kafka_producer_brokers)[0] : bean.grpc_url.replace(/^dns:\/\/\//, "");
            const match = /^(\[[^\]]+\]|[^:]+):(\d+)$/.exec(raw);
            return match ? address(match[1], match[2], kafka ? "first_broker" : "target") : null;
        }
        case "sqlserver": {
            // Accept a single explicit Server or Data Source, never a named
            // instance that would require SQL Browser discovery.
            const entries = dsn.split(";").filter((part) => /^\s*(server|data source|addr|address|network address)\s*=/i.test(part));
            if (entries.length !== 1 || !dsn.startsWith(entries[0])) {
                return null;
            }
            const match = /^\s*(?:server|data source)\s*=\s*(?:tcp:)?([^,\\]+?)(?:,\s*(\d+))?\s*$/i.exec(entries[0]);
            return match ? address(match[1], match[2] || 1433, "database") : null;
        }
        case "oracledb": {
            const match = /^(?:\/\/)?(\[[^\]]+\]|[^:/]+):(\d+)\/[^/?]+$/.exec(dsn);
            return match ? address(match[1], match[2], "database") : null;
        }
        default:
            return null;
    }
}

module.exports = { tcpTarget };
