const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const express = require("express");
const { R } = require("redbean-node");
const passwordHash = require("../../server/password-hash");
const { Settings } = require("../../server/settings");
const { Notification } = require("../../server/notification");
const TestDB = require("../mock-testdb");

/*
 * A write through the API has to reach browsers that are already open, the
 * same as a write through the interface does. The pushes themselves live in
 * server.js; what the router owes it is the call, with the right account, after
 * the change is stored. These tests record those calls.
 */

const v1Router = require("../../server/routers/v1-router");

const KEY = "LIVEUPDATESKEYLIVEUPDATES";
const CREDENTIALS = "Basic " + Buffer.from(`api:uk1_${KEY}`).toString("base64");

describe("/api/v1 writes notify open browsers", () => {
    const db = new TestDB("./data/test-v1-live-updates");
    let calls = [];
    let server;
    let base;

    before(async () => {
        await db.create();
        Notification.init();

        for (const [ id, name ] of [ [ 1, "owner" ], [ 2, "colleague" ] ]) {
            await R.exec("INSERT INTO user (id, username, password, active) VALUES (?, ?, ?, 1)", [
                id,
                name,
                await passwordHash.generate("unused"),
            ]);
        }
        await R.exec(
            "INSERT INTO api_key (id, key, name, user_id, active, expires, read_only) VALUES (1, ?, 'writer', 1, 1, '2099-01-01 00:00:00', 0)",
            [ await passwordHash.generate(KEY) ]
        );
        await R.exec("INSERT INTO setting (`key`, value, type) VALUES ('apiKeysEnabled', 'true', 'general')");

        // Monitor 3 belongs to another account: tags are instance-wide, so a
        // tag this key edits can be on it.
        for (const [ id, userID ] of [ [ 1, 1 ], [ 2, 1 ], [ 3, 2 ] ]) {
            await R.exec(
                `INSERT INTO monitor (id, name, type, url, user_id, active, interval, retry_interval,
                     resend_interval, maxretries, accepted_statuscodes_json, method)
                 VALUES (?, ?, 'http', 'https://example.com', ?, 1, 60, 60, 0, 0, '["200-299"]', 'GET')`,
                [ id, `monitor-${id}`, userID ]
            );
        }
        await R.exec("INSERT INTO tag (id, name, color) VALUES (1, 'prod', '#059669'), (2, 'unused', '#2563eb')");
        await R.exec("INSERT INTO monitor_tag (monitor_id, tag_id, value) VALUES (1, 1, ''), (3, 1, 'eu'), (1, 1, 'us')");

        v1Router.useLifecycle({
            notifyMonitorChanged: async (userID, monitorID) => {
                calls.push([ "monitor", Number(userID), Number(monitorID) ]);
            },
            notifyNotificationsChanged: async (userID) => {
                calls.push([ "notifications", Number(userID) ]);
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

    beforeEach(() => {
        calls = [];
    });

    after(async () => {
        if (server) {
            server.closeAllConnections();
            await new Promise((resolve) => server.close(resolve));
        }
        Settings.stopCacheCleaner();
        await db.destroy();
    });

    /**
     * Call the API with the writable key.
     * @param {string} method HTTP method
     * @param {string} path path below the host
     * @param {object} body JSON body, or undefined for none
     * @returns {Promise<{status: number, body: object}>} status and parsed body
     */
    async function call(method, path, body) {
        const response = await fetch(base + path, {
            method,
            headers: { "Authorization": CREDENTIALS, "Content-Type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, body: await response.json() };
    }

    it("resends the channel list after creating, editing and deleting a channel", async () => {
        const created = await call("POST", "/api/v1/notifications", {
            name: "Ops webhook",
            type: "webhook",
            config: { webhookURL: "https://hooks.example.test/x", webhookContentType: "json" },
        });
        assert.strictEqual(created.status, 201, JSON.stringify(created.body));
        assert.deepStrictEqual(calls, [ [ "notifications", 1 ] ]);

        calls = [];
        const edited = await call("PATCH", `/api/v1/notifications/${created.body.data.id}`, { name: "Ops hook" });
        assert.strictEqual(edited.status, 200);
        assert.deepStrictEqual(calls, [ [ "notifications", 1 ] ]);

        calls = [];
        const deleted = await call("DELETE", `/api/v1/notifications/${created.body.data.id}`);
        assert.strictEqual(deleted.status, 200);
        assert.deepStrictEqual(calls, [ [ "notifications", 1 ] ]);
    });

    it("tells nobody when a channel write is refused", async () => {
        const refused = await call("POST", "/api/v1/notifications", { name: "x", type: "not-a-provider" });
        assert.strictEqual(refused.status, 400);
        const missing = await call("PATCH", "/api/v1/notifications/9999", { name: "x" });
        assert.strictEqual(missing.status, 404);
        assert.deepStrictEqual(calls, []);
    });

    it("refreshes every monitor wearing a tag when the tag is edited, each for its own owner", async () => {
        const { status } = await call("PATCH", "/api/v1/tags/1", { name: "production", color: "#dc2626" });
        assert.strictEqual(status, 200);
        assert.deepStrictEqual(
            calls.sort(),
            [ [ "monitor", 1, 1 ], [ "monitor", 2, 3 ] ],
            "each monitor carrying the tag should be announced once, to its owner"
        );
    });

    it("refreshes nothing when the edited tag is on no monitor", async () => {
        const { status } = await call("PATCH", "/api/v1/tags/2", { name: "still unused" });
        assert.strictEqual(status, 200);
        assert.deepStrictEqual(calls, []);
    });

    it("refreshes the monitors a deleted tag was on, each for its own owner", async () => {
        const { status, body } = await call("DELETE", "/api/v1/tags/1");
        assert.strictEqual(status, 200);
        assert.strictEqual(body.data.detachedFrom, 2);
        assert.deepStrictEqual(calls.sort(), [ [ "monitor", 1, 1 ], [ "monitor", 2, 3 ] ]);
    });
});
