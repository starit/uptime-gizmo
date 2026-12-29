const { test } = require("node:test");
const assert = require("node:assert/strict");
const dayjs = require("dayjs");
const { R } = require("redbean-node");
const { UP, DOWN, MAINTENANCE, PENDING } = require("../../src/util");
const Monitor = require("../../server/model/monitor");
const { UptimeCalculator } = require("../../server/uptime-calculator");
const { UptimeGizmoServer } = require("../../server/uptime-gizmo-server");
const { Prometheus } = require("../../server/prometheus");
const cloudEvents = require("../../server/cloud-transition-events");
dayjs.extend(require("dayjs/plugin/utc"));

/**
 * Run consecutive raw probe results with only the previous stored state.
 * @param {number[]} statuses Raw results
 * @param {object} settings Monitor overrides
 * @param {object|null} previous Heartbeat at restart
 * @returns {Promise<object[]>} Beats and notification decisions
 */
async function sequence(statuses, settings = {}, previous = null) {
    const monitor = { maxretries: 2, resendInterval: 2, isUpsideDown: () => false, ...settings };
    const beats = [];
    for (const status of statuses) {
        const bean = { status };
        const decision = await Monitor.applyHeartbeatState(monitor, previous, bean);
        beats.push({ ...bean, ...decision });
        previous = bean;
    }
    return beats;
}

test("two retries, one outage, periodic reminders and one recovery", async () => {
    const beats = await sequence([UP, DOWN, DOWN, DOWN, DOWN, DOWN, DOWN, DOWN, UP, UP, DOWN, UP]);
    assert.deepEqual(beats.map((b) => b.status), [UP, PENDING, PENDING, DOWN, DOWN, DOWN, DOWN, DOWN, UP, UP, PENDING, UP]);
    assert.deepEqual(beats.map((b) => b.retries), [0, 1, 2, 3, 4, 5, 6, 7, 0, 0, 1, 0]);
    assert.deepEqual(beats.map((b) => b.downCount), [0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0]);
    assert.deepEqual(beats.flatMap((b, i) => b.important ? [i] : []), [0, 3, 8]);
    assert.deepEqual(beats.flatMap((b, i) => b.transition ? [i] : []), [3, 8]);
    assert.deepEqual(beats.flatMap((b, i) => b.resend ? [i] : []), [5, 7]);
});

test("first failure, disabled reminders and inverted probes", async () => {
    const beats = await sequence([UP, UP, DOWN, DOWN], {
        maxretries: 0, resendInterval: 0, isUpsideDown: () => true,
    });
    assert.deepEqual(beats.map((b) => b.status), [DOWN, DOWN, UP, UP]);
    assert.deepEqual(beats.map((b) => b.transition), [true, false, true, false]);
    assert.ok(beats.every((b) => !b.resend && !b.downCount));
});

test("restart resumes retries and never reopens a confirmed outage after settings change", async () => {
    const [pending] = await sequence([DOWN]);
    assert.equal(pending.status, PENDING);
    assert.equal(pending.transition, false);
    const beats = await sequence([DOWN, DOWN], {}, pending);
    assert.equal(beats[1].transition, true);
    const resumed = await sequence([DOWN, DOWN, UP], { maxretries: 10 }, beats[1]);
    assert.deepEqual(resumed.map((b) => b.status), [DOWN, DOWN, UP]);
    assert.deepEqual(resumed.map((b) => b.resend), [false, true, false]);
    assert.deepEqual(resumed.map((b) => b.transition), [false, false, true]);
});

test("maintenance clears counters without a false recovery or reminder", async () => {
    const beats = await sequence([DOWN, DOWN, MAINTENANCE, MAINTENANCE, UP, MAINTENANCE, DOWN], { maxretries: 0 });
    assert.deepEqual(beats.map((b) => b.transition), [true, false, false, false, false, false, true]);
    assert.deepEqual(beats.map((b) => b.downCount), [0, 1, 0, 0, 0, 0, 0]);
    assert.equal(beats[2].retries, 0);
});

test("native pending checks preserve an open incident until recovery", async (t) => {
    t.mock.method(R, "getRow", async () => ({ status: DOWN }));
    const beats = await sequence([PENDING, DOWN, PENDING, UP], {}, { status: DOWN });
    assert.deepEqual(beats.map((b) => b.transition), [false, false, false, true]);
    assert.equal(beats[1].status, DOWN);
});

