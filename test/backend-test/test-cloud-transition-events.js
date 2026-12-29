const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
    CloudTransitionEventSender,
    signTransitionBody,
    transitionEvent,
} = require("../../server/cloud-transition-events");
const { DOWN, UP, PENDING } = require("../../src/util");

describe("Cloud transition events", () => {
    test("creates deterministic down and recovery IDs and ignores pending", () => {
        const input = {
            instanceId: "instance-a",
            monitorId: 42,
            occurredAt: "2026-08-28 12:00:00",
        };
        const down = transitionEvent({ ...input, status: DOWN });
        assert.equal(down.state, "down");
        assert.equal(down.eventId, transitionEvent({ ...input, status: DOWN }).eventId);
        assert.equal(transitionEvent({ ...input, status: UP }).state, "recovery");
        assert.equal(transitionEvent({ ...input, status: PENDING }), null);
    });

    test("signs the timestamp and exact body", () => {
        assert.equal(
            signTransitionBody("secret", "123", "{\"ok\":true}"),
            "12f14ade5e7e737164d9ae20ea4e070056a3045b2c8f42f5f216008eae4684dd"
        );
    });

    test("retries transient responses with one stable idempotent body", async () => {
        const requests = [];
        const sender = new CloudTransitionEventSender({
            endpoint: "https://cloud.example.test/api/internal/gizmo-events/instance-a",
            instanceId: "instance-a",
            secret: "a".repeat(32),
            fetchImplementation: async (_url, options) => {
                requests.push(options);
                return { ok: requests.length === 3, status: requests.length === 3 ? 200 : 503 };
            },
            sleepImplementation: async () => {},
        });
        const event = transitionEvent({
            instanceId: "instance-a",
            monitorId: 42,
            occurredAt: "2026-08-28T12:00:00.000Z",
            status: DOWN,
        });
        await sender.send(event);
        assert.equal(requests.length, 3);
        assert.equal(new Set(requests.map((request) => request.body)).size, 1);
        assert.ok(requests.every((request) => request.headers["X-Gizmo-Signature"].startsWith("v1=")));
    });

    test("does not retry a permanent Cloud rejection", async () => {
        let requests = 0;
        const sender = new CloudTransitionEventSender({
            endpoint: "https://cloud.example.test/api/internal/gizmo-events",
            instanceId: "instance-a",
            secret: "a".repeat(32),
            fetchImplementation: async () => {
                requests += 1;
                return { ok: false, status: 400 };
            },
            sleepImplementation: async () => {},
        });
        const event = transitionEvent({
            instanceId: "instance-a",
            monitorId: 42,
            occurredAt: "2026-08-28T12:00:00.000Z",
            status: DOWN,
        });
        await assert.rejects(() => sender.send(event), /Cloud rejected transition event/);
        assert.equal(requests, 1);
    });

    test("retains exhausted 503 responses across restart and replays in order with the current key", async (t) => {
        const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cloud-delivery-"));
        t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
        const options = {
            dataDir,
            endpoint: "https://cloud.example.test/api/internal/gizmo-events",
            instanceId: "instance-a",
            secret: "a".repeat(32),
            sleepImplementation: async () => {},
        };
        let attempts = 0;
        const offline = new CloudTransitionEventSender({
            ...options,
            fetchImplementation: async () => {
                attempts++;
                return { ok: false, status: 503 };
            },
        });
        offline.enqueue({ monitorId: 42, status: DOWN, occurredAt: "2026-08-28 12:00:00.123" });
        offline.enqueue({ monitorId: 42, status: UP, occurredAt: "2026-08-28 12:00:01.123" });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(attempts, 4);
        assert.equal(fs.readdirSync(offline.directory).length, 2);
        const received = [];
        const secret = "b".repeat(32);
        const restarted = new CloudTransitionEventSender({
            ...options,
            secret,
            fetchImplementation: async (_url, request) => {
                const timestamp = request.headers["X-Gizmo-Timestamp"];
                assert.equal(request.headers["X-Gizmo-Signature"], "v1=" + signTransitionBody(secret, timestamp, request.body));
                received.push(JSON.parse(request.body).state);
                return { ok: true };
            },
        });
        restarted.drain();
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(received, [ "down", "recovery" ]);
        assert.deepEqual(fs.readdirSync(restarted.directory), []);
    });

    test("isolates persisted events by instance and parks stale mappings without blocking the queue", async (t) => {
        const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "cloud-mapping-"));
        t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
        const options = {
            dataDir,
            endpoint: "https://cloud.example.test/api/internal/gizmo-events",
            instanceId: "instance-a",
            secret: "a".repeat(32),
            fetchImplementation: async (_url, { body }) =>
                JSON.parse(body).state === "down" ? { ok: false, status: 404 } : { ok: true },
        };
        const sender = new CloudTransitionEventSender(options);
        sender.enqueue({ monitorId: 1, status: DOWN, occurredAt: "2020-01-01 12:00:00" });
        const other = new CloudTransitionEventSender({ ...options, instanceId: "instance-b" });
        assert.equal(other.pending.size, 0);
        sender.enqueue({ monitorId: 1, status: UP, occurredAt: "2020-01-01 12:01:00" });
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(sender.pending.size, 0);
        const parked = fs.readdirSync(sender.directory);
        assert.equal(parked.length, 1);
        assert.match(parked[0], /\.rejected$/);
    });
});
