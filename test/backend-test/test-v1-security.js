const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const express = require("express");
const { R } = require("redbean-node");
const passwordHash = require("../../server/password-hash");
const { Settings } = require("../../server/settings");
const { apiAuth, requireWrite } = require("../../server/auth");
const router = require("../../server/routers/v1-router");
const TestDB = require("../mock-testdb");

describe("v1 management security boundaries", () => {
    const db = new TestDB("./data/test-v1-security");
    const secret = randomBytes(30).toString("base64url");
    const basic = (password, username = "api") => "Basic " + Buffer.from(username + ":" + password).toString("base64");
    const writer = basic("uk1_" + secret);
    const reader = basic("uk2_" + secret);
    const metrics = basic("uk3_" + secret);
    let server;
    let base;

    before(async () => {
        await db.create();
        const hash = await passwordHash.generate(secret);
        await R.exec("INSERT INTO user (id, username, password, active) VALUES (1, 'owner', ?, 1), (2, 'reader', ?, 1)", [ hash, hash ]);
        await R.exec("INSERT INTO api_key (id, key, name, user_id, active, expires, read_only) VALUES (1, ?, 'writer', 1, 1, NULL, 0), (2, ?, 'reader', 2, 1, NULL, 1)", [ hash, hash ]);
        await R.exec("INSERT INTO api_key (id, key, name, user_id, metrics_only, read_only) VALUES (3, ?, 'Kuma', 1, 1, 0)", [ hash ]);
        await Settings.set("apiKeysEnabled", true);
        await Settings.set("instanceOwnerId", 1);
        const app = express();
        app.use(express.json());
        app.use("/api/v1", router.bodyError);
        app.use(router);
        app.get("/metrics", apiAuth, (req, res) => res.sendStatus(200));
        server = await new Promise((resolve) => {
            const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
        });
        base = "http://127.0.0.1:" + server.address().port;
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
     * @param {string} path versioned path suffix
     * @param {string} auth optional Basic authorization
     * @param {string} method HTTP method
     * @param {object|string} body fixture or raw JSON
     * @returns {Promise<object>} status, headers and decoded JSON
     */
    async function call(path, auth, method = "GET", body) {
        const response = await fetch(base + "/api/v1/" + path, {
            method,
            headers: { ...(auth ? { Authorization: auth } : {}), "Content-Type": "application/json" },
            body: typeof body === "string" ? body : JSON.stringify(body),
        });
        return { status: response.status, headers: response.headers, body: await response.json() };
    }

    it("keeps documentation public and enforces keys independently of UI authentication", async () => {
        await Settings.set("disableAuth", true);
        try {
            assert.equal((await call("openapi.json")).status, 200);
            assert.equal((await fetch(base + "/metrics")).status, 200);
            assert.equal((await call("whoami")).status, 401);
            assert.equal((await call("tags", undefined, "POST", { name: "test", color: "#123456" })).status, 401);
            assert.equal((await call("whoami", writer)).status, 401);
            assert.equal((await call("monitors/test", reader, "POST", {})).status, 401);
        } finally {
            await Settings.set("disableAuth", false);
        }
        await Settings.set("apiKeysEnabled", false);
        try {
            const session = basic(secret, "owner");
            assert.equal((await fetch(base + "/metrics", { headers: { Authorization: session } })).status, 200);
            assert.equal((await call("whoami", session)).status, 401);
            assert.equal((await call("whoami", writer)).status, 401);
            assert.equal((await call("openapi.json")).status, 200);
        } finally {
            await Settings.set("apiKeysEnabled", true);
        }
        assert.equal(await R.count("tag"), 0);
    });

    it("limits migrated Kuma keys to metrics and preserves Gizmo key permissions", async () => {
        const scrape = (auth) => fetch(base + "/metrics", { headers: { Authorization: auth } });
        for (const key of [ metrics, reader, writer ]) {
            assert.equal((await scrape(key)).status, 200);
        }
        const migrated = (await R.findOne("api_key", "id = 3")).toPublicJSON();
        assert.equal(migrated.metricsOnly, true);
        assert.equal(migrated.readOnly, true);
        assert.equal(Object.hasOwn(migrated, "key"), false);
        assert.equal((await call("whoami", metrics)).status, 401);
        assert.equal((await call("monitors", metrics)).status, 401);
        assert.equal((await call("tags", metrics, "POST", { name: "refused", color: "#123456" })).status, 401);
        assert.equal(await R.count("tag"), 0);
        await R.exec("UPDATE api_key SET active = 0 WHERE id = 3");
        assert.equal((await scrape(metrics)).status, 401);
        await R.exec("UPDATE api_key SET active = 1 WHERE id = 3");
        assert.equal((await scrape(metrics)).status, 200);
        assert.equal((await call("whoami", metrics)).status, 401);
        assert.equal((await call("whoami", reader)).status, 200);
        const denied = await call("tags", reader, "POST", {});
        assert.equal(denied.status, 403);
        assert.deepEqual(denied.body.error, { code: "read_only", message: denied.body.msg });
        assert.equal((await call("whoami", writer)).body.data.readOnly, false);
    });

    it("rejects malformed keys, expired keys and disabled keys or accounts", async () => {
        const expected = await call("whoami");
        assert.equal(expected.status, 401);
        for (const value of [ "invalid", "uk99_" + secret, "uk1_wrong", "xx1_" + secret, "uk01_" + secret ]) {
            const result = await call("whoami", basic(value));
            assert.equal(result.status, 401);
            assert.deepEqual(result.body, expected.body);
        }
        try {
            for (const expires of [ "2001-01-01 00:00:00", "invalid" ]) {
                await R.exec("UPDATE api_key SET expires = ? WHERE id = 1", [ expires ]);
                assert.equal((await call("whoami", writer)).status, 401);
            }
            await R.exec("UPDATE api_key SET expires = NULL, active = 0 WHERE id = 1");
            assert.equal((await call("whoami", writer)).status, 401);
            await R.exec("UPDATE api_key SET active = 1 WHERE id = 1");
            await R.exec("UPDATE user SET active = 0 WHERE id = 1");
            assert.equal((await call("whoami", writer)).status, 401);
        } finally {
            await R.exec("UPDATE api_key SET expires = NULL, active = 1 WHERE id = 1");
            await R.exec("UPDATE user SET active = 1 WHERE id = 1");
        }
        assert.equal((await call("whoami", writer)).status, 200);
    });

    it("returns a structured rate limit error on v1 and preserves the metrics response", async (t) => {
        t.mock.method(require("../../server/rate-limiter").apiThroughputRateLimiter, "removeTokens", async () => -1);
        const limited = await call("whoami", writer);
        assert.equal(limited.status, 429);
        assert.equal(limited.headers.get("retry-after"), "60");
        assert.deepEqual(limited.body.error, { code: "rate_limited", message: limited.body.msg });
        const scrape = await fetch(base + "/metrics", { headers: { Authorization: writer } });
        assert.equal(scrape.status, 429);
        assert.deepEqual(await scrape.json(), { ok: false, msg: limited.body.msg });
    });

    it("only toggles keys belonging to the signed-in account in a shared estate", async () => {
        const handlers = new Map();
        require("../../server/socket-handlers/api-key-socket-handler").apiKeySocketHandler({
            userID: 1, loginUserID: 2, on: (event, handler) => handlers.set(event, handler),
        });
        const active = (id) => R.getCell("SELECT active FROM api_key WHERE id = ?", [ id ]);
        const toggle = (event, id) => handlers.get(event)(id, (result) => assert.equal(result.ok, true));
        try {
            await toggle("disableAPIKey", 1);
            assert.equal(await active(1), 1);
            await toggle("disableAPIKey", 2);
            assert.equal(await active(2), 0);
            await R.exec("UPDATE api_key SET active = 0 WHERE id = 1");
            await toggle("enableAPIKey", 1);
            assert.equal(await active(1), 0);
            await toggle("enableAPIKey", 2);
            assert.equal(await active(2), 1);
        } finally {
            await R.exec("UPDATE api_key SET active = 1 WHERE id IN (1, 2)");
        }
    });

    it("never gives a missing principal or an unspecified permission write access", () => {
        for (const principal of [ undefined, {}, { readOnly: null }, { readOnly: true } ]) {
            let code;
            const res = {
                status: (value) => {
                    code = value;
                    return res;
                },
                json: () => {},
            };
            requireWrite({ principal }, res, () => assert.fail("unexpected write access"));
            assert.equal(code, 403);
        }
    });

    it("isolates concurrent principals and prevents caching account data", async () => {
        const [ first, second ] = await Promise.all([ call("whoami", writer), call("whoami", reader) ]);
        assert.deepEqual(first.body.data, { userID: 1, readOnly: false });
        assert.deepEqual(second.body.data, { userID: 2, readOnly: true });
        assert.equal(first.headers.get("cache-control"), "no-store");
        assert.equal(second.headers.get("cache-control"), "no-store");
    });

    it("does not expose parser excerpts or accept ambiguous resource IDs", async () => {
        for (const [ body, code ] of [ [ '{"password":private-value}', 400 ], [ JSON.stringify("private-value".repeat(10000)), 413 ] ]) {
            const result = await call("monitors", writer, "POST", body);
            assert.equal(result.status, code);
            assert.doesNotMatch(JSON.stringify(result.body), /private-value|SyntaxError|stack/);
        }
        for (const id of [ "1bad", "1.0", "1e0", "0", "-1", "9007199254740992" ]) {
            assert.equal((await call("monitors/" + id, writer, "PATCH", { interval: 60 })).status, 400);
        }
    });

    it("applies the shared cloud policy to drafts, probes, updates and resume while preserving self-hosted access", async (t) => {
        const draft = { type: "http", name: "local", url: base + "/health", active: false };
        const created = await call("monitors", writer, "POST", draft);
        assert.equal(created.status, 201);
        const id = created.body.data.id;
        const path = "monitors/" + id;
        const previous = process.env.UPTIME_GIZMO_CLOUD_PUBLIC_TARGETS;
        process.env.UPTIME_GIZMO_CLOUD_PUBLIC_TARGETS = "true";
        try {
            for (const operation of [ "monitors", "monitors/validate", "monitors/test" ]) {
                assert.equal((await call(operation, writer, "POST", draft)).status, 400);
            }
            const valid = { ...draft, url: "https://example.com/health" };
            assert.equal((await call("monitors/validate", writer, "POST", valid)).status, 200);
            for (const patch of [ { method: "POST" }, { proxyId: 4 }, { url: "https://127.0.0.1/" },
                { type: "port", hostname: "localhost", port: 443 }, { type: "real-browser" } ]) {
                assert.equal((await call("monitors/validate", writer, "POST", { ...valid, ...patch })).status, 400);
            }
            const lookup = t.mock.method(require("node:dns").promises, "lookup", async () => [ { address: "127.0.0.1", family: 4 } ]);
            const dns = await call("monitors/test", writer, "POST", { ...valid, url: "http://probe.example.com/" });
            assert.equal(dns.body.data.connected, false);
            assert.equal(lookup.mock.callCount(), 1);
            assert.equal((await call(path, writer, "PATCH", { active: true })).status, 400);
            const resumed = await call("monitors/resume", writer, "POST", { ids: [ id ] });
            assert.equal(resumed.body.data.summary.failed, 1);
            assert.equal(Boolean((await R.load("monitor", id)).active), false);
            assert.equal((await call("web3-networks", writer, "POST", { rpcUrl: base, name: "test" })).status, 403);
            assert.equal((await call(path + "/pause", writer, "POST", {})).status, 200);
        } finally {
            if (previous === undefined) {
                delete process.env.UPTIME_GIZMO_CLOUD_PUBLIC_TARGETS;
            } else {
                process.env.UPTIME_GIZMO_CLOUD_PUBLIC_TARGETS = previous;
            }
        }
        assert.equal((await call(path + "/validate", writer, "POST", {})).status, 200);
    });

    it("withholds credential-bearing URLs on write, read and preview without overwriting them", async () => {
        const url = "https://user:private-value@example.test/health";
        const created = await call("monitors", writer, "POST", { name: "Test", type: "http", active: false, url });
        assert.equal(created.status, 201);
        const path = "monitors/" + created.body.data.id;
        const results = [
            created, await call(path, reader), await call("monitors", reader),
            await call(path + "/validate", writer, "POST", {}), await call(path, writer, "PATCH", { name: "Updated" }),
        ];
        assert.equal(results[1].body.data.url, null);
        assert.doesNotMatch(JSON.stringify(results), /private-value/);
        assert.equal((await R.load("monitor", created.body.data.id)).url, url);
        for (const target of [ "https://example.test/?api_key=private-value", "https://example.test/api/push/private-value" ]) {
            const preview = await call("monitors/validate", writer, "POST", { name: "Test", type: "http", url: target });
            assert.equal(preview.body.data.monitor.url, null);
        }
        const normal = "https://example.test/view?region=EU&lang=zh";
        assert.equal((await call(path, writer, "PATCH", { url: normal })).body.data.url, normal);
    });
});
