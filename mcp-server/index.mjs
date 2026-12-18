#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

/*
 * MCP server for Uptime Gizmo.
 *
 * A separate process that reaches the product only through /api/v1. The
 * monitoring server never hosts this protocol: its job is to notice when
 * production breaks, and anything that could crash it or block its event loop
 * has no business sharing it. The consequence is also useful — anything an agent
 * can do here, a script with the same key could do, so there is one set of
 * authorization rules rather than two.
 *
 * See docs/plans/mcp-and-agent-api.md.
 */

const BASE_URL = (process.env.UPTIME_GIZMO_URL ?? "http://localhost:3001").replace(/\/+$/, "");
const API_KEY = process.env.UPTIME_GIZMO_API_KEY ?? "";

if (!API_KEY) {
    process.stderr.write(
        "UPTIME_GIZMO_API_KEY is required.\n" +
            "Create a key in Settings > API Keys. Leave it read-only unless this agent\n" +
            "genuinely needs to create or change monitors.\n"
    );
    process.exit(1);
}

/**
 * Call the Uptime Gizmo API.
 * @param {string} path path beginning with /api/v1
 * @param {object} options method and body
 * @returns {Promise<object>} parsed response body
 * @throws {Error} on a transport failure or a non-2xx response
 */
async function api(path, options = {}) {
    const response = await fetch(BASE_URL + path, {
        method: options.method ?? "GET",
        headers: {
            // Any username; the key is the password. The username is not used
            // for verification but sending a stable placeholder beats relying on
            // an empty one.
            Authorization: "Basic " + Buffer.from(`api:${API_KEY}`).toString("base64"),
            ...(options.body ? { "Content-Type": "application/json" } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
    });

    const text = await response.text();
    let payload;
    try {
        payload = JSON.parse(text);
    } catch (e) {
        throw new Error(`${response.status} from ${path}: ${text.slice(0, 200)}`);
    }

    if (!response.ok) {
        const message = payload?.error?.message ?? payload?.msg ?? `HTTP ${response.status}`;
        // Worth naming explicitly: this is the most likely failure for an agent
        // and the fix is a human decision, not a retry.
        if (response.status === 403) {
            throw new Error(`Refused: ${message} This key cannot make changes.`);
        }
        throw new Error(`${path}: ${message}`);
    }

    return payload;
}

/*
 * Tool definitions.
 *
 * `sideEffects` is part of the description a model reads, because deciding
 * whether to call something requires knowing whether it will page someone.
 */
const READ_TOOLS = [
    {
        name: "whoami",
        description:
            "Describe the credential this server is using: which user owns it and whether it is read-only. Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/whoami"),
    },
    {
        name: "get_overview",
        description:
            "Current state of every monitor: status, when it entered that status, and 24-hour uptime. Start here for \"how is everything\". Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/overview"),
    },
    {
        name: "get_active_incidents",
        description:
            "Only the monitors that are down or degraded right now. Each carries `since`, the time it entered that state — a timestamp, not a duration. Use this for \"is anything broken\". Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/incidents/active"),
    },
    {
        name: "get_recent_changes",
        description:
            "State transitions in a window, newest first. Bounded by the server: 24 hours by default, 168 at most. The response says whether it was capped or truncated. Side effects: none.",
        inputSchema: {
            type: "object",
            properties: {
                hours: { type: "number", description: "Lookback in hours, up to 168" },
            },
        },
        run: (args) => api(`/api/v1/changes?hours=${encodeURIComponent(args?.hours ?? 24)}`),
    },
    {
        name: "list_monitors",
        description:
            "List monitors with their configuration. Paginated: pass the returned page.nextCursor to continue, or the list is partial. Side effects: none.",
        inputSchema: {
            type: "object",
            properties: {
                limit: { type: "integer", description: "Up to 500" },
                cursor: { type: "integer", description: "nextCursor from a previous call" },
            },
        },
        run: (args) => {
            const query = new URLSearchParams();
            if (args?.limit) {
                query.set("limit", String(args.limit));
            }
            if (args?.cursor) {
                query.set("cursor", String(args.cursor));
            }
            const suffix = query.toString() ? `?${query}` : "";
            return api(`/api/v1/monitors${suffix}`);
        },
    },
    {
        name: "get_monitor",
        description: "Read one monitor's configuration by id. Side effects: none.",
        inputSchema: {
            type: "object",
            properties: { id: { type: "integer" } },
            required: [ "id" ],
        },
        run: (args) => api(`/api/v1/monitors/${encodeURIComponent(args.id)}`),
    },
    {
        name: "list_tags",
        description: "List tags. Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/tags"),
    },
    {
        name: "list_maintenances",
        description:
            "List maintenance windows with their status, next timeslots and the monitors they cover. A monitor whose id is in an under-maintenance window's monitorIds is intentionally quiet rather than broken. Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/maintenances"),
    },
    {
        name: "get_maintenance",
        description: "Get one maintenance window by id, with its schedule, status, timeslots and links. Side effects: none.",
        inputSchema: {
            type: "object",
            properties: { id: { type: "integer" } },
            required: [ "id" ],
        },
        run: ({ id }) => api(`/api/v1/maintenances/${encodeURIComponent(id)}`),
    },
    {
        name: "list_notification_channels",
        description:
            "List notification channels by name and whether they are active. Use this to reason about whether an alert has anywhere to go. The channel configuration holds credentials and is never returned. Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/notifications"),
    },
    {
        name: "list_proxies",
        description:
            "List proxies by protocol, host, port and username. Proxy passwords are never returned. Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/proxies"),
    },
    {
        name: "list_docker_hosts",
        description:
            "List Docker hosts by name and connection type. The daemon address may embed credentials and is never returned. Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/docker-hosts"),
    },
    {
        name: "list_remote_browsers",
        description:
            "List remote browsers by name. Their endpoint URLs commonly carry tokens and are never returned. Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/remote-browsers"),
    },
    {
        name: "list_ai_credentials",
        description:
            "List the AI credentials saved on this instance by id, name, provider and model. An llm monitor can name one as llmCredentialId instead of carrying its own endpoint and key, which is the only way a monitor created here reaches an endpoint that needs a key. Skip any whose monitorUsable is false: that provider does not answer OpenAI chat completions, which is the request an llm monitor sends. The keys themselves are never returned. Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/ai-credentials"),
    },
    {
        name: "list_web3_networks",
        description:
            "List the configured EVM chains by id, name and chain id. Every web3 monitor references one as web3NetworkId, so call this before creating one; an empty list means no chain is configured and a human has to add one in settings. These networks speak Ethereum JSON-RPC; Solana and other chains are not offered. The RPC URL carries an API key and is never returned. Side effects: none.",
        inputSchema: { type: "object", properties: {} },
        run: () => api("/api/v1/web3-networks"),
    },
];

