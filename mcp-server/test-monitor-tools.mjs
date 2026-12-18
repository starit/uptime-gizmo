import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import router from "../server/routers/v1-router.js";

const spec = router.internals.buildOpenAPI();

for (const mode of [ "writer", "reader", "legacy" ]) {
    test("monitor tools over stdio: " + mode, async (t) => {
        const calls = [];
        const server = createServer(async (req, res) => {
            res.setHeader("content-type", "application/json");
            if (req.url === "/api/v1/whoami") {
                res.end(JSON.stringify({ ok: true, data: { readOnly: mode === "reader" } }));
            } else if (req.url === "/api/v1/openapi.json") {
                if (mode === "legacy") {
                    res.statusCode = 404;
                }
                res.end(JSON.stringify(spec));
            } else {
                let text = "";
                for await (const chunk of req) {
                    text += chunk;
                }
                calls.push([ req.method, req.url, JSON.parse(text) ]);
                res.end(JSON.stringify({ ok: true, data: { id: 17 } }));
            }
        });
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const client = new Client({ name: "test", version: "1" });
        t.after(async () => {
            await client.close();
            server.closeAllConnections();
            await new Promise((resolve) => server.close(resolve));
        });
        await client.connect(new StdioClientTransport({
            command: process.execPath,
            args: [ fileURLToPath(new URL("./index.mjs", import.meta.url)) ],
            env: {
                UPTIME_GIZMO_URL: "http://127.0.0.1:" + server.address().port,
                UPTIME_GIZMO_API_KEY: "test-only",
            },
        }));
        const { tools } = await client.listTools();
        const schemas = new Map(tools.map(({ name, inputSchema }) => [ name, inputSchema.properties ]));
        if (mode !== "writer") {
            assert.equal(schemas.has("create_monitor"), mode === "legacy");
            for (const name of [ "update_monitors", "validate_monitor", "test_monitor_connection" ]) {
                assert.ok(!schemas.has(name));
            }
            return;
        }
        const create = schemas.get("create_monitor");
        const update = schemas.get("update_monitor");
        assert.deepEqual(create.type.enum, router.internals.API_MONITOR_TYPES);
        for (const [ name, field ] of Object.entries(router.internals.MONITOR_FIELDS)) {
            assert.equal(Object.hasOwn(create, name), Boolean(field.writable), name);
            assert.equal(Object.hasOwn(update, name), name === "id" || Boolean(field.writable && !field.createOnly), name);
        }
        assert.ok(!schemas.get("update_monitors").patch.properties.bearerToken);
        const draft = { name: "MQTT", type: "mqtt", hostname: "broker.test", port: 1883, mqttTopic: "status" };
        const patch = { mqttTopic: "updated" };
        const batch = { ids: [ 17 ], patch: { interval: 120 }, dryRun: true };
        for (const [ name, args, method, path, body ] of [
            [ "validate_monitor", draft, "POST", "/validate", draft ],
            [ "create_monitor", draft, "POST", "", draft ],
            [ "update_monitor", { id: 17, ...patch }, "PATCH", "/17", patch ],
            [ "test_monitor_connection", { id: 17 }, "POST", "/17/test", {} ],
            [ "update_monitors", batch, "POST", "/batch", batch ],
        ]) {
            const result = await client.callTool({ name, arguments: args });
            assert.ok(!result.isError);
            assert.deepEqual(calls.pop(), [ method, "/api/v1/monitors" + path, body ]);
        }
    });
}