test("push reports persist retry and reminder counters and only notify on schedule", async (t) => {
    const io = { to: () => ({ emit: () => {} }) };
    t.mock.method(UptimeGizmoServer, "getInstance", () => ({ io }));
    const router = require("../../server/routers/api-router");
    const route = router.stack.find((layer) => layer.route?.path === "/api/push/:pushToken");
    const handler = route.route.stack[0].handle;
    const monitor = { id: 1, maxretries: 1, resendInterval: 2, isUpsideDown: () => false, getTags: async () => [] };
    const stored = [];
    const notifications = [];
    const events = [];
    t.mock.method(cloudEvents, "enqueueCloudTransition", (event) => events.push([event.monitorId, event.status, stored.length]));
    t.mock.method(R, "findOne", async () => monitor);
    t.mock.method(R, "dispense", () => ({ toJSON: () => ({}) }));
    t.mock.method(R, "store", async (bean) => stored.push(bean));
    t.mock.method(Monitor, "getPreviousHeartbeat", async () => stored.at(-1));
    t.mock.method(Monitor, "isUnderMaintenance", async () => false);
    t.mock.method(Monitor, "sendStats", () => {});
    t.mock.method(Monitor, "sendNotification", async (first, source, bean) => notifications.push(bean.status));
    t.mock.method(Prometheus.prototype, "update", () => {});
    t.mock.method(UptimeCalculator, "getUptimeCalculator", async () => ({ update: async () => dayjs.utc() }));
    for (const status of ["up", "down", "down", "down", "down", "up", "up"]) {
        const response = {
            status: () => response,
            json: (body) => {
                response.body = body;
            },
        };
        await handler({ params: {}, query: { status } }, response);
        assert.deepEqual(response.body, { ok: true });
    }
    assert.deepEqual(stored.map((b) => b.status), [UP, PENDING, DOWN, DOWN, DOWN, UP, UP]);
    assert.deepEqual(notifications, [DOWN, DOWN, UP]);
    assert.deepEqual(events, [[1, DOWN, 3], [1, UP, 6]]);
});

test("a JSON mismatch followed by a timeout remains down until the first good probe", { timeout: 5000 }, async (t) => {
    const monitor = Object.assign(Object.create(Monitor.prototype), {
        id: 1,
        name: "fixture",
        type: "json-query",
        url: "http://example.invalid/",
        interval: 60,
        maxretries: 3,
        resendInterval: 0,
        retry_only_on_status_code_failure: 1,
        jsonPath: "state",
        jsonPathOperator: "==",
        expectedValue: "ready",
        isStop: true, // Run one probe per start, loading the last persisted heartbeat.
        getTags: async () => [],
    });
    const stored = [];
    const notifications = [];
    const io = { to: () => ({ emit: () => {} }) };
    t.mock.method(cloudEvents, "enqueueCloudTransition", () => true);
    t.mock.method(UptimeGizmoServer, "getInstance", () => ({ io, sendMaintenanceListByUserID: async () => {} }));
    t.mock.method(R, "dispense", () => ({ toJSON: () => ({}) }));
    t.mock.method(R, "store", async (bean) => stored.push(bean));
    t.mock.method(Monitor, "getPreviousHeartbeat", async () => stored.at(-1));
    t.mock.method(Monitor, "isUnderMaintenance", async () => false);
    t.mock.method(Monitor, "sendStats", () => {});
    t.mock.method(Monitor, "sendNotification", async (first, source, bean) => notifications.push(bean.status));
    t.mock.method(UptimeCalculator, "getUptimeCalculator", async () => ({
        update: async () => dayjs.utc(),
        get24Hour: () => ({}),
        get30Day: () => ({}),
        get1Year: () => ({}),
    }));
    let complete;
    t.mock.method(Prometheus.prototype, "update", () => complete());
    for (const state of ["ready", "busy", null, "ready", "ready"]) {
        monitor.makeAxiosRequest = async () => {
            if (!state) {
                throw new Error("timeout");
            }
            return { status: 200, data: { state } };
        };
        const done = new Promise((resolve) => {
            complete = resolve;
        });
        await monitor.start(io);
        await done;
    }
    assert.deepEqual(stored.map((b) => b.status), [UP, DOWN, DOWN, UP, UP]);
    assert.match(stored[1].msg, /JSON query does not pass/);
    assert.equal(stored[2].msg, "timeout");
    assert.deepEqual(notifications, [DOWN, UP]);
});
