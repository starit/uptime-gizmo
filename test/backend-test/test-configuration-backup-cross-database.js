const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { GenericContainer, Wait } = require("testcontainers");
const { MySqlContainer } = require("@testcontainers/mysql");
const { R, RedBeanNode } = require("redbean-node");

const { createConfigurationDocument } = require("../../server/configuration-backup/document");
const { TABLE_REGISTRY } = require("../../server/configuration-backup/registry");
const { replaceConfiguration } = require("../../server/configuration-backup/service");
const { internals: web3SocketInternals } = require("../../server/socket-handlers/web3-socket-handler");

/**
 * Open a production-compatible SQLite connection.
 * @param {string} filename database filename
 * @returns {import("knex").Knex} connection
 */
function sqlite(filename) {
    const Dialect = require("knex/lib/dialects/sqlite3/index.js");
    Dialect.prototype._driver = () => require("@louislam/sqlite3");
    return require("knex")({
        client: Dialect,
        connection: { filename },
        useNullAsDefault: true,
        pool: { min: 1, max: 1 },
    });
}

/**
 * Use mysql2 with production's no-timezone-conversion behaviour.
 * @param {object} connection connection fields
 * @returns {import("knex").Knex} connection
 */
function mysql(connection) {
    return require("knex")({
        client: "mysql2",
        connection: {
            ...connection,
            timezone: "Z",
            typeCast(field, next) {
                if (field.type === "DATETIME") {
                    return field.string();
                }
                return next();
            },
        },
        pool: { min: 0, max: 5 },
    });
}

/**
 * Upgrade a populated beta.5 schema before testing configuration transfers.
 * @param {import("knex").Knex} db connection
 * @param {string} engine identity prefix for this database
 * @returns {Promise<void>} nothing
 */
async function initialize(db, engine) {
    R.setup(db);
    await require("../../db/knex_init_db").createTables();
    const directory = path.join(__dirname, "../../db/knex_migrations");
    const lastBeta5 = "2026-08-29-0200-llm-monitor-credential.js";
    // These migrations sort before beta.5 but were added after beta.10.
    const laterMigrations = new Set([
        "2026-08-17-2359-kuma-metrics-only-api-keys.js",
        "2026-08-18-0000-sqlite-only-drop-analytics-type-check.js",
    ]);
    const migrations = fs.readdirSync(directory).filter((name) =>
        name.endsWith(".js") && name <= lastBeta5 && !laterMigrations.has(name)
    ).sort();
    assert.equal(migrations.at(-1), lastBeta5);
    await db.migrate.latest({
        migrationSource: {
            getMigrations: async () => migrations,
            getMigrationName: (name) => name,
            getMigration: (name) => require(path.join(directory, name)),
        },
    });
    await insertIdentity(db, `${engine}-admin`, `${engine}-password-hash`);
    const monitor = {
        id: 1,
        user_id: 1,
        name: "升级前 • paused",
        type: "http",
        active: 0,
        external_ref: "upgrade:paused",
        accepted_statuscodes_json: '["200-299"]',
        method: "GET",
        conditions: "[]",
        url: "https://example.invalid/health",
        created_date: "2026-09-04 00:00:00",
    };
    await db("monitor").insert(monitor);
    const stored = () => db("monitor").where({ id: monitor.id }).first();
    const before = await stored();
    assert.equal(Object.hasOwn(before, "web3_fallback_network_id"), false);

    await db.migrate.latest({ directory });
    const upgraded = await stored();
    for (const [column, value] of Object.entries(before)) {
        assert.deepEqual(upgraded[column], value, `${engine} changed monitor.${column}`);
    }
    assert.equal(upgraded.web3_fallback_network_id, null);
    assert.equal(upgraded.web3_fallback_network_ids, null);
    const [, repeated] = await db.migrate.latest({ directory });
    assert.deepEqual(repeated, [], "a second startup must not repeat migrations");
    assert.deepEqual(await stored(), upgraded);
    await db("monitor").where({ id: monitor.id }).delete();
}

/**
 * Add an identity that must never come from an archive.
 * @param {import("knex").Knex} db connection
 * @param {string} username username
 * @param {string} password password sentinel
 * @returns {Promise<void>} nothing
 */
async function insertIdentity(db, username, password) {
    await db("user").insert({
        id: 1,
        username,
        password,
        active: 1,
        timezone: "UTC",
        twofa_secret: `${username}-twofa`,
        twofa_status: 1,
        twofa_last_token: null,
        admin: 1,
    });
    await db("setting").insert({ key: "instanceOwnerId", value: "1", type: null });
}

/**
 * Return application table names for a MySQL-family connection.
 * @param {import("knex").Knex} db connection
 * @returns {Promise<string[]>} table names
 */
async function mysqlTableNames(db) {
    const rows = await db("information_schema.tables")
        .select("table_name")
        .whereRaw("table_schema = DATABASE()")
        .where({ table_type: "BASE TABLE" });
    return rows.map((row) => row.TABLE_NAME ?? row.table_name).sort();
}