const WEB3_VALUE_TYPES = [ "uint256", "int256", "bool", "address", "bytes32" ];
const WEB3_VALUE_OPERATORS = [ "gte", "lte", "gt", "lt", "eq", "ne" ];
const WEB3_BLOCK_TAGS = [ "latest", "safe", "finalized" ];

/*
 * Copy of DNS_RESOLVE_TYPES in server/monitor-types/dns.js. test-mcp-monitor-fields
 * asserts they match. The MCP server cannot import the check engine.
 *
 * Narrower than what Node's resolver accepts: ANY, NAPTR and TLSA resolve and
 * have no branch that reads them. Offering them here would create a monitor
 * that the API then refuses, or — before the enum existed — one that reported
 * up having checked nothing.
 */
const DNS_RESOLVE_TYPES = [ "A", "AAAA", "CAA", "CNAME", "MX", "NS", "PTR", "SOA", "SRV", "TXT" ];

const DNS_PROPERTIES = {
    dnsResolveType: {
        type: "string",
        enum: DNS_RESOLVE_TYPES,
        description:
            "dns: record type. A, AAAA, CAA, CNAME, MX, NS, PTR, SOA, SRV or TXT — the types the check can actually read. ANY and others resolve but are not read, and are refused.",
    },
    dnsResolveServer: {
        type: "string",
        description: "dns: resolver to query, such as 1.1.1.1.",
    },
};

