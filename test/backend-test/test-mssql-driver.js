const { test } = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const { once } = require("node:events");
const { ConnectionPool } = require("mssql");

test("MSSQL driver starts the pre-login handshake on supported Node versions", async (t) => {
    let received = false;
    const server = net.createServer((socket) => {
        socket.once("data", () => {
            received = true;
            socket.end();
        });
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());

    // End the exchange before authentication. A driver startup error must
    // not be mistaken for the expected connection failure.
    const pool = new ConnectionPool({
        server: "127.0.0.1",
        port: server.address().port,
        connectionTimeout: 3000,
    });
    t.after(() => pool.close());
    await assert.rejects(pool.connect());
    assert.ok(received, "driver did not reach the pre-login exchange");
});
