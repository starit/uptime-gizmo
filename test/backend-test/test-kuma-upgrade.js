const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { R } = require("redbean-node");
const Database = require("../../server/database");
const Dialect = require("knex/lib/dialects/sqlite3/index.js");
const directory = path.resolve(Database.knexMigrationsPath);
const kuma251 = "2026-08-18-0000-sqlite-only-drop-analytics-type-check.js";
const metricsOnly = "2026-08-17-2359-kuma-metrics-only-api-keys.js";

beforeEach(async (t) => {
    t.mock.method(Dialect.prototype, "_driver", () => require("@louislam/sqlite3"));
    const db = require("knex")({
        client: Dialect,
        connection: { filename: ":memory:" },
        useNullAsDefault: true,
        pool: { min: 1, max: 1 },
    });
    t.after(() => db.destroy());
    R.setup(db);
    Database.dbConfig = { type: "sqlite" };
    t.mock.method(Database, "patchSqlite", async () => {});
    t.mock.method(Database, "migrateAggregateTable", async () => {});
    await db.raw("PRAGMA foreign_keys = ON");
});

/**
 * Build the schema and migration history of the version being upgraded.
 * @param {function(string): boolean} include Select migrations from that version
 * @returns {Promise<string[]>} Applied migration filenames
 */
async function initializeSchema(include) {
    await require("../../db/knex_init_db").createTables();
    const migrations = fs.readdirSync(directory).filter((name) => name.endsWith(".js") && include(name)).sort();
    await R.knex.migrate.latest({
        migrationSource: {
            getMigrations: async () => migrations,
            getMigrationName: (name) => name,
            getMigration: (name) => require(path.join(directory, name)),
        },
    });
    await R.knex("user").insert({ id: 1, username: "fixture", active: 1 });
    return migrations;
}

for (const version of ["2.5.0", "2.5.1"]) {
    test(`Kuma ${version} upgrades once and preserves status page data`, async () => {
        const db = R.knex;
        const migrations = await initializeSchema((name) =>
            name <= "2026-07-22-0000-fix-stat-daily-overflow.js" || (version === "2.5.1" && name === kuma251)
        );
        assert.equal(migrations.length, version === "2.5.1" ? 55 : 54);
        await db("api_key").insert([
            { id: 1, key: "fixture-a", name: "first", user_id: 1, active: 1 },
            { id: 2, key: "fixture-b", name: "second", user_id: 1, active: 0 },
        ]);
        const keys = await db("api_key").orderBy("id");
        const analytics = [version === "2.5.1" ? "custom" : "umami", null];
        await db("status_page").insert(analytics.map((value, index) => ({
            id: index + 1, slug: "page-" + index, title: "状态", icon: "/icon.svg", theme: "auto", analytics_type: value,
        })));
        await db("status_page_cname").insert({ status_page_id: 1, domain: "example.invalid" });
        await Database.patch();
        assert.deepEqual(await db("status_page").orderBy("id").pluck("analytics_type"), analytics);
        assert.deepEqual(await db("status_page_cname").pluck("status_page_id"), [1]);
        assert.equal((await db("user").first()).admin, 1);
        assert.ok(await db.schema.hasColumn("monitor", "external_ref"));
        for (const key of keys) {
            const migrated = await db("api_key").where({ id: key.id }).first();
            assert.equal(migrated.metrics_only, 1);
            for (const [column, value] of Object.entries(key)) {
                assert.equal(migrated[column], value);
            }
        }
        await db("api_key").insert({ id: 3, key: "fixture-c", name: "new", user_id: 1, read_only: 0 });
        await db("status_page").where({ id: 2 }).update({ analytics_type: "custom" });
        const history = await db("knex_migrations").orderBy("id").select();
        assert.equal(history.filter((row) => row.name === kuma251).length, 1);
        await Database.patch();
        assert.deepEqual(await db("knex_migrations").orderBy("id").select(), history);
        assert.deepEqual(await db("api_key").orderBy("id").pluck("metrics_only"), [1, 1, 0]);
        assert.deepEqual(await db.raw("PRAGMA foreign_key_check"), []);
    });
}

test("an existing Gizmo database keeps both read-only and writable management keys", async () => {
    const db = R.knex;
    await initializeSchema((name) => name !== metricsOnly && name !== kuma251);
    await db("api_key").insert([
        { id: 1, key: "fixture-a", name: "Prometheus", user_id: 1, read_only: 0, created_date: "2020-01-01 00:00:00" },
        { id: 2, key: "fixture-b", name: "reader", user_id: 1, read_only: 1, created_date: "2020-01-01 00:00:00" },
    ]);
    const keys = await db("api_key").orderBy("id");
    await Database.patch();
    await Database.patch();
    assert.deepEqual(await db("api_key").orderBy("id"), keys.map((key) => ({ ...key, metrics_only: 0 })));
});

test("unknown migrations stop startup before legacy patches or schema writes", async () => {
    const db = R.knex;
    await db.schema.createTable("knex_migrations", (table) => table.string("name"));
    await db("knex_migrations").insert({ name: "future.js" });
    const changes = () => db.raw("SELECT total_changes() AS changes");
    const before = await changes();
    await assert.rejects(Database.patch(), /Missing migration files.*future\.js/);
    assert.equal(Database.patchSqlite.mock.callCount(), 0);
    assert.equal(Database.migrateAggregateTable.mock.callCount(), 0);
    assert.equal(await db.schema.hasTable("knex_migrations_lock"), false);
    assert.deepEqual(await changes(), before);
    assert.deepEqual(await db.raw("PRAGMA foreign_keys"), [{ foreign_keys: 1 }]);
});

test("Knex failures propagate and restore SQLite foreign keys", async (t) => {
    const error = new Error("the following files are missing: late.js");
    t.mock.method(Object.getPrototypeOf(R.knex.migrate), "latest", async () => {
        assert.deepEqual(await R.knex.raw("PRAGMA foreign_keys"), [{ foreign_keys: 0 }]);
        throw error;
    });
    await assert.rejects(Database.patch(), error);
    assert.equal(Database.migrateAggregateTable.mock.callCount(), 0);
    assert.deepEqual(await R.knex.raw("PRAGMA foreign_keys"), [{ foreign_keys: 1 }]);
});