/*
 * Fields the web3 monitor types need, shared by create and update so the two
 * cannot drift.
 *
 * The two thresholds are strings and must stay strings: they are scaled and
 * compared as integers, because a uint256 at 18 decimals is past what a double
 * represents exactly, and a comparison that rounds fails in the direction of
 * reporting that nothing is wrong.
 *
 * The three enums are copies of VALUE_TYPES, VALUE_OPERATORS and BLOCK_TAGS in
 * server/modules/web3-rpc.js. test-mcp-monitor-fields asserts they match.
 */
const WEB3_PROPERTIES = {
    web3NetworkId: {
        type: "integer",
        description: "Which configured EVM chain to read through, from list_web3_networks. Every web3 type needs it. Solana and other non-EVM chains are not a network you can pick.",
    },
    web3FallbackNetworkId: {
        type: [ "integer", "null" ],
        description: "Optional fallback from list_web3_networks. It must be a different active network on the same chain. It is tried only when the primary RPC cannot return a usable result; null removes it.",
    },
    web3FallbackNetworkIds: {
        type: "array",
        items: { type: "integer", minimum: 1 },
        maxItems: 10,
        uniqueItems: true,
        description: "Ordered fallback pool from list_web3_networks. Each network must be active, different from the primary, and on the same chain. Tried in order within one timeout budget for RPC failures only. [] clears the pool. Takes precedence over web3FallbackNetworkId.",
    },
    web3Address: { type: "string", description: "web3-balance: the address to watch." },
    web3TokenContract: {
        type: "string",
        description: "web3-balance: an ERC-20 contract. Omit for the chain's own token.",
    },
    web3TokenDecimals: { type: "integer", description: "web3-balance: decimals of the ERC-20, usually 18." },
    web3MinBalance: {
        type: "string",
        description: "web3-balance: the floor, as a decimal string such as \"0.05\" — not a number. Omit to record the balance without alerting on it.",
    },
    web3MaxBlockAge: {
        type: "integer",
        description: "web3-rpc: seconds. Down when the newest block is older than this. Pick it from the chain's block time.",
    },
    web3CallTo: { type: "string", description: "web3-contract: the contract to call." },
    web3CallData: {
        type: "string",
        description: "web3-contract: 0x calldata, sent verbatim — a four-byte selector plus any ABI-encoded arguments. Nothing encodes it for you, and calldata that reads the wrong function produces a monitor that runs happily and reports the wrong number.",
    },
    web3ValueOffset: {
        type: "integer",
        description: "web3-contract: which 32-byte word of the result to read, from 0. One return value is 0; latestRoundData() puts the price in 1. A word past the end of the result fails the check rather than reading as zero.",
    },
    web3ValueType: {
        type: "string",
        enum: WEB3_VALUE_TYPES,
        description: "web3-contract: how to read the word. Use int256 whenever the value can go negative.",
    },
    web3ValueDecimals: {
        type: "integer",
        description: "web3-contract: scales the threshold and the reported value. Defaults to 0; use 18 for a token amount, 8 for most price feeds.",
    },
    web3ValueOperator: {
        type: "string",
        enum: WEB3_VALUE_OPERATORS,
        description: "web3-contract: the comparison. Only eq and ne apply to bool, address and bytes32. Omit it, and the threshold, to record the value without alerting on it.",
    },
    web3ValueThreshold: {
        type: "string",
        description: "web3-contract: a decimal string, not a number. For address and bytes32 send the hex; for bool send \"true\" or \"false\".",
    },
    web3BlockTag: {
        type: "string",
        enum: WEB3_BLOCK_TAGS,
        description: "web3-contract: which block to read at. Defaults to latest.",
    },
};

/*
 * The llm type: one chat-completion request per check, asserting on the content
 * that comes back rather than the status code.
 *
 * The endpoint is `url`, the request timeout is `timeout`, and the content
 * assertion is `keyword`/`invertKeyword` — all three already above, meaning the
 * same thing they mean for an HTTP keyword monitor.
 *
 * There is no llmApiKey property. The API does not accept a credential, so a
 * monitor an agent creates reaches an endpoint that needs no key, one whose key
 * a human already entered, or one named through llmCredentialId, where the key
 * stays on the server.
 */
