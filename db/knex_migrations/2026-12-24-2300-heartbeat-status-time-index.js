const indexName = "monitor_status_time_index";
const columns = [ "monitor_id", "status", "time" ];

exports.up = async function (knex) {
    // MySQL and MariaDB can commit the index before Knex records the migration.
    if (knex.client.dialect === "mysql") {
        const existing = await knex("information_schema.statistics")
            .where({ table_schema: knex.raw("DATABASE()"), table_name: "heartbeat", index_name: indexName })
            .first("index_name");
        if (existing) {
            return;
        }
    }

    await knex.schema.alterTable("heartbeat", (table) => {
        table.index(columns, indexName);
    });
};

exports.down = async function (knex) {
    await knex.schema.alterTable("heartbeat", (table) => {
        table.dropIndex(columns, indexName);
    });
};
