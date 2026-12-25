/*
 * Read once when the rate limiter loads, so set before anything requires it.
 * Key 1 is exempt, so the behaviour tests cannot run out of allowance; key 2
 * keeps a small allowance for the tests that are about running out of it.
 */
process.env.UPTIME_GIZMO_API_RATE_LIMIT_PER_MINUTE = "30";
process.env.UPTIME_GIZMO_API_RATE_LIMIT_UNLIMITED_KEY_IDS = "1";

const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert");
const express = require("express");
const { R } = require("redbean-node");
const passwordHash = require("../../server/password-hash");
const { Settings } = require("../../server/settings");
const TestDB = require("../mock-testdb");

/*
 * Pausing and resuming several monitors in one call, and the single-monitor
 * routes that now share its implementation.
 *
 * The lifecycle functions live in server.js; here they are stand-ins that flip
 * the stored flag and record the call, which is everything the router can
 * observe of them. Monitor 7 refuses to change, to show one failure does not
 * stop a batch.
 */

const v1Router = require("../../server/routers/v1-router");

const WRITER = "BATCHWRITERKEYBATCHWRITER";
const LIMITED = "BATCHLIMITEDKEYBATCHLIMIT";
const READER = "BATCHREADERKEYBATCHREADER";
const UNTOUCHED = "BATCHFRESHKEYBATCHFRESHKY";

/**
 * Build a Basic credential for a key.
 * @param {number} id the key's id
 * @param {string} secret the key's secret
 * @returns {string} Authorization header value
 */
function credential(id, secret) {
    return "Basic " + Buffer.from(`api:uk${id}_${secret}`).toString("base64");
}

const FAILING_ID = 7;
const OTHER_ACCOUNT_ID = 100;

