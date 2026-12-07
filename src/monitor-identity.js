"use strict";
/*!
// Monitor inventory identity helpers shared by frontend and backend tests.
//
// DO NOT MODIFY monitor-identity.js!
// Need to run "pnpm run tsc" to compile if there are any changes.
//
// Node uses the compiled file monitor-identity.js
// Frontend uses monitor-identity.ts
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasPingSample = exports.hasCheckInterval = exports.isMonitorActive = exports.monitorSearchHaystack = exports.monitorTargetLabel = exports.monitorTypeLabel = exports.redactSecret = void 0;
const SENSITIVE_PARAMETER_NAMES = new Set([
    "access_token",
    "apikey",
    "api_key",
    "key",
    "passwd",
    "password",
    "pwd",
    "secret",
    "token",
]);
function redactConnectionStringValues(text) {
    return text.replace(/(\b(?:password|passwd|pwd|access\s*token|access_token|accesstoken|api\s*key|api_key|apikey|secret|token)\s*=\s*)(?:\{(?:[^}]|}})*\}|"(?:[^"]|"")*"|'(?:[^']|'')*'|[^;]*)(?=;|$)/gi, "$1******");
}
function redactURLUserInfo(text) {
    return text.replace(/:([^:@/]+)@/g, ":******@");
}
function redactSecret(value) {
    if (value == null) {
        return "";
    }
    const text = String(value);
    if (text === "") {
        return "";
    }
    try {
        const parsed = new URL(text);
        if (parsed.password !== "") {
            parsed.password = "******";
        }
        for (const key of parsed.searchParams.keys()) {
            if (SENSITIVE_PARAMETER_NAMES.has(key.toLowerCase())) {
                parsed.searchParams.set(key, "******");
            }
        }
        const redactedURL = redactURLUserInfo(parsed.toString());
        return /^jdbc:/i.test(text) ? redactConnectionStringValues(redactedURL) : redactedURL;
    }
    catch (_a) {
        return redactURLUserInfo(redactConnectionStringValues(text));
    }
}
exports.redactSecret = redactSecret;
function hostPort(hostname, port) {
    if (!hostname) {
        return "";
    }
    if (port == null || port === "") {
        return String(hostname);
    }
    return `${hostname}:${port}`;
}
function shorten(value, head = 10) {
    const text = value == null ? "" : String(value);
    if (text.length <= head + 5) {
        return text;
    }
    return `${text.slice(0, head)}…${text.slice(-4)}`;
}
function firstOfList(list) {
    if (!Array.isArray(list) || list.length === 0) {
        return "";
    }
    const first = redactSecret(list[0]);
    if (list.length === 1) {
        return first;
    }
    return `${first} +${list.length - 1}`;
}
function monitorTypeLabel(type, t = (key) => key) {
    switch (type) {
        case "http":
            return "HTTP(s)";
        case "keyword":
            return `HTTP(s) - ${t("Keyword")}`;
        case "json-query":
            return `HTTP(s) - ${t("Json Query")}`;
        case "real-browser":
            return "HTTP(s) - Browser";
        case "websocket-upgrade":
            return "Websocket Upgrade";
        case "port":
            return "TCP Port";
        case "ping":
            return "Ping";
        case "dns":
            return "DNS";
        case "docker":
            return t("Docker Container");
        case "system-service":
            return t("systemService");
        case "pm2":
            return t("PM2 Process");
        case "group":
            return t("Group");
        case "push":
            return "Push";
        case "manual":
            return t("Manual");
        case "globalping":
            return "Globalping";
        case "grpc-keyword":
            return `gRPC(s) - ${t("Keyword")}`;
        case "kafka-producer":
            return "Kafka Producer";
        case "mqtt":
            return "MQTT";
        case "ntp":
            return "NTP";
        case "rabbitmq":
            return "RabbitMQ";
        case "sip-options":
            return "SIP Options";
        case "smtp":
            return "SMTP";
        case "snmp":
            return "SNMP";
        case "tailscale-ping":
            return "Tailscale Ping";
        case "mongodb":
            return "MongoDB";
        case "mysql":
            return "MySQL/MariaDB";
        case "postgres":
            return "PostgreSQL";
        case "sqlserver":
            return "SQL Server";
        case "oracledb":
            return "Oracle Database";
        case "radius":
            return "Radius";
        case "redis":
            return "Redis";
        case "gamedig":
            return "GameDig";
        case "steam":
            return t("Steam Game Server");
        case "llm":
            return t("LLM Endpoint");
        case "web3-balance":
            return t("Web3 Balance");
        case "web3-rpc":
            return t("Web3 RPC Health");
        case "web3-contract":
            return t("Web3 Contract Value");
        default:
            return type || "";
    }
}
exports.monitorTypeLabel = monitorTypeLabel;
function monitorTargetLabel(monitor, context = {}) {
    if (!monitor) {
        return "";
    }
    switch (monitor.type) {
        case "http":
        case "keyword":
        case "json-query":
        case "real-browser":
        case "websocket-upgrade":
            return redactSecret(monitor.url);
        case "ping":
        case "tailscale-ping":
        case "ntp":
            return monitor.hostname || "";
        case "port":
        case "steam":
        case "sip-options":
        case "smtp":
            return hostPort(monitor.hostname, monitor.port);
        case "dns":
            return [monitor.dns_resolve_type ? `[${monitor.dns_resolve_type}]` : "", monitor.hostname]
                .filter(Boolean)
                .join(" ");
        case "globalping":
            return [monitor.subtype === "http" ? redactSecret(monitor.url) : monitor.hostname, monitor.location]
                .filter(Boolean)
                .join(" · ");
        case "docker":
            return monitor.docker_container || "";
        case "gamedig":
            return [monitor.game, hostPort(monitor.hostname, monitor.port)].filter(Boolean).join(" · ");
        case "grpc-keyword":
            return redactSecret(monitor.grpcUrl);
        case "mqtt":
            return [hostPort(monitor.hostname, monitor.port), monitor.mqttTopic].filter(Boolean).join("/");
        case "mongodb":
        case "mysql":
        case "postgres":
        case "sqlserver":
        case "oracledb":
        case "redis":
            return redactSecret(monitor.databaseConnectionString);
        case "radius":
            return redactSecret(monitor.hostname);
        case "snmp":
            return [hostPort(monitor.hostname, monitor.port), monitor.snmpOid].filter(Boolean).join(" · ");
        case "kafka-producer":
            return [firstOfList(monitor.kafkaProducerBrokers), monitor.kafkaProducerTopic].filter(Boolean).join(" · ");
        case "rabbitmq":
            return firstOfList(monitor.rabbitmqNodes);
        case "pm2":
        case "system-service":
            return monitor.system_service_name || "";
        case "llm": {
            const model = context.llmModel || monitor.llmModel || "";
            const target = context.llmTarget || redactSecret(monitor.url);
            return [model, target].filter(Boolean).join(" · ");
        }
        case "web3-balance":
            return [context.networkName, shorten(monitor.web3Address, 8)].filter(Boolean).join(" · ");
        case "web3-rpc":
            return context.networkName || "";
        case "web3-contract":
            return [context.networkName, shorten(monitor.web3CallTo || monitor.web3Address, 8)]
                .filter(Boolean)
                .join(" · ");
        case "group":
            if (context.groupLabel) {
                return context.groupLabel;
            }
            if (typeof context.childCount === "number" && context.childCount > 0) {
                return String(context.childCount);
            }
            return "";
        case "push":
        case "manual":
            return "";
        default:
            return redactSecret(monitor.url) || monitor.hostname || "";
    }
}
exports.monitorTargetLabel = monitorTargetLabel;
function monitorSearchHaystack(monitor, context = {}, t = (key) => key) {
    if (!monitor) {
        return "";
    }
    const tags = Array.isArray(monitor.tags) ? monitor.tags : [];
    const parts = [
        monitor.name,
        monitor.type,
        monitorTypeLabel(monitor.type, t),
        monitorTargetLabel(monitor, context),
        monitor.hostname,
        monitor.keyword,
        monitor.jsonPath,
        monitor.mqttTopic,
        monitor.docker_container,
        monitor.system_service_name,
        monitor.web3Address,
        monitor.web3CallTo,
        monitor.llmModel,
        monitor.kafkaProducerTopic,
        ...tags.map((tag) => `${tag.name || ""} ${tag.value || ""}`),
    ];
    return parts.filter(Boolean).join(" ").toLowerCase();
}
exports.monitorSearchHaystack = monitorSearchHaystack;
function isMonitorActive(monitor) {
    return Boolean(monitor === null || monitor === void 0 ? void 0 : monitor.active);
}
exports.isMonitorActive = isMonitorActive;
function hasCheckInterval(monitor) {
    if (!monitor || monitor.type === "group") {
        return false;
    }
    return typeof monitor.interval === "number";
}
exports.hasCheckInterval = hasCheckInterval;
function hasPingSample(monitor, beat) {
    if (!monitor || !beat || typeof beat.ping !== "number") {
        return false;
    }
    if (monitor.type === "group" || monitor.type === "manual") {
        return false;
    }
    return true;
}
exports.hasPingSample = hasPingSample;
