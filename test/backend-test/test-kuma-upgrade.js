const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { R } = require("redbean-node");
const Database = require("../../server/database");
const Dialect = require("knex/lib/dialects/sqlite3/index.js");
const directory = path.resolve(Database.knexMigrationsPath);
const kuma251 = "2026-08-18-0000-sqlite-only-drop-analytics-type-check.js";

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

for (const version of ["2.5.0", "2.5.1"]) {
    test(`Kuma ${version} upgrades once and preserves status page data`, async () => {
        const db = R.knex;
        await require("../../db/knex_init_db").createTables();
        const migrations = fs.readdirSync(directory).filter((name) =>
            name.endsWith(".js") && (name <= "2026-07-22-0000-fix-stat-daily-overflow.js" ||
            (version === "2.5.1" && name === kuma251))
        ).sort();
        assert.equal(migrations.length, version === "2.5.1" ? 55 : 54);
        await db.migrate.latest({
            migrationSource: {
                getMigrations: async () => migrations,
                getMigrationName: (name) => name,
                getMigration: (name) => require(path.join(directory, name)),
            },
        });
        await db("user").insert({ id: 1, username: "fixture", active: 1 });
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
        await db("status_page").where({ id: 2 }).update({ analytics_type: "custom" });
        const history = await db("knex_migrations").orderBy("id").select();
        assert.equal(history.filter((row) => row.name === kuma251).length, 1);
        await Database.patch();
        assert.deepEqual(await db("knex_migrations").orderBy("id").select(), history);
        assert.deepEqual(await db.raw("PRAGMA foreign_key_check"), []);
    });
}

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
