/*
 * Intentionally runs before 2026-08-18-0000-user-admin-and-readonly-api-key.
 * Kuma has no read_only column. Once Gizmo has added it, keys may have been
 * issued for management and there is no reliable per-key origin to backfill.
 * Knex also runs this pending migration on already upgraded databases.
 */
exports.up = async function (knex) {
    const hasManagementKeys = await knex.schema.hasColumn("api_key", "read_only");

    // MariaDB can commit the ALTER before the migration is recorded.
    if (!(await knex.schema.hasColumn("api_key", "metrics_only"))) {
        await knex.schema.alterTable("api_key", (table) => {
            table.boolean("metrics_only").notNullable().defaultTo(false);
        });
    }

    if (!hasManagementKeys) {
        await knex("api_key").update({ metrics_only: true });
    }
};

exports.down = function (knex) {
    return knex.schema.alterTable("api_key", (table) => {
        table.dropColumn("metrics_only");
    });
};