const LLM_PROPERTIES = {
    llmCredentialId: {
        type: "string",
        description: "Take the endpoint and key from a credential saved in the AI settings, from list_ai_credentials. With it set, url and llmModel are optional: the endpoint comes from the credential, and so does the model unless llmModel names one. Without it, url must be the full chat-completions endpoint and the endpoint must need no key.",
    },
    llmModel: {
        type: "string",
        description: "Model name sent as `model`. Required for the llm type unless llmCredentialId is set; it cannot be guessed.",
    },
    llmPrompt: {
        type: "string",
        description: "The user message. Keep it one line; every check spends tokens.",
    },
    llmMaxTokens: {
        type: "integer",
        description: "Cap on the completion length. Defaults to 16. Every check spends tokens, so raise it only when an assertion needs more.",
    },
    llmMaxLatency: {
        type: "integer",
        description: "Milliseconds. The check fails when a successful answer takes longer than this. Leave unset to only record latency.",
    },
};

/*
 * Fallback for instances without a discoverable OpenAPI document. Current
 * servers supply the create, patch and batch schemas at startup.
 */
const CREATE_MONITOR_TYPES = [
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
];

/*
 * Copy of MAINTENANCE_STRATEGIES in server/routers/v1-router.js.
 * test-mcp-monitor-fields asserts they match.
 */
const MAINTENANCE_STRATEGIES = [
    "manual",
    "single",
    "recurring-interval",
    "recurring-weekday",
    "recurring-day-of-month",
    "cron",
];

/*
 * Fields of a maintenance window, shared by create and update. Every name is
 * one the REST body accepts; test-mcp-monitor-fields asserts the two sets are
 * the same. Which schedule fields apply depends on strategy, and the API
 * refuses one that does not, so the descriptions say which strategy each is for.
 */
const MAINTENANCE_PROPERTIES = {
    title: { type: "string", description: "At most 150 characters." },
    description: { type: "string" },
    strategy: {
        type: "string",
        enum: MAINTENANCE_STRATEGIES,
        description:
            "manual: silences its monitors whenever active, until paused or deleted. single: once, from startDate to endDate. recurring-interval: every intervalDay days between startTime and endTime. recurring-weekday: on the listed weekdays. recurring-day-of-month: on the listed days of the month. cron: at each cron match, for durationMinutes.",
    },
    active: { type: "boolean", description: "Defaults to true. An active window is scheduled at once." },
    timezone: {
        type: "string",
        description: "IANA timezone such as Europe/Berlin, or SAME_AS_SERVER (the default) to follow the instance setting.",
    },
    startDate: {
        type: [ "string", "null" ],
        description: "single (required), recurring and cron (optional first day): local wall-clock time YYYY-MM-DDTHH:mm in the window's timezone. No seconds, no Z, no offset — those are refused. null clears it.",
    },
    endDate: {
        type: [ "string", "null" ],
        description: "single (required, after startDate), recurring and cron (optional last day): same format as startDate. null clears it.",
    },
    startTime: { type: "string", description: "Recurring strategies: HH:mm each occurrence starts." },
    endTime: { type: "string", description: "Recurring strategies: HH:mm each occurrence ends. Earlier than startTime means the next day." },
    intervalDay: { type: "integer", description: "recurring-interval: days between occurrences, 1 to 3650." },
    weekdays: {
        type: "array",
        items: { type: "integer", minimum: 0, maximum: 6 },
        uniqueItems: true,
        description: "recurring-weekday: 0 is Sunday, 6 is Saturday.",
    },
    daysOfMonth: {
        type: "array",
        items: { type: [ "integer", "string" ] },
        uniqueItems: true,
        description: "recurring-day-of-month: days 1 to 31, or \"lastDay1\" for the last day of the month.",
    },
    cron: { type: "string", description: "cron: a five-field cron expression, such as \"30 3 * * *\"." },
    durationMinutes: { type: "integer", description: "cron: how long each occurrence lasts, in minutes." },
    monitorIds: {
        type: "array",
        items: { type: "integer" },
        uniqueItems: true,
        description: "Monitors the window silences, from list_monitors. Replaces the current set when given; omit to leave it.",
    },
    statusPageIds: {
        type: "array",
        items: { type: "integer" },
        uniqueItems: true,
        description: "Status pages that announce the window. Replaces the current set when given; omit to leave it.",
    },
};

