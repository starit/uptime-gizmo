const { describe, it } = require("node:test");
const assert = require("node:assert");
const router = require("../../server/routers/v1-router");
const { v1ApiAuth: apiAuth, requireWrite } = require("../../server/auth");

/**
 * Inspect actual Express registrations, including routes built from tables.
 * @returns {object[]} all operations with their middleware in execution order
 */
function collectRoutes() {
    return router.stack.filter((layer) => layer.route).flatMap(({ route }) =>
        Object.keys(route.methods).map((method) => ({
            method,
            path: route.path,
            handlers: route.stack.filter((layer) => !layer.method || layer.method === method).map((layer) => layer.handle),
        }))
    );
}

/*
 * Routes that are public on purpose. A caller has to be able to discover what
 * credentials are for before it holds any, so the description of the API is
 * readable without one. It describes shapes, never data.
 */
const INTENTIONALLY_PUBLIC = [ "/api/v1/openapi.json" ];

describe("v1 router guards", () => {
    const routes = collectRoutes();

    it("registers at least one route", () => {
        assert.ok(routes.length > 0, "no routes parsed; the matcher is probably stale");
    });

    it("puts every route behind apiAuth", () => {
        const unguarded = routes
            .filter((route) => !INTENTIONALLY_PUBLIC.includes(route.path))
            .filter((route) => !route.handlers.slice(0, -1).includes(apiAuth))
            .map((route) => `${route.method.toUpperCase()} ${route.path}`);

        assert.deepStrictEqual(unguarded, [], "these routes are reachable without authentication");
    });

    it("puts every mutating route behind requireWrite", () => {
        const mutating = routes.filter((route) => route.method !== "get");
        const unguarded = mutating
            .filter((route) => !route.handlers.slice(0, -1).includes(requireWrite))
            .map((route) => `${route.method.toUpperCase()} ${route.path}`);

        assert.deepStrictEqual(unguarded, [], "a read-only key could call these");
    });

    it("keeps every route under the versioned prefix", () => {
        const stray = routes
            .filter((route) => !route.path.startsWith("/api/v1/"))
            .map((route) => `${route.method.toUpperCase()} ${route.path}`);

        assert.deepStrictEqual(stray, [], "these escape the versioned contract");
    });

    it("wraps every async handler so a rejection cannot escape", () => {
        const unwrapped = routes
            .filter((route) => route.handlers.at(-1).constructor.name === "AsyncFunction")
            .map((route) => `${route.method.toUpperCase()} ${route.path}`);

        assert.deepStrictEqual(unwrapped, [], "an unhandled rejection here would take the process down");
    });
});

/*
 * The OpenAPI document is generated so it cannot describe a field the code
 * lacks. That guarantee does not extend to routes: a route added without a
 * matching entry is simply undocumented, and an agent discovering this API
 * through the document would never find it. So the two are compared.
 */
describe("v1 OpenAPI coverage", () => {
    const { internals } = require("../../server/routers/v1-router");
    const spec = internals.buildOpenAPI();
    const routes = collectRoutes();

    it("documents every route", () => {
        const undocumented = routes
            .filter((route) => !INTENTIONALLY_PUBLIC.includes(route.path))
            .filter((route) => {
                // Express uses :id, OpenAPI uses {id}.
                const asSpecPath = route.path.replace(/:(\w+)/g, "{$1}");
                return !spec.paths[asSpecPath]?.[route.method];
            })
            .map((route) => `${route.method.toUpperCase()} ${route.path}`);

        assert.deepStrictEqual(undocumented, [], "these exist but the document does not mention them");
    });

    it("describes the success and error envelopes on every operation", () => {
        const error = spec.components.schemas.ApiError;
        assert.deepStrictEqual(error.required, [ "ok", "error" ]);
        assert.deepStrictEqual(error.properties.error.required, [ "code", "message" ]);
        for (const [ path, methods ] of Object.entries(spec.paths)) {
            for (const [ method, { responses } ] of Object.entries(methods)) {
                const label = method + " " + path;
                assert.ok(responses[200] || responses[201], label);
                assert.ok(responses[401] && responses[429].headers["Retry-After"], label);
                if (method !== "get") {
                    assert.ok(responses[403], label);
                }
                for (const [ status, response ] of Object.entries(responses)) {
                    const schema = response.content?.["application/json"]?.schema;
                    assert.ok(schema, label + " " + status);
                    if (status.startsWith("2")) {
                        assert.ok(schema.properties.data, label);
                        assert.deepStrictEqual(schema.properties.ok.enum, [ true ], label);
                    } else {
                        assert.strictEqual(schema.$ref, "#/components/schemas/ApiError", label);
                    }
                }
            }
        }
    });

    it("describes pagination, replay, change windows and the distinct deletion shapes", () => {
        const fields = (operation, status = 200) => operation.responses[status].content["application/json"].schema.properties;
        const monitors = spec.paths["/api/v1/monitors"];
        assert.deepStrictEqual(fields(monitors.get).page.required, [ "limit", "hasMore", "nextCursor" ]);
        assert.deepStrictEqual(fields(monitors.post).replayed.enum, [ true ]);
        assert.strictEqual(fields(monitors.post, 201).replayed, undefined);
        assert.ok(fields(spec.paths["/api/v1/changes"].get).window.properties.truncated);
        assert.strictEqual(fields(spec.paths["/api/v1/tags/{id}"].delete).data.properties.deleted.type, "integer");
        assert.strictEqual(fields(spec.paths["/api/v1/monitors/{id}"].delete).data.properties.deleted.type, "array");
    });

    it("does not document a route that is missing", () => {
        const registered = new Set(
            routes.map((route) => `${route.method} ${route.path.replace(/:(\w+)/g, "{$1}")}`)
        );
        const phantom = [];

        for (const [ path, methods ] of Object.entries(spec.paths)) {
            for (const method of Object.keys(methods)) {
                if (!registered.has(`${method} ${path}`)) {
                    phantom.push(`${method.toUpperCase()} ${path}`);
                }
            }
        }

        assert.deepStrictEqual(phantom, [], "the document promises these but they are not registered");
    });
});
