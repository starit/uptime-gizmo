const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const express = require("express");
const dayjs = require("dayjs");
const { R } = require("redbean-node");
const passwordHash = require("../../server/password-hash");
const { Settings } = require("../../server/settings");
const TestDB = require("../mock-testdb");

// server.js extends dayjs before anything else loads; the maintenance model
// relies on it for timezone handling, so a test without server.js has to.
dayjs.extend(require("dayjs/plugin/utc"));
dayjs.extend(require("../../server/modules/dayjs/plugin/timezone"));
dayjs.extend(require("dayjs/plugin/customParseFormat"));

const v1Router = require("../../server/routers/v1-router");
const { parseMaintenanceBody } = v1Router.internals;

describe("parseMaintenanceBody()", () => {
    it("translates a single window into the form's shape", () => {
        const { form, monitorIds, statusPageIds } = parseMaintenanceBody({
            title: "  Database upgrade ",
            strategy: "single",
            timezone: "Europe/Berlin",
            startDate: "2026-12-05 02:00",
            endDate: "2026-12-05T04:30",
            monitorIds: [ 3, 1 ],
        });

        assert.strictEqual(form.title, "Database upgrade");
        assert.strictEqual(form.description, "");
        assert.strictEqual(form.active, true);
        assert.strictEqual(form.timezoneOption, "Europe/Berlin");
        assert.deepStrictEqual(form.dateRange, [ "2026-12-05T02:00", "2026-12-05T04:30" ]);
        assert.deepStrictEqual(monitorIds, [ 3, 1 ]);
        assert.strictEqual(statusPageIds, undefined, "absent links must mean leave them alone");
    });

    it("defaults the timezone to the server's", () => {
        const { form } = parseMaintenanceBody({ title: "x", strategy: "manual" });
        assert.strictEqual(form.timezoneOption, "SAME_AS_SERVER");
    });

    it("requires a title and a known strategy", () => {
        assert.throws(() => parseMaintenanceBody({ strategy: "manual" }), /title is required/);
        assert.throws(() => parseMaintenanceBody({ title: "  ", strategy: "manual" }), /title is required/);
        assert.throws(() => parseMaintenanceBody({ title: "x".repeat(151), strategy: "manual" }), /at most 150/);
        assert.throws(() => parseMaintenanceBody({ title: "x" }), /strategy must be one of/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "sometimes" }), /strategy must be one of/);
    });

    it("refuses fields it does not know, rather than dropping them", () => {
        assert.throws(
            () => parseMaintenanceBody({ title: "x", strategy: "manual", user_id: 2 }),
            /Unknown field: user_id/
        );
        assert.throws(
            () => parseMaintenanceBody({ title: "x", strategy: "manual", dateRange: [], timezoneOption: "UTC" }),
            /Unknown fields: dateRange, timezoneOption/
        );
    });

    it("refuses a schedule field the strategy does not use", () => {
        assert.throws(
            () => parseMaintenanceBody({ title: "x", strategy: "single", startDate: "2026-12-05T02:00", endDate: "2026-12-05T03:00", startTime: "02:00" }),
            /startTime does not apply to a single window/
        );
        assert.throws(
            () => parseMaintenanceBody({ title: "x", strategy: "manual", startDate: "2026-12-05T02:00" }),
            /startDate does not apply to a manual window/
        );
    });

    it("requires both dates for a single window, in order", () => {
        assert.throws(
            () => parseMaintenanceBody({ title: "x", strategy: "single", startDate: "2026-12-05T02:00" }),
            /needs both startDate and endDate/
        );
        assert.throws(
            () => parseMaintenanceBody({ title: "x", strategy: "single", startDate: "2026-12-05T02:00", endDate: "2026-12-05T02:00" }),
            /endDate must be after startDate/
        );
    });

    it("refuses dates with an offset, with seconds, or that do not exist", () => {
        for (const startDate of [ "2026-12-05T02:00Z", "2026-12-05T02:00+08:00", "2026-12-05T02:00:00", "2026-02-30T02:00", "tomorrow" ]) {
            assert.throws(
                () => parseMaintenanceBody({ title: "x", strategy: "single", startDate, endDate: "2026-12-06T02:00" }),
                /startDate (must be a local date|is not a real date)/,
                startDate
            );
        }
    });

    it("refuses a timezone the runtime does not know", () => {
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "manual", timezone: "Mars/Olympus" }), /not a timezone/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "manual", timezone: 8 }), /IANA timezone/);
    });

    it("checks each recurring strategy's own fields", () => {
        const times = { startTime: "02:00", endTime: "03:00" };

        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "recurring-weekday", weekdays: [ 1 ] }), /needs startTime and endTime/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "recurring-weekday", startTime: "2:00", endTime: "03:00", weekdays: [ 1 ] }), /startTime must be a time/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "recurring-weekday", startTime: "02:00", endTime: "02:00", weekdays: [ 1 ] }), /endTime must differ/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "recurring-weekday", ...times, weekdays: [] }), /weekdays must list/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "recurring-weekday", ...times, weekdays: [ 7 ] }), /weekdays must list/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "recurring-weekday", ...times, weekdays: [ 1, 1 ] }), /weekdays must list/);
        assert.deepStrictEqual(
            parseMaintenanceBody({ title: "x", strategy: "recurring-weekday", ...times, weekdays: [ 5, 0 ] }).form.weekdays,
            [ 0, 5 ]
        );

        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "recurring-interval", ...times }), /intervalDay must be/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "recurring-interval", ...times, intervalDay: 0 }), /intervalDay must be/);
        assert.strictEqual(
            parseMaintenanceBody({ title: "x", strategy: "recurring-interval", ...times, intervalDay: 7 }).form.intervalDay,
            7
        );

        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "recurring-day-of-month", ...times, daysOfMonth: [ 32 ] }), /daysOfMonth must list/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "recurring-day-of-month", ...times, daysOfMonth: [ "lastDay2" ] }), /daysOfMonth must list/);
        assert.deepStrictEqual(
            parseMaintenanceBody({ title: "x", strategy: "recurring-day-of-month", ...times, daysOfMonth: [ 1, "lastDay1" ] }).form.daysOfMonth,
            [ 1, "lastDay1" ]
        );
        assert.deepStrictEqual(
            parseMaintenanceBody({ title: "x", strategy: "recurring-day-of-month", ...times, daysOfMonth: [ 15 ] }).form.timeRange,
            [ { hours: 2, minutes: 0 }, { hours: 3, minutes: 0 } ]
        );
    });

    it("requires a cron expression and a duration for a cron window", () => {
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "cron", durationMinutes: 30 }), /needs a cron expression/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "cron", cron: "0 3 * * *" }), /durationMinutes must be/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "cron", cron: "0 3 * * *", durationMinutes: 1.5 }), /durationMinutes must be/);
    });

    it("checks link lists", () => {
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "manual", monitorIds: "1" }), /monitorIds must be an array/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "manual", monitorIds: [ 0 ] }), /positive integer ids/);
        assert.throws(() => parseMaintenanceBody({ title: "x", strategy: "manual", statusPageIds: [ 2, 2 ] }), /must not repeat/);
        assert.deepStrictEqual(parseMaintenanceBody({ title: "x", strategy: "manual", monitorIds: [] }).monitorIds, []);
    });

    describe("as a PATCH", () => {
        const stored = {
            id: 4,
            title: "Nightly",
            description: "",
            strategy: "recurring-weekday",
            active: true,
            status: "scheduled",
            timezone: "UTC",
            startDate: null,
            endDate: null,
            startTime: "02:00",
            endTime: "03:00",
            intervalDay: null,
            weekdays: [ 1, 3 ],
            daysOfMonth: null,
            cron: null,
            durationMinutes: 60,
            timeslots: [],
            monitorIds: [ 9 ],
            statusPageIds: [],
        };

        it("merges the request over the stored window", () => {
            const { form, monitorIds } = parseMaintenanceBody({ endTime: "04:00" }, stored);
            assert.strictEqual(form.title, "Nightly");
            assert.deepStrictEqual(form.timeRange, [ { hours: 2, minutes: 0 }, { hours: 4, minutes: 0 } ]);
            assert.deepStrictEqual(form.weekdays, [ 1, 3 ]);
            assert.strictEqual(monitorIds, undefined, "links the request did not send must be left alone");
        });

        it("ignores stored fields a new strategy does not use", () => {
            const { form } = parseMaintenanceBody({ strategy: "manual" }, stored);
            assert.strictEqual(form.strategy, "manual");
            assert.deepStrictEqual(form.timeRange, [ null, null ]);
            assert.deepStrictEqual(form.weekdays, []);
        });

        it("still refuses a field the request sends that the strategy does not use", () => {
            assert.throws(() => parseMaintenanceBody({ cron: "0 3 * * *" }, stored), /cron does not apply/);
        });

        it("accepts null to clear an optional date", () => {
            const withEnd = { ...stored, endDate: "2027-01-01T00:00" };
            assert.deepStrictEqual(parseMaintenanceBody({ endDate: null }, withEnd).form.dateRange, [ null, null ]);
        });

        it("refuses an empty body", () => {
            assert.throws(() => parseMaintenanceBody({}, stored), /No writable fields/);
        });
    });
});

