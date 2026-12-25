const express = require("express");
const { R } = require("redbean-node");
const Monitor = require("../model/monitor");
const Maintenance = require("../model/maintenance");
const dayjs = require("dayjs");
const apicache = require("../modules/apicache");
const { v1ApiAuth: apiAuth, requireWrite, chargeApiThroughput } = require("../auth");
const { UptimeCalculator } = require("../uptime-calculator");
const { log, DOWN, UP, PENDING, MAINTENANCE } = require("../../src/util");
const { VALUE_TYPES, VALUE_OPERATORS, BLOCK_TAGS, rpcHostFromUrl } = require("../modules/web3-rpc");
const { DNS_RESOLVE_TYPES } = require("../monitor-types/dns");
const { llmCredentialSummaries } = require("../utils/llm-credentials");
const { Notification } = require("../notification");
const { NOTIFICATION_FIELDS: PROVIDER_FIELDS } = require("../notification-fields");
const { validateTagColor } = require("../../src/tag-color");
const { assertWeb3NetworkSelection } = require("../monitor-types/web3-network");
const { getFallbackIDs, normalizeFallbackIDs, setFallbackIDs } = require("../modules/web3-fallback");

const monitorConfig = require("./v1-monitor-config");
const { checkDraft, testConnection, isPushTarget, assertCloudMonitor } = require("./v1-monitor-check");
const integrations = require("./v1-integrations");
const { Proxy } = require("../proxy");
const router = express.Router();

// Express skips the router itself on parser errors. Mount this immediately
// before it so malformed JSON never returns parser excerpts or stack traces.
router.bodyError = (error, req, res, next) => {
    if (![ 400, 413, 415 ].includes(error.status) || !error.type) {
        next(error);
        return;
    }
    const message = {
        400: "Invalid request body",
        413: "Request body is too large",
        415: "Unsupported request encoding",
    }[error.status];
    res.set("Cache-Control", "no-store").status(error.status).json({
        ok: false, error: { code: "invalid_request", message },
    });
};

/*
 * startMonitor and restartMonitor live in server.js, which requires this
 * module, so importing them back would be circular. They are injected instead —
 * explicit about the dependency and safe to load in any order.
 */
let lifecycle = {
    startMonitor: async () => {},
    restartMonitor: async () => {},
    pauseMonitor: async () => {},
    /*
     * Pushing the change to any browser the owner has open.
     *
     * The socket handlers do this through helpers that take a Socket, but only
     * ever read its userID from it. Passing a stand-in object would work and
     * would break the day that stops being true, so server.js supplies these
     * instead, where the real server object is in scope.
     */
    notifyMonitorChanged: async () => {},
    notifyMonitorDeleted: async () => {},
    // Resends the whole monitor list, for a write that changed several at once.
    notifyMonitorListChanged: async () => {},
    // Resends the notification channel list, as the socket handlers do after
    // adding, editing or deleting a channel.
    notifyNotificationsChanged: async () => {},
    notifyIntegrationChanged: async () => {},
    /*
     * Maintenance windows run as cron jobs on beans held in the server's
     * maintenanceList, and that in-memory bean is what a monitor asks when it
     * checks whether it is under maintenance. A window written only to the
     * database would never take effect, so writes hand the bean over here.
     *
     * liveMaintenance returns the scheduled bean for an id, or null.
     * scheduleMaintenance registers a bean and runs it if active, stopping it
     * otherwise. unscheduleMaintenance stops and forgets one. Without a server
     * (in tests) none of them do anything, and reads fall back to the database.
     */
    liveMaintenance: () => null,
    scheduleMaintenance: async () => {},
    unscheduleMaintenance: () => {},
    notifyMaintenanceChanged: async () => {},
};

/**
 * Supply the lifecycle functions this router needs.
 *
 * Merged over the defaults, so a caller supplying only some of them leaves the
 * rest as harmless no-ops rather than undefined.
 * @param {object} hooks monitor and maintenance lifecycle functions
 * @returns {object} the configured router
 */
router.useLifecycle = function (hooks) {
    lifecycle = { ...lifecycle, ...hooks };
    return router;
};

/*
 * Versioned management API.
 *
 * Every route here sits behind apiAuth, which attaches a principal carrying the
 * calling key's owner and whether it is read-only. Mutating routes must also
 * carry requireWrite; a route that forgets it is a bug, so mutations are
 * registered through a helper below rather than by hand.
 *
 * See docs/plans/rest-api.md and docs/plans/mcp-and-agent-api.md.
 */

/**
 * Wrap an async handler so a rejection becomes a 500 rather than an unhandled
 * rejection that takes the process with it.
 * @param {Function} handler async express handler
 * @returns {Function} handler safe to register
 */
function route(handler) {
    return (req, res) => {
        if (Object.values(req.params).some((value) => !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))) {
            badRequest(res, new Error("Resource IDs must be positive integers"));
            return;
        }
        Promise.resolve(handler(req, res)).catch(() => {
            // Driver errors can contain the entire write, including credentials.
            log.error("api", `Unhandled error in ${req.method} ${req.route.path}`);
            res.status(500).json({
                ok: false,
                error: { code: "internal_error", message: "Unexpected error" },
            });
        });
    };
}

/**
 * Bound a `limit` query parameter.
 * @param {any} value raw query value
 * @param {number} fallback used when absent or unparseable
 * @param {number} max hard ceiling
 * @returns {number} a usable limit
 */
function boundedLimit(value, fallback, max) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
        return fallback;
    }
    return Math.min(parsed, max);
}

/*
 * One definition of the monitor contract, used for both directions.
 *
 * The field table drives parsing, safe response projection and OpenAPI.
 * A secret may be writable but must never be projected. Additional types
 * and their required fields live together in v1-monitor-config.
 */
const API_MONITOR_TYPES = [
    "http",
    "keyword",
    "ping",
    "port",
    "dns",
    "group",
    "web3-balance",
    "web3-rpc",
    "web3-contract",
    "llm",
    ...Object.keys(monitorConfig.requirements),
];

const MONITOR_FIELDS = {
    ...monitorConfig.fields,
    id: { column: "id", type: "int" },
    name: { column: "name", type: "string", writable: true, required: true },
    type: { column: "type", type: "string", writable: true, required: true, enum: API_MONITOR_TYPES },
    active: { column: "active", type: "bool", writable: true },
    description: { column: "description", type: "string", writable: true },
    externalRef: {
        column: "external_ref",
        type: "string",
        writable: true,
        createOnly: true,
        validate: (value) => {
            if (value === null || value.length < 1 || value.length > 128) {
                throw new Error("externalRef must contain between 1 and 128 characters");
            }
            if (!/^[A-Za-z0-9][A-Za-z0-9:._-]*$/.test(value)) {
                throw new Error("externalRef contains unsupported characters");
            }
        },
        description:
            "Optional caller correlation key. Unique per account and immutable after creation; repeating a create with the same value returns the existing monitor.",
    },
    // Which group this monitor sits under. Validated separately: the allow-list
    // coerces a value but cannot check that the group exists, belongs to the
    // caller, and is not a descendant of the monitor being moved.
    parent: { column: "parent", type: "int", writable: true, nullable: true },
    url: { column: "url", type: "string", writable: true, description: "Credential-bearing target URLs may be withheld as null on read. Omit url on PATCH to retain it." },
    hostname: { column: "hostname", type: "string", writable: true },
    port: { column: "port", type: "int", writable: true },
    interval: { column: "interval", type: "int", writable: true },
    retryInterval: { column: "retry_interval", type: "int", writable: true },
    resendInterval: { column: "resend_interval", type: "int", writable: true },
    maxretries: { column: "maxretries", type: "int", writable: true },
    timeout: { column: "timeout", type: "number", writable: true },
    method: { column: "method", type: "string", writable: true },
    maxredirects: { column: "maxredirects", type: "int", writable: true },
    ignoreTls: { column: "ignore_tls", type: "bool", writable: true },
    upsideDown: { column: "upside_down", type: "bool", writable: true },
    keyword: { column: "keyword", type: "string", writable: true },
    invertKeyword: { column: "invert_keyword", type: "bool", writable: true },
    acceptedStatuscodes: { column: "accepted_statuscodes_json", type: "jsonArray", writable: true },
    dnsResolveType: { column: "dns_resolve_type", type: "string", writable: true, enum: DNS_RESOLVE_TYPES },
    dnsResolveServer: { column: "dns_resolve_server", type: "string", writable: true },
    /*
     * Web3 (EVM JSON-RPC). The network is referenced by id — it is instance-level
     * infrastructure carrying a credential, so it is configured in settings and
     * listed by GET /api/v1/web3-networks, which is where a caller gets the id.
     * Validated separately: the allow-list can coerce an integer but cannot
     * check that the network exists and belongs to the caller. Solana and other
     * non-EVM chains are not these fields.
     */
    web3NetworkId: { column: "web3_network_id", type: "int", writable: true },
    web3FallbackNetworkIds: {
        column: "web3_fallback_network_ids",
        type: "jsonArray",
        writable: true,
        items: { type: "integer", minimum: 1 },
        maxItems: 10,
        uniqueItems: true,
        description: "Ordered list of up to 10 different active networks owned by the caller on the primary chain. Send [] to clear. Takes precedence over web3FallbackNetworkId.",
    },
    web3FallbackNetworkId: {
        column: "web3_fallback_network_id",
        type: "int",
        writable: true,
        nullable: true,
        description: "Optional fallback network. It must be active, owned by the caller, and use the same chain ID as the primary network.",
    },
    web3Address: { column: "web3_address", type: "string", writable: true },
    web3TokenContract: { column: "web3_token_contract", type: "string", writable: true },
    web3TokenDecimals: { column: "web3_token_decimals", type: "int", writable: true },
    /*
     * Both thresholds are strings rather than numbers, and have to stay that
     * way. A uint256 at 18 decimals is past where a double represents
     * consecutive integers, so they are scaled and compared in BigInt; a number
     * here would round the value before the comparison ever ran.
     */
    web3MinBalance: { column: "web3_min_balance", type: "string", writable: true },
    web3MaxBlockAge: { column: "web3_max_block_age", type: "int", writable: true },
    web3CallTo: { column: "web3_call_to", type: "string", writable: true },
    web3CallData: { column: "web3_call_data", type: "string", writable: true },
    web3ValueOffset: { column: "web3_value_offset", type: "int", writable: true },
    web3ValueType: { column: "web3_value_type", type: "string", writable: true, enum: VALUE_TYPES },
    web3ValueDecimals: { column: "web3_value_decimals", type: "int", writable: true },
    web3ValueOperator: { column: "web3_value_operator", type: "string", writable: true, enum: VALUE_OPERATORS },
    web3ValueThreshold: { column: "web3_value_threshold", type: "string", writable: true },
    web3BlockTag: { column: "web3_block_tag", type: "string", writable: true, enum: BLOCK_TAGS },
    /*
     * The llm type. Its endpoint, request timeout and content assertion are
     * `url`, `timeout` and `keyword`/`invertKeyword` above, which mean the same
     * thing here as they do for an HTTP keyword monitor.
     *
     * llmApiKey remains excluded from reads and writes. Shared AI credentials
     * are managed separately in Settings.
     *
     * llmCredentialId is how a monitor created here reaches an endpoint that
     * does need a key: it names one already saved in Settings → AI, and the key
     * itself never travels through this API. The ids are listed by
     * GET /api/v1/ai-credentials, which is where a caller gets one.
     */
    llmCredentialId: { column: "llm_credential_id", type: "string", writable: true },
    llmModel: { column: "llm_model", type: "string", writable: true },
    llmPrompt: { column: "llm_prompt", type: "string", writable: true },
    llmMaxTokens: { column: "llm_max_tokens", type: "int", writable: true },
    llmMaxLatency: { column: "llm_max_latency", type: "int", writable: true },
    llmApiKey: { column: "llm_api_key", type: "string", secret: true },
    createdDate: { column: "created_date", type: "string" },
};

/**
 * Enforce the declared input shape for new fields. Legacy fields retain
 * their existing string and numeric coercions.
 * @param {object} field field definition
 * @param {unknown} value JSON input
 * @returns {boolean} whether the value has the declared shape
 */
function validFieldValue(field, value) {
    if (value === null) {
        return field.nullable || (field.type === "string" && !field.required);
    }
    switch (field.type) {
        case "int": return Number.isSafeInteger(value);
        case "number": return Number.isFinite(value);
        case "bool": return typeof value === "boolean";
        case "jsonArray":
            if (!Array.isArray(value)) {
                return false;
            }
            if (field.items?.type === "object") {
                return value.every((item) => item && typeof item === "object" && !Array.isArray(item));
            }
            return value.length > 0 && value.every((item) => typeof item === "string" && item.trim());
        default: return typeof value === "string";
    }
}

// The database defaults retry_interval to zero, below the engine minimum.
const CREATE_DEFAULTS = {
    active: true,
    method: "GET",
    accepted_statuscodes_json: '["200-299"]',
    maxredirects: 10,
    maxretries: 0,
    resend_interval: 0,
    interval: 60,
    retry_interval: 60,
};

/**
 * Coerce a value to the type a field declares.
 * @param {any} value raw value from the request
 * @param {string} type declared field type
 * @param {string} name API field name, for error messages
 * @returns {any} the coerced value
 * @throws {Error} when the value cannot be used
 */
function coerce(value, type, name) {
    if (type === "int" || type === "number") {
        // Keep accepting decimal strings from existing form clients, but
        // never interpret a prefix or a one-element array as a resource ID.
        const decimal = typeof value === "string" && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim());
        const parsed = typeof value === "number" || decimal ? Number(value) : NaN;
        if (!Number.isFinite(parsed) || (type === "int" && !Number.isSafeInteger(parsed))) {
            throw new Error(`${name} must be a number`);
        }
        return parsed;
    }

    if (type === "bool") {
        if (![ true, false, 1, 0, "true", "false", "1", "0" ].includes(value)) {
            throw new Error(`${name} must be a boolean`);
        }
        return value === true || value === 1 || value === "true" || value === "1";
    }

    if (type === "jsonArray") {
        if (!Array.isArray(value)) {
            throw new Error(`${name} must be an array`);
        }
        return JSON.stringify(value);
    }

    if (value === null) {
        return null;
    }
    if (typeof value === "object") {
        throw new Error(`${name} must be a string`);
    }
    return String(value);
}

/**
 * Build a projection function for a field table.
 *
 * Generic on purpose: nothing about the allow-list is monitor-specific, and a
 * second hand-written copy per resource is exactly how a secret ends up
 * published in one of them.
 * @param {object} fields a field table
 * @returns {Function} bean to API projection
 */
function makeProjection(fields) {
    return (bean) => projectWith(fields, bean);
}

/**
 * Project a bean using a field table.
 * @param {object} fields a field table
 * @param {object} bean database bean
 * @returns {object} safe projection
 */
function projectWith(fields, bean) {
    const out = {};
    for (const [ name, field ] of Object.entries(fields)) {
        if (field.secret) {
            continue;
        }
        let value;
        if (field.derive) {
            try {
                value = field.derive(bean);
            } catch (e) {
                value = null;
            }
        } else {
            value = bean[field.column];
        }
        if (field.type === "bool") {
            value = Boolean(value);
        }
        if (field.type === "jsonArray" && typeof value === "string") {
            try {
                value = JSON.parse(value);
            } catch (e) {
                value = null;
            }
        }
        out[name] = value === undefined ? null : value;
    }
    return out;
}

const projectMonitor = makeProjection(MONITOR_FIELDS);

/**
 * Keep normal target URLs byte-for-byte intact. Withhold the entire value
 * for known credentials, so a redacted placeholder cannot become a target.
 * @param {string|null} value stored URL
 * @returns {string|null} safe display value
 */
function visibleMonitorUrl(value) {
    if (!value) {
        return value;
    }
    try {
        const target = new URL(value);
        if (target.username || target.password || isPushTarget(target)) {
            return null;
        }
        for (const key of target.searchParams.keys()) {
            if (/^(?:access_?token|id_?token|token|api[_-]?key|key|auth|authorization|password|secret|sig|signature|x-amz-signature|x-goog-signature)$/i.test(key)) {
                return null;
            }
        }
        return value;
    } catch {
        return null;
    }
}

/**
 * Project a monitor while keeping rows written by the beta.5 single-fallback
 * format readable through the ordered fallback field.
 * @param {object} bean database bean
 * @returns {object} safe API projection
 */
function monitorToAPI(bean) {
    const out = projectMonitor(bean);
    out.url = visibleMonitorUrl(out.url);
    out.web3FallbackNetworkIds = getFallbackIDs(bean);
    return out;
}

/**
 * Turn a request body into the columns it is allowed to set.
 *
 * An allow-list, so a field absent from the table is dropped rather than
 * written. That is what stops a caller assigning user_id, or any of the other
 * hundred columns, by including it in the payload.
 * @param {object} fields the resource's field table
 * @param {object} body request body
 * @param {boolean} partial true for PATCH, where required fields may be absent
 * @returns {object} column/value pairs safe to assign
 * @throws {Error} when a supplied value is unusable or a required one is missing
 */
function parseWith(fields, body, partial) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new Error("A JSON object body is required");
    }

    const columns = {};

    for (const [ name, field ] of Object.entries(fields)) {
        if (!field.writable) {
            continue;
        }
        if (partial && field.createOnly && Object.hasOwn(body, name)) {
            throw new Error(`${name} cannot be changed after creation`);
        }
        if (!Object.hasOwn(body, name)) {
            if (!partial && field.required) {
                throw new Error(`${name} is required`);
            }
            continue;
        }
        if (field.strict && !validFieldValue(field, body[name])) {
            throw new Error("Invalid " + name);
        }
        const coerced = body[name] === null && field.nullable
            ? null
            : coerce(body[name], field.type, name);
        if (Array.isArray(field.enum) && !field.enum.includes(coerced)) {
            throw new Error(`${name} must be one of ${field.enum.join(", ")}`);
        }
        if (field.validate) {
            field.validate(coerced);
        }
        columns[field.column] = coerced;
    }

    if (Object.keys(columns).length === 0) {
        throw new Error("No writable fields were supplied");
    }

    return columns;
}

/**
 * Turn a request body into the columns a monitor may set.
 * @param {object} body request body
 * @param {boolean} partial true for PATCH
 * @returns {object} column/value pairs
 */
function monitorFromAPI(body, partial) {
    const columns = parseWith(MONITOR_FIELDS, body, partial);
    if (Object.hasOwn(body, "web3FallbackNetworkIds")) {
        setFallbackIDs(columns, normalizeFallbackIDs(body.web3FallbackNetworkIds));
    } else if (Object.hasOwn(body, "web3FallbackNetworkId")) {
        setFallbackIDs(columns, columns.web3_fallback_network_id == null ? [] : [columns.web3_fallback_network_id]);
    }
    return columns;
}

/*
 * Tags. Small enough to need no pagination.
 */
