const { describe, test, before } = require("node:test");
const assert = require("node:assert");
const { TCPMonitorType } = require("../../../server/monitor-types/tcp");
const { UP, PENDING } = require("../../../src/util");
const net = require("net");
const tls = require("node:tls");
const { once } = require("node:events");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

describe("TCP Monitor", { timeout: 30000 }, () => {
    let credentials;
    const connect = tls.connect;

    // Use an ephemeral certificate instead of checking a private key into Git.
    before(() => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gizmo-tls-"));
        try {
            const key = path.join(dir, "key.pem");
            const cert = execFileSync("openssl", [
                "req", "-x509", "-nodes", "-newkey", "rsa:2048", "-days", "1",
                "-subj", "/CN=localhost", "-keyout", key,
            ], { stdio: [ "ignore", "pipe", "pipe" ], timeout: 10000 });
            credentials = { cert, key: fs.readFileSync(key) };
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    /**
     * Start a loopback server on an OS-assigned port and close all sockets after the test.
     * @param {import("node:test").TestContext} t test context
     * @param {net.Server} server fixture server
     * @returns {Promise<number>} listening port
     */
    async function listen(t, server) {
        const sockets = new Set();
        server.on("connection", socket => {
            sockets.add(socket);
            socket.on("close", () => sockets.delete(socket));
        });
        server.listen(0, "localhost");
        await once(server, "listening");
        t.after(() => {
            for (const socket of sockets) {
                socket.destroy();
            }
            if (server.listening) {
                server.close();
            }
        });
        return server.address().port;
    }

    /**
     * Exchange the plaintext greeting, then upgrade the same connection to TLS.
     * @param {string} protocol smtp or xmpp
     * @returns {net.Server} local STARTTLS server
     */
    function startTlsServer(protocol) {
        const secureContext = tls.createSecureContext(credentials);
        const smtp = protocol === "smtp";
        return net.createServer(socket => {
            // The initial TCP latency probe can close without reading the greeting.
            socket.on("error", error => {
                if (socket.bytesRead || ![ "ECONNRESET", "EPIPE" ].includes(error.code)) {
                    throw error;
                }
            });
            if (smtp) {
                socket.write("220 ESMTP ready\r\n");
            }
            socket.once("data", greeting => {
                assert.match(greeting.toString(), smtp ? /^EHLO / : /^<stream:stream/);
                socket.write(smtp ? "250-STARTTLS\r\n250 OK\r\n" : "<starttls/>");
                socket.once("data", command => {
                    assert.match(command.toString(), smtp ? /^STARTTLS/ : /^<starttls/);
                    socket.write(smtp ? "220 Ready to start TLS\r\n" : "<proceed/>");
                    new tls.TLSSocket(socket, { secureContext, isServer: true });
                });
            });
        });
    }

    test("check() reports reachable and closed TCP ports", async (t) => {
        const server = net.createServer();
        const port = await listen(t, server);
        const monitor = { hostname: "localhost", port, isEnabledExpiryNotification: () => false };
        const heartbeat = { status: PENDING };
        const tcp = new TCPMonitorType();
        await tcp.check(monitor, heartbeat, {});
        assert.strictEqual(heartbeat.status, UP);
        server.close();
        await once(server, "close");
        await assert.rejects(tcp.check(monitor, {}, {}), /Connection failed/);
    });

    for (const protocol of [ "tls", "smtp", "xmpp" ]) {
        test("checks a trusted " + protocol + " certificate over loopback", async (t) => {
            const server = protocol === "tls" ? tls.createServer(credentials) : startTlsServer(protocol);
            const port = await listen(t, server);
            t.mock.method(tls, "connect", options => connect({ ...options, ca: credentials.cert }));
            const heartbeat = { status: PENDING };
            const handleTlsInfo = t.mock.fn();
            await new TCPMonitorType().check({
                hostname: "localhost", port, smtpSecurity: protocol === "tls" ? "secure" : "starttls",
                isEnabledExpiryNotification: () => true, handleTlsInfo,
            }, heartbeat, {});
            assert.strictEqual(heartbeat.status, UP);
            assert.strictEqual(handleTlsInfo.mock.callCount(), 1);
            assert.strictEqual(handleTlsInfo.mock.calls[0].arguments[0].valid, true);
        });
    }

    test("rejects an untrusted TLS certificate", async (t) => {
        const port = await listen(t, tls.createServer(credentials));
        await assert.rejects(new TCPMonitorType().check({
            hostname: "localhost", port, smtpSecurity: "secure", isEnabledExpiryNotification: () => true,
        }, {}, {}), /self.signed certificate/i);
    });

    test("rejects a STARTTLS certificate for the wrong hostname", async (t) => {
        const port = await listen(t, startTlsServer("smtp"));
        t.mock.method(tls, "connect", options => connect({ ...options, ca: credentials.cert, servername: "other.invalid" }));
        await assert.rejects(new TCPMonitorType().check({
            hostname: "localhost", port, smtpSecurity: "starttls", isEnabledExpiryNotification: () => true,
        }, {}, {}), /does not match certificate/);
    });

    test("rejects a successful handshake when a TLS alert is expected", async (t) => {
        const port = await listen(t, tls.createServer(credentials));
        t.mock.method(tls, "connect", options => connect({ ...options, ca: credentials.cert }));
        await assert.rejects(new TCPMonitorType().check({
            hostname: "localhost", port, expected_tls_alert: "certificate_required", timeout: 5,
            isEnabledExpiryNotification: () => false, getIgnoreTls: () => false,
        }, {}, {}), /Expected TLS alert 'certificate_required' but connection succeeded/);
    });

    test("public SMTP TLS certificate", { skip: process.env.TEST_EXTERNAL !== "1", timeout: 15000 }, async () => {
        const heartbeat = { status: PENDING };
        await new TCPMonitorType().check({
            hostname: "smtp.gmail.com", port: 465, smtpSecurity: "secure",
            isEnabledExpiryNotification: () => true, handleTlsInfo: info => assert.ok(info.valid),
        }, heartbeat, {});
        assert.strictEqual(heartbeat.status, UP);
    });
    test("parseTlsAlertNumber() extracts alert number from error message", async () => {
        const { parseTlsAlertNumber } = require("../../../server/monitor-types/tcp");

        // Test various error message formats
        assert.strictEqual(parseTlsAlertNumber("alert number 116"), 116);
        assert.strictEqual(parseTlsAlertNumber("SSL alert number 42"), 42);
        assert.strictEqual(parseTlsAlertNumber("TLS alert number 48"), 48);
        assert.strictEqual(parseTlsAlertNumber("no alert here"), null);
        assert.strictEqual(parseTlsAlertNumber(""), null);
    });

    test("getTlsAlertName() returns correct alert name for known codes", async () => {
        const { getTlsAlertName } = require("../../../server/monitor-types/tcp");

        assert.strictEqual(getTlsAlertName(116), "certificate_required");
        assert.strictEqual(getTlsAlertName(42), "bad_certificate");
        assert.strictEqual(getTlsAlertName(48), "unknown_ca");
        assert.strictEqual(getTlsAlertName(40), "handshake_failure");
        assert.strictEqual(getTlsAlertName(999), "unknown_alert_999");
    });
});
