const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const dns = require("node:dns");
const { Db, MongoClient, MongoParseError } = require("mongodb");
const { MongodbMonitorType } = require("../../../server/monitor-types/mongodb");
const { UP } = require("../../../src/util");

describe("MongoDB Monitor", () => {
    const monitor = new MongodbMonitorType();

    // Use the installed driver's real URI parser and DB selection without opening sockets.
    test("saved replica set URIs keep encoded options and repeated read preference tags", async (t) => {
        const uri =
            "mongodb://a.example.test,b.example.test/metrics?useNewUrlParser=true&replicaSet=rs0" +
            "&readPreference=secondaryPreferred&readPreferenceTags=dc:one&USEUNIFIEDTOPOLOGY=false" +
            "&readPreferenceTags=dc:two&appName=Gizmo%20%26%20Co";
        t.mock.method(MongoClient.prototype, "connect", async function () {
            assert.equal(this.options.hosts.length, 2);
            assert.equal(this.options.replicaSet, "rs0");
            assert.equal(this.options.appName, "Gizmo & Co");
            assert.deepEqual(
                this.options.readPreference.tags.map((tag) => tag.dc),
                ["one", "two"]
            );
            return this;
        });
        t.mock.method(Db.prototype, "command", async function (command) {
            assert.equal(this.databaseName, "metrics");
            assert.deepEqual(command, { ping: 1 });
            return { ok: 1 };
        });

        const heartbeat = {};
        await monitor.check({ databaseConnectionString: uri }, heartbeat);
        assert.equal(heartbeat.status, UP);
    });

    test("SRV keeps TLS enabled and custom commands support JSONata comparisons", async (t) => {
        t.mock.method(MongoClient.prototype, "connect", async function () {
            assert.equal(this.options.srvHost, "cluster.example.test");
            assert.equal(this.options.tls, true);
            return this;
        });
        t.mock.method(Db.prototype, "command", async (command) => {
            assert.deepEqual(command, { count: "checks" });
            return { ok: 1, n: 3 };
        });

        const heartbeat = {};
        await monitor.check(
            {
                databaseConnectionString: "mongodb+srv://cluster.example.test/metrics?useUnifiedTopology=true",
                databaseQuery: JSON.stringify({ count: "checks" }),
                jsonPath: "n",
                expectedValue: "3",
            },
            heartbeat
        );
        assert.equal(heartbeat.status, UP);
    });

    test("SRV refuses records outside the parent domain before opening a connection", async (t) => {
        t.mock.method(dns.promises, "resolve", async (host, type) => {
            if (type === "TXT") {
                return [["authSource=admin"]];
            }
            assert.equal(type, "SRV");
            assert.equal(host, "_mongodb._tcp.cluster.example.test");
            return [{ name: "db.other.test", port: 27017, priority: 0, weight: 0 }];
        });

        const uri = "mongodb+srv://cluster.example.test/metrics?useNewUrlParser=true&serverSelectionTimeoutMS=500";
        await assert.rejects(monitor.check({ databaseConnectionString: uri }, {}), {
            name: "MongoAPIError",
            message: /parent URI/,
        });
    });

    test("unknown options still fail driver validation", async () => {
        const uri = "mongodb://db.example.test/?useNewUrlParser=true&unknownOption=true";
        await assert.rejects(monitor.check({ databaseConnectionString: uri }, {}), MongoParseError);
    });

    test("a rejected command closes the client and propagates the error", async (t) => {
        const close = t.mock.fn(async () => {});
        t.mock.method(MongoClient, "connect", async () => ({
            db: () => ({
                command: async () => {
                    throw new Error("Command denied");
                },
            }),
            close,
        }));

        await assert.rejects(
            monitor.check({ databaseConnectionString: "mongodb://db.example.test" }, {}),
            /Command denied/
        );
        assert.equal(close.mock.callCount(), 1);
    });
});
