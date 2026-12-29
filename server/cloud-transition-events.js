const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { log, DOWN, UP } = require("../src/util");

const MAX_ATTEMPTS = 4;

/**
 * @param {string|Date} value Engine check time
 * @returns {string} UTC event time with millisecond precision
 * @throws {TypeError} For an invalid timestamp
 */
function normalizeOccurredAt(value) {
    const stringValue = String(value);
    const parsed = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(stringValue) ? stringValue : `${stringValue.replace(" ", "T")}Z`);
    if (Number.isNaN(parsed.getTime())) {
        throw new TypeError("Transition occurrence time is invalid");
    }
    return parsed.toISOString();
}

/**
 * @param {number} status Heartbeat status
 * @returns {string|null} Cloud transition or null for an inconclusive result
 */
function transitionState(status) {
    if (status === DOWN) {
        return "down";
    }
    if (status === UP) {
        return "recovery";
    }
    return null;
}

/**
 * @param {object} input Persisted transition and instance ID
 * @returns {object|null} Stable v1 event
 */
function transitionEvent(input) {
    const state = transitionState(input.status);
    if (!state) {
        return null;
    }
    const occurredAt = normalizeOccurredAt(input.occurredAt);
    const identity = `${input.instanceId}:${input.monitorId}:${state}:${occurredAt}`;
    return {
        eventId: crypto.createHash("sha256").update(identity).digest("hex"),
        monitorId: input.monitorId,
        occurredAt,
        state,
    };
}

/**
 * @param {string} secret Instance signing key
 * @param {string} timestamp Request time in seconds
 * @param {string} body Exact serialized event
 * @returns {string} Hex signature
 */
function signTransitionBody(secret, timestamp, body) {
    return crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

class CloudTransitionEventSender {
    /**
     * @param {object} options Instance, signing, transport and optional queue directory settings
     */
    constructor(options) {
        this.endpoint = options.endpoint;
        this.instanceId = options.instanceId;
        this.secret = options.secret;
        this.pending = new Map();
        this.inFlight = 0;
        if (options.dataDir) {
            this.openQueue(options.dataDir);
        }
        this.fetch = options.fetchImplementation || fetch;
        this.sleep = options.sleepImplementation || ((milliseconds) => new Promise((resolve) => {
            const timeout = setTimeout(resolve, milliseconds);
            timeout.unref?.();
        }));
    }

    /**
     * @param {object} input Heartbeat transition
     * @returns {boolean} Whether it was queued
     */
    enqueue(input) {
        const event = transitionEvent({ ...input, instanceId: this.instanceId });
        if (!event) {
            return false;
        }
        if (this.directory) {
            const file = this.fileFor(event);
            try {
                // Complete the local write before returning to the heartbeat.
                // Only the event is stored. Sign with the current key on retry.
                fs.writeFileSync(file + ".tmp", JSON.stringify(event), { mode: 0o600, flush: true });
                fs.renameSync(file + ".tmp", file);
            } catch {
                log.error("cloud-events", "Cannot persist transition. Retrying from memory.");
            }
        }
        this.queue(event);
        this.drain();
        return true;
    }

    /**
     * Recover this instance's pending events before new checks start.
     * @param {string} dataDir Engine data directory
     * @returns {void}
     */
    openQueue(dataDir) {
        const key = crypto.createHash("sha256").update(this.instanceId).digest("hex");
        this.directory = path.join(dataDir, "cloud-events", key);
        fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 });
        const events = [];
        for (const file of fs.readdirSync(this.directory)) {
            if (!/^[a-f0-9]{64}\.json$/.test(file)) {
                continue;
            }
            try {
                const row = JSON.parse(fs.readFileSync(path.join(this.directory, file), "utf8"));
                const event = transitionEvent({
                    instanceId: this.instanceId,
                    monitorId: row.monitorId,
                    occurredAt: row.occurredAt,
                    status: row.state === "down" ? DOWN : UP,
                });
                if (event.eventId + ".json" !== file) {
                    throw new Error("Invalid transition ID");
                }
                events.push(event);
            } catch {
                log.error("cloud-events", "Unreadable queued transition. Check the engine data directory.");
            }
        }
        for (const event of events.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
            this.queue(event);
        }
    }

    /**
     * @param {object} event Transition
     * @returns {string} Local queue entry
     */
    fileFor(event) {
        return path.join(this.directory, event.eventId + ".json");
    }

    /**
     * @param {object} event Transition
     * @returns {void}
     */
    queue(event) {
        const queue = this.pending.get(event.monitorId) || { busy: false, events: new Map() };
        queue.events.set(event.eventId, event);
        this.pending.set(event.monitorId, queue);
    }

    /**
     * One outstanding send per monitor preserves outage/recovery order.
     * @returns {void}
     */
    drain() {
        for (const [ id, queue ] of this.pending) {
            if (this.inFlight >= 4) {
                break;
            }
            if (queue.busy) {
                continue;
            }
            queue.busy = true;
            this.inFlight++;
            const event = queue.events.values().next().value;
            void this.deliver(event).then((done) => {
                this.inFlight--;
                if (done) {
                    queue.events.delete(event.eventId);
                    queue.busy = false;
                    if (!queue.events.size) {
                        this.pending.delete(id);
                    }
                } else {
                    setTimeout(() => {
                        queue.busy = false;
                        this.drain();
                    }, 30000).unref();
                }
                this.drain();
            });
        }
    }

    /**
     * @param {object} event Transition
     * @returns {Promise<boolean>} Whether this entry can leave the queue
     */
    async deliver(event) {
        try {
            await this.send(event);
            if (this.directory) {
                fs.rmSync(this.fileFor(event), { force: true });
            }
            return true;
        } catch (error) {
            // A target can report its first failure before Cloud commits the
            // mapping. Give that race time to settle before parking a 404.
            if (error.status === 400 || (error.status === 404 && Date.now() - Date.parse(event.occurredAt) > 600000)) {
                if (this.directory) {
                    try {
                        const file = this.fileFor(event);
                        fs.renameSync(file, file + ".rejected");
                    } catch {
                        log.error("cloud-events", "Could not park rejected transition.");
                    }
                }
                log.error("cloud-events", "Transition rejected. Verify the monitor mapping.");
                return true;
            }
            log.error("cloud-events", "Transition delivery failed. Retrying in 30 seconds.");
            return false;
        }
    }

    /**
     * @param {object} event Queued event to sign and send
     * @returns {Promise<void>} Resolves on Cloud acknowledgement
     * @throws {Error} If rejected or the retry burst was exhausted
     */
    async send(event) {
        const body = JSON.stringify(event);
        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
            const timestamp = String(Math.floor(Date.now() / 1000));
            try {
                const response = await this.fetch(this.endpoint, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "User-Agent": "uptime-gizmo-cloud-events/1",
                        "X-Gizmo-Instance-ID": this.instanceId,
                        "X-Gizmo-Signature": `v1=${signTransitionBody(this.secret, timestamp, body)}`,
                        "X-Gizmo-Timestamp": timestamp,
                    },
                    body,
                    signal: AbortSignal.timeout(5000),
                });
                if (response.ok) {
                    return;
                }
                if (![ 408, 409, 425, 429 ].includes(response.status) && response.status < 500) {
                    const error = new Error(`Cloud rejected transition event (${response.status})`);
                    error.retryable = false;
                    error.status = response.status;
                    throw error;
                }
            } catch (error) {
                if (error.retryable === false || attempt + 1 >= MAX_ATTEMPTS) {
                    throw error;
                }
            }
            if (attempt + 1 < MAX_ATTEMPTS) {
                await this.sleep(1000 * (2 ** attempt));
            }
        }
        throw new Error("Cloud transition retries exhausted");
    }
}

