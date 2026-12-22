// Keep Kuma 2.5.1's filename so databases that already applied it skip this step.
/**
 * SQLite can retain an inline CHECK after Knex alters an enum to a string.
 * Replace only the column in the migration transaction, preserving child rows.
 * @param {import("knex").Knex} knex Database connection
 * @param {Function} definition Build the replacement column
 * @returns {Promise<void>}
 */
async function replaceAnalyticsType(knex, definition) {
    if (knex.client.dialect !== "sqlite3") {
        return;
    }
    await knex.raw("ALTER TABLE status_page RENAME COLUMN analytics_type TO old_analytics_type");
    await knex.schema.alterTable("status_page", (table) => {
        definition(table).nullable().defaultTo(null);
    });
    await knex("status_page").update({ analytics_type: knex.ref("old_analytics_type") });
    await knex.raw("ALTER TABLE status_page DROP COLUMN old_analytics_type");
}

exports.up = (knex) => replaceAnalyticsType(knex, (table) => table.string("analytics_type"));

exports.down = (knex) => replaceAnalyticsType(knex, (table) =>
    table.enu("analytics_type", ["google", "umami", "plausible", "matomo", "rybbit"])
);
