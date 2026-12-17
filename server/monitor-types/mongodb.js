const { MonitorType } = require("./monitor-type");
const { UP } = require("../../src/util");
const { MongoClient } = require("mongodb");
const jsonata = require("jsonata");

/**
 * Driver 4 ignored these flags, but driver 7 rejects saved URIs containing them.
 * Keep the host list and all other options, including repeated tags, verbatim.
 * @param {string} uri Stored MongoDB connection string
 * @returns {string} Connection string for the current driver
 */
function stripLegacyOptions(uri) {
    const queryStart = uri.indexOf("?");
    if (queryStart === -1) {
        return uri;
    }

    const options = uri.slice(queryStart + 1).split("&");
    const remaining = options.filter((option) => !/^(useNewUrlParser|useUnifiedTopology)=(true|false)$/i.test(option));
    if (remaining.length === options.length) {
        return uri;
    }
    return uri.slice(0, queryStart) + (remaining.length ? "?" + remaining.join("&") : "");
}

class MongodbMonitorType extends MonitorType {
    name = "mongodb";

    /**
     * @inheritdoc
     */
    async check(monitor, heartbeat, _server) {
        let command = { ping: 1 };
        if (monitor.databaseQuery) {
            command = JSON.parse(monitor.databaseQuery);
        }

        let result = await this.runMongodbCommand(monitor.databaseConnectionString, command);

        if (result["ok"] !== 1) {
            throw new Error("MongoDB command failed");
        } else {
            heartbeat.msg = "Command executed successfully";
        }

        if (monitor.jsonPath) {
            let expression = jsonata(monitor.jsonPath);
            result = await expression.evaluate(result);
            if (result) {
                heartbeat.msg = "Command executed successfully and the jsonata expression produces a result.";
            } else {
                throw new Error("Queried value not found.");
            }
        }

        if (monitor.expectedValue) {
            if (result.toString() === monitor.expectedValue) {
                heartbeat.msg = "Command executed successfully and expected value was found";
            } else {
                throw new Error(
                    "Query executed, but value is not equal to expected value, value was: [" +
                        JSON.stringify(result) +
                        "]"
                );
            }
        }

        heartbeat.status = UP;
    }

    /**
     * Connect to and run MongoDB command on a MongoDB database
     * @param {string} connectionString The database connection string
     * @param {object} command MongoDB command to run on the database
     * @returns {Promise<(string[] | object[] | object)>} Response from server
     */
    async runMongodbCommand(connectionString, command) {
        const client = await MongoClient.connect(stripLegacyOptions(connectionString));
        try {
            return await client.db().command(command);
        } finally {
            await client.close();
        }
    }
}

module.exports = {
    MongodbMonitorType,
};