let configuredSender;

/**
 * @param {string} dataDir Engine data directory
 * @returns {void}
 */
function startCloudTransitionDelivery(dataDir) {
    try {
        const sender = senderFromEnvironment();
        if (sender) {
            sender.openQueue(dataDir);
            sender.drain();
        }
    } catch {
        log.error("cloud-events", "Could not initialize transition delivery. Check configuration and data directory permissions.");
    }
}

/**
 * @returns {CloudTransitionEventSender|null} The configured sender, if enabled
 * @throws {TypeError} For incomplete or invalid Cloud settings
 */
function senderFromEnvironment() {
    if (configuredSender !== undefined) {
        return configuredSender;
    }
    const endpoint = process.env.UPTIME_GIZMO_CLOUD_EVENT_URL;
    const instanceId = process.env.UPTIME_GIZMO_CLOUD_INSTANCE_ID;
    const secret = process.env.UPTIME_GIZMO_CLOUD_EVENT_SECRET;
    if (!endpoint && !instanceId && !secret) {
        configuredSender = null;
        return configuredSender;
    }
    if (!endpoint || !instanceId || !secret || secret.length < 32) {
        throw new TypeError("Cloud transition event configuration is incomplete");
    }
    const url = new URL(endpoint);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && [ "127.0.0.1", "localhost", "::1" ].includes(url.hostname))) {
        throw new TypeError("Cloud transition event URL must use HTTPS");
    }
    configuredSender = new CloudTransitionEventSender({ endpoint: url.toString(), instanceId, secret });
    return configuredSender;
}

/**
 * @param {object} input Persisted heartbeat transition
 * @returns {boolean} Whether a configured sender accepted the event
 */
function enqueueCloudTransition(input) {
    try {
        return senderFromEnvironment()?.enqueue(input) || false;
    } catch (error) {
        log.error("cloud-events", `Transition event configuration is invalid: ${error.message}`);
        return false;
    }
}

module.exports = {
    CloudTransitionEventSender,
    enqueueCloudTransition,
    startCloudTransitionDelivery,
    normalizeOccurredAt,
    signTransitionBody,
    transitionEvent,
};