/*
 * Writing tools.
 *
 * Deleting a monitor is deliberately absent: an agent that can delete one can
 * silently stop monitoring production, and the failure is invisible precisely
 * because monitoring is what stopped. Creating and updating are recoverable.
 *
 * Deleting a maintenance window is offered, because it fails in the opposite
 * direction: removing a window can only make monitors louder. The quiet risk
 * with windows is creating or resuming one, which is why those descriptions
 * spell out what goes silent.
 */
const WRITE_TOOLS = [
    {
        name: "create_monitor",
        description:
            `Create a monitor. Requires name and type; type is one of ${CREATE_MONITOR_TYPES.join(", ")}. For a web3 type (EVM JSON-RPC only — not Solana or other non-EVM chains), call list_web3_networks first — web3NetworkId is required and cannot be guessed. For the llm type, either name a saved credential with llmCredentialId (call list_ai_credentials first — it carries the endpoint and key) or give url as the full chat-completions endpoint and llmModel, in which case the endpoint must need no key or already have one set by a human; the API never accepts a key itself. Side effects: begins checking the target, and its first result may trigger notifications.`,
        inputSchema: {
            type: "object",
            properties: {
                name: { type: "string" },
                type: {
                    type: "string",
                    enum: CREATE_MONITOR_TYPES,
                    description: CREATE_MONITOR_TYPES.join(", "),
                },
                url: { type: "string" },
                hostname: { type: "string" },
                port: { type: "integer" },
                interval: { type: "integer", description: "Seconds between checks" },
                keyword: { type: "string" },
                description: { type: "string" },
                active: { type: "boolean" },
                parent: { type: "integer", description: "Id of a group to nest this under." },
                ...DNS_PROPERTIES,
                ...WEB3_PROPERTIES,
                ...LLM_PROPERTIES,
            },
            required: [ "name", "type" ],
        },
        run: (args) => api("/api/v1/monitors", { method: "POST", body: args }),
    },
    {
        name: "update_monitor",
        description:
            "Change an existing monitor. Only the fields supplied are altered. Side effects: the monitor restarts, and a configuration change may alter whether it alerts.",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "integer" },
                name: { type: "string" },
                url: { type: "string" },
                hostname: { type: "string" },
                port: { type: "integer" },
                interval: { type: "integer" },
                keyword: { type: "string" },
                description: { type: "string" },
                active: { type: "boolean" },
                parent: { type: "integer", description: "Id of a group to nest this under." },
                ...DNS_PROPERTIES,
                ...WEB3_PROPERTIES,
                ...LLM_PROPERTIES,
            },
            required: [ "id" ],
        },
        run: (args) => {
            const { id, ...body } = args;
            return api(`/api/v1/monitors/${encodeURIComponent(id)}`, { method: "PATCH", body });
        },
    },
    {
        name: "pause_monitors",
        description:
            "Stop checking one or more monitors (1 to 50 ids). For a deployment or other planned work, prefer create_maintenance: it keeps checking and recording, and ends in one step. Pause suits monitors being retired or moved. If any id is not one of your monitors, nothing changes. Otherwise each monitor is reported in results, with changed false when it was already paused. One failing does not stop the rest. Groups do not cascade: list a group's children to pause them too. Side effects: a paused monitor records nothing and sends no alerts, so an outage while it is paused goes unnoticed until it is resumed.",
        inputSchema: {
            type: "object",
            properties: {
                ids: { type: "array", items: { type: "integer" }, minItems: 1, maxItems: 50, uniqueItems: true },
            },
            required: [ "ids" ],
        },
        run: ({ ids }) => api("/api/v1/monitors/pause", { method: "POST", body: { ids } }),
    },
    {
        name: "resume_monitors",
        description:
            "Start checking one or more paused monitors again (1 to 50 ids). If any id is not one of your monitors, nothing changes. Otherwise each monitor is reported in results, with changed false when it was already running. One failing does not stop the rest. Side effects: each resumed monitor is checked immediately, and one whose service is down starts alerting.",
        inputSchema: {
            type: "object",
            properties: {
                ids: { type: "array", items: { type: "integer" }, minItems: 1, maxItems: 50, uniqueItems: true },
            },
            required: [ "ids" ],
        },
        run: ({ ids }) => api("/api/v1/monitors/resume", { method: "POST", body: { ids } }),
    },
    {
        name: "create_maintenance",
        description:
            "Create a maintenance window. Requires title and strategy. For a deployment, use strategy manual with the affected monitorIds, then pause_maintenance or delete_maintenance when the work is done. Side effects: while the window is active its monitors record maintenance instead of down and send no alerts, so a real outage inside it goes unreported; a manual window does this immediately and indefinitely. Linked status pages show the window publicly.",
        inputSchema: {
            type: "object",
            properties: MAINTENANCE_PROPERTIES,
            required: [ "title", "strategy" ],
        },
        run: (args) => api("/api/v1/maintenances", { method: "POST", body: args }),
    },
    {
        name: "update_maintenance",
        description:
            "Change a maintenance window. Only the fields supplied are altered; the result is checked as a whole. monitorIds and statusPageIds replace the current sets when given. Side effects: the schedule restarts, and adding monitors or widening the window silences more alerts.",
        inputSchema: {
            type: "object",
            properties: { id: { type: "integer" }, ...MAINTENANCE_PROPERTIES },
            required: [ "id" ],
        },
        run: (args) => {
            const { id, ...body } = args;
            return api(`/api/v1/maintenances/${encodeURIComponent(id)}`, { method: "PATCH", body });
        },
    },
    {
        name: "pause_maintenance",
        description:
            "Deactivate a maintenance window so its monitors are checked and alert normally again. The window and its schedule are kept and can be resumed. Idempotent. Side effects: a monitor that is down will start alerting.",
        inputSchema: {
            type: "object",
            properties: { id: { type: "integer" } },
            required: [ "id" ],
        },
        run: ({ id }) => api(`/api/v1/maintenances/${encodeURIComponent(id)}/pause`, { method: "POST" }),
    },
    {
        name: "resume_maintenance",
        description:
            "Reactivate a paused maintenance window. Idempotent. Side effects: its monitors stop alerting whenever the window is in effect — for a manual window, immediately.",
        inputSchema: {
            type: "object",
            properties: { id: { type: "integer" } },
            required: [ "id" ],
        },
        run: ({ id }) => api(`/api/v1/maintenances/${encodeURIComponent(id)}/resume`, { method: "POST" }),
    },
    {
        name: "delete_maintenance",
        description:
            "Delete a maintenance window and its links. Prefer pause_maintenance for a recurring window a person set up: deleting loses its schedule. Side effects: its monitors are checked and alert normally again; monitors themselves are untouched.",
        inputSchema: {
            type: "object",
            properties: { id: { type: "integer" } },
            required: [ "id" ],
        },
        run: ({ id }) => api(`/api/v1/maintenances/${encodeURIComponent(id)}`, { method: "DELETE" }),
    },
];