describe("/api/v1 monitor pause and resume, single and batch", () => {
    const db = new TestDB("./data/test-v1-monitor-batch");
    let calls = [];
    let server;
    let base;

    before(async () => {
        await db.create();

        for (const [ id, name ] of [ [ 1, "owner" ], [ 2, "colleague" ] ]) {
            await R.exec("INSERT INTO user (id, username, password, active) VALUES (?, ?, ?, 1)", [
                id,
                name,
                await passwordHash.generate("unused"),
            ]);
        }
        for (const [ id, secret, readOnly ] of [ [ 1, WRITER, 0 ], [ 2, LIMITED, 0 ], [ 3, READER, 1 ], [ 4, UNTOUCHED, 0 ] ]) {
            await R.exec(
                `INSERT INTO api_key (id, key, name, user_id, active, expires, read_only)
                 VALUES (?, ?, ?, 1, 1, '2099-01-01 00:00:00', ?)`,
                [ id, await passwordHash.generate(secret), `key-${id}`, readOnly ]
            );
        }
        await R.exec("INSERT INTO setting (`key`, value, type) VALUES ('apiKeysEnabled', 'true', 'general')");

        // 1..60 belong to the owner, 100 to somebody else.
        for (let id = 1; id <= 60; id++) {
            await insertMonitor(id, 1);
        }
        await insertMonitor(OTHER_ACCOUNT_ID, 2);

        v1Router.useLifecycle({
            restartMonitor: async (userID, monitorID) => {
                calls.push([ "restart", Number(userID), Number(monitorID) ]);
                if (Number(monitorID) === FAILING_ID) {
                    throw new Error("private failure");
                }
            },
            startMonitor: async (userID, monitorID) => {
                calls.push([ "start", Number(userID), Number(monitorID) ]);
                if (Number(monitorID) === FAILING_ID) {
                    throw new Error("could not start");
                }
                await R.exec("UPDATE monitor SET active = 1 WHERE id = ?", [ monitorID ]);
            },
            pauseMonitor: async (userID, monitorID) => {
                calls.push([ "pause", Number(userID), Number(monitorID) ]);
                if (Number(monitorID) === FAILING_ID) {
                    throw new Error("could not stop");
                }
                await R.exec("UPDATE monitor SET active = 0 WHERE id = ?", [ monitorID ]);
            },
            notifyMonitorChanged: async (userID, monitorID) => {
                calls.push([ "notify-monitor", Number(userID), Number(monitorID) ]);
            },
            notifyMonitorListChanged: async (userID) => {
                calls.push([ "notify-list", Number(userID) ]);
            },
        });

        const app = express();
        app.use(express.json());
        app.head("/closed", (req, res) => res.destroy());
        app.all("/api/push/:token", (req, res) => {
            calls.push([ "push" ]);
            res.sendStatus(200);
        });
        app.head("/probe", (req, res) => {
            calls.push([ "probe", req.headers.authorization, req.headers["x-private"] ]);
            res.redirect("/redirected");
        });
        app.head("/redirected", (req, res) => {
            calls.push([ "redirected" ]);
            res.sendStatus(204);
        });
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
     * Store a running HTTP monitor.
     * @param {number} id monitor id
     * @param {number} userID owner
     * @returns {Promise<void>}
     */
    async function insertMonitor(id, userID) {
        await R.exec(
            `INSERT INTO monitor (id, name, type, url, user_id, active, interval, retry_interval,
                 resend_interval, maxretries, accepted_statuscodes_json, method)
             VALUES (?, ?, 'http', 'https://example.com', ?, 1, 60, 60, 0, 0, '["200-299"]', 'GET')`,
            [ id, `monitor-${id}`, userID ]
        );
    }

    /**
     * Set the stored active flag directly, to arrange a test.
     * @param {number[]} ids monitors
     * @param {boolean} active state to store
     * @returns {Promise<void>}
     */
    async function setActive(ids, active) {
        for (const id of ids) {
            await R.exec("UPDATE monitor SET active = ? WHERE id = ?", [ active ? 1 : 0, id ]);
        }
    }

    /**
     * Read the stored active flags.
     * @param {number[]} ids monitors
     * @returns {Promise<boolean[]>} one flag per id
     */
    async function activeFlags(ids) {
        const flags = [];
        for (const id of ids) {
            flags.push(Boolean(await R.getCell("SELECT active FROM monitor WHERE id = ?", [ id ])));
        }
        return flags;
    }

    /**
     * Call the API.
     * @param {string} method HTTP method
     * @param {string} path path below the host
     * @param {object} body JSON body, or undefined for none
     * @param {string} auth Authorization header, the writable key by default
     * @returns {Promise<{status: number, headers: Headers, body: object}>} the response
     */
    async function call(method, path, body, auth = credential(1, WRITER)) {
        const response = await fetch(base + path, {
            method,
            headers: { "Authorization": auth, "Content-Type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, headers: response.headers, body: await response.json() };
    }

    it("validates create and patch drafts without persisting or contacting targets", async () => {
        const path = "/api/v1/monitors";
        const draft = { name: "Draft", type: "http", url: base + "/probe", headers: '{"X-Private":"private-value"}' };
        const beforeCount = await R.count("monitor");
        const validation = await call("POST", path + "/validate", draft);
        assert.strictEqual(validation.status, 200, JSON.stringify(validation.body));
        assert.strictEqual(validation.body.data.valid, true);
        assert.strictEqual(validation.body.data.monitor.interval, 60);
        assert.strictEqual(validation.body.data.monitor.active, true);
        assert.strictEqual(validation.body.data.monitor.method, "GET");
        assert.doesNotMatch(JSON.stringify(validation.body), /private-value/);
        assert.strictEqual(await R.count("monitor"), beforeCount);
        const preview = await call("POST", path + "/58/validate", { interval: 240 });
        assert.strictEqual(preview.body.data.monitor.interval, 240);
        assert.strictEqual((await R.load("monitor", 58)).interval, 60);
        for (const patch of [ { url: "file:///invalid" }, { interval: "5s" }, { retryInterval: 0 }, { missingField: true },
            { type: "dns" }, { timeout: -1 }, { maxretries: -2 }, { parent: 1 }, { acceptedStatuscodes: [ "500-200" ] },
            { type: "mqtt" }, { proxyId: 999 }, { authMethod: "bearer" }, { headers: "{private-value" } ]) {
            const result = await call("POST", path + "/validate", { ...draft, ...patch });
            assert.strictEqual(result.status, 400, JSON.stringify(patch));
            assert.doesNotMatch(JSON.stringify(result.body), /private-value/);
        }
        assert.strictEqual((await call("POST", path, { name: "Missing target", type: "http" })).status, 400);
        assert.strictEqual((await call("PATCH", path + "/58", { url: "" })).status, 400);
        const dns = await call("POST", path + "/validate", { name: "DNS", type: "dns", hostname: "test.invalid", dnsResolveServer: "127.0.0.1" });
        assert.strictEqual(dns.body.data.monitor.port, 53);
        assert.strictEqual(dns.body.data.monitor.dnsResolveType, "A");
        assert.strictEqual((await call("POST", path + "/100/validate", {})).status, 404);
        assert.deepStrictEqual(calls, []);
    });

    it("describes the null fields in actual stored and draft monitor responses without widening inputs", async () => {
        const { paths, components } = (await call("GET", "/api/v1/openapi.json")).body;
        const schemas = components.schemas;
        const path = "/api/v1/monitors";
        const draft = await call("POST", path + "/validate", { name: "Preview", type: "http", url: "https://example.test" });
        const saved = await call("GET", path + "/58");
        const preview = paths[path + "/validate"].post.responses[200].content["application/json"].schema;
        const previewRef = preview.properties.data.properties.monitor.$ref;
        assert.strictEqual(draft.body.data.monitor.id, null);
        assert.strictEqual(schemas.Monitor.properties.id.type, "integer");
        for (const [ monitor, schema ] of [
            [ draft.body.data.monitor, schemas[previewRef.split("/").pop()] ],
            [ saved.body.data, schemas.Monitor ],
        ]) {
            for (const [ name, value ] of Object.entries(monitor)) {
                const field = schema.properties[name];
                assert.ok(field, name);
                if (value === null) {
                    assert.ok([].concat(field.type).includes("null"), name);
                }
                if (field.enum) {
                    assert.ok(field.enum.includes(value), name);
                }
            }
        }
        const patch = paths[path + "/{id}"].patch.requestBody.content["application/json"].schema;
        for (const input of [ schemas.MonitorInput, patch ]) {
            assert.strictEqual(input.properties.port.type, "integer");
            assert.deepStrictEqual(input.properties.manualStatus.enum, [ 0, 1, 2 ]);
            assert.ok(!input.properties.subtype.enum.includes(null));
        }
    });

    it("rejects the same invalid fields on PATCH and preview without blocking unrelated legacy edits", async () => {
        const path = "/api/v1/monitors/110";
        await insertMonitor(110, 1);
        await R.exec("UPDATE monitor SET type = 'keyword', keyword = 'expected', active = 0 WHERE id = 110");
        const original = await R.getRow("SELECT * FROM monitor WHERE id = 110");
        for (const patch of [
            { name: "" }, { name: "  " }, { keyword: "" }, { timeout: -1 }, { maxretries: -2 },
            { maxredirects: -1 }, { resendInterval: -1 }, { acceptedStatuscodes: [ "500-200" ] },
        ]) {
            const preview = await call("POST", path + "/validate", patch);
            const save = await call("PATCH", path, patch);
            assert.strictEqual(preview.status, 400, JSON.stringify(patch));
            assert.strictEqual(save.status, 400, JSON.stringify(patch));
            assert.deepStrictEqual(save.body.error, preview.body.error);
        }
        for (const dryRun of [ true, false ]) {
            const result = await call("POST", "/api/v1/monitors/batch", { ids: [ 110 ], patch: { timeout: -1 }, dryRun });
            assert.strictEqual(result.status, 400);
        }
        assert.deepStrictEqual(await R.getRow("SELECT * FROM monitor WHERE id = 110"), original);
        assert.deepStrictEqual(calls, []);

        await R.exec("UPDATE monitor SET keyword = '' WHERE id = 110");
        const renamed = await call("PATCH", path, { name: "Legacy" });
        assert.strictEqual(renamed.status, 200);
        assert.strictEqual(renamed.body.data.name, "Legacy");
        assert.strictEqual(renamed.body.data.active, false);
    });

    it("probes only the transport with no redirects, credentials, saves or check side effects", async () => {
        const path = "/api/v1/monitors";
        const http = await call("POST", path + "/58/test", {
            url: base + "/probe", method: "POST", headers: '{"X-Private":"private-value"}',
            authMethod: "bearer", bearerToken: "private-value",
        });
        assert.strictEqual(http.status, 200, JSON.stringify(http.body));
        assert.strictEqual(http.body.data.connected, true);
        assert.strictEqual(http.body.data.status, 302);
        assert.doesNotMatch(JSON.stringify(http.body), /private-value/);
        assert.strictEqual((await R.load("monitor", 58)).url, "https://example.com");
        const tcp = await call("POST", path + "/test", {
            name: "TCP", type: "port", hostname: "127.0.0.1", port: server.address().port,
        });
        assert.strictEqual(tcp.body.data.connected, true);
        const closed = await call("POST", path + "/58/test", { url: base + "/closed?private-value" });
        assert.strictEqual(closed.status, 200);
        assert.strictEqual(closed.body.data.connected, false);
        assert.strictEqual(closed.body.data.reason, "connection_failed");
        assert.doesNotMatch(JSON.stringify(closed.body), /private-value/);
        assert.strictEqual((await call("POST", path + "/test", { name: "manual", type: "manual" })).status, 422);
        assert.strictEqual((await call("POST", path + "/100/test", {})).status, 404);
        assert.deepStrictEqual(calls, [ [ "probe", undefined, undefined ] ]);
    });

    it("extracts just the database host and standard port without driver configuration", async () => {
        const { tcpTarget } = require("../../server/routers/v1-monitor-target");
        for (const [ type, dsn, host, port ] of [
            [ "redis", "rediss://user:private-value@[::1]/0", "::1", 6379 ],
            [ "postgres", "postgres://user:private-value@db.test/app?sslmode=require", "db.test", 5432 ],
            [ "mysql", "mysql://db.test/app", "db.test", 3306 ],
            [ "mongodb", "mongodb://db.test/app", "db.test", 27017 ],
            [ "sqlserver", "Data Source=tcp:db.test;Database=example", "db.test", 1433 ],
        ]) {
            assert.deepStrictEqual(await tcpTarget({ type, database_connection_string: dsn }), { host, port, scope: "database" });
        }
    });

    it("opens exactly one TCP connection per draft without sending any payload", async (t) => {
        const net = require("node:net");
        const received = [];
        const listener = net.createServer((socket) => {
            const index = received.push(0) - 1;
            socket.on("data", (chunk) => {
                received[index] += chunk.length;
            });
        });
        await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve));
        t.after(() => listener.listening && listener.close());
        const address = "127.0.0.1:" + listener.address().port;
        const db = (scheme) => ({ databaseConnectionString: scheme + "://user:private-value@" + address + "/db" });
        const inputs = {
            mysql: db("mysql"),
            postgres: db("postgresql"),
            redis: db("rediss"),
            mongodb: { ...db("mongodb"), databaseQuery: '{"ping":1}' },
            sqlserver: { databaseConnectionString: "Server=" + address.replace(":", ",") + ";Password=private-value" },
            oracledb: { databaseConnectionString: address + "/service", basicAuthUser: "user", basicAuthPass: "private-value" },
            "websocket-upgrade": { url: "wss://" + address + "/ws" },
            "real-browser": { url: "https://" + address + "/page" },
            llm: { url: "http://" + address + "/chat", llmModel: "test", llmPrompt: "private-value" },
            "grpc-keyword": { grpcUrl: address, grpcProtobuf: "private-value", grpcServiceName: "svc", grpcMethod: "test", grpcBody: "{}", keyword: "ok" },
            "kafka-producer": { kafkaProducerBrokers: [ address, address ], kafkaProducerTopic: "test", kafkaProducerMessage: "private-value" },
            rabbitmq: { rabbitmqNodes: [ "http://" + address, "http://" + address ], rabbitmqUsername: "user", rabbitmqPassword: "private-value" },
        };
        const beforeCount = await R.count("monitor");
        for (const [ type, input ] of Object.entries(inputs)) {
            const { status, body } = await call("POST", "/api/v1/monitors/test", { name: "preview", type, ...input });
            assert.strictEqual(status, 200, type);
            assert.strictEqual(body.data.connected, true, type);
            assert.strictEqual(body.data.method, "TCP");
            assert.doesNotMatch(JSON.stringify(body), /private-value|127\.0\.0\.1/);
        }
        await new Promise((resolve) => listener.close(resolve));
        assert.deepStrictEqual(received, Array(Object.keys(inputs).length).fill(0));
        assert.strictEqual(await R.count("monitor"), beforeCount);
        assert.deepStrictEqual(calls, []);
    });

    it("resolves DNS once without storing or returning the answer", async (t) => {
        const resolver = require("node:dgram").createSocket("udp4");
        await new Promise((resolve) => resolver.bind(0, "127.0.0.1", resolve));
        t.after(() => resolver.close());
        let queries = 0;
        resolver.on("message", (request, peer) => {
            queries++;
            assert.strictEqual((request.readUInt16BE(2) >> 11) & 15, 0);
            assert.strictEqual(request.readUInt16BE(4), 1);
            // Copy the question and answer with a single A record.
            const end = request.indexOf(0, 12) + 5;
            const answer = Buffer.concat([ request.subarray(0, end), Buffer.from("c00c000100010000001e0004c0000201", "hex") ]);
            answer.writeUInt16BE(0x8180, 2);
            answer.writeUInt16BE(1, 6);
            answer.writeUInt32BE(0, 8);
            resolver.send(answer, peer.port, peer.address);
        });
        const input = {
            type: "dns", hostname: "test.invalid", dnsResolveServer: "127.0.0.1", port: resolver.address().port,
        };
        const { status, body } = await call("POST", "/api/v1/monitors/58/test", input);
        assert.strictEqual(status, 200);
        assert.strictEqual(body.data.method, "DNS");
        assert.strictEqual(body.data.connected, true);
        assert.doesNotMatch(JSON.stringify(body), /192\.0\.2\.1|test\.invalid/);
        assert.strictEqual(queries, 1);
        const row = await R.load("monitor", 58);
        assert.strictEqual(row.type, "http");
        assert.strictEqual(row.dns_last_result, null);
        assert.deepStrictEqual(calls, []);
    });

    it("declines unsupported transports and ambiguous endpoints without echoing private data", async () => {
        for (const [ type, config ] of [
            [ "push", { pushToken: "x".repeat(32) } ],
            [ "http", { url: base + "/api/push/private-value?status=up" } ],
            [ "keyword", { url: base + "/prefix/API/%70ush/private-value/", keyword: "ok" } ],
            [ "group", {} ],
            [ "ntp", { hostname: "test.invalid", port: 123 } ],
            [ "mysql", { databaseConnectionString: "mysql://test/db?socketPath=private-value" } ],
            [ "postgres", { databaseConnectionString: "postgres://test/db?host=private-value" } ],
            [ "mongodb", { databaseConnectionString: "mongodb+srv://private-value/db" } ],
            [ "sqlserver", { databaseConnectionString: "Server=host\\private-value" } ],
            [ "oracledb", { databaseConnectionString: "private-value", basicAuthUser: "user", basicAuthPass: "private-value" } ],
            [ "dns", { hostname: "test.invalid", dnsResolveServer: "private-value" } ],
        ]) {
            const result = await call("POST", "/api/v1/monitors/test", { name: "test", type, ...config });
            assert.strictEqual(result.status, 422, type);
            assert.strictEqual(result.body.error.code, "unsupported_test");
            assert.doesNotMatch(JSON.stringify(result.body), /private-value/);
        }
        assert.deepStrictEqual(calls, []);
    });

    it("guards all configuration operations with write permissions", async () => {
        for (const suffix of [ "batch", "validate", "test", "1/validate", "1/test" ]) {
            const result = await call("POST", "/api/v1/monitors/" + suffix, {}, credential(3, READER));
            assert.strictEqual(result.status, 403);
        }
        assert.deepStrictEqual(calls, []);
    });

    it("preflights a complete batch and keeps paused monitors paused on batch and single writes", async () => {
        const path = "/api/v1/monitors/batch";
        const ids = [ 58, 59 ];
        await setActive([ 59 ], false);
        const input = { ids, patch: { interval: 120, maxretries: 2 } };
        for (const patch of [ {}, { interval: "50" }, { interval: 0 }, { type: "manual" }, { parent: 59 }, { active: true }, { interval: 40, typo: 1 } ]) {
            assert.strictEqual((await call("POST", path, { ids, patch })).status, 400);
        }
        assert.strictEqual((await call("POST", path, { ...input, ids: [ 58, 100 ] })).status, 404);
        const preview = await call("POST", path, { ...input, dryRun: true });
        assert.strictEqual(preview.body.data.summary.changed, 2);
        assert.strictEqual(preview.body.data.results[0].monitor.interval, 120);
        assert.strictEqual((await R.load("monitor", 58)).interval, 60);
        assert.deepStrictEqual(calls, []);
        const saved = await call("POST", path, input);
        assert.strictEqual(saved.body.data.summary.changed, 2);
        assert.strictEqual((await R.load("monitor", 59)).interval, 120);
        assert.strictEqual((await call("POST", path, input)).body.data.summary.unchanged, 2);
        assert.deepStrictEqual(calls, [ [ "restart", 1, 58 ], [ "notify-list", 1 ] ]);
        calls = [];
        assert.strictEqual((await call("PATCH", "/api/v1/monitors/59", { interval: 90 })).status, 200);
        assert.deepStrictEqual(calls, [ [ "notify-monitor", 1, 59 ] ]);
        assert.deepStrictEqual(await activeFlags(ids), [ true, false ]);
    });

    it("reports restart failure after a save and continues in input order", async () => {
        const { body } = await call("POST", "/api/v1/monitors/batch", {
            ids: [ FAILING_ID, 57 ], patch: { interval: 99 },
        });
        assert.deepStrictEqual(body.data.summary, { failed: 1, unchanged: 0, changed: 1 });
        assert.strictEqual(body.data.results[0].error.code, "restart_failed");
        assert.strictEqual((await R.load("monitor", FAILING_ID)).interval, 99);
        assert.strictEqual(body.data.results[1].id, 57);
        assert.doesNotMatch(JSON.stringify(body), /private failure/);
    });

    it("pauses every monitor named, reporting each in the order sent", async () => {
        await setActive([ 1, 2, 3 ], true);
        await setActive([ 2 ], false);

        const { status, body } = await call("POST", "/api/v1/monitors/pause", { ids: [ 3, 2, 1 ] });

        assert.strictEqual(status, 200, JSON.stringify(body));
        assert.deepStrictEqual(
            body.data.results.map((r) => [ r.id, r.ok, r.changed, r.monitor.active ]),
            [
                [ 3, true, true, false ],
                [ 2, true, false, false ],
                [ 1, true, true, false ],
            ]
        );
        assert.deepStrictEqual(body.data.summary, { changed: 2, unchanged: 1, failed: 0 });
        assert.deepStrictEqual(await activeFlags([ 1, 2, 3 ]), [ false, false, false ]);
        assert.deepStrictEqual(calls, [ [ "pause", 1, 3 ], [ "pause", 1, 1 ], [ "notify-list", 1 ] ],
            "an already paused monitor must not be stopped again, and several changes are one list resend");
    });

    it("resumes every monitor named", async () => {
        await setActive([ 4, 5 ], false);

        const { status, body } = await call("POST", "/api/v1/monitors/resume", { ids: [ 4, 5 ] });

        assert.strictEqual(status, 200, JSON.stringify(body));
        assert.deepStrictEqual(body.data.summary, { changed: 2, unchanged: 0, failed: 0 });
        assert.deepStrictEqual(await activeFlags([ 4, 5 ]), [ true, true ]);
        assert.deepStrictEqual(calls, [ [ "start", 1, 4 ], [ "start", 1, 5 ], [ "notify-list", 1 ] ]);
    });

    it("sends a single monitor update when only one monitor changed", async () => {
        await setActive([ 8 ], true);
        await setActive([ 9 ], false);

        const { status } = await call("POST", "/api/v1/monitors/pause", { ids: [ 8, 9 ] });

        assert.strictEqual(status, 200);
        assert.deepStrictEqual(calls, [ [ "pause", 1, 8 ], [ "notify-monitor", 1, 8 ] ]);
    });

    it("tells nobody when nothing changed", async () => {
        await setActive([ 10, 11 ], true);

        const { status, body } = await call("POST", "/api/v1/monitors/resume", { ids: [ 10, 11 ] });

        assert.strictEqual(status, 200);
        assert.deepStrictEqual(body.data.summary, { changed: 0, unchanged: 2, failed: 0 });
        assert.deepStrictEqual(calls, []);
    });

    it("reports a monitor that failed and carries on with the rest", async () => {
        await setActive([ 6, FAILING_ID, 12 ], true);

        const { status, body } = await call("POST", "/api/v1/monitors/pause", { ids: [ 6, FAILING_ID, 12 ] });

        assert.strictEqual(status, 200, JSON.stringify(body));
        const failed = body.data.results.find((r) => r.id === FAILING_ID);
        assert.strictEqual(failed.ok, false);
        assert.strictEqual(failed.changed, false);
        assert.strictEqual(failed.error.code, "action_failed");
        assert.doesNotMatch(JSON.stringify(body), /could not stop/i);
        assert.strictEqual(failed.monitor.active, true, "the monitor that failed should be reported as it is");
        assert.deepStrictEqual(body.data.summary, { changed: 2, unchanged: 0, failed: 1 });
        assert.deepStrictEqual(await activeFlags([ 6, FAILING_ID, 12 ]), [ false, true, false ]);
    });

    it("changes nothing when any id is not one of the caller's monitors", async () => {
        await setActive([ 13, 14 ], true);

        const { status, body } = await call("POST", "/api/v1/monitors/pause", {
            ids: [ 13, OTHER_ACCOUNT_ID, 9999, 14 ],
        });

        assert.strictEqual(status, 404);
        assert.strictEqual(body.error.code, "not_found");
        assert.deepStrictEqual(body.error.ids, [ OTHER_ACCOUNT_ID, 9999 ],
            "another account's monitor and a missing one should look the same");
        assert.deepStrictEqual(await activeFlags([ 13, 14, OTHER_ACCOUNT_ID ]), [ true, true, true ]);
        assert.deepStrictEqual(calls, []);
    });

    it("refuses an ids list that is not one", async () => {
        for (const body of [
            {},
            { ids: [] },
            { ids: "1,2" },
            { ids: [ 1, 1 ] },
            { ids: [ 1, "2" ] },
            { ids: [ 0 ] },
            { ids: Array.from({ length: 51 }, (_, i) => i + 1) },
        ]) {
            const response = await call("POST", "/api/v1/monitors/pause", body);
            assert.strictEqual(response.status, 400, `${JSON.stringify(body)} was accepted`);
            assert.strictEqual(response.body.error.code, "invalid_request");
        }
        assert.deepStrictEqual(calls, []);
    });

    it("refuses a read-only key", async () => {
        const { status } = await call("POST", "/api/v1/monitors/pause", { ids: [ 15 ] }, credential(3, READER));
        assert.strictEqual(status, 403);
        assert.deepStrictEqual(calls, []);
    });

    it("pauses a group without pausing its children", async () => {
        await R.exec("UPDATE monitor SET type = 'group' WHERE id = 16");
        await R.exec("UPDATE monitor SET parent = 16 WHERE id IN (17, 18)");
        await setActive([ 16, 17, 18 ], true);

        const { status } = await call("POST", "/api/v1/monitors/pause", { ids: [ 16 ] });

        assert.strictEqual(status, 200);
        assert.deepStrictEqual(await activeFlags([ 16, 17, 18 ]), [ false, true, true ]);
    });

    it("charges every item against the key's allowance, and changes nothing when it cannot cover them", async () => {
        const limited = credential(2, LIMITED);
        const affordable = Array.from({ length: 25 }, (_, i) => 21 + i);
        await setActive(affordable, true);

        const first = await call("POST", "/api/v1/monitors/pause", { ids: affordable }, limited);
        assert.strictEqual(first.status, 200, JSON.stringify(first.body));

        // 25 of 30 spent. Ten more cost ten, which the five left cannot cover.
        const unaffordable = Array.from({ length: 10 }, (_, i) => 46 + i);
        await setActive(unaffordable, false);
        calls = [];

        const second = await call("POST", "/api/v1/monitors/resume", { ids: unaffordable }, limited);
        assert.strictEqual(second.status, 429, JSON.stringify(second.body));
        assert.strictEqual(second.body.error.code, "rate_limited");
        assert.strictEqual(second.headers.get("retry-after"), "60");
        assert.deepStrictEqual(calls, []);
        assert.ok((await activeFlags(unaffordable)).every((active) => !active), "a refused batch changed monitors");
    });

    it("refuses a batch larger than a whole minute's allowance as a request no wait would fix", async () => {
        // A key with its whole allowance of 30 a minute; 40 ids could never be afforded.
        const ids = Array.from({ length: 40 }, (_, i) => i + 1);
        await setActive(ids, true);

        const { status, body } = await call("POST", "/api/v1/monitors/pause", { ids }, credential(4, UNTOUCHED));

        assert.strictEqual(status, 400, JSON.stringify(body));
        assert.strictEqual(body.error.code, "invalid_request");
        assert.deepStrictEqual(calls, []);
        assert.ok((await activeFlags(ids)).every(Boolean), "a refused batch changed monitors");
    });

    describe("single-monitor routes", () => {
        it("answers with the monitor itself, as before", async () => {
            await setActive([ 19 ], true);

            const paused = await call("POST", "/api/v1/monitors/19/pause");
            assert.strictEqual(paused.status, 200, JSON.stringify(paused.body));
            assert.strictEqual(paused.body.data.id, 19);
            assert.strictEqual(paused.body.data.active, false);
            assert.deepStrictEqual(calls, [ [ "pause", 1, 19 ], [ "notify-monitor", 1, 19 ] ]);

            calls = [];
            const resumed = await call("POST", "/api/v1/monitors/19/resume");
            assert.strictEqual(resumed.status, 200);
            assert.strictEqual(resumed.body.data.active, true);
            assert.deepStrictEqual(calls, [ [ "start", 1, 19 ], [ "notify-monitor", 1, 19 ] ]);
        });

        it("is idempotent", async () => {
            await setActive([ 20 ], false);

            const { status, body } = await call("POST", "/api/v1/monitors/20/pause");

            assert.strictEqual(status, 200);
            assert.strictEqual(body.data.active, false);
            assert.deepStrictEqual(calls, []);
        });

        it("answers 404 for another account's monitor", async () => {
            const { status, body } = await call("POST", `/api/v1/monitors/${OTHER_ACCOUNT_ID}/pause`);

            assert.strictEqual(status, 404);
            assert.strictEqual(body.error.code, "not_found");
            assert.deepStrictEqual(calls, []);
        });

        it("answers 500 when the transition fails", async () => {
            await setActive([ FAILING_ID ], false);

            const { status, body } = await call("POST", `/api/v1/monitors/${FAILING_ID}/resume`);

            assert.strictEqual(status, 500);
            assert.strictEqual(body.error.code, "internal_error");
        });
    });
});