const TAG_FIELDS = {
    id: { column: "id", type: "int" },
    name: { column: "name", type: "string", writable: true, required: true },
    color: {
        column: "color",
        type: "string",
        writable: true,
        required: true,
        validate: validateTagColor,
        description: "A hexadecimal color in #RGB or #RRGGBB format.",
    },
    createdDate: { column: "created_date", type: "string" },
};

/*
 * Status pages, read-only for now. `password` is a credential and stays out;
 * custom CSS and analytics identifiers are configuration an operator has
 * already published on the page itself.
 */
const STATUS_PAGE_FIELDS = {
    id: { column: "id", type: "int" },
    slug: { column: "slug", type: "string" },
    title: { column: "title", type: "string" },
    description: { column: "description", type: "string" },
    theme: { column: "theme", type: "string" },
    published: { column: "published", type: "bool" },
    showTags: { column: "show_tags", type: "bool" },
    showPoweredBy: { column: "show_powered_by", type: "bool" },
    autoRefreshInterval: { column: "auto_refresh_interval", type: "int" },
    password: { column: "password", type: "string", secret: true },
    createdDate: { column: "created_date", type: "string" },
};

/*
 * Notifications, proxies, Docker hosts and remote browsers.
 *
 * These four differ from the resources above: their secrets are not always a
 * whole column. `notification.config` is a JSON blob holding the entire channel
 * configuration, which for most of the 100-odd providers includes the token or
 * webhook URL; `docker_host.docker_daemon` may be a socket path or may be
 * tcp://user:pass@host; `remote_browser.url` commonly carries a token in a query
 * parameter. The field table marks whole columns, which cannot express
 * "sensitive depending on its value".
 *
 * So only the fields that are safe whatever the value holds are exposed. An
 * agent can see that a notification channel exists and is active — enough to
 * reason about whether a monitor has a way to alert — without reading how it
 * authenticates.
 *
 * The excluded columns are listed here and marked secret rather than omitted:
 * omitting them would let a later edit add one back with nothing to object.
 */
const NOTIFICATION_FIELDS = {
    id: { column: "id", type: "int" },
    name: { column: "name", type: "string" },
    /*
     * Which provider this channel uses, lifted out of the config blob.
     *
     * The blob itself stays secret because for most providers it *is* the
     * credential — a Slack webhook URL is enough to post as that bot, a Telegram
     * config carries the bot token. Which provider it is carries none of that,
     * and it is the part an agent actually needs: "this monitor alerts to a
     * pager" and "this monitor alerts to an inbox" are different answers.
     *
     * Reading one named key rather than passing the object through is the whole
     * point; a redaction list over an object of unknown shape, across a hundred
     * providers, would be wrong the first time a provider added a field.
     */
    type: {
        derive: (bean) => {
            const parsed = JSON.parse(bean.config);
            return typeof parsed?.type === "string" ? parsed.type : null;
        },
        type: "string",
    },
    active: { column: "active", type: "bool" },
    isDefault: { column: "is_default", type: "bool" },
    config: { column: "config", type: "string", secret: true },
};

const PROXY_FIELDS = {
    id: { column: "id", type: "int" },
    protocol: { column: "protocol", type: "string", writable: true, strict: true, required: true, enum: Proxy.SUPPORTED_PROXY_PROTOCOLS },
    host: { column: "host", type: "string", writable: true, strict: true, required: true },
    port: { column: "port", type: "int", writable: true, strict: true, required: true },
    active: { column: "active", type: "bool", writable: true, strict: true },
    auth: { column: "auth", type: "bool", writable: true, strict: true },
    // The username is returned, the password is not: the password is the secret
    // half of the pair. The settings UI already receives both over the socket,
    // so withholding the username here bought nothing.
    username: { column: "username", type: "string", writable: true, strict: true },
    password: { column: "password", type: "string", secret: true, writable: true, strict: true },
};

const DOCKER_HOST_FIELDS = {
    id: { column: "id", type: "int" },
    name: { column: "name", type: "string", writable: true, strict: true, required: true },
    dockerType: { column: "docker_type", type: "string", writable: true, strict: true, required: true, enum: [ "socket", "tcp" ] },
    dockerDaemon: { column: "docker_daemon", type: "string", secret: true, writable: true, strict: true, required: true },
};

const REMOTE_BROWSER_FIELDS = {
    id: { column: "id", type: "int" },
    name: { column: "name", type: "string", writable: true, strict: true, required: true },
    url: { column: "url", type: "string", secret: true, writable: true, strict: true, required: true },
};

/*
 * Web3 networks. The RPC URL never leaves the server: a hosted
 * endpoint carries its API key in the URL, so it is the same shape of secret as
 * remote_browser.url above.
 *
 * The rest of the row is what a caller needs and none of what it must not have:
 * the id to reference from a monitor, the name to recognise it by, the chain id
 * so it can tell which chain it is about to monitor, and the host so two
 * "Mainnet" rows at different providers are distinguishable. The path stays off
 * the wire: that is where hosted keys live.
 */
const WEB3_NETWORK_FIELDS = {
    id: { column: "id", type: "int" },
    name: { column: "name", type: "string", writable: true, strict: true, required: true },
    chainId: { column: "chain_id", type: "string" },
    rpcHost: { derive: (bean) => rpcHostFromUrl(bean.rpc_url) || null, type: "string" },
    active: { column: "active", type: "bool", writable: true, strict: true },
    rpcUrl: { column: "rpc_url", type: "string", secret: true, writable: true, strict: true, required: true },
};

const integrationConfigs = [
    { path: "/api/v1/proxies", table: "proxy", column: "proxy_id", label: "proxy", fields: PROXY_FIELDS, defaults: { active: true, auth: false } },
    { path: "/api/v1/docker-hosts", table: "docker_host", column: "docker_host", label: "Docker host", fields: DOCKER_HOST_FIELDS, defaults: {} },
    { path: "/api/v1/remote-browsers", table: "remote_browser", column: "remote_browser", label: "remote browser", fields: REMOTE_BROWSER_FIELDS, defaults: {} },
    { path: "/api/v1/web3-networks", table: "web3_network", column: "web3_network_id", label: "Web3 network", fields: WEB3_NETWORK_FIELDS, defaults: { active: true } },
];

integrations.register(integrationConfigs, {
    router, apiAuth, requireWrite, route, parseWith, projectWith, badRequest,
    notify: (table, owner) => lifecycle.notifyIntegrationChanged(table, owner),
});

const tagToAPI = makeProjection(TAG_FIELDS);
const notificationToAPI = makeProjection(NOTIFICATION_FIELDS);
const proxyToAPI = makeProjection(PROXY_FIELDS);
const dockerHostToAPI = makeProjection(DOCKER_HOST_FIELDS);
const remoteBrowserToAPI = makeProjection(REMOTE_BROWSER_FIELDS);
const web3NetworkToAPI = makeProjection(WEB3_NETWORK_FIELDS);
const statusPageToAPI = makeProjection(STATUS_PAGE_FIELDS);

/*
 * Cursor pagination.
 *
 * Ordering by id rather than name so the cursor is stable: a rename would move a
 * row in a name-ordered page and a caller walking the pages would skip or repeat
 * it. Callers who want alphabetical order can sort a full page themselves.
 */
router.get(
    "/api/v1/monitors",
    apiAuth,
    route(async (req, res) => {
        const rawExternalRef = req.query.externalRef;
        if (rawExternalRef !== undefined) {
            let externalRef;
            try {
                externalRef = coerce(rawExternalRef, MONITOR_FIELDS.externalRef.type, "externalRef");
                MONITOR_FIELDS.externalRef.validate(externalRef);
            } catch (e) {
                badRequest(res, e);
                return;
            }
            const row = await R.findOne("monitor", " user_id = ? AND external_ref = ? ", [
                req.principal?.estateID ?? null,
                externalRef,
            ]);
            res.json({
                ok: true,
                data: row ? [ monitorToAPI(row) ] : [],
                page: { limit: 1, hasMore: false, nextCursor: null },
            });
            return;
        }

        const limit = boundedLimit(req.query.limit, 100, 500);
        const cursor = Number.parseInt(req.query.cursor, 10);
        const after = Number.isFinite(cursor) ? cursor : 0;

        // One extra row tells us whether another page exists without a count.
        const rows = await R.getAll(
            "SELECT * FROM monitor WHERE user_id = ? AND id > ? ORDER BY id LIMIT ?",
            [ req.principal?.estateID ?? null, after, limit + 1 ]
        );

        const hasMore = rows.length > limit;
        const page = hasMore ? rows.slice(0, limit) : rows;

        res.json({
            ok: true,
            data: R.convertToBeans("monitor", page).map(monitorToAPI),
            // Stated rather than implied: a caller that ignores this sees a
            // partial list, and nothing else would tell it so.
            page: {
                limit,
                hasMore,
                nextCursor: hasMore ? page[page.length - 1].id : null,
            },
        });
    })
);

router.get(
    "/api/v1/monitors/:id",
    apiAuth,
    route(async (req, res) => {
        const bean = await R.findOne("monitor", " id = ? AND user_id = ? ", [
            req.params.id,
            req.principal?.estateID ?? null,
        ]);

        if (!bean) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "No such monitor" },
            });
            return;
        }

        res.json({ ok: true, data: monitorToAPI(bean) });
    })
);

/*
 * How a monitor has behaved over time, which is what a chart is drawn from.
 *
 * The engine already keeps rolled-up counts per minute, hour and day for its
 * own pages; until now they had no way out through this API, so a caller could
 * read the state a monitor is in but not how it got there.
 *
 * Windows are named rather than free-form (a start and an end would invite
 * requests for a year at minute resolution, which is 525,600 buckets), and each
 * window fixes its own bucket size, so a caller never has to reconcile a
 * resolution it asked for against the one it received.
 */
const UPTIME_WINDOWS = {
    "3h": { bucket: "minute", count: 180 },
    "6h": { bucket: "minute", count: 360 },
    "24h": { bucket: "minute", count: 1440 },
    "7d": { bucket: "hour", count: 168 },
    "30d": { bucket: "hour", count: 720 },
    "1y": { bucket: "day", count: 365 },
};

const UPTIME_BUCKET_SECONDS = {
    minute: 60,
    hour: 3600,
    day: 86400,
};

router.get(
    "/api/v1/monitors/:id/uptime",
    apiAuth,
    route(async (req, res) => {
        const monitor = await R.findOne("monitor", " id = ? AND user_id = ? ", [
            req.params.id,
            req.principal?.estateID ?? null,
        ]);

        if (!monitor) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "No such monitor" },
            });
            return;
        }

        const window = req.query.window ?? "24h";
        const shape = UPTIME_WINDOWS[window];

        if (!shape) {
            res.status(400).json({
                ok: false,
                error: {
                    code: "invalid_request",
                    message: `window must be one of ${Object.keys(UPTIME_WINDOWS).join(", ")}`,
                },
            });
            return;
        }

        let calculator;
        try {
            calculator = await UptimeCalculator.getUptimeCalculator(monitor.id);
        } catch (e) {
            /*
             * A monitor that has never been checked has no calculator. That is
             * an empty chart, not an error: the caller asked a fair question
             * about a monitor with nothing to say yet.
             */
            log.debug("api", `No uptime data for monitor ${monitor.id}: ${e.message}`);
            res.json({
                ok: true,
                data: {
                    window,
                    bucket: shape.bucket,
                    bucketSeconds: UPTIME_BUCKET_SECONDS[shape.bucket],
                    points: [],
                    summary: { uptime: null, avgPing: null },
                },
            });
            return;
        }

        /*
         * Oldest first. The calculator walks backwards from now, which is the
         * reverse of how every chart reads, and sorting is the kind of step a
         * caller forgets exactly once.
         */
        const points = calculator
            .getDataArray(shape.count, shape.bucket)
            .map(uptimePointToAPI)
            .sort((a, b) => a.timestamp - b.timestamp);

        res.json({
            ok: true,
            data: {
                window,
                bucket: shape.bucket,
                bucketSeconds: UPTIME_BUCKET_SECONDS[shape.bucket],
                points,
                summary: summarizeUptime(points),
            },
        });
    })
);

/**
 * Summarise the buckets inside the window.
 *
 * Computed from the same buckets the caller receives rather than asked of the
 * calculator, whose own summary substitutes the last bucket it saw when the
 * window holds nothing — data from outside the period that was asked about,
 * and, in a process that has not seen a check since starting, a flat zero that
 * is indistinguishable from a total outage.
 *
 * A window with no checks in it reports null on both counts, which is the same
 * rule the buckets follow: nothing recorded is not the same as nothing working.
 * @param {object[]} points The window's buckets, as this API reports them
 * @returns {object} uptime and avgPing over the window
 */
function summarizeUptime(points) {
    let up = 0;
    let down = 0;
    let pingTotal = 0;
    let pingWeight = 0;

    for (const point of points) {
        up += point.up;
        down += point.down;
        if (point.avgPing !== null) {
            // Weighted by the checks behind each average, the way the
            // calculator accumulates it, so a bucket holding six checks does
            // not count the same as one holding sixty.
            pingTotal += point.avgPing * point.up;
            pingWeight += point.up;
        }
    }

    const checks = up + down;
    return {
        uptime: checks === 0 ? null : up / checks,
        avgPing: pingWeight === 0 ? null : pingTotal / pingWeight,
    };
}

/**
 * Present one rolled-up bucket.
 *
 * Named explicitly rather than passed through, because the stored shape carries
 * whatever the calculator happened to put on it — including the ping fields it
 * leaves undefined for a bucket with no successful check.
 * @param {object} point A bucket from UptimeCalculator
 * @returns {object} The bucket as this API reports it
 */
function uptimePointToAPI(point) {
    const up = point.up ?? 0;
    const down = point.down ?? 0;
    const maintenance = point.maintenance ?? 0;
    const total = up + down;

    return {
        timestamp: point.timestamp,
        up,
        down,
        maintenance,
        /*
         * The share of checks that succeeded in this bucket, or null when
         * nothing was checked. Zero would read as an outage, and a gap in
         * monitoring is not the same thing as a monitor being down.
         */
        uptime: total === 0 ? null : up / total,
        avgPing: point.avgPing ?? null,
        minPing: point.minPing ?? null,
        maxPing: point.maxPing ?? null,
    };
}

/*
 * The individual checks behind the aggregate, newest first.
 *
 * A chart drawn from buckets cannot say what actually happened at 14:02, and
 * the message attached to a failed check is usually the first thing anyone
 * wants. Returned as its own route so a caller reading a chart every few
 * seconds is not also carrying beat detail it will not draw.
 */
router.get(
    "/api/v1/monitors/:id/heartbeats",
    apiAuth,
    route(async (req, res) => {
        const monitor = await R.findOne("monitor", " id = ? AND user_id = ? ", [
            req.params.id,
            req.principal?.estateID ?? null,
        ]);

        if (!monitor) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "No such monitor" },
            });
            return;
        }

        const limit = parseBoundedInteger(req.query.limit, 100, 1, 500);

        if (limit === null) {
            res.status(400).json({
                ok: false,
                error: { code: "invalid_request", message: "limit must be an integer between 1 and 500" },
            });
            return;
        }

        const rows = await R.getAll(
            `SELECT status, time, ping, msg, important, duration
             FROM heartbeat WHERE monitor_id = ? ORDER BY time DESC, id DESC LIMIT ?`,
            [ monitor.id, limit ]
        );

        res.json({
            ok: true,
            data: rows.map((row) => ({
                status: row.status,
                time: row.time,
                ping: row.ping,
                message: row.msg,
                important: Boolean(row.important),
                duration: row.duration,
            })),
        });
    })
);

/**
 * Read a query parameter that must be a whole number inside a range.
 *
 * Returns null for anything that is not, including "12abc" and "1e3", rather
 * than the partial number parseInt would find: a caller that sent a malformed
 * limit meant something, and quietly using half of it is worse than saying no.
 * @param {*} raw The raw query value
 * @param {number} fallback Used when the parameter was not supplied
 * @param {number} min Smallest accepted value
 * @param {number} max Largest accepted value
 * @returns {number|null} The value, or null if it was not acceptable
 */
function parseBoundedInteger(raw, fallback, min, max) {
    if (raw === undefined) {
        return fallback;
    }
    if (typeof raw !== "string" || !/^[0-9]+$/.test(raw)) {
        return null;
    }
    const value = Number(raw);
    return value >= min && value <= max ? value : null;
}

// Latest whole Unix second representable by the four-digit years used by the
// supported database DATETIME types.
const MAX_UNIX_SECONDS = 253402300799;

/**
 * Read each monitor's latest beat and the start of its current run of
 * identical statuses. A pending retry need not be marked important, and a
 * reminder can be important without changing the status.
 * @param {number} userID estate owner
 * @param {object} options filters on the latest beat
 * @param {string|null} options.since exclude monitors not checked since this time
 * @param {boolean} options.incidentsOnly select only active, down or pending monitors
 * @returns {Promise<object[]>} current states
 */
async function readCurrentStates(userID, { since = null, incidentsOnly = false } = {}) {
    // Seek to the last beat of each other status using monitor_status_time_index.
    // A status inequality alone walks the entire history of a stable monitor.
    // The newest of those candidates is the boundary before the current run.
    // Keep the equality columns in ORDER BY so MySQL can use index order
    // for correlated lookups instead of sorting the matching history.
    return R.getAll(
        `SELECT m.id, m.name, m.active, h.status, h.time AS last_check, h.ping,
                (SELECT b.time FROM heartbeat b
                 WHERE b.monitor_id = m.id AND b.status = h.status
                   AND b.time >= COALESCE(p.time, '1000-01-01 00:00:00')
                   AND (p.id IS NULL OR b.time > p.time OR b.id > p.id)
                 ORDER BY b.monitor_id, b.status, b.time, b.id LIMIT 1) AS state_since
         FROM monitor m
         LEFT JOIN heartbeat h ON h.id = (
             SELECT id FROM heartbeat WHERE monitor_id = m.id ORDER BY monitor_id DESC, time DESC, id DESC LIMIT 1
         )
         LEFT JOIN heartbeat p ON p.id = (
             SELECT prev.id
             FROM (SELECT ${DOWN} AS code UNION ALL SELECT ${UP} UNION ALL SELECT ${PENDING} UNION ALL SELECT ${MAINTENANCE}) s
             JOIN heartbeat prev ON prev.id = (
                 SELECT id FROM heartbeat WHERE monitor_id = m.id AND status = s.code
                 ORDER BY monitor_id DESC, status DESC, time DESC, id DESC LIMIT 1
             )
             WHERE s.code <> h.status
             ORDER BY prev.time DESC, prev.id DESC LIMIT 1
         )
         WHERE m.user_id = ?
           ${incidentsOnly ? `AND m.active = 1 AND h.status IN (${DOWN}, ${PENDING})` : ""}
           ${since !== null ? "AND h.time > ?" : ""}
         ORDER BY m.name, m.id`,
        since === null ? [ userID ] : [ userID, since ]
    );
}