/**
 * Ask the instance what this key may do.
 *
 * The server decides; this is only used to avoid advertising tools that would be
 * refused. A read-only key that somehow reached a write tool would still be
 * refused by the API, which is where the decision belongs.
 * @returns {Promise<boolean>} true when the key may write
 */
async function keyCanWrite() {
    try {
        const result = await api("/api/v1/whoami");
        return !result?.data?.readOnly;
    } catch (e) {
        process.stderr.write(`Could not reach ${BASE_URL}: ${e.message}\n`);
        return false;
    }
}

const canWrite = await keyCanWrite();
/**
 * Convert nullable OpenAPI properties to JSON Schema for MCP clients.
 * @param {object} properties field definitions from the instance
 * @returns {object} MCP field definitions
 */
function monitorProperties(properties) {
    return Object.fromEntries(Object.entries(properties).map(([ name, { nullable, ...schema } ]) => {
        if (nullable && (!schema.enum || schema.enum.includes(null))) {
            schema.type = [ schema.type, "null" ];
        }
        return [ name, schema ];
    }));
}

/**
 * Use the contract of the connected instance. Older instances keep their
 * original tools and never advertise operations they cannot run.
 * @returns {Promise<void>}
 */
async function configureMonitorTools() {
    const response = await fetch(BASE_URL + "/api/v1/openapi.json", { signal: AbortSignal.timeout(5000) });
    if (!response.ok) {
        return;
    }
    const { paths, components } = await response.json();
    const schemas = components.schemas;
    const create = monitorProperties(schemas.MonitorInput.properties);
    const patch = monitorProperties(paths["/api/v1/monitors/{id}"].patch.requestBody.content["application/json"].schema.properties);
    const id = { type: "integer", minimum: 1 };
    const createTool = WRITE_TOOLS.find((tool) => tool.name === "create_monitor");
    createTool.inputSchema.properties = create;
    createTool.description = createTool.description.replace(CREATE_MONITOR_TYPES.join(", "), create.type.enum.join(", "));
    const updateTool = WRITE_TOOLS.find((tool) => tool.name === "update_monitor");
    updateTool.inputSchema.properties = { id, ...patch };
    updateTool.description = "Apply a partial monitor configuration. Active monitors restart. Omit write-only fields to retain existing values.";

    for (const operation of [ "validate", "test" ]) {
        if (!paths["/api/v1/monitors/" + operation]?.post || !paths["/api/v1/monitors/{id}/" + operation]?.post) {
            continue;
        }
        WRITE_TOOLS.push({
            name: operation === "validate" ? "validate_monitor" : "test_monitor_connection",
            description: (operation === "validate"
                ? "Validate a monitor configuration without contacting the target."
                : "Test reachability using TCP, HEAD, a DNS lookup or Web3 chain ID. Inspect connected, method and scope. A TCP handshake does not verify authentication or run application checks.") +
                " Supply a new configuration with name and type, or an id and optional changes. Nothing is saved.",
            inputSchema: { type: "object", properties: { id, ...create } },
            run: ({ id: monitorId, ...body }) => {
                if (monitorId !== undefined && (!Number.isSafeInteger(monitorId) || monitorId < 1)) {
                    throw new Error("Invalid monitor id");
                }
                const path = monitorId === undefined ? "/api/v1/monitors" : "/api/v1/monitors/" + monitorId;
                return api(path + "/" + operation, { method: "POST", body });
            },
        });
    }
    const batch = paths["/api/v1/monitors/batch"]?.post;
    if (batch && schemas.MonitorBatchPatch) {
        WRITE_TOOLS.push({
            name: "update_monitors",
            description: "Apply a shared patch to 1–50 monitors. Use dryRun true to preview. Active monitors restart on changes. Inspect per-monitor failures.",
            inputSchema: {
                type: "object", required: [ "ids", "patch" ],
                properties: {
                    ...batch.requestBody.content["application/json"].schema.properties,
                    patch: { type: "object", properties: monitorProperties(schemas.MonitorBatchPatch.properties) },
                },
            },
            run: (body) => api("/api/v1/monitors/batch", { method: "POST", body }),
        });
    }
}

if (canWrite) {
    try {
        await configureMonitorTools();
    } catch {
        process.stderr.write("Monitor schema unavailable. Using the built-in monitor fields.\\n");
    }
}
const tools = canWrite ? [ ...READ_TOOLS, ...WRITE_TOOLS ] : READ_TOOLS;

process.stderr.write(
    `uptime-gizmo-mcp: ${tools.length} tools against ${BASE_URL}` +
        (canWrite ? " (key may write)\n" : " (read-only key; write tools not offered)\n")
);

const server = new Server(
    { name: "uptime-gizmo", version: "0.1.0" },
    { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = tools.find((candidate) => candidate.name === request.params.name);

    if (!tool) {
        return {
            isError: true,
            content: [ { type: "text", text: `Unknown tool: ${request.params.name}` } ],
        };
    }

    try {
        const result = await tool.run(request.params.arguments ?? {});
        return { content: [ { type: "text", text: JSON.stringify(result, null, 2) } ] };
    } catch (e) {
        // Reported as a tool error rather than thrown, so the model sees why and
        // can decide, instead of the transport dropping.
        return { isError: true, content: [ { type: "text", text: e.message } ] };
    }
});

await server.connect(new StdioServerTransport());
