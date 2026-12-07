/* eslint-disable camelcase */
/*!
// Monitor inventory identity helpers shared by frontend and backend tests.
//
// DO NOT MODIFY monitor-identity.js!
// Need to run "pnpm run tsc" to compile if there are any changes.
//
// Node uses the compiled file monitor-identity.js
// Frontend uses monitor-identity.ts
*/

/**
 * Compact, secret-safe identity helpers for the monitor inventory.
 * The detail page can show richer copy; this list only needs enough to tell
 * types apart and to search without putting passwords on the screen.
 */

/** A monitor row as the socket list delivers it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MonitorRow = Record<string, any>;

/** Labels the inventory already resolved for one row. */
export interface MonitorContext {
    childCount?: number;
    groupLabel?: string;
    networkName?: string;
    llmModel?: string;
    llmTarget?: string;
}

type Translate = (key: string) => string;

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

/**
 * Redact key/value credentials from non-URL connection strings.
 * @param text connection string
 * @returns redacted connection string
 */
function redactConnectionStringValues(text: string): string {
    return text.replace(
        /(\b(?:password|passwd|pwd|access\s*token|access_token|accesstoken|api\s*key|api_key|apikey|secret|token)\s*=\s*)(?:\{(?:[^}]|}})*\}|"(?:[^"]|"")*"|'(?:[^']|'')*'|[^;]*)(?=;|$)/gi,
        "$1******"
    );
}

/**
 * Redact userinfo in URL-like values whose leading wrapper prevents WHATWG URL
 * from recognizing it, for example jdbc:postgresql://user:password@host/db.
 * @param text URL-like value
 * @returns redacted value
 */
function redactURLUserInfo(text: string): string {
    return text.replace(/:([^:@/]+)@/g, ":******@");
}

/**
 * Hide credentials in URLs and SQL-style connection strings.
 * @param value URL or connection string
 * @returns Displayable value
 */
export function redactSecret(value: unknown): string {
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
    } catch {
        // Connection-string values may be unquoted, quoted, or wrapped in
        // braces. If an unfamiliar unquoted form has no semicolon delimiter,
        // masking the remainder is preferable to displaying part of a secret.
        return redactURLUserInfo(redactConnectionStringValues(text));
    }
}

/**
 * @param hostname Host or empty
 * @param port Port or empty
 * @returns host or host:port
 */
function hostPort(hostname: unknown, port: unknown): string {
    if (!hostname) {
        return "";
    }
    if (port == null || port === "") {
        return String(hostname);
    }
    return `${hostname}:${port}`;
}

/**
 * @param value Long id or address
 * @param head Characters to keep at the start
 * @returns Possibly shortened value
 */
function shorten(value: unknown, head = 10): string {
    const text = value == null ? "" : String(value);
    if (text.length <= head + 5) {
        return text;
    }
    return `${text.slice(0, head)}…${text.slice(-4)}`;
}

/**
 * @param list Array of hosts or URLs
 * @returns First item, plus a remainder count
 */
function firstOfList(list: unknown): string {
    if (!Array.isArray(list) || list.length === 0) {
        return "";
    }
    const first = redactSecret(list[0]);
    if (list.length === 1) {
        return first;
    }
    return `${first} +${list.length - 1}`;
}

/**
 * Friendly type name. Unknown ids stay as the raw type so a new monitor kind
 * still has a label.
 * @param type Monitor type id
 * @param t i18n function
 * @returns Label
 */
export function monitorTypeLabel(type: string, t: Translate = (key) => key): string {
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

/**
 * Compact target line for one monitor. Secrets are stripped. The type name is
 * shown separately, so this is only the endpoint, model, address, or child
 * count.
 * @param monitor Monitor row
 * @param context Extra labels the list already knows
 * @param context.childCount Group child count
 * @param context.networkName Web3 network name
 * @param context.llmModel Resolved LLM model
 * @param context.llmTarget Credential name or redacted URL
 * @returns Target, or empty
 */
export function monitorTargetLabel(monitor: MonitorRow | null | undefined, context: MonitorContext = {}): string {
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

/**
 * Search blob for one monitor. Includes the displayed target so operators can
 * find a host after the raw URL with a password has been redacted.
 * @param monitor Monitor row
 * @param context Same context as monitorTargetLabel
 * @param t i18n function
 * @returns Lowercased haystack
 */
export function monitorSearchHaystack(
    monitor: MonitorRow | null | undefined,
    context: MonitorContext = {},
    t: Translate = (key) => key
): string {
    if (!monitor) {
        return "";
    }

    const tags: MonitorRow[] = Array.isArray(monitor.tags) ? monitor.tags : [];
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

/**
 * @param monitor Monitor row
 * @returns Whether the monitor itself is running
 */
export function isMonitorActive(monitor: MonitorRow | null | undefined): boolean {
    return Boolean(monitor?.active);
}

/**
 * Groups have no check interval. Interval 0 is a real value and must show.
 * @param monitor Monitor row
 * @returns Whether to show the interval column
 */
export function hasCheckInterval(monitor: MonitorRow | null | undefined): boolean {
    if (!monitor || monitor.type === "group") {
        return false;
    }
    return typeof monitor.interval === "number";
}

/**
 * Latency is only meaningful on types that measure a round trip.
 * @param monitor Monitor row
 * @param beat Last heartbeat
 * @returns Whether to show ping ms
 */
export function hasPingSample(monitor: MonitorRow | null | undefined, beat: MonitorRow | null | undefined): boolean {
    if (!monitor || !beat || typeof beat.ping !== "number") {
        return false;
    }
    if (monitor.type === "group" || monitor.type === "manual") {
        return false;
    }
    return true;
}