/*
 * The question an agent actually asks, answered in one call: what is the state
 * of everything right now. Assembled here rather than left to the caller, so a
 * client cannot get the correlation wrong.
 */
router.get(
    "/api/v1/overview",
    apiAuth,
    route(async (req, res) => {
        /*
         * `since` narrows the answer to the monitors that have actually been
         * checked since the caller last asked. A client polling this to keep a
         * mirror in step re-reads every monitor otherwise, most of which have
         * not moved: at a minute's polling and a five-minute check interval,
         * four readings in five say what the previous one already did.
         *
         * Absence is not a filter. Without it the whole estate comes back, so
         * an existing caller sees exactly what it saw before.
         */
        const rawSince = req.query.since;
        let sinceDateTime = null;
        if (rawSince !== undefined) {
            const sinceSeconds = parseBoundedInteger(rawSince, null, 0, MAX_UNIX_SECONDS);
            if (sinceSeconds === null) {
                res.status(400).json({
                    ok: false,
                    error: {
                        code: "invalid_request",
                        message: "since must be a Unix timestamp in whole seconds",
                    },
                });
                return;
            }
            sinceDateTime = new Date(sinceSeconds * 1000).toISOString().slice(0, 19).replace("T", " ");
        }

        const monitors = await readCurrentStates(req.principal?.estateID ?? null, { since: sinceDateTime });
        const certificates = await readCertificates(monitors.map((monitor) => monitor.id));

        const data = [];
        for (const monitor of monitors) {
            let uptime = null;
            try {
                uptime = (await UptimeCalculator.getUptimeCalculator(monitor.id)).get24Hour().uptime;
            } catch (e) {
                // A monitor with no history yet has no calculator; that is not
                // an error, it just has no uptime to report.
                uptime = null;
            }

            data.push({
                id: monitor.id,
                name: monitor.name,
                active: Boolean(monitor.active),
                status: monitor.status,
                lastCheck: monitor.last_check,
                since: monitor.state_since,
                ping: monitor.ping,
                uptime24h: uptime,
                ...(certificates.get(monitor.id) ?? { certValid: null, certExpiresAt: null }),
            });
        }

        res.json({ ok: true, data });
    })
);

/**
 * Read what each monitor last learned about its peer's certificate.
 *
 * The engine already records this on every TLS check; it simply had no way out
 * through this API, so a caller could watch a site's availability but not the
 * certificate that availability depends on.
 *
 * Read in one query rather than per monitor: the overview loop is already
 * several queries deep per row, and a certificate lookup for each would grow
 * that with the size of the estate.
 *
 * `certExpiresAt` is the certificate's own notAfter and is the value to judge
 * expiry by. A days-remaining count is deliberately not returned: it would be
 * correct only at the moment of the check that produced it, and a caller
 * computing from the timestamp is right whenever it asks.
 * @param {number[]} monitorIDs Monitors to look up
 * @returns {Promise<Map<number, object>>} Certificate fields by monitor id
 */
async function readCertificates(monitorIDs) {
    const certificates = new Map();
    if (monitorIDs.length === 0) {
        return certificates;
    }

    const placeholders = monitorIDs.map(() => "?").join(",");
    const rows = await R.getAll(
        `SELECT monitor_id, info_json FROM monitor_tls_info WHERE monitor_id IN (${placeholders})`,
        monitorIDs
    );

    for (const row of rows) {
        let info;
        try {
            info = JSON.parse(row.info_json);
        } catch (e) {
            // A row this API cannot read is reported as no certificate rather
            // than failing the whole overview for every other monitor.
            continue;
        }
        if (!info || typeof info !== "object") {
            continue;
        }
        certificates.set(row.monitor_id, {
            certValid: typeof info.valid === "boolean" ? info.valid : null,
            certExpiresAt: info.certInfo?.validTo ?? null,
        });
    }

    return certificates;
}

/*
 * Lets a caller discover its own authority before attempting anything, which is
 * the first thing an agent needs to know. A GET, so a read-only key can ask.
 */
router.get(
    "/api/v1/whoami",
    apiAuth,
    route(async (req, res) => {
        res.json({
            ok: true,
            data: {
                // Who is calling, not what they can see. Every resource route
                // scopes to the estate; this one answers for the credential.
                userID: req.principal?.accountID ?? null,
                readOnly: Boolean(req.principal?.readOnly),
            },
        });
    })
);

router.get(
    "/api/v1/incidents/active",
    apiAuth,
    route(async (req, res) => {
        const rows = await readCurrentStates(req.principal?.estateID ?? null, { incidentsOnly: true });
        const data = rows.map((row) => ({
            id: row.id,
            name: row.name,
            status: row.status,
            lastCheck: row.last_check,
            since: row.state_since,
        }));

        res.json({ ok: true, data });
    })
);

/*
 * State transitions in a window.
 *
 * Reads the upstream important-event feed, covered by monitor_important_time_index.
 * Pending retries can change the current status without an event. An agent
 * asking an open question must not be able to pull an instance's whole history
 * in one call. See docs/plans/mcp-and-agent-api.md.
 */
router.get(
    "/api/v1/changes",
    apiAuth,
    route(async (req, res) => {
        const MAX_LOOKBACK_HOURS = 24 * 7;
        const DEFAULT_LOOKBACK_HOURS = 24;

        let hours = Number.parseFloat(req.query.hours);
        if (!Number.isFinite(hours) || hours <= 0) {
            hours = DEFAULT_LOOKBACK_HOURS;
        }
        const capped = hours > MAX_LOOKBACK_HOURS;
        hours = Math.min(hours, MAX_LOOKBACK_HOURS);

        const limit = boundedLimit(req.query.limit, 500, 500);
        const since = new Date(Date.now() - hours * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");

        const rows = await R.getAll(
            `SELECT h.monitor_id, m.name, h.status, h.time
             FROM heartbeat h
             JOIN monitor m ON m.id = h.monitor_id
             WHERE m.user_id = ? AND h.important = 1 AND h.time > ?
             ORDER BY h.time DESC, h.id DESC
             LIMIT ?`,
            [ req.principal?.estateID ?? null, since, limit ]
        );

        res.json({
            ok: true,
            data: rows.map((row) => ({
                monitorID: row.monitor_id,
                name: row.name,
                status: row.status,
                time: row.time,
            })),
            window: {
                hours,
                // Said plainly rather than silently honoured, so a caller knows
                // it is seeing a truncated answer.
                capped,
                maxHours: MAX_LOOKBACK_HOURS,
                limit,
                truncated: rows.length === limit,
            },
        });
    })
);

/*
 * Tags and maintenance windows, read-only. Both are small, bounded sets that an
 * agent needs to interpret a monitor's state.
 */
/**
 * Push the monitors carrying a tag to whoever owns them.
 *
 * Tags are instance-wide, so a tag edited through one account's key can sit on
 * monitors another account owns. Each monitor is announced to its own owner;
 * announcing it to the caller would reach nobody when the two differ, because
 * the list helper only finds monitors belonging to the user it is given.
 * @param {Array<{monitor_id: number, user_id: number}>} rows monitors and their owners
 * @returns {Promise<void>}
 */
async function notifyTaggedMonitors(rows) {
    for (const row of rows) {
        await lifecycle.notifyMonitorChanged(row.user_id, row.monitor_id);
    }
}

/**
 * Read which monitors carry a tag, and who owns each.
 * @param {number} tagID the tag
 * @returns {Promise<Array<{monitor_id: number, user_id: number}>>} one row per monitor
 */
async function monitorsWithTag(tagID) {
    return R.getAll(
        `SELECT DISTINCT mt.monitor_id, m.user_id
           FROM monitor_tag mt JOIN monitor m ON m.id = mt.monitor_id
          WHERE mt.tag_id = ?`,
        [ tagID ]
    );
}

router.get(
    "/api/v1/tags",
    apiAuth,
    route(async (req, res) => {
        const rows = await R.getAll("SELECT * FROM tag ORDER BY name");
        res.json({ ok: true, data: rows.map(tagToAPI) });
    })
);

router.post(
    "/api/v1/tags",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        let columns;
        try {
            columns = parseWith(TAG_FIELDS, req.body, false);
        } catch (e) {
            badRequest(res, e);
            return;
        }

        const bean = R.dispense("tag");
        for (const [ column, value ] of Object.entries(columns)) {
            bean[column] = value;
        }
        await R.store(bean);

        const saved = await R.findOne("tag", " id = ? ", [ bean.id ]);
        res.status(201).json({ ok: true, data: tagToAPI(saved) });
    })
);

router.patch(
    "/api/v1/tags/:id",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const bean = await R.findOne("tag", " id = ? ", [ req.params.id ]);

        if (!bean) {
            res.status(404).json({ ok: false, error: { code: "not_found", message: "No such tag" } });
            return;
        }

        let columns;
        try {
            columns = parseWith(TAG_FIELDS, req.body, true);
        } catch (e) {
            badRequest(res, e);
            return;
        }

        for (const [ column, value ] of Object.entries(columns)) {
            bean[column] = value;
        }
        await R.store(bean);

        // Each monitor's entry carries its tags' names and colours, so a
        // rename or recolour is a change to every monitor wearing the tag.
        await notifyTaggedMonitors(await monitorsWithTag(bean.id));

        const saved = await R.findOne("tag", " id = ? ", [ bean.id ]);
        res.json({ ok: true, data: tagToAPI(saved) });
    })
);

/*
 * Which providers this build can send through.
 *
 * Read from the live registry rather than a list kept alongside it, so a
 * provider added to the server is offered here without a second edit. A caller
 * building a form needs this before it can ask for a channel's settings, and
 * the names are the same strings `type` takes below.
 */
router.get(
    "/api/v1/notification-providers",
    apiAuth,
    route(async (req, res) => {
        res.json({
            ok: true,
            data: Object.keys(Notification.providerList)
                .sort()
                /*
                 * `fields` is present for the providers whose settings have
                 * been written down, and absent for the rest. A caller that
                 * has them can draw a form; a caller that does not should ask
                 * for the settings directly rather than guess, which is why
                 * the key is missing rather than empty.
                 */
                .map((name) => (PROVIDER_FIELDS[name]
                    ? { name, fields: PROVIDER_FIELDS[name] }
                    : { name })),
        });
    })
);

/*
 * Notification channels.
 *
 * Writable, with the credential travelling one way only: `config` is accepted
 * and never returned. For most providers that object *is* the credential — a
 * Slack webhook URL is enough to post as that bot — so returning it would make
 * any key a way to read every channel's secret, while accepting it only lets a
 * caller set something it already knew.
 *
 * The settings inside `config` are not validated against the provider, because
 * the server does not validate them either: a provider reads the keys it wants
 * and the interface's form is the only thing that has ever shaped them. What is
 * checked is `type`, since a channel naming a provider this build does not have
 * would accept every alert and deliver none of them.
 */
router.get(
    "/api/v1/notifications",
    apiAuth,
    route(async (req, res) => {
        const rows = await R.getAll("SELECT * FROM notification WHERE user_id = ? ORDER BY name", [
            req.principal?.estateID ?? null,
        ]);
        res.json({ ok: true, data: rows.map(notificationToAPI) });
    })
);

/**
 * Read a notification channel out of a request body.
 * @param {object} body Request body
 * @param {boolean} partial Whether absent fields are allowed
 * @returns {object} The settings object to store
 * @throws {Error} When the body does not describe a usable channel
 */
function parseNotificationBody(body, partial) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new Error("A notification body must be an object");
    }
    const { name, type, isDefault, active, config } = body;

    if (!partial || name !== undefined) {
        if (typeof name !== "string" || !name.trim()) {
            throw new Error("name is required");
        }
    }
    if (!partial || type !== undefined) {
        if (typeof type !== "string" || !Object.hasOwn(Notification.providerList, type)) {
            throw new Error(
                `type must name a provider this server has; see GET /api/v1/notification-providers`
            );
        }
    }
    if (config !== undefined && (typeof config !== "object" || config === null || Array.isArray(config))) {
        throw new Error("config must be an object");
    }
    const reserved = [ "applyExisting", "type", "name", "active", "isDefault", "__proto__", "constructor", "prototype" ];
    if (config && reserved.some((key) => Object.hasOwn(config, key))) {
        throw new Error("config must contain only provider settings");
    }
    for (const [ field, value ] of [ [ "isDefault", isDefault ], [ "active", active ] ]) {
        if (value !== undefined && typeof value !== "boolean") {
            throw new Error(`${field} must be a boolean`);
        }
    }

    /*
     * Stored the way the interface stores it: one flat object holding the
     * provider's settings alongside name and type. Keeping the shape identical
     * means a channel created here is editable in the interface afterwards, and
     * one created there is editable through this API.
     */
    return {
        ...(config ?? {}),
        ...(name === undefined ? {} : { name: name.trim() }),
        ...(type === undefined ? {} : { type }),
        ...(isDefault === undefined ? {} : { isDefault }),
        ...(active === undefined ? {} : { active }),
    };
}

router.post(
    "/api/v1/notifications",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        let settings;
        try {
            settings = parseNotificationBody(req.body, false);
        } catch (e) {
            badRequest(res, e);
            return;
        }

        const bean = await Notification.save(settings, null, req.principal?.estateID ?? null);
        await lifecycle.notifyNotificationsChanged(req.principal?.estateID ?? null);
        const saved = await R.findOne("notification", " id = ? ", [ bean.id ]);
        res.status(201).json({ ok: true, data: notificationToAPI(saved) });
    })
);

router.patch(
    "/api/v1/notifications/:id",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const existing = await R.findOne("notification", " id = ? AND user_id = ? ", [
            req.params.id,
            req.principal?.estateID ?? null,
        ]);
        if (!existing) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "No such notification" },
            });
            return;
        }

        let patch;
        try {
            patch = parseNotificationBody(req.body, true);
        } catch (e) {
            badRequest(res, e);
            return;
        }

        /*
         * Merged over what is stored, so a caller changing a name does not have
         * to resend a credential it cannot read back.
         */
        let stored = {};
        try {
            stored = JSON.parse(existing.config) ?? {};
        } catch (e) {
            stored = {};
        }

        const bean = await Notification.save(
            { ...stored, ...patch, applyExisting: false },
            existing.id,
            req.principal?.estateID ?? null
        );
        await lifecycle.notifyNotificationsChanged(req.principal?.estateID ?? null);
        const saved = await R.findOne("notification", " id = ? ", [ bean.id ]);
        res.json({ ok: true, data: notificationToAPI(saved) });
    })
);

router.delete(
    "/api/v1/notifications/:id",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const existing = await R.findOne("notification", " id = ? AND user_id = ? ", [
            req.params.id,
            req.principal?.estateID ?? null,
        ]);
        if (!existing) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "No such notification" },
            });
            return;
        }

        await Notification.delete(existing.id, req.principal?.estateID ?? null);
        await lifecycle.notifyNotificationsChanged(req.principal?.estateID ?? null);
        res.json({ ok: true, data: { deleted: [ Number(existing.id) ] } });
    })
);

router.get(
    "/api/v1/proxies",
    apiAuth,
    route(async (req, res) => {
        const rows = await R.getAll("SELECT * FROM proxy WHERE user_id = ? ORDER BY host", [
            req.principal?.estateID ?? null,
        ]);
        res.json({ ok: true, data: rows.map(proxyToAPI) });
    })
);

router.get(
    "/api/v1/docker-hosts",
    apiAuth,
    route(async (req, res) => {
        const rows = await R.getAll("SELECT * FROM docker_host WHERE user_id = ? ORDER BY name", [
            req.principal?.estateID ?? null,
        ]);
        res.json({ ok: true, data: rows.map(dockerHostToAPI) });
    })
);

router.get(
    "/api/v1/remote-browsers",
    apiAuth,
    route(async (req, res) => {
        const rows = await R.getAll("SELECT * FROM remote_browser WHERE user_id = ? ORDER BY name", [
            req.principal?.estateID ?? null,
        ]);
        res.json({ ok: true, data: rows.map(remoteBrowserToAPI) });
    })
);

/*
 * Without this a caller has no way to find the web3NetworkId a web3 monitor has
 * to reference, and no way to create one at all.
 */
router.get(
    "/api/v1/web3-networks",
    apiAuth,
    route(async (req, res) => {
        const rows = await R.getAll("SELECT * FROM web3_network WHERE user_id = ? ORDER BY name", [
            req.principal?.estateID ?? null,
        ]);
        res.json({ ok: true, data: rows.map(web3NetworkToAPI) });
    })
);

/*
 * The AI credentials, as much of them as is not a secret: what a caller needs to
 * name one in a monitor, and nothing that could be used away from this instance.
 * Instance-wide, like status pages, and read-only — they are written in the
 * settings page by an administrator.
 */
router.get(
    "/api/v1/ai-credentials",
    apiAuth,
    route(async (req, res) => {
        res.json({ ok: true, data: await llmCredentialSummaries() });
    })
);

/*
 * Status pages are instance-wide rather than per-user — the table has no
 * user_id — so this lists them all. Read-only: editing a public surface through
 * an API is a larger decision than this release makes.
 */
router.get(
    "/api/v1/status-pages",
    apiAuth,
    route(async (req, res) => {
        const rows = await R.getAll("SELECT * FROM status_page ORDER BY slug");
        res.json({ ok: true, data: rows.map(statusPageToAPI) });
    })
);

/*
 * Maintenance windows.
 *
 * The body is a flat, explicit description of one window, translated into the
 * shape the edit form sends and handed to Maintenance.jsonToBean. That keeps a
 * single implementation of cron generation and date checks for both paths, so
 * a window written here is editable in the interface and the reverse.
 *
 * Which fields apply depends on the strategy. A field the strategy does not use
 * is refused when the request sends it, because silently storing a startTime on
 * a single window reads to the caller as though it did something. Fields left
 * over in storage from an earlier strategy are ignored rather than refused, so a
 * PATCH that only changes the strategy does not have to clear them first.
 *
 * Dates and times are wall-clock values in the window's own timezone, without an
 * offset, the same as the form stores them. A "Z" or "+08:00" is refused rather
 * than converted, since converting would quietly move the window by however far
 * the instance's timezone setting is from UTC.
 */
const MAINTENANCE_STRATEGIES = [
    "manual",
    "single",
    "recurring-interval",
    "recurring-weekday",
    "recurring-day-of-month",
    "cron",
];

const MAINTENANCE_FIELDS_BY_STRATEGY = {
    "manual": [],
    "single": [ "startDate", "endDate" ],
    "recurring-interval": [ "startDate", "endDate", "startTime", "endTime", "intervalDay" ],
    "recurring-weekday": [ "startDate", "endDate", "startTime", "endTime", "weekdays" ],
    "recurring-day-of-month": [ "startDate", "endDate", "startTime", "endTime", "daysOfMonth" ],
    "cron": [ "startDate", "endDate", "cron", "durationMinutes" ],
};

