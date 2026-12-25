// This isolated suite exercises all transports with the same test key.
process.env.UPTIME_GIZMO_API_RATE_LIMIT_PER_MINUTE = "150";
// Exercise concurrent tag writes without relying on a single connection to serialize them.
process.env.UPTIME_GIZMO_SQLITE_SINGLE_CONNECTION = "false";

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
    const parentsAtNotification = new Map();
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
                parentsAtNotification.set(monitorID, await R.getCell("SELECT parent FROM monitor WHERE id = ?", [ monitorID ]));
                calls.push([ "monitor", Number(userID), Number(monitorID) ]);
            },
            notifyMonitorDeleted: async (userID, monitorID) => {
                calls.push([ "deleted", Number(userID), Number(monitorID) ]);
            },
            notifyIntegrationChanged: async (table, userID) => {
                calls.push([ table, Number(userID) ]);
            },
            notifyNotificationsChanged: async (userID) => {
                calls.push([ "notifications", Number(userID) ]);
            },
        });

        const app = express();
        app.use(express.json());
        app.post("/mock-rpc", (req, res) => res.json({ id: req.body.id, jsonrpc: "2.0", result: "0x1" }));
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

    it("unlinks children before notifying browsers and reports every nested deletion", async () => {
        for (const [ id, type, parent ] of [ [ 301, "group", null ], [ 302, "group", 301 ], [ 303, "group", 302 ], [ 304, "http", 303 ] ]) {
            await R.exec("INSERT INTO monitor (id, name, type, parent, user_id, active) VALUES (?, ?, ?, ?, 1, 0)",
                [ id, "monitor-" + id, type, parent ]);
        }
        const unlink = await call("DELETE", "/api/v1/monitors/301");
        assert.deepStrictEqual(unlink.body.data.deleted, [ 301 ]);
        assert.strictEqual(parentsAtNotification.get(302), null);
        assert.strictEqual((await R.load("monitor", 303)).parent, 302);
        assert.deepStrictEqual(calls, [ [ "monitor", 1, 302 ], [ "deleted", 1, 301 ] ]);

        calls = [];
        const remove = await call("DELETE", "/api/v1/monitors/302?children=delete");
        assert.deepStrictEqual(remove.body.data.deleted, [ 302, 303, 304 ]);
        assert.deepStrictEqual(calls, [ [ "deleted", 1, 304 ], [ "deleted", 1, 303 ], [ "deleted", 1, 302 ] ]);
        assert.strictEqual(await R.count("monitor", "id BETWEEN 301 AND 304"), 0);
    });

    it("manages integrations and protects monitor references and credentials", async () => {
        const configs = [
            [ "proxies", "proxy", { protocol: "http", host: "proxy.test", port: 8080, auth: true, username: "test", password: "private-value" },
                { active: false }, { type: "http", url: "https://example.test" }, "proxyId" ],
            [ "docker-hosts", "docker_host", { name: "Docker", dockerType: "socket", dockerDaemon: "/private-value" },
                { name: "Updated" }, { type: "docker", dockerContainer: "app" }, "dockerHostId" ],
            [ "remote-browsers", "remote_browser", { name: "Browser", url: "wss://example.test/private-value" },
                { name: "Updated" }, { type: "real-browser", url: "https://example.test" }, "remoteBrowserId" ],
            [ "web3-networks", "web3_network", { name: "Test", rpcUrl: base + "/mock-rpc?private-value" },
                { name: "Updated" }, { type: "web3-rpc" }, "web3NetworkId" ],
        ];
        for (const [ resource, table, input, patch, monitor, key ] of configs) {
            const path = "/api/v1/" + resource;
            const created = await call("POST", path, input);
            assert.strictEqual(created.status, 201, JSON.stringify(created.body));
            assert.deepStrictEqual(calls.at(-1), [ table, 1 ]);
            const id = created.body.data.id;
            const item = path + "/" + id;
            const edited = await call("PATCH", item, patch);
            assert.strictEqual(edited.status, 200);
            const read = await call("GET", item);
            assert.deepStrictEqual(read.body, edited.body);
            assert.doesNotMatch(JSON.stringify([ created, edited, read, await call("GET", path) ]), /private-value/);
            if (resource === "proxies") {
                assert.strictEqual(read.body.data.active, false);
                assert.strictEqual((await R.load(table, id)).password, input.password);
                assert.strictEqual((await call("PATCH", item, { host: "changed.test" })).status, 400);
            }
            const result = await call("POST", "/api/v1/monitors", { name: resource, active: false, ...monitor, [key]: id });
            assert.strictEqual(result.status, 201, JSON.stringify(result.body));
            assert.strictEqual(result.body.data[key], id);
            assert.strictEqual((await call("DELETE", item)).status, 409);
            const monitorPath = "/api/v1/monitors/" + result.body.data.id;
            if (resource === "docker-hosts" || resource === "remote-browsers") {
                const docker = resource === "docker-hosts";
                if (docker) {
                    assert.strictEqual((await call("POST", monitorPath + "/test", {})).status, 422);
                }
                const endpoint = base + "/private-value";
                const settings = docker ? { dockerType: "tcp", dockerDaemon: endpoint } : { url: endpoint.replace("http:", "ws:") };
                assert.strictEqual((await call("PATCH", item, settings)).status, 200);
                const test = await call("POST", monitorPath + "/test", {});
                assert.strictEqual(test.body.data.connected, true);
                assert.strictEqual(test.body.data.scope, docker ? "docker_daemon" : "remote_browser");
                assert.doesNotMatch(JSON.stringify(test.body), /private-value/);
            }
            if (resource === "web3-networks") {
                const test = await call("POST", monitorPath + "/test", {});
                assert.strictEqual(test.body.data.connected, true);
                assert.strictEqual(test.body.data.method, "eth_chainId");
                assert.doesNotMatch(JSON.stringify(test.body), /private-value/);
            }
            assert.strictEqual((await call("PATCH", monitorPath, { [key]: id + 1000 })).status, 400);
            assert.strictEqual((await call("DELETE", monitorPath)).status, 200);
            assert.strictEqual((await call("DELETE", item)).status, 200);
            assert.strictEqual((await call("GET", item)).status, 404);
        }
    });

    it("rejects cross-estate references, invalid fields and read-only writes", async () => {
        await R.exec("INSERT INTO proxy (id, user_id, protocol, host, port, auth) VALUES (99, 2, 'https', 'test', 443, 0)");
        assert.strictEqual((await call("GET", "/api/v1/proxies/99")).status, 404);
        assert.strictEqual((await call("PATCH", "/api/v1/proxies/99", { active: false })).status, 404);
        assert.strictEqual((await call("PATCH", "/api/v1/monitors/1", { proxyId: 99 })).status, 400);
        assert.strictEqual((await call("PATCH", "/api/v1/monitors/1", { proxyId: "1bad" })).status, 400);
        assert.strictEqual((await call("POST", "/api/v1/proxies", { protocol: "ftp", host: "test", port: 22 })).status, 400);
        await R.exec("UPDATE api_key SET read_only = 1 WHERE id = 1");
        try {
            assert.strictEqual((await call("POST", "/api/v1/docker-hosts", {})).status, 403);
        } finally {
            await R.exec("UPDATE api_key SET read_only = 0 WHERE id = 1");
        }
        assert.deepStrictEqual(calls, []);
    });

    it("keeps monitor secrets through partial updates and omits them from responses and errors", async () => {
        const input = {
            name: "Broker", type: "mqtt", hostname: "broker.test", port: 1883, active: false,
            mqttTopic: "health", mqttPassword: "private-value", mqttSuccessMessage: "OK",
        };
        const created = await call("POST", "/api/v1/monitors", input);
        assert.strictEqual(created.status, 201);
        const path = "/api/v1/monitors/" + created.body.data.id;
        const edited = await call("PATCH", path, { mqttTopic: "health/status" });
        assert.strictEqual(edited.body.data.mqttTopic, "health/status");
        const row = await R.load("monitor", created.body.data.id);
        assert.strictEqual(row.mqtt_password, input.mqttPassword);
        assert.strictEqual((await call("PATCH", path, { hostname: "new.test" })).status, 400);
        const invalid = await call("PATCH", path, { headers: "{private-value" });
        assert.strictEqual(invalid.status, 400);
        assert.strictEqual((await call("PATCH", path, { mqttTopic: "" })).status, 400);
        assert.doesNotMatch(JSON.stringify([ created, edited, invalid, await call("GET", path) ]), /private-value/);
    });

    it("stores each additional transport with the engine column names and JSON encodings", async () => {
        const host = { hostname: "test.invalid", port: 123 };
        const database = { databaseConnectionString: "private-value" };
        const inputs = {
            "json-query": { url: "https://example.test", jsonPath: "status", expectedValue: "ok", headers: JSON.stringify({ Authorization: "private-value" }) },
            "websocket-upgrade": { url: "wss://example.test" },
            "tailscale-ping": { hostname: "test" },
            "sip-options": host,
            smtp: { ...host, smtpSecurity: "secure" },
            ntp: host,
            steam: host,
            gamedig: { ...host, game: "minecraft" },
            push: { pushToken: require("node:crypto").randomBytes(16).toString("hex") },
            manual: { manualStatus: 0 },
            pm2: { systemServiceName: "app" },
            "system-service": { systemServiceName: "app.service" },
            globalping: { ...host, subtype: "ping", location: "EU", protocol: "ICMP" },
            rabbitmq: { rabbitmqNodes: [ "https://example.test" ], rabbitmqUsername: "user", rabbitmqPassword: "private-value" },
            "kafka-producer": { kafkaProducerTopic: "test", kafkaProducerMessage: "private-value", kafkaProducerBrokers: [ "localhost:9092" ] },
            "grpc-keyword": { grpcUrl: "test:443", grpcProtobuf: "private-value", grpcServiceName: "test", grpcMethod: "check", grpcBody: "{}", keyword: "ok" },
            snmp: { ...host, snmpVersion: "3", snmpOid: "1.3.6.1", snmpV3Username: "private-value", jsonPath: "$", expectedValue: "1" },
            radius: { ...host, radiusUsername: "user", radiusPassword: "private-value", radiusSecret: "private-value" },
            mysql: database,
            postgres: database,
            sqlserver: database,
            oracledb: { ...database, basicAuthUser: "user", basicAuthPass: "private-value" },
            redis: database,
            mongodb: { ...database, databaseQuery: '{"ping":1}' },
        };
        for (const [ type, input ] of Object.entries(inputs)) {
            const result = await call("POST", "/api/v1/monitors", { type, name: type, active: false, ...input });
            assert.strictEqual(result.status, 201, type + JSON.stringify(result.body.error));
            assert.doesNotMatch(JSON.stringify(result.body), /private-value/);
            const row = await R.load("monitor", result.body.data.id);
            for (const [ key, value ] of Object.entries(input)) {
                const field = v1Router.internals.MONITOR_FIELDS[key];
                assert.strictEqual(row[field.column], Array.isArray(value) ? JSON.stringify(value) : value, key);
                if (field.secret) {
                    assert.ok(!(key in result.body.data));
                }
            }
        }
    });

    it("validates private HTTP settings without exposing them and handles UI defaults", async () => {
        const path = "/api/v1/monitors/1";
        await R.exec("UPDATE monitor SET kafka_producer_sasl_options = ? WHERE id = 1", [ JSON.stringify({ mechanism: "None" }) ]);
        const input = { url: "https://new.example.test", authMethod: "bearer" };
        assert.strictEqual((await call("PATCH", path, input)).status, 400);
        const updated = await call("PATCH", path, { ...input, bearerToken: "private-value", headers: "{}", body: "{}" });
        assert.strictEqual(updated.status, 200);
        assert.strictEqual(updated.body.data.authMethod, "bearer");
        assert.strictEqual((await R.load("monitor", 1)).bearer_token, "private-value");
        const invalid = await call("PATCH", path, { body: "{private-value" });
        assert.strictEqual(invalid.status, 400);
        assert.doesNotMatch(JSON.stringify([ updated, invalid, await call("GET", path) ]), /private-value/);
    });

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

    it("creates only one link for simultaneous identical requests with either append mode", async () => {
        const path = "/api/v1/monitors/2/tags";
        for (const append of [ false, true ]) {
            const results = await Promise.all(Array.from({ length: 8 }, () => call("POST", path, { tagID: 2, value: "east", append })));
            assert.deepStrictEqual(results.map((r) => r.status).sort(), [ 200, 200, 200, 200, 200, 200, 200, 201 ]);
            assert.strictEqual(await R.count("monitor_tag", "monitor_id = 2 AND tag_id = 2"), 1);
            assert.strictEqual((await call("DELETE", path + "/2")).status, 200);
        }
    });

    it("continues processing tag writes after a transaction fails", async () => {
        const path = "/api/v1/monitors/2/tags";
        const attach = () => call("POST", path, { tagID: 2, value: "east" });
        await R.exec(`CREATE TRIGGER refuse_tag BEFORE INSERT ON monitor_tag
                      BEGIN SELECT RAISE(ABORT, 'tag write failed'); END`);
        try {
            assert.strictEqual((await attach()).status, 500);
            assert.deepStrictEqual(calls, []);
        } finally {
            await R.exec("DROP TRIGGER refuse_tag");
        }
        assert.strictEqual((await attach()).status, 201);
        assert.strictEqual((await call("DELETE", path + "/2")).status, 200);
    });

    it("treats historical duplicates as one value but preserves distinct values", async () => {
        const path = "/api/v1/monitors/2/tags";
        await R.exec("INSERT INTO monitor_tag (monitor_id, tag_id, value) VALUES (2, 2, 'east'), (2, 2, 'east')");
        assert.strictEqual((await call("POST", path, { tagID: 2, value: "west" })).status, 200);
        assert.strictEqual((await call("POST", path, { tagID: 2, value: "West", append: true })).status, 201);
        assert.strictEqual((await call("DELETE", path + "/2")).status, 409);
        assert.strictEqual((await call("DELETE", path + "/2?value=West")).status, 200);
        assert.strictEqual((await call("DELETE", path + "/2")).status, 200);
        assert.strictEqual(await R.count("monitor_tag", "monitor_id = 2 AND tag_id = 2"), 0);
    });

    it("preserves single-value upserts and disambiguates multiple values of the same tag", async () => {
        const path = "/api/v1/monitors/2/tags";
        const attach = (value, append) => call("POST", path, { tagID: 2, value, append });
        const values = () => R.getAll("SELECT value FROM monitor_tag WHERE monitor_id = 2 AND tag_id = 2 ORDER BY id");
        assert.strictEqual((await attach("old")).status, 201);
        assert.strictEqual((await attach("east")).status, 200);
        assert.strictEqual((await attach("west", true)).status, 201);
        assert.strictEqual((await attach("west", true)).status, 200);
        assert.strictEqual((await attach("east")).status, 200);
        assert.deepStrictEqual(await values(), [ { value: "east" }, { value: "west" } ]);

        calls = [];
        assert.strictEqual((await attach("new")).status, 409);
        assert.strictEqual((await call("DELETE", path + "/2")).status, 409);
        assert.strictEqual((await call("DELETE", path + "/2?value=missing")).status, 404);
        assert.strictEqual((await call("DELETE", path + "/2?value=east&value=west")).status, 400);
        assert.deepStrictEqual(calls, []);

        assert.strictEqual((await call("DELETE", path + "/2?value=west")).status, 200);
        assert.deepStrictEqual(await values(), [ { value: "east" } ]);
        assert.strictEqual((await call("DELETE", path + "/2")).status, 200);
        assert.deepStrictEqual(await values(), []);
        assert.deepStrictEqual(calls, [ [ "monitor", 1, 2 ], [ "monitor", 1, 2 ] ]);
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