const KEY = "MAINTENANCEKEYMAINTENANCE";
const READONLY_KEY = "MAINTENANCEREADONLYKEY";
const CREDENTIALS = "Basic " + Buffer.from(`api:uk1_${KEY}`).toString("base64");
const READONLY_CREDENTIALS = "Basic " + Buffer.from(`api:uk2_${READONLY_KEY}`).toString("base64");

/**
 * A wall-clock date the given number of hours from now, in UTC, in the format
 * the API takes.
 * @param {number} hours offset from now
 * @returns {string} YYYY-MM-DDTHH:mm
 */
function utcHoursFromNow(hours) {
    return new Date(Date.now() + hours * 3600000).toISOString().slice(0, 16);
}

describe("/api/v1/maintenances", () => {
    const db = new TestDB("./data/test-v1-maintenance");
    // Stands in for the server's maintenanceList, scheduled the same way.
    const scheduled = new Map();
    const notified = [];
    let server;
    let base;

    before(async () => {
        await db.create();

        await R.exec("INSERT INTO user (id, username, password, active) VALUES (1, 'owner', ?, 1)", [
            await passwordHash.generate("unused"),
        ]);
        await R.exec("INSERT INTO user (id, username, password, active) VALUES (2, 'other', ?, 1)", [
            await passwordHash.generate("unused"),
        ]);
        await R.exec(
            "INSERT INTO api_key (id, key, name, user_id, active, expires, read_only) VALUES (1, ?, 'writer', 1, 1, '2099-01-01 00:00:00', 0)",
            [ await passwordHash.generate(KEY) ]
        );
        await R.exec(
            "INSERT INTO api_key (id, key, name, user_id, active, expires, read_only) VALUES (2, ?, 'reader', 1, 1, '2099-01-01 00:00:00', 1)",
            [ await passwordHash.generate(READONLY_KEY) ]
        );
        await R.exec("INSERT INTO setting (`key`, value, type) VALUES ('apiKeysEnabled', 'true', 'general')");

        for (const [ id, userID ] of [ [ 1, 1 ], [ 2, 1 ], [ 3, 2 ] ]) {
            await R.exec(
                `INSERT INTO monitor (id, name, type, url, user_id, active, interval, retry_interval,
                     resend_interval, maxretries, accepted_statuscodes_json, method)
                 VALUES (?, ?, 'http', 'https://example.com', ?, 1, 60, 60, 0, 0, '["200-299"]', 'GET')`,
                [ id, `monitor-${id}`, userID ]
            );
        }
        await R.exec("INSERT INTO status_page (id, slug, title, icon, theme) VALUES (1, 'public', 'Public', '/icon.svg', 'auto')");

        v1Router.useLifecycle({
            liveMaintenance: (id) => scheduled.get(Number(id)) ?? null,
            scheduleMaintenance: async (bean) => {
                const previous = scheduled.get(Number(bean.id));
                if (previous && previous !== bean) {
                    previous.stop();
                }
                scheduled.set(Number(bean.id), bean);
                if (bean.active) {
                    await bean.run(true);
                } else {
                    bean.stop();
                }
            },
            unscheduleMaintenance: (id) => {
                scheduled.get(Number(id))?.stop();
                scheduled.delete(Number(id));
            },
            notifyMaintenanceChanged: async (userID) => {
                notified.push(userID);
            },
        });

        const app = express();
        app.use(express.json());
        app.use(v1Router);
        await new Promise((resolve) => {
            server = app.listen(0, resolve);
        });
        base = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        // A scheduled window holds a cron timer that would keep the process alive.
        for (const bean of scheduled.values()) {
            bean.stop();
            clearTimeout(bean.beanMeta.durationTimeout);
        }
        if (server) {
            server.closeAllConnections();
            await new Promise((resolve) => server.close(resolve));
        }
        Settings.stopCacheCleaner();
        await db.destroy();
    });

    /**
     * Call the API.
     * @param {string} method HTTP method
     * @param {string} path path below the host
     * @param {object} body JSON body, or undefined for none
     * @param {string} credentials Authorization header
     * @returns {Promise<{status: number, body: object}>} status and parsed body
     */
    async function call(method, path, body, credentials = CREDENTIALS) {
        const response = await fetch(base + path, {
            method,
            headers: { "Authorization": credentials, "Content-Type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, body: await response.json() };
    }

    it("creates a manual window that is under maintenance at once", async () => {
        const { status, body } = await call("POST", "/api/v1/maintenances", {
            title: "Emergency",
            strategy: "manual",
            timezone: "UTC",
            monitorIds: [ 2, 1 ],
            statusPageIds: [ 1 ],
        });

        assert.strictEqual(status, 201, JSON.stringify(body));
        assert.strictEqual(body.data.title, "Emergency");
        assert.strictEqual(body.data.status, "under-maintenance");
        assert.deepStrictEqual(body.data.monitorIds, [ 1, 2 ]);
        assert.deepStrictEqual(body.data.statusPageIds, [ 1 ]);
        assert.strictEqual(body.data.startDate, null);
        assert.ok(scheduled.has(body.data.id), "the window was not handed to the scheduler");
        assert.deepStrictEqual(notified.at(-1), 1, "open browsers were not told");

        const row = await R.getRow("SELECT user_id, timezone FROM maintenance WHERE id = ?", [ body.data.id ]);
        assert.strictEqual(Number(row.user_id), 1);
        assert.strictEqual(row.timezone, "UTC");
    });

    it("creates a single window and reports it as scheduled", async () => {
        const startDate = utcHoursFromNow(24);
        const endDate = utcHoursFromNow(26);
        const { status, body } = await call("POST", "/api/v1/maintenances", {
            title: "Planned upgrade",
            description: "Database migration",
            strategy: "single",
            timezone: "UTC",
            startDate,
            endDate,
        });

        assert.strictEqual(status, 201, JSON.stringify(body));
        assert.strictEqual(body.data.status, "scheduled");
        assert.strictEqual(body.data.startDate, startDate);
        assert.strictEqual(body.data.endDate, endDate);
        assert.deepStrictEqual(
            body.data.timeslots,
            [ { startDate: `${startDate}:00.000Z`, endDate: `${endDate}:00.000Z` } ],
            "a single window's timeslot should be an instant, like every other strategy's"
        );
        assert.deepStrictEqual(body.data.monitorIds, []);

        const { body: read } = await call("GET", `/api/v1/maintenances/${body.data.id}`);
        assert.deepStrictEqual(read.data, body.data, "reading back describes a different window");
    });

    it("resolves a single window's timeslot in its own timezone", async () => {
        const { body } = await call("POST", "/api/v1/maintenances", {
            title: "Shanghai window",
            strategy: "single",
            timezone: "Asia/Shanghai",
            startDate: "2027-03-01T08:00",
            endDate: "2027-03-01T09:00",
        });

        assert.deepStrictEqual(body.data.timeslots, [
            { startDate: "2027-03-01T00:00:00.000Z", endDate: "2027-03-01T01:00:00.000Z" },
        ]);
        assert.strictEqual(body.data.startDate, "2027-03-01T08:00", "the stored wall-clock value should be returned unchanged");
    });

    it("creates a recurring weekday window with a generated schedule", async () => {
        const { status, body } = await call("POST", "/api/v1/maintenances", {
            title: "Weekly patching",
            strategy: "recurring-weekday",
            timezone: "Asia/Shanghai",
            startTime: "23:30",
            endTime: "01:00",
            weekdays: [ 6, 0 ],
        });

        assert.strictEqual(status, 201, JSON.stringify(body));
        assert.deepStrictEqual(body.data.weekdays, [ 0, 6 ]);
        assert.strictEqual(body.data.startTime, "23:30");
        assert.strictEqual(body.data.endTime, "01:00");
        assert.strictEqual(body.data.durationMinutes, 90, "a window crossing midnight should last into the next day");
        assert.strictEqual(body.data.effectiveTimezone, "Asia/Shanghai");
        assert.strictEqual(body.data.cron, null, "the generated cron is an implementation detail of a recurring window");
        assert.ok(body.data.timeslots.length >= 1, "no upcoming occurrence was reported");
    });

    it("creates a cron window", async () => {
        const { status, body } = await call("POST", "/api/v1/maintenances", {
            title: "Backups",
            strategy: "cron",
            timezone: "UTC",
            cron: "30 3 * * *",
            durationMinutes: 45,
        });

        assert.strictEqual(status, 201, JSON.stringify(body));
        assert.strictEqual(body.data.cron, "30 3 * * *");
        assert.strictEqual(body.data.durationMinutes, 45);
    });

    it("refuses a cron expression the scheduler cannot parse, storing nothing", async () => {
        const before = await R.count("maintenance");
        const { status, body } = await call("POST", "/api/v1/maintenances", {
            title: "Broken",
            strategy: "cron",
            timezone: "UTC",
            cron: "not a cron",
            durationMinutes: 10,
        });

        assert.strictEqual(status, 400);
        assert.strictEqual(body.error.code, "invalid_request");
        assert.strictEqual(await R.count("maintenance"), before);
    });

    it("refuses a monitor that belongs to someone else", async () => {
        const { status, body } = await call("POST", "/api/v1/maintenances", {
            title: "Overreach",
            strategy: "manual",
            timezone: "UTC",
            monitorIds: [ 1, 3 ],
        });

        assert.strictEqual(status, 400);
        assert.match(body.error.message, /not found: 3/);
    });

    it("refuses a status page that does not exist", async () => {
        const { status, body } = await call("POST", "/api/v1/maintenances", {
            title: "Nowhere",
            strategy: "manual",
            timezone: "UTC",
            statusPageIds: [ 99 ],
        });

        assert.strictEqual(status, 400);
        assert.match(body.error.message, /not found: 99/);
    });

    it("refuses every write from a read-only key", async () => {
        const { body: created } = await call("POST", "/api/v1/maintenances", { title: "Guarded", strategy: "manual", timezone: "UTC" });
        const id = created.data.id;

        for (const [ method, path, body ] of [
            [ "POST", "/api/v1/maintenances", { title: "x", strategy: "manual", timezone: "UTC" } ],
            [ "PATCH", `/api/v1/maintenances/${id}`, { title: "y" } ],
            [ "DELETE", `/api/v1/maintenances/${id}` ],
            [ "POST", `/api/v1/maintenances/${id}/pause` ],
            [ "POST", `/api/v1/maintenances/${id}/resume` ],
        ]) {
            const { status } = await call(method, path, body, READONLY_CREDENTIALS);
            assert.strictEqual(status, 403, `${method} ${path}`);
        }

        const { status, body } = await call("GET", `/api/v1/maintenances/${id}`, undefined, READONLY_CREDENTIALS);
        assert.strictEqual(status, 200);
        assert.strictEqual(body.data.title, "Guarded");
    });

    it("updates a window in place, keeping what the request did not mention", async () => {
        const { body: created } = await call("POST", "/api/v1/maintenances", {
            title: "Nightly",
            strategy: "recurring-weekday",
            timezone: "UTC",
            startTime: "02:00",
            endTime: "03:00",
            weekdays: [ 1 ],
            monitorIds: [ 1 ],
        });
        const id = created.data.id;
        const scheduledBean = scheduled.get(id);

        const { status, body } = await call("PATCH", `/api/v1/maintenances/${id}`, { endTime: "04:00", weekdays: [ 1, 2 ] });

        assert.strictEqual(status, 200, JSON.stringify(body));
        assert.strictEqual(body.data.title, "Nightly");
        assert.strictEqual(body.data.endTime, "04:00");
        assert.strictEqual(body.data.durationMinutes, 120);
        assert.deepStrictEqual(body.data.weekdays, [ 1, 2 ]);
        assert.deepStrictEqual(body.data.monitorIds, [ 1 ], "links the request did not send were changed");
        assert.strictEqual(scheduled.get(id), scheduledBean, "the edit replaced the scheduled bean rather than changing it");

        const { body: relinked } = await call("PATCH", `/api/v1/maintenances/${id}`, { monitorIds: [] });
        assert.deepStrictEqual(relinked.data.monitorIds, []);
    });

    it("switches strategy without asking the caller to clear the old schedule", async () => {
        const { body: created } = await call("POST", "/api/v1/maintenances", {
            title: "Becomes manual",
            strategy: "recurring-interval",
            timezone: "UTC",
            startTime: "02:00",
            endTime: "03:00",
            intervalDay: 3,
        });

        const { status, body } = await call("PATCH", `/api/v1/maintenances/${created.data.id}`, { strategy: "manual" });

        assert.strictEqual(status, 200, JSON.stringify(body));
        assert.strictEqual(body.data.strategy, "manual");
        assert.strictEqual(body.data.status, "under-maintenance");
        assert.strictEqual(body.data.intervalDay, null);
        assert.strictEqual(body.data.startTime, null);
    });

    it("rolls back windows and both sets of links before changing the live schedule", async () => {
        const path = "/api/v1/maintenances";
        const draft = { title: "Atomic", strategy: "manual", monitorIds: [ 1 ], statusPageIds: [ 1 ] };
        const { body: created } = await call("POST", path, draft);
        const id = created.data.id;
        const live = scheduled.get(id);
        const count = await R.count("maintenance");
        const notifications = notified.length;
        await R.exec(`CREATE TRIGGER reject_link BEFORE INSERT ON maintenance_status_page
                      BEGIN SELECT RAISE(ABORT, 'link failed'); END`);
        try {
            const failed = await call("POST", path, { ...draft, title: "New window" });
            assert.strictEqual(failed.status, 500);
            assert.strictEqual(await R.count("maintenance"), count);
            const patch = await call("PATCH", path + "/" + id, { ...draft, title: "Changed", monitorIds: [ 2 ] });
            assert.strictEqual(patch.status, 500);
            assert.strictEqual(live.title, draft.title);
            assert.strictEqual((await R.load("maintenance", id)).title, draft.title);
            assert.deepStrictEqual((await call("GET", path + "/" + id)).body.data, created.data);
        } finally {
            await R.exec("DROP TRIGGER reject_link");
        }

        await R.exec(`CREATE TRIGGER reject_delete BEFORE DELETE ON maintenance
                      BEGIN SELECT RAISE(ABORT, 'delete failed'); END`);
        try {
            assert.strictEqual((await call("DELETE", path + "/" + id)).status, 500);
            assert.strictEqual(scheduled.get(id), live);
            assert.strictEqual(notified.length, notifications);
            assert.deepStrictEqual((await call("GET", path + "/" + id)).body.data, created.data);
        } finally {
            await R.exec("DROP TRIGGER reject_delete");
        }
    });

    it("leaves the scheduled window untouched when a PATCH is refused", async () => {
        const { body: created } = await call("POST", "/api/v1/maintenances", {
            title: "Stable",
            strategy: "cron",
            timezone: "UTC",
            cron: "0 4 * * *",
            durationMinutes: 30,
        });
        const id = created.data.id;

        const { status } = await call("PATCH", `/api/v1/maintenances/${id}`, { title: "Changed", cron: "not a cron" });
        assert.strictEqual(status, 400);

        const live = scheduled.get(id);
        assert.strictEqual(live.title, "Stable", "the refused body was partly applied to the running window");
        assert.strictEqual(live.cron, "0 4 * * *");
        const { body } = await call("GET", `/api/v1/maintenances/${id}`);
        assert.strictEqual(body.data.title, "Stable");
    });

    it("pauses and resumes idempotently", async () => {
        const { body: created } = await call("POST", "/api/v1/maintenances", { title: "Toggle", strategy: "manual", timezone: "UTC" });
        const id = created.data.id;

        const paused = await call("POST", `/api/v1/maintenances/${id}/pause`);
        assert.strictEqual(paused.status, 200);
        assert.strictEqual(paused.body.data.active, false);
        assert.strictEqual(paused.body.data.status, "inactive");

        const notifications = notified.length;
        const again = await call("POST", `/api/v1/maintenances/${id}/pause`);
        assert.strictEqual(again.body.data.active, false);
        assert.strictEqual(notified.length, notifications, "pausing a paused window should change nothing");

        const resumed = await call("POST", `/api/v1/maintenances/${id}/resume`);
        assert.strictEqual(resumed.body.data.active, true);
        assert.strictEqual(resumed.body.data.status, "under-maintenance");
    });

    it("lists every window the caller owns, in full", async () => {
        const { status, body } = await call("GET", "/api/v1/maintenances");

        assert.strictEqual(status, 200);
        assert.ok(body.data.length >= 5);
        const emergency = body.data.find((window) => window.title === "Emergency");
        assert.deepStrictEqual(emergency.monitorIds, [ 1, 2 ]);
        assert.strictEqual(emergency.status, "under-maintenance");
        const titles = body.data.map((window) => window.title);
        assert.deepStrictEqual(titles, [ ...titles ].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
    });

    it("deletes a window, its links and its schedule", async () => {
        const { body: created } = await call("POST", "/api/v1/maintenances", {
            title: "Short-lived",
            strategy: "manual",
            timezone: "UTC",
            monitorIds: [ 1 ],
            statusPageIds: [ 1 ],
        });
        const id = created.data.id;

        const { status, body } = await call("DELETE", `/api/v1/maintenances/${id}`);
        assert.strictEqual(status, 200);
        assert.deepStrictEqual(body.data.deleted, [ id ]);
        assert.ok(!scheduled.has(id), "the schedule is still running");
        assert.strictEqual(await R.count("monitor_maintenance", " maintenance_id = ? ", [ id ]), 0);
        assert.strictEqual(await R.count("maintenance_status_page", " maintenance_id = ? ", [ id ]), 0);

        const missing = await call("GET", `/api/v1/maintenances/${id}`);
        assert.strictEqual(missing.status, 404);
    });

    it("does not reveal or touch another account's window", async () => {
        await R.exec("INSERT INTO maintenance (id, title, description, user_id, active, strategy, timezone) VALUES (500, 'Theirs', '', 2, 1, 'manual', 'UTC')");

        for (const [ method, path, body ] of [
            [ "GET", "/api/v1/maintenances/500" ],
            [ "PATCH", "/api/v1/maintenances/500", { title: "Mine now" } ],
            [ "POST", "/api/v1/maintenances/500/pause" ],
            [ "DELETE", "/api/v1/maintenances/500" ],
        ]) {
            const { status } = await call(method, path, body);
            assert.strictEqual(status, 404, `${method} ${path}`);
        }

        const { body } = await call("GET", "/api/v1/maintenances");
        assert.ok(!body.data.some((window) => window.id === 500));
        const row = await R.getRow("SELECT title, active FROM maintenance WHERE id = 500");
        assert.strictEqual(row.title, "Theirs");
        assert.strictEqual(Number(row.active), 1);
    });
});