const MAINTENANCE_SCHEDULE_FIELDS = [
    "startDate",
    "endDate",
    "startTime",
    "endTime",
    "intervalDay",
    "weekdays",
    "daysOfMonth",
    "cron",
    "durationMinutes",
];

const MAINTENANCE_COMMON_FIELDS = [ "title", "description", "strategy", "active", "timezone", "monitorIds", "statusPageIds" ];

// The last day of the month is the only "from the end" option cron can express;
// the form offers no others either.
const MAINTENANCE_LAST_DAY = "lastDay1";
const MAINTENANCE_MAX_LINKS = 1000;
const MAINTENANCE_MAX_DURATION_MINUTES = 525600;

/**
 * Read a wall-clock date and time.
 * @param {any} value the supplied value
 * @param {string} name API field name, for error messages
 * @returns {string} the value as YYYY-MM-DDTHH:mm
 * @throws {Error} when it is not a real date and time without an offset
 */
function parseMaintenanceDateTime(value, name) {
    const match = typeof value === "string" && /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/.exec(value);
    if (!match) {
        throw new Error(`${name} must be a local date and time like 2026-12-05T02:00, without seconds or an offset`);
    }
    const [ year, month, day, hour, minute ] = match.slice(1).map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, hour, minute));
    if (
        date.getUTCFullYear() !== year
        || date.getUTCMonth() !== month - 1
        || date.getUTCDate() !== day
        || date.getUTCHours() !== hour
        || date.getUTCMinutes() !== minute
    ) {
        throw new Error(`${name} is not a real date and time`);
    }
    return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}`;
}

/**
 * Read a time of day.
 * @param {any} value the supplied value
 * @param {string} name API field name, for error messages
 * @returns {{hours: number, minutes: number}} the time in the form's shape
 * @throws {Error} when it is not HH:mm
 */
function parseMaintenanceTime(value, name) {
    const match = typeof value === "string" && /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
    if (!match) {
        throw new Error(`${name} must be a time of day like 02:00`);
    }
    return { hours: Number(match[1]), minutes: Number(match[2]) };
}

/**
 * Check a timezone name.
 * @param {any} value the supplied value
 * @returns {string} the timezone, or SAME_AS_SERVER
 * @throws {Error} when the runtime does not know it
 */
function parseMaintenanceTimezone(value) {
    if (value === "SAME_AS_SERVER") {
        return value;
    }
    if (typeof value !== "string" || !value) {
        throw new Error("timezone must be an IANA timezone name such as Europe/Berlin, or SAME_AS_SERVER");
    }
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: value });
    } catch (e) {
        throw new Error(`timezone ${value} is not a timezone this server knows`);
    }
    return value;
}

/**
 * Read a list of distinct positive integer ids.
 * @param {any} value the supplied value
 * @param {string} name API field name, for error messages
 * @param {number} max the most ids the list may hold
 * @returns {number[]} the ids
 * @throws {Error} when it is not such a list
 */
function parseIdList(value, name, max = MAINTENANCE_MAX_LINKS) {
    if (!Array.isArray(value)) {
        throw new Error(`${name} must be an array of ids`);
    }
    if (value.length > max) {
        throw new Error(`${name} may hold at most ${max} ids`);
    }
    const ids = value.map((id) => (Number.isInteger(id) && id > 0 ? id : NaN));
    if (ids.some(Number.isNaN)) {
        throw new Error(`${name} must contain positive integer ids`);
    }
    if (new Set(ids).size !== ids.length) {
        throw new Error(`${name} must not repeat an id`);
    }
    return ids;
}

/**
 * Read a stored wall-clock date back into the API's format.
 * @param {any} value a start_date or end_date column
 * @returns {string|null} YYYY-MM-DDTHH:mm, or null
 */
function storedMaintenanceDateTime(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }
    if (value instanceof Date) {
        // A DATETIME column some drivers hand back as a Date built in the
        // process's local time from the stored wall-clock value.
        const pad = (n) => String(n).padStart(2, "0");
        return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
    }
    return String(value).replace(" ", "T").slice(0, 16);
}

/**
 * Turn a maintenance body into the object the edit form would send.
 *
 * For a PATCH, `current` is the stored window in API form and `body` is merged
 * over it; only fields the request itself sends are held to the strategy.
 * @param {object} body request body
 * @param {object|null} current the stored window in API form, for a PATCH
 * @returns {{form: object, monitorIds: (number[]|undefined), statusPageIds: (number[]|undefined)}} the form object and any links to replace
 * @throws {Error} when the body does not describe a usable window
 */
function parseMaintenanceBody(body, current = null) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new Error("A JSON object body is required");
    }

    const known = new Set([ ...MAINTENANCE_COMMON_FIELDS, ...MAINTENANCE_SCHEDULE_FIELDS ]);
    const unknown = Object.keys(body).filter((name) => !known.has(name));
    if (unknown.length > 0) {
        throw new Error(`Unknown field${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}`);
    }
    if (current && Object.keys(body).length === 0) {
        throw new Error("No writable fields were supplied");
    }

    const merged = { ...(current ?? {}), ...body };
    const strategy = merged.strategy;
    if (!MAINTENANCE_STRATEGIES.includes(strategy)) {
        throw new Error(`strategy must be one of ${MAINTENANCE_STRATEGIES.join(", ")}`);
    }
    const applies = new Set(MAINTENANCE_FIELDS_BY_STRATEGY[strategy]);

    const misplaced = MAINTENANCE_SCHEDULE_FIELDS.filter(
        (name) => name in body && body[name] !== null && !applies.has(name)
    );
    if (misplaced.length > 0) {
        throw new Error(`${misplaced.join(", ")} ${misplaced.length > 1 ? "do" : "does"} not apply to a ${strategy} window`);
    }

    if (typeof merged.title !== "string" || !merged.title.trim()) {
        throw new Error("title is required");
    }
    if (merged.title.trim().length > 150) {
        throw new Error("title must be at most 150 characters");
    }
    const description = merged.description ?? "";
    if (typeof description !== "string") {
        throw new Error("description must be a string");
    }
    const active = merged.active ?? true;
    if (typeof active !== "boolean") {
        throw new Error("active must be a boolean");
    }
    const timezone = parseMaintenanceTimezone(merged.timezone ?? "SAME_AS_SERVER");

    const form = {
        title: merged.title.trim(),
        description,
        strategy,
        active,
        timezoneOption: timezone,
        dateRange: [ null, null ],
        timeRange: [ null, null ],
        weekdays: [],
        daysOfMonth: [],
        intervalDay: null,
        cron: null,
        durationMinutes: null,
    };

    const value = (name) => (applies.has(name) ? merged[name] ?? null : null);

    if (applies.has("startDate")) {
        const start = value("startDate") === null ? null : parseMaintenanceDateTime(value("startDate"), "startDate");
        const end = value("endDate") === null ? null : parseMaintenanceDateTime(value("endDate"), "endDate");
        if (strategy === "single" && (!start || !end)) {
            throw new Error("A single window needs both startDate and endDate");
        }
        if (start && end && end <= start) {
            throw new Error("endDate must be after startDate");
        }
        form.dateRange = [ start, end ];
    }

    if (applies.has("startTime")) {
        if (value("startTime") === null || value("endTime") === null) {
            throw new Error(`A ${strategy} window needs startTime and endTime`);
        }
        form.timeRange = [
            parseMaintenanceTime(value("startTime"), "startTime"),
            parseMaintenanceTime(value("endTime"), "endTime"),
        ];
        if (value("startTime") === value("endTime")) {
            throw new Error("endTime must differ from startTime; a window that crosses midnight ends on the next day");
        }
    }

    if (strategy === "recurring-interval") {
        const intervalDay = value("intervalDay");
        if (!Number.isInteger(intervalDay) || intervalDay < 1 || intervalDay > 3650) {
            throw new Error("intervalDay must be a whole number of days between 1 and 3650");
        }
        form.intervalDay = intervalDay;
    }

    if (strategy === "recurring-weekday") {
        const weekdays = value("weekdays");
        if (
            !Array.isArray(weekdays)
            || weekdays.length === 0
            || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
            || new Set(weekdays).size !== weekdays.length
        ) {
            throw new Error("weekdays must list one or more distinct days, 0 for Sunday through 6 for Saturday");
        }
        form.weekdays = [ ...weekdays ].sort((a, b) => a - b);
    }

    if (strategy === "recurring-day-of-month") {
        const days = value("daysOfMonth");
        if (
            !Array.isArray(days)
            || days.length === 0
            || days.some((day) => day !== MAINTENANCE_LAST_DAY && (!Number.isInteger(day) || day < 1 || day > 31))
            || new Set(days).size !== days.length
        ) {
            throw new Error(`daysOfMonth must list one or more distinct days from 1 to 31, or "${MAINTENANCE_LAST_DAY}" for the last day`);
        }
        form.daysOfMonth = [ ...days ];
    }

    if (strategy === "cron") {
        const cron = value("cron");
        if (typeof cron !== "string" || !cron.trim()) {
            throw new Error("A cron window needs a cron expression");
        }
        const durationMinutes = value("durationMinutes");
        if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > MAINTENANCE_MAX_DURATION_MINUTES) {
            throw new Error(`durationMinutes must be a whole number between 1 and ${MAINTENANCE_MAX_DURATION_MINUTES}`);
        }
        form.cron = cron.trim();
        form.durationMinutes = durationMinutes;
    }

    return {
        form,
        monitorIds: body.monitorIds === undefined ? undefined : parseIdList(body.monitorIds, "monitorIds"),
        statusPageIds: body.statusPageIds === undefined ? undefined : parseIdList(body.statusPageIds, "statusPageIds"),
    };
}

/**
 * Read which monitors and status pages each window is linked to.
 * @param {number[]} maintenanceIDs the windows to look up
 * @returns {Promise<Map<number, {monitorIds: number[], statusPageIds: number[]}>>} links by window id
 */
async function readMaintenanceLinks(maintenanceIDs) {
    const links = new Map(maintenanceIDs.map((id) => [ Number(id), { monitorIds: [], statusPageIds: [] } ]));
    if (maintenanceIDs.length === 0) {
        return links;
    }
    const placeholders = maintenanceIDs.map(() => "?").join(", ");
    const monitors = await R.getAll(
        `SELECT maintenance_id, monitor_id FROM monitor_maintenance WHERE maintenance_id IN (${placeholders}) ORDER BY monitor_id`,
        maintenanceIDs
    );
    for (const row of monitors) {
        links.get(Number(row.maintenance_id))?.monitorIds.push(Number(row.monitor_id));
    }
    const pages = await R.getAll(
        `SELECT maintenance_id, status_page_id FROM maintenance_status_page WHERE maintenance_id IN (${placeholders}) ORDER BY status_page_id`,
        maintenanceIDs
    );
    for (const row of pages) {
        links.get(Number(row.maintenance_id))?.statusPageIds.push(Number(row.status_page_id));
    }
    return links;
}

/**
 * The running and next occurrence as ISO 8601 instants.
 *
 * The model reports recurring and cron occurrences as instants already, but a
 * single window's slot is its stored wall-clock dates. Those are resolved in the
 * window's timezone here so every strategy answers in the same form.
 * @param {object} json the model's toJSON output
 * @param {string} strategy the window's strategy
 * @returns {Array<{startDate: string, endDate: string}>} timeslots
 */
function maintenanceTimeslots(json, strategy) {
    const slots = json.timeslotList ?? [];
    if (strategy !== "single") {
        return slots;
    }
    const instant = (value) => (value ? dayjs.tz(storedMaintenanceDateTime(value), json.timezone).toISOString() : null);
    return slots.map((slot) => ({ startDate: instant(slot.startDate), endDate: instant(slot.endDate) }));
}

/**
 * Project a maintenance window.
 *
 * Status and upcoming timeslots come from the scheduled bean when there is one:
 * a recurring window only knows whether it is running from the cron job the
 * server holds, and a bean freshly read from the database would report unknown.
 * @param {object} bean the window as stored
 * @param {{monitorIds: number[], statusPageIds: number[]}} links its links
 * @returns {Promise<object>} API projection
 */
async function maintenanceToAPI(bean, links) {
    const live = lifecycle.liveMaintenance(bean.id);
    const json = await (live ?? bean).toJSON();
    const strategy = bean.strategy;
    const applies = new Set(MAINTENANCE_FIELDS_BY_STRATEGY[strategy] ?? []);
    const time = (value) => (value ? String(value).slice(0, 5) : null);

    return {
        id: Number(bean.id),
        title: bean.title,
        description: bean.description ?? "",
        strategy,
        active: Boolean(bean.active),
        status: json.status,
        timezone: bean.timezone || "SAME_AS_SERVER",
        effectiveTimezone: json.timezone,
        timezoneOffset: json.timezoneOffset,
        startDate: applies.has("startDate") ? storedMaintenanceDateTime(bean.start_date) : null,
        endDate: applies.has("endDate") ? storedMaintenanceDateTime(bean.end_date) : null,
        startTime: applies.has("startTime") ? time(bean.start_time) : null,
        endTime: applies.has("endTime") ? time(bean.end_time) : null,
        intervalDay: applies.has("intervalDay") ? bean.interval_day : null,
        weekdays: applies.has("weekdays") ? json.weekdays : null,
        daysOfMonth: applies.has("daysOfMonth") ? json.daysOfMonth : null,
        cron: applies.has("cron") ? bean.cron : null,
        durationMinutes: strategy === "cron" || strategy.startsWith("recurring-") ? json.durationMinutes : null,
        timeslots: maintenanceTimeslots(json, strategy),
        monitorIds: links.monitorIds,
        statusPageIds: links.statusPageIds,
    };
}

/**
 * Check that linked monitors and status pages exist and may be used.
 *
 * Monitors must belong to the caller, for the same reason as a group parent:
 * otherwise a key could put another account's monitors into maintenance and
 * silence their alerts. Status pages are instance-wide, so existing is enough.
 * @param {number[]|undefined} monitorIds monitors to link, if being replaced
 * @param {number[]|undefined} statusPageIds status pages to link, if being replaced
 * @param {number|null} userID the authenticated principal
 * @returns {Promise<void>}
 * @throws {Error} naming the first id that cannot be used
 */
async function assertMaintenanceLinks(monitorIds, statusPageIds, userID) {
    if (monitorIds?.length) {
        const owned = new Set((await R.getCol(
            `SELECT id FROM monitor WHERE user_id = ? AND id IN (${monitorIds.map(() => "?").join(", ")})`,
            [ userID, ...monitorIds ]
        )).map(Number));
        const missing = monitorIds.filter((id) => !owned.has(id));
        if (missing.length > 0) {
            throw new Error(`monitorIds must name monitors you own; not found: ${missing.join(", ")}`);
        }
    }
    if (statusPageIds?.length) {
        const existing = new Set((await R.getCol(
            `SELECT id FROM status_page WHERE id IN (${statusPageIds.map(() => "?").join(", ")})`,
            statusPageIds
        )).map(Number));
        const missing = statusPageIds.filter((id) => !existing.has(id));
        if (missing.length > 0) {
            throw new Error(`statusPageIds must name existing status pages; not found: ${missing.join(", ")}`);
        }
    }
}

/**
 * RedBean's transaction helper swallows errors. Propagate failures so the
 * scheduler and API clients only see committed maintenance changes.
 * @param {Function} write changes to make with the transaction
 * @returns {Promise<void>}
 */
async function maintenanceTransaction(write) {
    const trx = await R.begin();
    try {
        await write(trx);
        await trx.commit();
    } catch (error) {
        await trx.rollback();
        throw error;
    }
}

/**
 * Store a detached window and replace only the links supplied in the request.
 * @param {object} bean the window
 * @param {object} parsed validated request
 * @param {number[]|undefined} parsed.monitorIds monitors to link, if supplied
 * @param {number[]|undefined} parsed.statusPageIds status pages to link, if supplied
 * @returns {Promise<void>}
 */
async function storeMaintenance(bean, { monitorIds, statusPageIds }) {
    await maintenanceTransaction(async (trx) => {
        await trx.store(bean);
        if (monitorIds !== undefined) {
            await trx.exec("DELETE FROM monitor_maintenance WHERE maintenance_id = ?", [ bean.id ]);
            for (const monitorID of monitorIds) {
                await trx.exec("INSERT INTO monitor_maintenance (monitor_id, maintenance_id) VALUES (?, ?)", [ monitorID, bean.id ]);
            }
        }
        if (statusPageIds !== undefined) {
            await trx.exec("DELETE FROM maintenance_status_page WHERE maintenance_id = ?", [ bean.id ]);
            for (const statusPageID of statusPageIds) {
                await trx.exec("INSERT INTO maintenance_status_page (status_page_id, maintenance_id) VALUES (?, ?)", [ statusPageID, bean.id ]);
            }
        }
    });
}

/**
 * Find a window the caller owns, answering 404 when there is none.
 *
 * Keep edits detached from the running cron job until the database commits.
 * @param {express.Request} req Express request
 * @param {express.Response} res Express response
 * @returns {Promise<object|null>} the window, or null once a 404 has been sent
 */
async function ownedMaintenance(req, res) {
    const stored = await R.findOne("maintenance", " id = ? AND user_id = ? ", [
        req.params.id,
        req.principal?.estateID ?? null,
    ]);
    if (!stored) {
        res.status(404).json({ ok: false, error: { code: "not_found", message: "No such maintenance window" } });
        return null;
    }
    return stored;
}

/**
 * Apply committed changes to the existing scheduled object and notify watchers.
 * @param {object} bean the window
 * @returns {Promise<void>}
 */
async function settleMaintenance(bean) {
    const live = lifecycle.liveMaintenance(bean.id);
    if (live) {
        live.import(bean.export(false));
    }
    await lifecycle.scheduleMaintenance(live ?? bean);
    // Status pages cache the maintenance state they show.
    apicache.clear();
    await lifecycle.notifyMaintenanceChanged(bean.user_id);
}

/**
 * Answer with one window in API form.
 * @param {express.Response} res Express response
 * @param {object} bean the window
 * @param {number} status HTTP status to answer with
 * @returns {Promise<void>}
 */
async function sendMaintenance(res, bean, status = 200) {
    const links = await readMaintenanceLinks([ Number(bean.id) ]);
    res.status(status).json({ ok: true, data: await maintenanceToAPI(bean, links.get(Number(bean.id))) });
}

router.get(
    "/api/v1/maintenances",
    apiAuth,
    route(async (req, res) => {
        const beans = await R.find("maintenance", " user_id = ? ORDER BY title, id ", [ req.principal?.estateID ?? null ]);
        const links = await readMaintenanceLinks(beans.map((bean) => Number(bean.id)));
        const data = [];
        for (const bean of beans) {
            data.push(await maintenanceToAPI(bean, links.get(Number(bean.id))));
        }
        res.json({ ok: true, data });
    })
);

router.get(
    "/api/v1/maintenances/:id",
    apiAuth,
    route(async (req, res) => {
        const bean = await ownedMaintenance(req, res);
        if (bean) {
            await sendMaintenance(res, bean);
        }
    })
);

router.post(
    "/api/v1/maintenances",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const userID = req.principal?.estateID ?? null;
        let parsed;
        let bean;
        try {
            parsed = parseMaintenanceBody(req.body);
            await assertMaintenanceLinks(parsed.monitorIds, parsed.statusPageIds, userID);
            bean = await Maintenance.jsonToBean(R.dispense("maintenance"), parsed.form);
        } catch (e) {
            badRequest(res, e);
            return;
        }

        bean.user_id = userID;
        await storeMaintenance(bean, parsed);
        await settleMaintenance(bean);
        await sendMaintenance(res, bean, 201);
    })
);

router.patch(
    "/api/v1/maintenances/:id",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const bean = await ownedMaintenance(req, res);
        if (!bean) {
            return;
        }

        const userID = req.principal?.estateID ?? null;
        let parsed;
        try {
            const links = await readMaintenanceLinks([ Number(bean.id) ]);
            const current = await maintenanceToAPI(bean, links.get(Number(bean.id)));
            parsed = parseMaintenanceBody(req.body, current);
            await assertMaintenanceLinks(parsed.monitorIds, parsed.statusPageIds, userID);
            await Maintenance.jsonToBean(bean, parsed.form);
        } catch (e) {
            badRequest(res, e);
            return;
        }

        await storeMaintenance(bean, parsed);
        await settleMaintenance(bean);
        await sendMaintenance(res, bean);
    })
);

router.delete(
    "/api/v1/maintenances/:id",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const bean = await ownedMaintenance(req, res);
        if (!bean) {
            return;
        }

        const id = Number(bean.id);
        await maintenanceTransaction(async (trx) => {
            // Explicitly remove links even on databases without cascading deletes.
            await trx.exec("DELETE FROM monitor_maintenance WHERE maintenance_id = ?", [ id ]);
            await trx.exec("DELETE FROM maintenance_status_page WHERE maintenance_id = ?", [ id ]);
            await trx.exec("DELETE FROM maintenance WHERE id = ? AND user_id = ?", [ id, req.principal?.estateID ?? null ]);
        });
        lifecycle.unscheduleMaintenance(id);
        apicache.clear();
        await lifecycle.notifyMaintenanceChanged(bean.user_id);
        res.json({ ok: true, data: { deleted: [ id ] } });
    })
);

/*
 * Pause and resume flip `active`, as the interface's buttons do. Idempotent:
 * asking for the state a window is already in returns it without restarting
 * its schedule. Registered as two literal routes rather than in a loop so the
 * route guard test, which reads this file, can see both.
 */
/**
 * Build the handler that moves a window into one active state.
 * @param {boolean} active the state to move it to
 * @returns {Function} express handler
 */
function setMaintenanceActive(active) {
    return async (req, res) => {
        const bean = await ownedMaintenance(req, res);
        if (!bean) {
            return;
        }
        if (Boolean(bean.active) !== active) {
            bean.active = active;
            await R.store(bean);
            await settleMaintenance(bean);
        }
        await sendMaintenance(res, bean);
    };
}

router.post("/api/v1/maintenances/:id/pause", apiAuth, requireWrite, route(setMaintenanceActive(false)));

router.post("/api/v1/maintenances/:id/resume", apiAuth, requireWrite, route(setMaintenanceActive(true)));

/**
 * Check a proposed parent group.
 *
 * Three things the field table cannot express. The group has to exist and
 * belong to the caller, or an API key would be able to file its monitors under
 * somebody else's group and see them appear on that person's dashboard. And it
 * must not be the monitor itself or one of its descendants, which would make a
 * cycle: getAllChildrenIDs walks down, isParentActive walks up, and a loop hangs
 * whichever runs first. The socket path makes the same check on edit.
 * @param {number|null} parent proposed parent id, null to detach
 * @param {number|null} userID the authenticated principal
 * @param {number|null} monitorID the monitor being moved, if it exists yet
 * @returns {Promise<void>} resolves when the parent is acceptable
 * @throws {Error} when it is not
 */
async function assertParentAllowed(parent, userID, monitorID) {
    if (parent === null || parent === undefined) {
        return;
    }

    const group = await R.findOne("monitor", " id = ? AND user_id = ? ", [ parent, userID ]);
    if (!group || group.type !== "group") {
        throw new Error("parent must be a group you own");
    }

    if (monitorID != null) {
        if (Number(parent) === Number(monitorID)) {
            throw new Error("A monitor cannot be its own parent");
        }
        const descendants = await Monitor.getAllChildrenIDs(monitorID);
        if (descendants.includes(Number(parent))) {
            throw new Error("parent cannot be one of this monitor's own children");
        }
    }
}

/**
 * Send a 400 describing why a body was refused.
 * @param {express.Response} res Express response object
 * @param {Error} e the validation failure
 * @returns {void}
 */
function badRequest(res, e) {
    res.status(400).json({
        ok: false,
        error: { code: "invalid_request", message: e.message },
    });
}

/**
 * Merge a create or patch into a detached RedBean model. No storage or
 * lifecycle calls are made until the caller commits the validated model.
 * @param {object} bean new or loaded monitor
 * @param {object} columns parsed fields
 * @param {boolean} full check all references even on an unchanged draft
 * @returns {Promise<void>}
 */
async function prepareMonitor(bean, columns, full = false) {
    const creating = !bean.id;
    if (!creating) {
        monitorConfig.checkDestination(bean, columns);
    }
    for (const [ column, value ] of Object.entries(columns)) {
        bean[column] = value;
    }
    if (bean.type === "dns" && (creating || full || "type" in columns)) {
        bean.port ??= 53;
        bean.dns_resolve_type ??= "A";
    }
    // A blocked monitor can still be paused or deleted.
    if (full || creating || columns.active !== false || Object.keys(columns).length > 1) {
        assertCloudMonitor(bean);
    }
    await monitorConfig.validateConfig(bean, columns, MONITOR_FIELDS, full);
    if (full || creating || "parent" in columns) {
        await assertParentAllowed(bean.parent, bean.user_id, bean.id || null);
    }
    if (full || creating || "web3_network_id" in columns || "web3_fallback_network_id" in columns || "web3_fallback_network_ids" in columns) {
        await assertWeb3NetworkSelection(bean.web3_network_id, getFallbackIDs(bean), bean.user_id);
    }
    bean.validate();
    checkDraft(bean, full || creating ? null : columns);
}

/**
 * @param {number} userID estate owner
 * @returns {object} draft with the same defaults as a new monitor
 */
function newMonitor(userID) {
    const bean = R.dispense("monitor");
    for (const [ column, value ] of Object.entries(CREATE_DEFAULTS)) {
        bean[column] = value;
    }
    bean.user_id = userID;
    return bean;
}

/**
 * Restarting a paused monitor would implicitly enable it.
 * @param {object} bean stored monitor
 * @param {boolean} wasActive previous state
 * @returns {Promise<void>}
 */
async function refreshMonitor(bean, wasActive) {
    if (bean.active) {
        await lifecycle.restartMonitor(bean.user_id, bean.id);
    } else if (wasActive) {
        await lifecycle.pauseMonitor(bean.user_id, bean.id);
    }
}

/**
 * Strict input for new operations. Reject typos before they can produce
 * misleading successful previews. Existing create and PATCH keep coercion.
 * @param {object} body request configuration
 * @param {boolean} partial whether a saved monitor supplies defaults
 * @param {object} fields permitted fields
 * @returns {object} parsed columns
 * @throws {Error} for unknown fields or invalid values
 */
function draftColumns(body, partial, fields = MONITOR_FIELDS) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new Error("Expected a configuration object");
    }
    for (const [ name, value ] of Object.entries(body)) {
        const field = fields[name];
        if (!Object.hasOwn(fields, name) || !field.writable || (partial && field.createOnly)) {
            throw new Error("Unknown or read-only configuration field");
        }
        if (name !== "web3FallbackNetworkIds" && !validFieldValue(field, value)) {
            throw new Error("Invalid " + name);
        }
    }
    if (partial && fields === MONITOR_FIELDS && !Object.keys(body).length) {
        return {};
    }
    return monitorFromAPI(body, partial);
}

/**
 * @param {boolean} connect make a bounded connection after validation
 * @returns {Function} express handler for new or existing drafts
 */
function inspectMonitor(connect) {
    return async (req, res) => {
        const existing = req.params.id !== undefined;
        const bean = existing ? await ownedMonitor(req, res) : newMonitor(req.principal?.estateID ?? null);
        if (!bean) {
            return;
        }
        try {
            const columns = draftColumns(req.body, existing);
            await prepareMonitor(bean, columns, true);
        } catch (error) {
            badRequest(res, error);
            return;
        }
        if (!connect) {
            res.json({ ok: true, data: { valid: true, monitor: monitorToAPI(bean) } });
            return;
        }
        const result = await testConnection(bean);
        if (!result) {
            res.status(422).json({ ok: false, error: { code: "unsupported_test", message: "No safe probe for this monitor type or endpoint format" } });
            return;
        }
        res.json({ ok: true, data: result });
    };
}

router.post("/api/v1/monitors/validate", apiAuth, requireWrite, route(inspectMonitor(false)));
router.post("/api/v1/monitors/:id/validate", apiAuth, requireWrite, route(inspectMonitor(false)));
router.post("/api/v1/monitors/test", apiAuth, requireWrite, route(inspectMonitor(true)));
router.post("/api/v1/monitors/:id/test", apiAuth, requireWrite, route(inspectMonitor(true)));

router.post(
    "/api/v1/monitors",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        let columns;
        try {
            columns = monitorFromAPI(req.body, false);
        } catch (e) {
            badRequest(res, e);
            return;
        }

        const userID = req.principal?.estateID ?? null;
        if (columns.external_ref) {
            const existing = await R.findOne("monitor", " user_id = ? AND external_ref = ? ", [
                userID,
                columns.external_ref,
            ]);
            if (existing) {
                res.json({ ok: true, data: monitorToAPI(existing), replayed: true });
                return;
            }
        }

        const bean = newMonitor(userID);
        try {
            await prepareMonitor(bean, columns);
        } catch (e) {
            badRequest(res, e);
            return;
        }

        try {
            await R.store(bean);
        } catch (error) {
            /*
             * Two requests carrying one externalRef can race between the read
             * above and the insert. The unique constraint picks one winner;
             * the loser returns that same monitor instead of surfacing a 500
             * or creating a duplicate on a later retry.
             */
            if (columns.external_ref) {
                const existing = await R.findOne("monitor", " user_id = ? AND external_ref = ? ", [
                    userID,
                    columns.external_ref,
                ]);
                if (existing) {
                    res.json({ ok: true, data: monitorToAPI(existing), replayed: true });
                    return;
                }
            }
            throw error;
        }

        /*
         * Re-read rather than projecting the in-memory bean. Column defaults —
         * active, method, maxretries and the rest — are applied by the database
         * on insert, so the bean in hand does not have them and a response built
         * from it would report nulls the row does not contain.
         */
        const saved = await R.findOne("monitor", " id = ? ", [ bean.id ]);

        if (saved.active) {
            await lifecycle.startMonitor(saved.user_id, saved.id);
        }

        // Any dashboard the owner has open learns about it now rather than on
        // their next refresh, the same as when the monitor is created in the UI.
        await lifecycle.notifyMonitorChanged(saved.user_id, saved.id);

        res.status(201).json({ ok: true, data: monitorToAPI(saved) });
    })
);

router.patch(
    "/api/v1/monitors/:id",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const bean = await R.findOne("monitor", " id = ? AND user_id = ? ", [
            req.params.id,
            req.principal?.estateID ?? null,
        ]);

        if (!bean) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "No such monitor" },
            });
            return;
        }

        const wasActive = Boolean(bean.active);
        try {
            await prepareMonitor(bean, monitorFromAPI(req.body, true));
        } catch (e) {
            badRequest(res, e);
            return;
        }

        await R.store(bean);

        await refreshMonitor(bean, wasActive);
        await lifecycle.notifyMonitorChanged(bean.user_id, bean.id);

        const saved = await R.findOne("monitor", " id = ? ", [ bean.id ]);
        res.json({ ok: true, data: monitorToAPI(saved) });
    })
);


/**
 * Load a monitor the principal owns, answering 404 when it does not exist or
 * belongs to somebody else.
 *
 * The two cases deliberately look the same from outside: telling a caller that
 * a monitor exists but is not theirs would let it enumerate the instance.
 * @param {express.Request} req Express request object
 * @param {express.Response} res Express response object
 * @returns {Promise<object|null>} the bean, or null once a 404 has been sent
 */
async function ownedMonitor(req, res) {
    const bean = await R.findOne("monitor", " id = ? AND user_id = ? ", [
        req.params.id ?? req.params.monitorId,
        req.principal?.estateID ?? null,
    ]);

    if (!bean) {
        res.status(404).json({
            ok: false,
            error: { code: "not_found", message: "No such monitor" },
        });
        return null;
    }

    return bean;
}

/*
 * Deleting a monitor.
 *
 * A group monitor has children, and what should happen to them is a decision
 * the caller has to make rather than one this route can guess. The socket path
 * defaults to unlinking them — they survive, without a parent — so that is the
 * default here too; `?children=delete` removes the subtree instead. Deleting a
 * group without saying which you meant should not silently destroy monitors the
 * caller was not thinking about.
 */
router.delete(
    "/api/v1/monitors/:id",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const bean = await ownedMonitor(req, res);
        if (!bean) {
            return;
        }

        const children = req.query.children ?? "unlink";
        if (children !== "unlink" && children !== "delete") {
            badRequest(res, new Error("children must be 'unlink' or 'delete'"));
            return;
        }

        const userID = req.principal?.estateID ?? null;
        const removed = new Set([ bean.id ]);
        let unlinked = [];

        if (bean.type === "group") {
            // Capture the tree before removing any rows. Keep the root first
            // in the response and stop descendants before their parents.
            const groups = [ bean.id ];
            for (const groupID of groups) {
                const kids = await R.getAll(
                    "SELECT id, type FROM monitor WHERE parent = ? AND user_id = ? ORDER BY id",
                    [ groupID, userID ]
                );
                if (children === "unlink") {
                    await R.exec("UPDATE monitor SET parent = NULL WHERE parent = ? AND user_id = ?", [ groupID, userID ]);
                    unlinked = kids;
                    break;
                }
                for (const child of kids) {
                    if (!removed.has(child.id) && child.type === "group") {
                        groups.push(child.id);
                    }
                    removed.add(child.id);
                }
            }
        }

        const deletionOrder = [ ...removed ].reverse();
        for (const id of deletionOrder) {
            await Monitor.deleteMonitor(id, userID);
        }

        // The badge endpoints cache by monitor; a deleted one must stop
        // answering from cache.
        apicache.clear();

        for (const child of unlinked) {
            await lifecycle.notifyMonitorChanged(userID, child.id);
        }
        for (const id of deletionOrder) {
            await lifecycle.notifyMonitorDeleted(userID, id);
        }
        res.json({ ok: true, data: { deleted: [ ...removed ] } });
    })
);

/*
 * Pausing and resuming.
 *
 * Named actions rather than a PATCH of `active`, because they are transitions
 * with side effects — a paused monitor stops checking, a resumed one starts —
 * and because that is what an agent asks for.
 *
 * Both are idempotent. Pausing an already paused monitor answers with its
 * current state and does not stop it a second time, so a retry after a dropped
 * response cannot do anything the first call did not.
 *
 * The single-monitor routes and the batch routes share one implementation: a
 * single pause is a batch of one. There is no second code path to drift.
 *
 * A batch is checked whole before anything happens — every id has to be one
 * of the caller's monitors, and the key has to afford every item — so a
 * refused batch has no side effects. Once it runs it is not atomic: each
 * monitor stops or starts on its own timer and there is nothing to roll back
 * to. Each id is reported separately, and a failure on one does not stop the
 * rest. Groups do not cascade, the same as the single routes: a group's
 * children are only paused when their ids are in the batch.
 */

/*
 * Kept under the default allowance of 60 requests a minute, since every item is
 * charged as a request: a larger batch could never be afforded by a key on the
 * default limit.
 */
const MONITOR_BATCH_MAX = 50;

/**
 * Check every id and charge the key before any lifecycle or storage changes.
 * @param {object} req express request
 * @param {object} res express response
 * @returns {Promise<number[]|undefined>} ordered ids or an already-sent error
 */
async function authorizeBatch(req, res) {
    let ids;
    try {
        ids = parseIdList(req.body?.ids, "ids", MONITOR_BATCH_MAX);
        if (ids.length === 0) {
            throw new Error("ids must name at least one monitor");
        }
    } catch (e) {
        badRequest(res, e);
        return;
    }

    const userID = req.principal?.estateID ?? null;

    // Ownership first: an id that is not the caller's should be a 404,
    // whatever the allowance says, and should cost nothing.
    const placeholders = ids.map(() => "?").join(", ");
    const owned = new Set(
        (
            await R.getAll(`SELECT id FROM monitor WHERE user_id = ? AND id IN (${placeholders})`, [
                userID,
                ...ids,
            ])
        ).map((row) => Number(row.id))
    );
    const unknown = ids.filter((id) => !owned.has(id));
    if (unknown.length > 0) {
        res.status(404).json({
            ok: false,
            error: { code: "not_found", message: `No such monitor: ${unknown.join(", ")}`, ids: unknown },
        });
        return;
    }

    // The gate charged this request one unit; the other items cost one each.
    const charge = await chargeApiThroughput(req, ids.length - 1);
    if (charge === "exceeds_allowance") {
        badRequest(res, new Error("ids holds more monitors than this key may act on in a minute; send fewer"));
        return;
    }
    if (charge === "exhausted") {
        res.status(429)
            .set("Retry-After", "60")
            .json({
                ok: false,
                error: { code: "rate_limited", message: "Too frequently, try again later." },
            });
        return;
    }
    return ids;
}

// Keep identity, credentials, type changes and execution state out of a shared patch.
const BATCH_FIELDS = Object.fromEntries([
    "interval", "retryInterval", "resendInterval", "maxretries", "timeout", "parent", "description",
    "proxyId", "ignoreTls", "upsideDown", "maxredirects", "acceptedStatuscodes", "expiryNotification",
    "domainExpiryNotification", "retryOnlyOnStatusCodeFailure", "cacheBust", "saveResponse", "saveErrorResponse",
    "responseMaxLength",
].map((name) => [ name, MONITOR_FIELDS[name] ]));

router.post("/api/v1/monitors/batch", apiAuth, requireWrite, route(async (req, res) => {
    const ids = await authorizeBatch(req, res);
    if (!ids) {
        return;
    }
    const owner = req.principal?.estateID ?? null;
    const { patch, dryRun = false } = req.body;
    let changes;
    try {
        if (typeof dryRun !== "boolean" || Object.keys(req.body).some((key) => ![ "ids", "patch", "dryRun" ].includes(key))) {
            throw new Error("Expected ids, patch and optional boolean dryRun");
        }
        changes = draftColumns(patch, true, BATCH_FIELDS);
    } catch (error) {
        badRequest(res, error);
        return;
    }

    const drafts = [];
    for (const id of ids) {
        const bean = await R.findOne("monitor", "id = ? AND user_id = ?", [ id, owner ]);
        if (!bean) {
            res.status(404).json({ ok: false, error: { code: "not_found", message: "No such monitor", ids: [ id ] } });
            return;
        }
        const changed = Object.entries(changes).some(([ key, value ]) =>
            typeof value === "boolean" ? Boolean(bean[key]) !== value : bean[key] !== value
        );
        try {
            await prepareMonitor(bean, changes, true);
        } catch (error) {
            badRequest(res, new Error("Monitor " + id + ": " + error.message));
            return;
        }
        drafts.push({ id, bean, changed });
    }

    const results = [];
    let saved = false;
    for (const { id, bean, changed } of drafts) {
        let stored = false;
        try {
            if (changed && !dryRun) {
                await R.store(bean);
                stored = true;
                saved = true;
                await refreshMonitor(bean, Boolean(bean.active));
            }
            results.push({ id, ok: true, changed, monitor: monitorToAPI(bean) });
        } catch {
            const error = stored
                ? { code: "restart_failed", message: "Configuration saved but restart failed" }
                : { code: "save_failed", message: "Configuration could not be saved" };
            results.push({ id, ok: false, changed: stored, error });
        }
    }
    if (saved) {
        await lifecycle.notifyMonitorListChanged(owner);
    }
    const failed = results.filter((result) => !result.ok).length;
    const changed = results.filter((result) => result.ok && result.changed).length;
    res.json({ ok: true, data: { dryRun, results, summary: { changed, unchanged: ids.length - changed - failed, failed } } });
}));

/**
 * Move monitors the caller owns into one active state.
 *
 * Does nothing at all when any id is not one of the caller's monitors, and
 * returns those ids instead; telling them apart from monitors that do not
 * exist would let a caller enumerate the instance.
 * @param {number|null} userID the authenticated principal's estate
 * @param {number[]} ids distinct monitor ids
 * @param {boolean} active true to resume, false to pause
 * @returns {Promise<{missing: number[], results: Array<object>}>} the ids
 * refused, or one result per id in the order given
 */
async function setMonitorsActive(userID, ids, active) {
    const placeholders = ids.map(() => "?").join(", ");
    const rows = await R.getAll(
        `SELECT id, active, type, url, method, auth_method, proxy_id FROM monitor WHERE user_id = ? AND id IN (${placeholders})`,
        [ userID, ...ids ]
    );
    const savedRows = new Map(rows.map((row) => [ Number(row.id), row ]));

    const missing = ids.filter((id) => !savedRows.has(id));
    if (missing.length > 0) {
        return { missing, results: [] };
    }

    const outcomes = [];
    for (const id of ids) {
        if (Boolean(savedRows.get(id).active) === active) {
            outcomes.push({ id, changed: false });
            continue;
        }
        try {
            if (active) {
                assertCloudMonitor(savedRows.get(id));
                await lifecycle.startMonitor(userID, id);
            } else {
                await lifecycle.pauseMonitor(userID, id);
            }
            outcomes.push({ id, changed: true });
        } catch (e) {
            log.error("api", `Could not ${active ? "resume" : "pause"} monitor ${id}`);
            outcomes.push({ id, changed: false, error: e });
        }
    }

    // One monitor changed is a small update; several are one resend of the
    // list rather than a push per monitor.
    const changed = outcomes.filter((outcome) => outcome.changed);
    if (changed.length === 1) {
        await lifecycle.notifyMonitorChanged(userID, changed[0].id);
    } else if (changed.length > 1) {
        await lifecycle.notifyMonitorListChanged(userID);
    }

    const saved = new Map(
        (await R.find("monitor", ` id IN (${placeholders}) `, ids)).map((bean) => [ Number(bean.id), bean ])
    );

    const results = outcomes.map(({ id, changed: didChange, error }) => {
        if (error) {
            return {
                id,
                ok: false,
                changed: false,
                error: { code: "action_failed", message: active ? "Could not resume monitor" : "Could not pause monitor" },
                monitor: saved.has(id) ? monitorToAPI(saved.get(id)) : null,
            };
        }
        return { id, ok: true, changed: didChange, monitor: monitorToAPI(saved.get(id)) };
    });

    return { missing: [], results };
}

/**
 * Build the handler that moves one monitor into an active state.
 * @param {boolean} active true to resume, false to pause
 * @returns {Function} express handler
 */
function setMonitorActiveRoute(active) {
    return async (req, res) => {
        const bean = await ownedMonitor(req, res);
        if (!bean) {
            return;
        }

        const userID = req.principal?.estateID ?? null;
        const { missing, results } = await setMonitorsActive(userID, [ Number(bean.id) ], active);
        if (missing.length > 0) {
            // Deleted between the two reads.
            res.status(404).json({ ok: false, error: { code: "not_found", message: "No such monitor" } });
            return;
        }

        const [ result ] = results;
        if (!result.ok) {
            // As before the batch routes existed: a failed transition is a 500.
            throw new Error(result.error.message);
        }
        res.json({ ok: true, data: result.monitor });
    };
}

/**
 * Build the handler that moves a batch of monitors into an active state.
 * @param {boolean} active true to resume, false to pause
 * @returns {Function} express handler
 */
function setMonitorsActiveRoute(active) {
    return async (req, res) => {
        const ids = await authorizeBatch(req, res);
        if (!ids) {
            return;
        }
        const userID = req.principal?.estateID ?? null;
        const { missing, results } = await setMonitorsActive(userID, ids, active);
        if (missing.length > 0) {
            // Deleted since the ownership check above.
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: `No such monitor: ${missing.join(", ")}`, ids: missing },
            });
            return;
        }

        const failed = results.filter((result) => !result.ok).length;
        const changed = results.filter((result) => result.changed).length;
        res.json({
            ok: true,
            data: {
                results,
                summary: { changed, unchanged: results.length - changed - failed, failed },
            },
        });
    };
}

// Registered as literal routes rather than in a loop so the route guard test,
// which reads this file, can see each one.
router.post("/api/v1/monitors/pause", apiAuth, requireWrite, route(setMonitorsActiveRoute(false)));

router.post("/api/v1/monitors/resume", apiAuth, requireWrite, route(setMonitorsActiveRoute(true)));

router.post("/api/v1/monitors/:id/pause", apiAuth, requireWrite, route(setMonitorActiveRoute(false)));

router.post("/api/v1/monitors/:id/resume", apiAuth, requireWrite, route(setMonitorActiveRoute(true)));

/*
 * Attaching and detaching tags.
 *
 * Only the monitor is checked against the caller. The REST plan asks for both
 * the monitor and the tag to be ownership-checked, but the tag table has no
 * user column — tags are instance-wide here, the same as status pages — so
 * there is no owner to check against. Requiring the tag to exist is the whole
 * of what can be verified, and the plan has been corrected to say so.
 *
 * Keep the single-value upsert for existing clients. The UI can attach a
 * tag multiple times, so avoid guessing which value to replace or remove.
 */
let pendingSQLiteTagWrite = Promise.resolve();

/**
 * Serialize edits even when there is no link yet. Compare values in JS so
 * database collations cannot merge distinct values such as "a" and "A".
 * @param {number} monitorID owned monitor
 * @param {number} tagID instance tag
 * @param {object} edit attach or detach request
 * @param {string|undefined} edit.value exact value, optional when detaching
 * @param {boolean|undefined} edit.append keep existing values when attaching
 * @param {boolean|undefined} edit.detach remove matching links
 * @returns {Promise<number>} HTTP status after the transaction commits
 */
async function changeMonitorTag(monitorID, tagID, { value, append = false, detach = false }) {
    const sqlite = R.knex.client.dialect === "sqlite3";
    const write = () => R.knex.transaction(async (trx) => {
        // Knex starts a deferred transaction on SQLite. Acquire the write
        // lock before taking a read snapshot, including in multi-connection mode.
        if (sqlite) {
            await trx.raw("UPDATE monitor_tag SET value = value WHERE 0");
        }
        // On MySQL and MariaDB the persistent tag row is the lock target.
        const tag = await trx("tag").where({ id: tagID }).forUpdate().first("id");
        if (!tag) {
            return 404;
        }
        const pair = { monitor_id: monitorID, tag_id: tagID };
        const links = await trx("monitor_tag").where(pair).select("id", "value");
        // Older races may have created duplicates of a single logical value.
        const values = new Set(links.map((link) => link.value ?? ""));
        if (detach) {
            if (value === undefined && values.size > 1) {
                return 409;
            }
            const ids = links
                .filter((link) => value === undefined || (link.value ?? "") === value)
                .map((link) => link.id);
            if (!ids.length) {
                return 404;
            }
            await trx("monitor_tag").whereIn("id", ids).del();
            return 200;
        }
        if (values.has(value)) {
            return 200;
        }
        if (append || !links.length) {
            await trx("monitor_tag").insert({ ...pair, value });
            return 201;
        }
        if (values.size > 1) {
            return 409;
        }
        await trx("monitor_tag").where(pair).update({ value });
        return 200;
    });
    if (!sqlite) {
        return write();
    }
    // SQLite has one writer. Queuing before opening transactions keeps
    // blocked connections from occupying every worker needed for the commit.
    pendingSQLiteTagWrite = pendingSQLiteTagWrite.then(write, write);
    return pendingSQLiteTagWrite;
}

router.post(
    "/api/v1/monitors/:monitorId/tags",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const monitor = await ownedMonitor(req, res);
        if (!monitor) {
            return;
        }

        // tagID rather than tagId: whoami answers userID and changes answers
        // monitorID, so this is the convention the rest of the API already uses.
        const tagID = Number(req.body?.tagID);
        if (!Number.isSafeInteger(tagID) || tagID < 1) {
            badRequest(res, new Error("tagID is required and must be a positive integer"));
            return;
        }
        const { append = false } = req.body;
        if (typeof append !== "boolean") {
            badRequest(res, new Error("append must be a boolean"));
            return;
        }

        const value = req.body?.value == null ? "" : String(req.body.value);
        const status = await changeMonitorTag(monitor.id, tagID, { value, append });
        if (status === 404) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "No such tag" },
            });
            return;
        }

        if (status === 409) {
            res.status(409).json({
                ok: false,
                error: { code: "ambiguous_tag", message: "Multiple values exist. Use append to add a value or detach one first." },
            });
            return;
        }

        await lifecycle.notifyMonitorChanged(req.principal?.estateID ?? null, monitor.id);

        res.status(status).json({
            ok: true,
            data: { monitorID: monitor.id, tagID, value },
        });
    })
);

/*
 * Which channels a monitor alerts through.
 *
 * The link is read fresh every time a notification is sent, so attaching one
 * takes effect on the next transition rather than on a restart.
 *
 * A channel is named by id and never described here: what it is and where it
 * points belong to /api/v1/notifications, and repeating them would put a
 * credential's destination in a second place.
 */
router.get(
    "/api/v1/monitors/:monitorId/notifications",
    apiAuth,
    route(async (req, res) => {
        const monitor = await ownedMonitor(req, res);
        if (!monitor) {
            return;
        }

        const rows = await R.getAll(
            `SELECT notification.* FROM notification
             JOIN monitor_notification ON monitor_notification.notification_id = notification.id
             WHERE monitor_notification.monitor_id = ?
             ORDER BY notification.name`,
            [ monitor.id ]
        );
        res.json({ ok: true, data: rows.map(notificationToAPI) });
    })
);

router.post(
    "/api/v1/monitors/:monitorId/notifications",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const monitor = await ownedMonitor(req, res);
        if (!monitor) {
            return;
        }

        const notificationID = Number(req.body?.notificationID);
        if (!Number.isInteger(notificationID)) {
            badRequest(res, new Error("notificationID is required and must be an integer"));
            return;
        }

        /*
         * Scoped to the caller's estate: without it a monitor could be pointed
         * at a channel belonging to someone else, which would send that
         * someone else this monitor's alerts.
         */
        const notification = await R.findOne("notification", " id = ? AND user_id = ? ", [
            notificationID,
            req.principal?.estateID ?? null,
        ]);
        if (!notification) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "No such notification" },
            });
            return;
        }

        const existing = await R.findOne(
            "monitor_notification",
            " monitor_id = ? AND notification_id = ? ",
            [ monitor.id, notificationID ]
        );

        /*
         * Attaching twice is the same monitor alerting the same channel, so a
         * repeat is the state the caller asked for rather than a second link
         * that would send every alert twice.
         */
        if (!existing) {
            await R.exec(
                "INSERT INTO monitor_notification (monitor_id, notification_id) VALUES (?, ?)",
                [ monitor.id, notificationID ]
            );
        }

        await lifecycle.notifyMonitorChanged(req.principal?.estateID ?? null, monitor.id);

        res.status(existing ? 200 : 201).json({
            ok: true,
            data: { monitorID: monitor.id, notificationID },
        });
    })
);

router.delete(
    "/api/v1/monitors/:monitorId/notifications/:notificationId",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const monitor = await ownedMonitor(req, res);
        if (!monitor) {
            return;
        }

        const link = await R.findOne(
            "monitor_notification",
            " monitor_id = ? AND notification_id = ? ",
            [ monitor.id, req.params.notificationId ]
        );

        if (!link) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "That notification is not on that monitor" },
            });
            return;
        }

        await R.trash(link);
        await lifecycle.notifyMonitorChanged(req.principal?.estateID ?? null, monitor.id);

        res.json({
            ok: true,
            data: { monitorID: monitor.id, notificationID: Number(req.params.notificationId) },
        });
    })
);

router.delete(
    "/api/v1/monitors/:monitorId/tags/:tagId",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const monitor = await ownedMonitor(req, res);
        if (!monitor) {
            return;
        }

        const value = req.query.value;
        if (value !== undefined && typeof value !== "string") {
            badRequest(res, new Error("value must be a single string"));
            return;
        }
        const tagID = Number(req.params.tagId);
        const status = await changeMonitorTag(monitor.id, tagID, { value, detach: true });
        if (status === 409) {
            res.status(409).json({
                ok: false,
                error: { code: "ambiguous_tag", message: "Multiple values exist. Specify the value to detach." },
            });
            return;
        }
        if (status === 404) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "That tag is not on that monitor" },
            });
            return;
        }

        await lifecycle.notifyMonitorChanged(req.principal?.estateID ?? null, monitor.id);

        res.json({ ok: true, data: { monitorID: monitor.id, tagID } });
    })
);

/*
 * Deleting a tag removes it from every monitor carrying it, because monitor_tag
 * cascades on the foreign key. That is the existing behaviour of the socket
 * path and of the UI, so the API matches it rather than inventing a safer one
 * the rest of the product does not have.
 */
router.delete(
    "/api/v1/tags/:id",
    apiAuth,
    requireWrite,
    route(async (req, res) => {
        const bean = await R.findOne("tag", " id = ? ", [ req.params.id ]);

        if (!bean) {
            res.status(404).json({
                ok: false,
                error: { code: "not_found", message: "No such tag" },
            });
            return;
        }

        const affected = await monitorsWithTag(bean.id);
        await R.trash(bean);
        await notifyTaggedMonitors(affected);

        res.json({ ok: true, data: { deleted: Number(req.params.id), detachedFrom: affected.length } });
    })
);

/*
 * Machine-readable description of this API.
 *
 * Generated from MONITOR_FIELDS rather than written alongside it, so the
 * document cannot describe a field the code does not have, or miss one it does.
 * Hand-maintained OpenAPI drifts; this cannot.
 *
 * Unauthenticated on purpose: a caller has to be able to discover what
 * credentials are for before it has any. It describes shapes, never data.
 */

/**
 * Map a field type onto its OpenAPI schema.
 * @param {object} field entry from MONITOR_FIELDS
 * @returns {object} schema fragment
 */
function fieldSchema(field) {
    let schema;
    if (field.type === "int") {
        schema = { type: "integer" };
    } else if (field.type === "number") {
        schema = { type: "number" };
    } else if (field.type === "bool") {
        schema = { type: "boolean" };
    } else if (field.type === "jsonArray") {
        schema = { type: "array", items: field.items ?? { type: "string" } };
        if (field.maxItems !== undefined) {
            schema.maxItems = field.maxItems;
            schema.uniqueItems = field.uniqueItems;
        }
    } else {
        schema = { type: "string", nullable: true };
    }
    if (field.nullable) {
        schema.nullable = true;
    }
    if (Array.isArray(field.enum)) {
        schema.enum = [ ...field.enum ];
    }
    if (field.description) {
        schema.description = field.description;
    }
    if (field.secret) {
        schema.description = "Write only. Omit on PATCH to retain the stored value.";
    }
    return schema;
}

/**
 * Split a field table into readable and writable OpenAPI schemas.
 * @param {object} fields a field table
 * @returns {object} read properties, and write properties with their required list
 */
function schemaFor(fields) {
    const read = {};
    const write = {};
    const required = [];

    for (const [ name, field ] of Object.entries(fields)) {
        if (!field.secret) {
            read[name] = fieldSchema(field);
        }
        if (field.writable) {
            write[name] = fieldSchema(field);
            if (field.required) {
                required.push(name);
            }
        }
    }

    return { read, write: { required, properties: write } };
}

/**
 * Document the shared auth, input and handler failures alongside each
 * operation's more specific error descriptions.
 * @param {object} paths OpenAPI path items including generated integrations
 * @returns {void}
 */
function describeErrors(paths) {
    const content = { "application/json": { schema: { $ref: "#/components/schemas/ApiError" } } };
    for (const methods of Object.values(paths)) {
        for (const [ method, operation ] of Object.entries(methods)) {
            const { responses, requestBody, parameters } = operation;
            if (requestBody || parameters?.some((parameter) => parameter.in === "path")) {
                responses[400] ??= { description: "Invalid request" };
            }
            if (requestBody) {
                responses[413] ??= { description: "Request body too large" };
                responses[415] ??= { description: "Unsupported request encoding" };
            }
            if (method !== "get") {
                responses[403] ??= { description: "Write access denied" };
            }
            responses[401] ??= { description: "A valid API key is required" };
            responses[429] ??= { description: "Key allowance exceeded" };
            responses[429].headers = { "Retry-After": { description: "Seconds before retrying", schema: { type: "integer" } } };
            responses[500] ??= { description: "Unexpected error" };
            responses[503] ??= { description: "Authentication temporarily unavailable" };
            for (const [ status, response ] of Object.entries(responses)) {
                if (Number(status) >= 400) {
                    response.content ??= content;
                }
            }
        }
    }
}

/**
 * Build the OpenAPI document from the live field tables.
 * @returns {object} an OpenAPI 3.1 document
 */
function buildOpenAPI() {
    const monitorProperties = {};
    const writableProperties = {};
    const updateProperties = {};
    const required = [];

    for (const [ name, field ] of Object.entries(MONITOR_FIELDS)) {
        if (!field.secret) {
            const schema = fieldSchema(field);
            // A monitor projects fields for all transports. Unused settings
            // are null even when an explicit null is invalid on input.
            delete schema.nullable;
            if (!field.required && field.type !== "bool" && name !== "id" && name !== "web3FallbackNetworkIds") {
                schema.type = [ schema.type, "null" ];
                if (schema.enum && !schema.enum.includes(null)) {
                    schema.enum.push(null);
                }
            }
            monitorProperties[name] = schema;
        }
        if (field.writable) {
            writableProperties[name] = fieldSchema(field);
            if (!field.createOnly) {
                updateProperties[name] = fieldSchema(field);
            }
            if (field.required) {
                required.push(name);
            }
        }
    }

    const authed = [ { basicAuth: [] } ];
    const record = (properties) => ({ type: "object", required: Object.keys(properties), properties });
    const list = (items) => ({ type: "array", items });
    const integer = { type: "integer" };
    const string = { type: "string" };
    const boolean = { type: "boolean" };
    const nullableNumber = { type: [ "number", "null" ] };
    const nullableString = { type: [ "string", "null" ] };
    const envelope = (schema, metadata = {}) => ({
        "application/json": { schema: record({ ok: { type: "boolean", enum: [ true ] }, data: schema, ...metadata }) },
    });
    const deleted = { description: "Deleted", content: envelope(record({ deleted: list(integer) })) };
    const tagRef = { $ref: "#/components/schemas/Tag" };
    const tagLink = { monitorID: integer, tagID: integer };
    const tagAttached = envelope(record({ ...tagLink, value: string }));
    const notificationRef = { $ref: "#/components/schemas/Notification" };
    const notificationLink = envelope(record({ monitorID: integer, notificationID: integer }));
    const state = {
        id: integer,
        name: string,
        status: { type: [ "integer", "null" ] },
        lastCheck: nullableString,
        since: { ...nullableString, description: "First retained heartbeat in the current uninterrupted status." },
    };
    const uptimeSummary = { uptime: nullableNumber, avgPing: nullableNumber };
    const requestBody = (schema) => ({
        required: true,
        content: { "application/json": { schema } },
    });
    const monitorRef = { $ref: "#/components/schemas/Monitor" };
    const batchResultRef = { $ref: "#/components/schemas/MonitorBatchResult" };
    const inspectOperation = (existing, connect) => ({
        summary: (connect ? "Test connectivity for " : "Validate ") + (existing ? "a monitor patch" : "a new monitor"),
        description: connect
            ? "HEAD for HTTP, keyword and JSON query. Web3 verifies eth_chainId. DNS queries the first explicit resolver IP. Other supported network types use a TCP handshake without application data. Inspect method and scope. Five-second limit, no redirects or monitor writes."
            : "Validate configuration and references without saving or checking the target. Omit unchanged fields for an existing monitor.",
        security: authed,
        parameters: existing ? [ idParam ] : [],
        requestBody: requestBody(existing ? { type: "object", properties: updateProperties } : { $ref: "#/components/schemas/MonitorInput" }),
        responses: {
            200: {
                description: connect ? "Inspect connected for the outcome" : "Valid configuration",
                content: envelope({
                    type: "object",
                    properties: connect ? {
                        connected: { type: "boolean" }, method: { type: "string" }, status: { type: "integer" },
                        durationMs: { type: "integer" }, reason: { type: "string" },
                        scope: { type: "string", description: "The component tested, such as first_broker, database or remote_browser." },
                    } : { valid: { type: "boolean" }, monitor: existing ? monitorRef : { $ref: "#/components/schemas/MonitorDraft" } },
                }),
            },
            400: { description: "Invalid configuration" },
            ...(existing ? { 404: { description: "No such monitor" } } : {}),
            ...(connect ? { 422: { description: "No safe probe for this type" } } : {}),
        },
    });
    const notificationInputProperties = {
        name: { type: "string" },
        type: {
            type: "string",
            example: "webhook",
            description: "A provider name returned by GET /api/v1/notification-providers.",
        },
        active: { type: "boolean" },
        isDefault: { type: "boolean" },
        config: {
            type: "object",
            description: "Provider-specific settings. Accepted on write and never returned.",
        },
    };
    // Named once; several routes take the same path parameters.
    const pathParam = (name) => ({ name, in: "path", required: true, schema: { type: "integer" } });
    const idParam = pathParam("id");
    const monitorIdParam = pathParam("monitorId");
    const tagIdParam = pathParam("tagId");

    const maintenanceRef = { $ref: "#/components/schemas/MaintenanceWindow" };
    const localDateTime = (description) => ({
        type: "string",
        nullable: true,
        example: "2026-12-05T02:00",
        description: `${description} Wall-clock time in the window's timezone, YYYY-MM-DDTHH:mm, without an offset.`,
    });
    const timeOfDay = (description) => ({ type: "string", nullable: true, example: "02:00", description: `${description} HH:mm.` });
    const maintenanceInputProperties = {
        title: { type: "string", description: "At most 150 characters." },
        description: { type: "string" },
        strategy: {
            type: "string",
            enum: [ ...MAINTENANCE_STRATEGIES ],
            description:
                "manual: under maintenance whenever active. single: one window from startDate to endDate. "
                + "recurring-interval: every intervalDay days. recurring-weekday: on the listed weekdays. "
                + "recurring-day-of-month: on the listed days of the month. cron: at each cron match, for durationMinutes.",
        },
        active: { type: "boolean", default: true },
        timezone: {
            type: "string",
            default: "SAME_AS_SERVER",
            example: "Europe/Berlin",
            description: "An IANA timezone name, or SAME_AS_SERVER to follow the instance's timezone setting.",
        },
        startDate: localDateTime("Required for single. For recurring and cron windows, the first day the schedule applies."),
        endDate: localDateTime("Required for single. For recurring and cron windows, when the schedule stops."),
        startTime: timeOfDay("Recurring strategies: when each occurrence starts."),
        endTime: timeOfDay("Recurring strategies: when each occurrence ends; earlier than startTime means the next day."),
        intervalDay: { type: "integer", minimum: 1, maximum: 3650, nullable: true, description: "recurring-interval: days between occurrences." },
        weekdays: {
            type: "array",
            nullable: true,
            items: { type: "integer", minimum: 0, maximum: 6 },
            uniqueItems: true,
            description: "recurring-weekday: 0 is Sunday, 6 is Saturday.",
        },
        daysOfMonth: {
            type: "array",
            nullable: true,
            items: { description: `A day from 1 to 31, or "${MAINTENANCE_LAST_DAY}" for the last day of the month.` },
            uniqueItems: true,
            description: "recurring-day-of-month: the days each occurrence falls on.",
        },
        cron: { type: "string", nullable: true, example: "30 3 * * *", description: "cron: a five-field cron expression." },
        durationMinutes: {
            type: "integer",
            minimum: 1,
            maximum: MAINTENANCE_MAX_DURATION_MINUTES,
            nullable: true,
            description: "cron: how long each occurrence lasts.",
        },
        monitorIds: {
            type: "array",
            items: { type: "integer" },
            maxItems: MAINTENANCE_MAX_LINKS,
            uniqueItems: true,
            description: "Monitors this window silences. Each must be yours. Replaces the existing set when sent.",
        },
        statusPageIds: {
            type: "array",
            items: { type: "integer" },
            maxItems: MAINTENANCE_MAX_LINKS,
            uniqueItems: true,
            description: "Status pages that announce this window. Replaces the existing set when sent.",
        },
    };
    const maintenanceProperties = {
        id: { type: "integer" },
        ...maintenanceInputProperties,
        status: {
            type: "string",
            enum: [ "inactive", "scheduled", "under-maintenance", "ended", "unknown" ],
            description: "Where the window stands now. unknown means a recurring window the server has not scheduled.",
        },
        effectiveTimezone: { type: "string", description: "The timezone actually in use, with SAME_AS_SERVER resolved." },
        timezoneOffset: { type: "string", example: "+01:00" },
        timeslots: {
            type: "array",
            description: "The running and next occurrence, as ISO 8601 instants. Empty for manual windows.",
            items: {
                type: "object",
                properties: { startDate: { type: "string", format: "date-time" }, endDate: { type: "string", format: "date-time" } },
            },
        },
    };

    const document = {
        openapi: "3.1.0",
        info: {
            title: "Uptime Gizmo API",
            version: "1.0.0",
            description:
                "Management API. Every route requires an API key sent as HTTP Basic auth, with any username and the key as the password. A key marked read-only is refused on every mutating route.",
        },
        components: {
            securitySchemes: {
                basicAuth: { type: "http", scheme: "basic" },
            },
            schemas: {
                ApiError: {
                    type: "object",
                    required: [ "ok", "error" ],
                    properties: {
                        ok: { type: "boolean", enum: [ false ] },
                        error: {
                            type: "object",
                            required: [ "code", "message" ],
                            properties: { code: string, message: string, ids: list(integer) },
                        },
                        msg: { type: "string", description: "Legacy message for read-only and rate limit errors." },
                    },
                },
                Overview: record({
                    ...state,
                    active: boolean,
                    ping: nullableNumber,
                    uptime24h: nullableNumber,
                    certValid: { type: [ "boolean", "null" ] },
                    certExpiresAt: nullableString,
                }),
                ActiveIncident: record({ ...state, status: { type: "integer", enum: [ 0, 2 ] }, lastCheck: string, since: string }),
                Heartbeat: record({
                    status: integer, time: string, ping: nullableNumber, message: nullableString, important: boolean, duration: nullableNumber,
                }),
                UptimeSeries: record({
                    window: { type: "string", enum: Object.keys(UPTIME_WINDOWS) },
                    bucket: { type: "string", enum: Object.keys(UPTIME_BUCKET_SECONDS) },
                    bucketSeconds: integer,
                    summary: record(uptimeSummary),
                    points: list(record({
                        timestamp: integer, up: integer, down: integer, maintenance: integer,
                        ...uptimeSummary, minPing: nullableNumber, maxPing: nullableNumber,
                    })),
                }),
                NotificationProvider: {
                    type: "object",
                    required: [ "name" ],
                    properties: {
                        name: string,
                        fields: list({
                            type: "object",
                            properties: { key: string, type: string, label: string, required: boolean, options: list(string) },
                        }),
                    },
                },
                Monitor: { type: "object", properties: monitorProperties },
                MonitorDraft: { type: "object", properties: { ...monitorProperties, id: { type: "null" } } },
                MonitorInput: { type: "object", required, properties: writableProperties },
                Tag: { type: "object", properties: schemaFor(TAG_FIELDS).read },
                TagInput: { type: "object", ...schemaFor(TAG_FIELDS).write },
                TagPatch: { type: "object", properties: schemaFor(TAG_FIELDS).write.properties },
                MonitorBatchPatch: { type: "object", properties: schemaFor(BATCH_FIELDS).write.properties },
                MonitorBatchInput: {
                    type: "object",
                    required: [ "ids" ],
                    properties: {
                        ids: {
                            type: "array",
                            items: { type: "integer" },
                            maxItems: MONITOR_BATCH_MAX,
                            uniqueItems: true,
                            description: `Between 1 and ${MONITOR_BATCH_MAX} distinct ids of monitors you own.`,
                        },
                    },
                },
                MonitorBatchResult: {
                    type: "object",
                    properties: {
                        dryRun: { type: "boolean", description: "Present for shared configuration patches." },
                        results: {
                            type: "array",
                            description: "One entry per id, in the order sent.",
                            items: {
                                type: "object",
                                properties: {
                                    id: { type: "integer" },
                                    ok: { type: "boolean", description: "False when this monitor's transition failed." },
                                    changed: {
                                        type: "boolean",
                                        description: "False when it was already in the requested state.",
                                    },
                                    error: {
                                        type: "object",
                                        nullable: true,
                                        description: "Present only when ok is false.",
                                        properties: { code: { type: "string" }, message: { type: "string" } },
                                    },
                                    monitor: { $ref: "#/components/schemas/Monitor" },
                                },
                            },
                        },
                        summary: {
                            type: "object",
                            properties: {
                                changed: { type: "integer" },
                                unchanged: { type: "integer" },
                                failed: { type: "integer" },
                            },
                        },
                    },
                },
                MonitorTagInput: {
                    type: "object",
                    required: [ "tagID" ],
                    properties: {
                        tagID: { type: "integer" },
                        value: { type: "string", nullable: true },
                        append: { type: "boolean", default: false, description: "Add a distinct value without replacing an existing one." },
                    },
                },
                Notification: { type: "object", properties: schemaFor(NOTIFICATION_FIELDS).read },
                NotificationInput: {
                    type: "object",
                    required: [ "name", "type" ],
                    properties: notificationInputProperties,
                },
                NotificationPatch: {
                    type: "object",
                    properties: notificationInputProperties,
                },
                MonitorNotificationInput: {
                    type: "object",
                    required: [ "notificationID" ],
                    properties: { notificationID: { type: "integer" } },
                },
                StatusPage: { type: "object", properties: schemaFor(STATUS_PAGE_FIELDS).read },
                MaintenanceWindow: { type: "object", properties: maintenanceProperties },
                MaintenanceInput: { type: "object", required: [ "title", "strategy" ], properties: maintenanceInputProperties },
                MaintenancePatch: { type: "object", properties: maintenanceInputProperties },
            },
        },
        paths: {
            "/api/v1/monitors": {
                get: {
                    summary: "List monitors",
                    security: authed,
                    description:
                        "Ordered by id so the cursor is stable across renames. The response carries a page object; a caller that ignores nextCursor sees a partial list.",
                    parameters: [
                        { name: "limit", in: "query", schema: { type: "integer", maximum: 500, default: 100 } },
                        { name: "cursor", in: "query", description: "nextCursor from a previous page", schema: { type: "integer" } },
                        { name: "externalRef", in: "query", description: "Exact caller correlation key; returns zero or one monitor", schema: { type: "string" } },
                    ],
                    responses: {
                        200: {
                            description: "Monitors",
                            content: envelope(list(monitorRef), {
                                page: record({ limit: integer, hasMore: boolean, nextCursor: { type: [ "integer", "null" ] } }),
                            }),
                        },
                    },
                },
                post: {
                    summary: "Create a monitor",
                    description: "Requires a key that is not read-only.",
                    security: authed,
                    requestBody: {
                        required: true,
                        content: { "application/json": { schema: { $ref: "#/components/schemas/MonitorInput" } } },
                    },
                    responses: {
                        200: { description: "Existing monitor for externalRef", content: envelope(monitorRef, { replayed: { type: "boolean", enum: [ true ] } }) },
                        201: { description: "Created", content: envelope(monitorRef) },
                        400: { description: "The body was refused" },
                        403: { description: "The key is read-only" },
                    },
                },
            },
            "/api/v1/monitors/{id}/uptime": {
                get: {
                    summary: "Uptime and latency over time",
                    description:
                        "Rolled-up buckets for drawing a chart, oldest first. Each named window fixes its own "
                        + "bucket size, so the resolution is never in question. A bucket nothing was checked in "
                        + "reports uptime null, which is not the same as an outage.",
                    security: authed,
                    parameters: [
                        idParam,
                        {
                            name: "window",
                            in: "query",
                            required: false,
                            schema: { type: "string", enum: Object.keys(UPTIME_WINDOWS), default: "24h" },
                        },
                    ],
                    responses: {
                        200: { description: "Uptime series", content: envelope({ $ref: "#/components/schemas/UptimeSeries" }) },
                        400: { description: "Unknown window" },
                        404: { description: "No such monitor" },
                    },
                },
            },
            "/api/v1/monitors/{id}/heartbeats": {
                get: {
                    summary: "Individual checks, newest first",
                    description:
                        "The checks behind the aggregate, including the message a failed check recorded.",
                    security: authed,
                    parameters: [
                        idParam,
                        {
                            name: "limit",
                            in: "query",
                            required: false,
                            schema: { type: "integer", minimum: 1, maximum: 500, default: 100 },
                        },
                    ],
                    responses: {
                        200: { description: "Heartbeats", content: envelope(list({ $ref: "#/components/schemas/Heartbeat" })) },
                        400: { description: "Unacceptable limit" },
                        404: { description: "No such monitor" },
                    },
                },
            },
            "/api/v1/monitors/validate": { post: inspectOperation(false, false) },
            "/api/v1/monitors/{id}/validate": { post: inspectOperation(true, false) },
            "/api/v1/monitors/test": { post: inspectOperation(false, true) },
            "/api/v1/monitors/{id}/test": { post: inspectOperation(true, true) },
            "/api/v1/monitors/batch": {
                post: {
                    summary: "Apply or preview shared settings on up to 50 monitors",
                    description: "Validate the whole batch before writing. Each id costs one request. Set dryRun to preview. Actual saves and restarts are reported independently and are not rolled back.",
                    security: authed,
                    requestBody: requestBody({
                        type: "object", required: [ "ids", "patch" ],
                        properties: {
                            ids: { type: "array", items: { type: "integer" }, uniqueItems: true, maxItems: MONITOR_BATCH_MAX },
                            patch: { $ref: "#/components/schemas/MonitorBatchPatch" },
                            dryRun: { type: "boolean", default: false },
                        },
                    }),
                    responses: {
                        200: { description: "Results in input order", content: envelope(batchResultRef) },
                        400: { description: "Invalid batch" },
                        404: { description: "Unknown monitor ids" },
                        429: { description: "Key allowance exceeded" },
                    },
                },
            },
            "/api/v1/monitors/pause": {
                post: {
                    summary: "Pause several monitors",
                    description: "Stops checking each monitor named in ids. Checked whole first: if any id is not one of your monitors the answer is 404 listing them and nothing changes, and each id is charged against the key's request allowance as one request, so a batch the allowance cannot cover is a 429 that changes nothing. Then each monitor is handled separately and reported in results; one failing does not stop the rest. Idempotent per monitor. Groups do not cascade: include a group's children to act on them.",
                    security: authed,
                    requestBody: requestBody({ $ref: "#/components/schemas/MonitorBatchInput" }),
                    responses: {
                        200: { description: "One result per monitor", content: envelope(batchResultRef) },
                        400: { description: "ids is missing, empty, too long, repeats an id, or holds a non-integer" },
                        404: { description: "At least one id is not a monitor you own; nothing was changed" },
                        429: { description: "The key's allowance cannot cover every id; nothing was changed" },
                    },
                },
            },
            "/api/v1/monitors/resume": {
                post: {
                    summary: "Resume several monitors",
                    description: "Starts checking each monitor named in ids again. Checked whole first: if any id is not one of your monitors the answer is 404 listing them and nothing changes, and each id is charged against the key's request allowance as one request, so a batch the allowance cannot cover is a 429 that changes nothing. Then each monitor is handled separately and reported in results; one failing does not stop the rest. Idempotent per monitor. Groups do not cascade: include a group's children to act on them.",
                    security: authed,
                    requestBody: requestBody({ $ref: "#/components/schemas/MonitorBatchInput" }),
                    responses: {
                        200: { description: "One result per monitor", content: envelope(batchResultRef) },
                        400: { description: "ids is missing, empty, too long, repeats an id, or holds a non-integer" },
                        404: { description: "At least one id is not a monitor you own; nothing was changed" },
                        429: { description: "The key's allowance cannot cover every id; nothing was changed" },
                    },
                },
            },
            "/api/v1/monitors/{id}/pause": {
                post: {
                    summary: "Pause a monitor",
                    description:
                        "Stops checking. Idempotent: pausing an already paused monitor returns its state without stopping it again. To pause several, use POST /api/v1/monitors/pause.",
                    security: authed,
                    parameters: [ idParam ],
                    responses: { 200: { description: "The monitor, now paused", content: envelope(monitorRef) }, 404: { description: "No such monitor" } },
                },
            },
            "/api/v1/monitors/{id}/resume": {
                post: {
                    summary: "Resume a monitor",
                    description:
                        "Starts checking again. Idempotent: resuming a running monitor returns its state without restarting it. To resume several, use POST /api/v1/monitors/resume.",
                    security: authed,
                    parameters: [ idParam ],
                    responses: { 200: { description: "The monitor, now active", content: envelope(monitorRef) }, 404: { description: "No such monitor" } },
                },
            },
            "/api/v1/monitors/{monitorId}/tags": {
                post: {
                    summary: "Attach a tag to a monitor",
                    parameters: [ monitorIdParam ],
                    description:
                        "An exact match is idempotent. A new value replaces a single existing value unless append is true.",
                    security: authed,
                    requestBody: requestBody({ $ref: "#/components/schemas/MonitorTagInput" }),
                    responses: {
                        200: { description: "Already attached or updated", content: tagAttached },
                        201: { description: "Attached", content: tagAttached },
                        404: { description: "No such monitor or tag" },
                        409: { description: "Multiple values exist and append was omitted or false" },
                    },
                },
            },
            "/api/v1/monitors/{monitorId}/tags/{tagId}": {
                delete: {
                    summary: "Detach a tag from a monitor",
                    parameters: [ monitorIdParam, tagIdParam, { name: "value", in: "query", schema: string, description: "Exact value to detach. Use ?value= for an empty value." } ],
                    description: "Removes the link. The tag itself is untouched.",
                    security: authed,
                    responses: {
                        200: { description: "Detached", content: envelope(record(tagLink)) },
                        404: { description: "That tag or value is not on that monitor" },
                        409: { description: "Multiple values exist and value was omitted" },
                    },
                },
            },
            "/api/v1/monitors/{id}": {
                get: {
                    summary: "Get one monitor",
                    security: authed,
                    parameters: [ { name: "id", in: "path", required: true, schema: { type: "integer" } } ],
                    responses: { 200: { description: "Monitor", content: envelope(monitorRef) }, 404: { description: "No such monitor" } },
                },
                patch: {
                    summary: "Update a monitor",
                    description: "Partial. Requires a key that is not read-only.",
                    security: authed,
                    parameters: [ { name: "id", in: "path", required: true, schema: { type: "integer" } } ],
                    requestBody: {
                        required: true,
                        content: { "application/json": { schema: { type: "object", properties: updateProperties } } },
                    },
                    responses: {
                        200: { description: "Updated", content: envelope(monitorRef) },
                        403: { description: "The key is read-only" },
                        404: { description: "No such monitor" },
                    },
                },
                delete: {
                    summary: "Delete a monitor",
                    description:
                        "For a group, `children` decides what happens to its members: 'unlink' (the default) leaves them without a parent, 'delete' removes the subtree. The response lists every id removed.",
                    security: authed,
                    parameters: [
                        idParam,
                        {
                            name: "children",
                            in: "query",
                            required: false,
                            schema: { type: "string", enum: [ "unlink", "delete" ], default: "unlink" },
                        },
                    ],
                    responses: {
                        200: deleted,
                        403: { description: "The key is read-only" },
                        404: { description: "No such monitor" },
                    },
                },
            },
            "/api/v1/overview": {
                get: {
                    summary: "Current state of every monitor",
                    description:
                        "One row per monitor with its status, when it entered that status, 24-hour uptime, and — for a monitor that has completed a TLS check — whether the peer's certificate validated and when it expires. `certExpiresAt` is the certificate's notAfter; judge expiry from it rather than from a count taken at check time.\n\n`since` returns only the monitors checked after that moment, for a caller keeping a copy in step rather than reading the estate each time. A monitor missing from a `since` response has not been checked in that window — it is **not** absent from the estate, so do not treat it as deleted the way an absence from the full list would be.",
                    security: authed,
                    parameters: [
                        {
                            name: "since",
                            in: "query",
                            required: false,
                            description:
                                "Unix timestamp in whole seconds (UTC). Only monitors whose last check is later than this are returned. Omit for the whole estate.",
                            schema: {
                                type: "integer",
                                format: "int64",
                                minimum: 0,
                                maximum: MAX_UNIX_SECONDS,
                                example: 1788566400,
                            },
                        },
                    ],
                    responses: {
                        200: { description: "Overview", content: envelope(list({ $ref: "#/components/schemas/Overview" })) },
                        400: { description: "since is not a supported Unix timestamp in whole seconds" },
                    },
                },
            },
            "/api/v1/incidents/active": {
                get: {
                    summary: "Active monitors that are down or pending now",
                    security: authed,
                    responses: { 200: { description: "Active incidents", content: envelope(list({ $ref: "#/components/schemas/ActiveIncident" })) } },
                },
            },
            "/api/v1/changes": {
                get: {
                    summary: "Important heartbeat events in a window",
                    description:
                        "Bounded: 24 hours by default, 168 maximum, 500 rows. A request past the cap is answered with the capped window and says so in the window object.",
                    security: authed,
                    parameters: [
                        { name: "hours", in: "query", schema: { type: "number", maximum: 168, default: 24 } },
                        { name: "limit", in: "query", schema: { type: "integer", maximum: 500, default: 500 } },
                    ],
                    responses: {
                        200: {
                            description: "Events",
                            content: envelope(list(record({ monitorID: integer, name: string, status: integer, time: string })), {
                                window: record({ hours: { type: "number" }, capped: boolean, maxHours: integer, limit: integer, truncated: boolean }),
                            }),
                        },
                    },
                },
            },
            "/api/v1/whoami": {
                get: {
                    summary: "Describe the calling credential",
                    description: "Reports the owning user and whether the key is read-only, so a client can discover its authority before attempting a change.",
                    security: authed,
                    responses: { 200: { description: "The calling principal", content: envelope(record({ userID: integer, readOnly: boolean })) } },
                },
            },
            "/api/v1/tags": {
                get: { summary: "List tags", security: authed, responses: { 200: { description: "Tags", content: envelope(list(tagRef)) } } },
                post: {
                    summary: "Create a tag",
                    description: "Requires a key that is not read-only.",
                    security: authed,
                    requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/TagInput" } } } },
                    responses: { 201: { description: "Created", content: envelope(tagRef) }, 400: { description: "The body was refused" }, 403: { description: "The key is read-only" } },
                },
            },
            "/api/v1/tags/{id}": {
                patch: {
                    summary: "Update a tag",
                    description: "Partial. Requires a key that is not read-only.",
                    security: authed,
                    parameters: [ { name: "id", in: "path", required: true, schema: { type: "integer" } } ],
                    requestBody: requestBody({ $ref: "#/components/schemas/TagPatch" }),
                    responses: { 200: { description: "Updated", content: envelope(tagRef) }, 403: { description: "The key is read-only" }, 404: { description: "No such tag" } },
                },
                delete: {
                    summary: "Delete a tag",
                    description:
                        "Removes it from every monitor carrying it, because the link table cascades. The response says how many monitors were affected.",
                    security: authed,
                    parameters: [ idParam ],
                    responses: {
                        200: { description: "Deleted", content: envelope(record({ deleted: integer, detachedFrom: integer })) },
                        403: { description: "The key is read-only" },
                        404: { description: "No such tag" },
                    },
                },
            },
            "/api/v1/monitors/{monitorId}/notifications": {
                get: {
                    summary: "Channels a monitor alerts through",
                    description: "Each channel as /api/v1/notifications reports it; its settings are still not returned.",
                    security: authed,
                    parameters: [ monitorIdParam ],
                    responses: { 200: { description: "Channels", content: envelope(list(notificationRef)) }, 404: { description: "No such monitor" } },
                },
                post: {
                    summary: "Alert a monitor through a channel",
                    description:
                        "Takes `notificationID`. Read fresh when a notification is sent, so it applies from the next transition. Attaching one already attached is the state asked for, not a second link.",
                    security: authed,
                    parameters: [ monitorIdParam ],
                    requestBody: requestBody({ $ref: "#/components/schemas/MonitorNotificationInput" }),
                    responses: {
                        200: { description: "Already attached", content: notificationLink },
                        201: { description: "Attached", content: notificationLink },
                        400: { description: "Invalid body" },
                        403: { description: "The key is read-only" },
                        404: { description: "No such monitor or notification" },
                    },
                },
            },
            "/api/v1/monitors/{monitorId}/notifications/{notificationId}": {
                delete: {
                    summary: "Stop alerting a monitor through a channel",
                    description: "Leaves the channel itself alone; only the link is removed.",
                    security: authed,
                    parameters: [ monitorIdParam, pathParam("notificationId") ],
                    responses: { 200: { description: "Detached", content: notificationLink }, 403: { description: "The key is read-only" }, 404: { description: "Not attached" } },
                },
            },
            "/api/v1/notification-providers": {
                get: {
                    summary: "Notification providers this server can send through",
                    description:
                        "The names `type` accepts when creating a channel, read from the live registry. A provider whose settings have been written down also carries `fields`, enough to draw a form; one without it should be asked for its settings directly rather than guessed at.",
                    security: authed,
                    responses: { 200: { description: "Providers", content: envelope(list({ $ref: "#/components/schemas/NotificationProvider" })) } },
                },
            },
            "/api/v1/notifications/{id}": {
                patch: {
                    summary: "Update a notification channel",
                    description:
                        "Merged over what is stored, so changing a name does not mean resending a credential the caller cannot read back.",
                    security: authed,
                    parameters: [ idParam ],
                    requestBody: requestBody({ $ref: "#/components/schemas/NotificationPatch" }),
                    responses: { 200: { description: "Updated", content: envelope(notificationRef) }, 400: { description: "Invalid body" }, 403: { description: "The key is read-only" }, 404: { description: "No such notification" } },
                },
                delete: {
                    summary: "Delete a notification channel",
                    description: "Removes it from every monitor using it.",
                    security: authed,
                    parameters: [ idParam ],
                    responses: { 200: deleted, 403: { description: "The key is read-only" }, 404: { description: "No such notification" } },
                },
            },
            "/api/v1/notifications": {
                post: {
                    summary: "Create a notification channel",
                    description:
                        "`config` holds the provider's own settings and is accepted but never returned: for most providers that object is the credential. `type` must name a provider from /api/v1/notification-providers.",
                    security: authed,
                    requestBody: requestBody({ $ref: "#/components/schemas/NotificationInput" }),
                    responses: { 201: { description: "Created", content: envelope(notificationRef) }, 400: { description: "Invalid body" }, 403: { description: "The key is read-only" } },
                },
                get: {
                    summary: "List notification channels",
                    description:
                        "Name, provider type and state. The rest of the channel configuration is the credential for most providers — a webhook URL or bot token — and is never returned.",
                    security: authed,
                    responses: { 200: { description: "Notification channels", content: envelope(list(notificationRef)) } },
                },
            },
            "/api/v1/proxies": {
                get: {
                    summary: "List proxies",
                    description: "Includes the username where a proxy authenticates. The password is never returned.",
                    security: authed,
                    responses: { 200: { description: "Proxies" } },
                },
            },
            "/api/v1/docker-hosts": {
                get: {
                    summary: "List Docker hosts",
                    description: "The daemon connection string may embed credentials and is never returned.",
                    security: authed,
                    responses: { 200: { description: "Docker hosts" } },
                },
            },
            "/api/v1/remote-browsers": {
                get: {
                    summary: "List remote browsers",
                    description: "The endpoint URL commonly carries a token and is never returned.",
                    security: authed,
                    responses: { 200: { description: "Remote browsers" } },
                },
            },
            "/api/v1/web3-networks": {
                get: {
                    summary: "List Web3 networks",
                    description:
                        "The id, name, chain id and RPC host of each configured EVM network (Ethereum JSON-RPC), for a monitor to reference as web3NetworkId. The RPC URL commonly carries an API key in the path and is never returned; rpcHost is the hostname only. Solana and other non-EVM chains are not in this list.",
                    security: authed,
                    responses: { 200: { description: "Web3 networks" } },
                },
            },
            "/api/v1/ai-credentials": {
                get: {
                    summary: "List AI credentials",
                    description:
                        "The id, name, provider and model of each credential saved in Settings → AI, for an llm monitor to reference as llmCredentialId. The API key is never returned. monitorUsable is false for a credential whose provider does not answer OpenAI chat completions, which an llm monitor cannot send its request through.",
                    security: authed,
                    responses: {
                        200: {
                            description: "AI credentials",
                            content: envelope(list(record({ id: string, name: string, provider: string, model: string, monitorUsable: boolean }))),
                        },
                    },
                },
            },
            "/api/v1/status-pages": {
                get: {
                    summary: "List status pages",
                    description: "Instance-wide. Read-only.",
                    security: authed,
                    responses: { 200: { description: "Status pages", content: envelope(list({ $ref: "#/components/schemas/StatusPage" })) } },
                },
            },
            "/api/v1/maintenances": {
                get: {
                    summary: "List maintenance windows",
                    description: "Every window the caller owns, ordered by title, with its current status, next timeslots and links.",
                    security: authed,
                    responses: { 200: { description: "Maintenance windows", content: envelope({ type: "array", items: maintenanceRef }) } },
                },
                post: {
                    summary: "Create a maintenance window",
                    description:
                        "Which schedule fields are required depends on strategy; a field the strategy does not use is refused. "
                        + "Dates and times are wall-clock values in the window's timezone, without an offset. An active window "
                        + "starts its schedule immediately, and a manual one puts its monitors under maintenance at once. "
                        + "Requires a key that is not read-only.",
                    security: authed,
                    requestBody: requestBody({ $ref: "#/components/schemas/MaintenanceInput" }),
                    responses: {
                        201: { description: "Created", content: envelope(maintenanceRef) },
                        400: { description: "The body was refused" },
                        403: { description: "The key is read-only" },
                    },
                },
            },
            "/api/v1/maintenances/{id}": {
                get: {
                    summary: "Get one maintenance window",
                    security: authed,
                    parameters: [ idParam ],
                    responses: { 200: { description: "Maintenance window", content: envelope(maintenanceRef) }, 404: { description: "No such maintenance window" } },
                },
                patch: {
                    summary: "Update a maintenance window",
                    description:
                        "Partial: the body is merged over the stored window and the result is checked as a whole. "
                        + "monitorIds and statusPageIds, when sent, replace the existing links. Send null to clear an optional date. "
                        + "Requires a key that is not read-only.",
                    security: authed,
                    parameters: [ idParam ],
                    requestBody: requestBody({ $ref: "#/components/schemas/MaintenancePatch" }),
                    responses: {
                        200: { description: "Updated", content: envelope(maintenanceRef) },
                        400: { description: "The body was refused" },
                        403: { description: "The key is read-only" },
                        404: { description: "No such maintenance window" },
                    },
                },
                delete: {
                    summary: "Delete a maintenance window",
                    description: "Stops its schedule and removes its monitor and status-page links. The monitors themselves are untouched.",
                    security: authed,
                    parameters: [ idParam ],
                    responses: { 200: deleted, 403: { description: "The key is read-only" }, 404: { description: "No such maintenance window" } },
                },
            },
            "/api/v1/maintenances/{id}/pause": {
                post: {
                    summary: "Pause a maintenance window",
                    description:
                        "Sets active to false and stops the schedule, so its monitors are checked normally again. Idempotent.",
                    security: authed,
                    parameters: [ idParam ],
                    responses: { 200: { description: "The window, now inactive", content: envelope(maintenanceRef) }, 404: { description: "No such maintenance window" } },
                },
            },
            "/api/v1/maintenances/{id}/resume": {
                post: {
                    summary: "Resume a maintenance window",
                    description: "Sets active to true and starts the schedule again. Idempotent.",
                    security: authed,
                    parameters: [ idParam ],
                    responses: { 200: { description: "The window, now active", content: envelope(maintenanceRef) }, 404: { description: "No such maintenance window" } },
                },
            },
        },
    };
    integrations.describeResources(integrationConfigs, document.paths, { schemaFor, envelope, requestBody, idParam, authed, deleted });
    describeErrors(document.paths);
    return document;
}