describe("configuration archive across database engines", () => {
    test(
        "moves the same canonical configuration from SQLite to MariaDB and MySQL",
        { skip: !!process.env.CI && (process.platform !== "linux" || process.arch !== "x64") },
        async () => {
            const directory = fs.mkdtempSync(path.join(os.tmpdir(), "uptime-gizmo-config-cross-db-"));
            const source = sqlite(path.join(directory, "source.db"));
            let mariadbContainer;
            let mysqlContainer;
            let mariadb;
            let mysql8;

            try {
                [mariadbContainer, mysqlContainer] = await Promise.all([
                    new GenericContainer("mariadb:12")
                        .withEnvironment({
                            MYSQL_ROOT_PASSWORD: "root",
                            MYSQL_DATABASE: "kuma_test",
                            MYSQL_USER: "kuma",
                            MYSQL_PASSWORD: "kuma",
                        })
                        .withExposedPorts(3306)
                        .withWaitStrategy(Wait.forLogMessage("ready for connections", 2))
                        .withStartupTimeout(120000)
                        .start(),
                    new MySqlContainer("mysql:8.0").withStartupTimeout(120000).start(),
                ]);

                mariadb = mysql({
                    host: mariadbContainer.getHost(),
                    port: mariadbContainer.getMappedPort(3306),
                    user: "kuma",
                    password: "kuma",
                    database: "kuma_test",
                });
                mysql8 = mysql({
                    host: mysqlContainer.getHost(),
                    port: mysqlContainer.getPort(),
                    user: mysqlContainer.getUsername(),
                    password: mysqlContainer.getUserPassword(),
                    database: mysqlContainer.getDatabase(),
                });

                await initialize(source, "source");
                await initialize(mariadb, "mariadb");
                await initialize(mysql8, "mysql");

                for (const db of [mariadb, mysql8]) {
                    const actualTables = await mysqlTableNames(db);
                    assert.deepStrictEqual(
                        actualTables.filter((table) => !TABLE_REGISTRY[table]),
                        [],
                        "every MariaDB/MySQL table must be classified"
                    );
                    for (const [table, entry] of Object.entries(TABLE_REGISTRY)) {
                        if (entry.category === "configuration") {
                            assert.deepStrictEqual(
                                Object.keys(await db(table).columnInfo()).sort(),
                                [...entry.columns].sort(),
                                `${table} columns must be registered on every engine`
                            );
                        }
                    }
                }

                await source("setting").insert({
                    key: "serverTimezone",
                    value: '"Asia/Shanghai"',
                    type: "general",
                });
                await source("web3_network").insert([
                    {
                        id: 61,
                        user_id: 1,
                        name: "Primary RPC",
                        chain_id: "1",
                        rpc_url: "https://primary.example/v2/portable-primary-secret",
                        active: 1,
                        created_date: "2026-09-09 00:00:00",
                    },
                    {
                        id: 62,
                        user_id: 1,
                        name: "Fallback RPC",
                        chain_id: "1",
                        rpc_url: "https://fallback.example/v2/portable-fallback-secret",
                        active: 1,
                        created_date: "2026-09-09 00:00:00",
                    },
                ]);
                await source("monitor").insert({
                    id: 17,
                    name: "cross-engine monitor",
                    active: 1,
                    user_id: 1,
                    type: "http",
                    url: "https://example.com/health",
                    created_date: "2026-09-04 00:00:00",
                    basic_auth_pass: "portable-monitor-secret",
                });
                await source("monitor").insert({
                    id: 18,
                    name: "cross-engine Web3 fallback",
                    active: 1,
                    user_id: 1,
                    type: "web3-balance",
                    created_date: "2026-09-09 00:00:00",
                    web3_network_id: 61,
                    web3_fallback_network_id: 62,
                    web3_address: "0x0000000000000000000000000000000000000001",
                });
                await source("tag").insert({
                    id: 23,
                    name: "production",
                    color: "#2F9E68",
                    created_date: "2026-09-04 00:00:00",
                });
                await source("monitor_tag").insert({ id: 29, monitor_id: 17, tag_id: 23, value: "api" });
                await source("status_page").insert({
                    id: 31,
                    slug: "cross-engine-status",
                    title: "Cross-engine status",
                    description: "Portable status-page configuration",
                    icon: "/icon.svg",
                    theme: "auto",
                    published: 1,
                    search_engine_index: 0,
                    show_tags: 1,
                    password: "portable-status-page-password",
                    created_date: "2026-09-04 00:00:00",
                    modified_date: "2026-09-04 00:00:00",
                    footer_text: "Portable footer",
                    custom_css: ".status-page { color: #123456; }",
                    show_powered_by: 0,
                    show_certificate_expiry: 1,
                    auto_refresh_interval: 120,
                    show_only_last_heartbeat: 1,
                    rss_title: "Portable status feed",
                    icon_size: "lg",
                    icon_position: "top",
                    title_size: "lg",
                    title_font: "serif",
                    text_size: "lg",
                });
                await source("group").insert({
                    id: 37,
                    name: "Public services",
                    created_date: "2026-09-04 00:00:00",
                    public: 1,
                    active: 1,
                    weight: 10,
                    status_page_id: 31,
                });
                await source("monitor_group").insert({
                    id: 41,
                    monitor_id: 17,
                    group_id: 37,
                    weight: 20,
                    send_url: 1,
                    custom_url: "https://status.example.com/service",
                });
                await source("maintenance").insert({
                    id: 43,
                    title: "Portable maintenance",
                    description: "Planned work",
                    user_id: 1,
                    active: 1,
                    strategy: "manual",
                });
                await source("maintenance_status_page").insert({
                    id: 47,
                    status_page_id: 31,
                    maintenance_id: 43,
                });
                await source("incident").insert([
                    {
                        id: 53,
                        title: "Portable active incident",
                        content: "Investigating",
                        active: 1,
                        status_page_id: 31,
                    },
                    {
                        id: 54,
                        title: "Historical incident",
                        content: "Resolved",
                        active: 0,
                        status_page_id: 31,
                    },
                ]);
                await source("status_page_cname").insert({
                    id: 59,
                    status_page_id: 31,
                    domain: "status.example.com",
                });
                const document = await createConfigurationDocument(source, "sqlite-source");

                assert.strictEqual(document.resources.statusPages[0].password, "portable-status-page-password");
                assert.strictEqual(document.resources.groups[0].status_page_id, 31);
                assert.strictEqual(document.resources.monitorGroups[0].monitor_id, 17);
                assert.strictEqual(document.resources.maintenanceStatusPages[0].maintenance_id, 43);
                assert.strictEqual(document.resources.statusPageCnames[0].domain, "status.example.com");
                assert.deepStrictEqual(
                    document.resources.activeIncidents.map((incident) => incident.id),
                    [53]
                );
                assert.strictEqual(
                    document.resources.monitors.find((monitor) => monitor.id === 18).web3_fallback_network_id,
                    62
                );

                for (const [db, engine] of [
                    [mariadb, "mariadb"],
                    [mysql8, "mysql"],
                ]) {
                    await db("setting").insert([
                        { key: "jwtSecret", value: `"${engine}-jwt"`, type: null },
                        { key: "trustProxy", value: "true", type: "general" },
                    ]);
                    await db("api_key").insert({
                        key: `${engine}-personal-api-key`,
                        name: engine,
                        user_id: 1,
                        active: 1,
                    });

                    await replaceConfiguration(db, document);

                    const roundTrip = await createConfigurationDocument(db, `${engine}-target`);
                    assert.deepStrictEqual(roundTrip.resources, document.resources);
                    assert.strictEqual(
                        (await db("monitor").where({ id: 18 }).first()).web3_fallback_network_id,
                        62
                    );
                    assert.strictEqual((await db("user").first()).password, `${engine}-password-hash`);
                    assert.strictEqual((await db("user").first()).twofa_secret, `${engine}-admin-twofa`);
                    assert.strictEqual((await db("user").first()).admin, 1);
                    assert.strictEqual((await db("api_key").first()).key, `${engine}-personal-api-key`);
                    assert.strictEqual(
                        (await db("setting").where({ key: "jwtSecret" }).first()).value,
                        `"${engine}-jwt"`
                    );
                    assert.strictEqual((await db("setting").where({ key: "trustProxy" }).first()).value, "true");
                }

                await mysql8("monitor").where({ id: 17 }).update({ name: "configuration exported by MySQL" });
                const mysqlDocument = await createConfigurationDocument(mysql8, "mysql-source");
                await replaceConfiguration(source, mysqlDocument);
                assert.deepStrictEqual(
                    (await createConfigurationDocument(source, "sqlite-target")).resources,
                    mysqlDocument.resources,
                    "a MySQL export must import back into SQLite"
                );
                assert.strictEqual((await source("user").first()).password, "source-password-hash");

                for (const db of [mariadb, mysql8]) {
                    const redbean = new RedBeanNode();
                    redbean.setup(db);
                    redbean.freeze(true);
                    const result = await web3SocketInternals.deleteNetworkAndReassign(
                        redbean,
                        await redbean.load("web3_network", 61)
                    );
                    assert.strictEqual(result.promotedMonitors, 1);
                    const promotedMonitor = await db("monitor").where({ id: 18 }).first();
                    assert.strictEqual(promotedMonitor.web3_network_id, 62);
                    assert.strictEqual(promotedMonitor.web3_fallback_network_id, null);
                }
            } finally {
                await Promise.allSettled([source.destroy(), mariadb?.destroy(), mysql8?.destroy()]);
                await Promise.allSettled([mariadbContainer?.stop(), mysqlContainer?.stop()]);
                fs.rmSync(directory, { recursive: true, force: true });
            }
        }
    );
});