router.get("/api/v1/openapi.json", (req, res) => {
    res.json(buildOpenAPI());
});

/*
 * Terminal handler for the namespace.
 *
 * Without it an unrecognised /api/v1 path falls through to the single-page-app
 * catch-all and answers 200 with a page of HTML. A human notices immediately; a
 * program asking for a mistyped or removed endpoint is handed a successful
 * response containing markup, and the mistake surfaces later as a parse error
 * somewhere unrelated. Anything under this prefix is an API and answers as one.
 */
router.use("/api/v1", (req, res) => {
    res.status(404).json({
        ok: false,
        error: {
            code: "not_found",
            message: `No such endpoint: ${req.method} ${req.baseUrl}${req.path}. See /api/v1/openapi.json.`,
        },
    });
});

module.exports = router;

// Exposed for tests. The field table is the support of the write-side security
// property, so it needs to be assertable without standing up a server.
module.exports.internals = {
    API_MONITOR_TYPES,
    MONITOR_FIELDS,
    TAG_FIELDS,
    STATUS_PAGE_FIELDS,
    NOTIFICATION_FIELDS,
    PROXY_FIELDS,
    DOCKER_HOST_FIELDS,
    REMOTE_BROWSER_FIELDS,
    WEB3_NETWORK_FIELDS,
    monitorToAPI,
    monitorFromAPI,
    projectWith,
    parseWith,
    parseNotificationBody,
    notificationToAPI,
    parseMaintenanceBody,
    MAINTENANCE_STRATEGIES,
    MAINTENANCE_INPUT_FIELDS: [ ...MAINTENANCE_COMMON_FIELDS, ...MAINTENANCE_SCHEDULE_FIELDS ],
    buildOpenAPI,
    readCertificates,
    uptimePointToAPI,
    summarizeUptime,
    parseBoundedInteger,
    UPTIME_WINDOWS,
};
