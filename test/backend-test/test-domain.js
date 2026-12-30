process.env.UPTIME_GIZMO_HIDE_LOG = ["info_db", "info_server"].join(",");

const { describe, test, mock, before, beforeEach, after } = require("node:test");
const assert = require("node:assert");
const DomainExpiry = require("../../server/model/domain_expiry");
const mockWebhook = require("./notification-providers/mock-webhook");
const TestDB = require("../mock-testdb");
const { R } = require("redbean-node");
const { Notification } = require("../../server/notification");
const { Settings } = require("../../server/settings");
const { setSetting } = require("../../server/util-server");
const dayjs = require("dayjs");
dayjs.extend(require("dayjs/plugin/utc"));

const testDb = new TestDB("./data/test-domain-expiry-" + process.pid);
const registry = require("../../extra/rdap-dns.json");
const fetchLive = globalThis.fetch;
const expiration = "2031-11-26T23:59:59.000Z";

describe("Domain Expiry", () => {
    const monHttpCom = {
        type: "http",
        url: "https://www.google.com",
        domainExpiryNotification: true,
    };

    before(async () => {
        await testDb.create();
        Notification.init();
    });

    after(async () => {
        Settings.stopCacheCleaner();
        await testDb.destroy();
    });

    // Keep the registry lookup, event parsing and persistence real. Only the
    // two HTTP responses are synthetic, so domain renewals cannot change CI.
    const requests = [];
    beforeEach((t) => {
        requests.length = 0;
        t.mock.method(globalThis, "fetch", async (url) => {
            if (url === "https://data.iana.org/rdap/dns.json") {
                return Response.json(registry);
            }
            requests.push(url);
            return Response.json({ events: [
                { eventAction: "registration", eventDate: "2020-01-01T00:00:00Z" },
                { eventAction: "expiration", eventDate: expiration },
            ] });
        });
    });

    test("getExpiryDate() reads the expiration event without resolving an A record", async () => {
        const domain = DomainExpiry.createByName("example.wiki");
        assert.deepStrictEqual(await domain.getExpiryDate(), new Date(expiration));
        assert.deepStrictEqual(requests, [ "https://rdap.nic.wiki/domain/example.wiki" ]);
    });

    test("getExpiryDate() returns no date on timeout, HTTP error or missing expiration", async () => {
        const domain = DomainExpiry.createByName("example.wiki");
        for (const response of [
            () => { throw new DOMException("Timed out", "TimeoutError"); },
            () => new Response(null, { status: 503 }),
            () => Response.json({ events: null }),
            () => Response.json({ events: [{ eventAction: "expiration", eventDate: null }] }),
            () => Response.json({ events: [{ eventAction: "registration", eventDate: expiration }] }),
            () => Response.json({ events: [{ eventAction: "expiration", eventDate: "unknown" }] }),
        ]) {
            globalThis.fetch.mock.mockImplementation(response);
            assert.strictEqual(await domain.getExpiryDate(), null);
        }
    });

    test("a failed lookup never stores an invalid timestamp", async () => {
        const name = "unavailable.example.com";
        globalThis.fetch.mock.mockImplementation(() => new Response(null, { status: 503 }));
        assert.strictEqual(await DomainExpiry.checkExpiry(name), undefined);
        assert.strictEqual((await DomainExpiry.findByName(name)).expiry, null);
    });

    test("a failed lookup keeps the known date, and a later renewal re-enables reminders", async () => {
        const name = "renewed.example.com";
        const oldExpiry = dayjs.utc().add(5, "day").startOf("second");
        const domain = DomainExpiry.createByName(name);
        domain.expiry = R.isoDateTimeMillis(oldExpiry);
        domain.lastExpiryNotificationSent = 7;
        domain.lastCheck = R.isoDateTimeMillis(dayjs.utc().subtract(2, "day"));
        await R.store(domain);

        globalThis.fetch.mock.mockImplementation(() => new Response(null, { status: 503 }));
        const known = await DomainExpiry.checkExpiry(name);
        let stored = await DomainExpiry.findByName(name);
        assert.strictEqual(dayjs.utc(known).toISOString(), oldExpiry.toISOString());
        assert.strictEqual(dayjs.utc(stored.expiry).toISOString(), oldExpiry.toISOString());
        assert.strictEqual(stored.lastExpiryNotificationSent, 7, "a failure alone must not repeat a reminder");
        assert.ok(dayjs.utc().diff(dayjs.utc(stored.lastCheck), "minute") < 1, "failures still wait a day before retrying");

        // The next daily check succeeds, first unchanged and then renewed.
        for (const [ expiry, marker ] of [ [ oldExpiry, 7 ], [ oldExpiry.add(1, "year"), null ] ]) {
            stored.lastCheck = R.isoDateTimeMillis(dayjs.utc().subtract(2, "day"));
            await R.store(stored);
            globalThis.fetch.mock.mockImplementation(() =>
                Response.json({ events: [{ eventAction: "expiration", eventDate: expiry.toISOString() }] })
            );
            await DomainExpiry.checkExpiry(name);
            stored = await DomainExpiry.findByName(name);
            assert.strictEqual(dayjs.utc(stored.expiry).toISOString(), expiry.toISOString());
            assert.strictEqual(stored.lastExpiryNotificationSent, marker);
        }
    });

    test("a date found after an older version discarded it re-enables reminders", async () => {
        const name = "discarded.example.com";
        const domain = DomainExpiry.createByName(name);
        domain.expiry = null;
        domain.lastExpiryNotificationSent = 7;
        await R.store(domain);
        await DomainExpiry.checkExpiry(name);
        const stored = await DomainExpiry.findByName(name);
        assert.strictEqual(dayjs.utc(stored.expiry).toISOString(), expiration);
        assert.strictEqual(stored.lastExpiryNotificationSent, null);
    });

    describe("checkSupport()", () => {
        test("allows and correctly parses http monitor with valid domain", async () => {
            const supportInfo = await DomainExpiry.checkSupport(monHttpCom);
            let expected = {
                domain: "google.com",
                tld: "com",
            };
            assert.deepStrictEqual(supportInfo, expected);
        });

        describe("Target Validation", () => {
            test("throws error for empty string target", async () => {
                const monitor = {
                    type: "http",
                    url: "",
                    domainExpiryNotification: true,
                };
                await assert.rejects(
                    async () => await DomainExpiry.checkSupport(monitor),
                    (error) => {
                        assert.strictEqual(error.constructor.name, "TranslatableError");
                        assert.strictEqual(error.message, "domain_expiry_unsupported_missing_target");
                        return true;
                    }
                );
            });

            test("throws error for undefined target", async () => {
                const monitor = {
                    type: "http",
                    domainExpiryNotification: true,
                };
                await assert.rejects(
                    async () => await DomainExpiry.checkSupport(monitor),
                    (error) => {
                        assert.strictEqual(error.constructor.name, "TranslatableError");
                        assert.strictEqual(error.message, "domain_expiry_unsupported_missing_target");
                        return true;
                    }
                );
            });

            test("throws error for null target", async () => {
                const monitor = {
                    type: "http",
                    url: null,
                    domainExpiryNotification: true,
                };
                await assert.rejects(
                    async () => await DomainExpiry.checkSupport(monitor),
                    (error) => {
                        assert.strictEqual(error.constructor.name, "TranslatableError");
                        assert.strictEqual(error.message, "domain_expiry_unsupported_missing_target");
                        return true;
                    }
                );
            });
        });

        describe("Domain Parsing", () => {
            test("throws error for non-ICANN TLD (e.g. .local)", async () => {
                const monitor = {
                    type: "http",
                    url: "https://example.local",
                    domainExpiryNotification: true,
                };
                await assert.rejects(
                    async () => await DomainExpiry.checkSupport(monitor),
                    (error) => {
                        assert.strictEqual(error.constructor.name, "TranslatableError");
                        assert.strictEqual(error.message, "domain_expiry_unsupported_is_icann");
                        return true;
                    }
                );
            });
        });

        describe("Edge Cases & RDAP Support", () => {
            test("handles subdomain correctly", async () => {
                const monitor = {
                    type: "http",
                    url: "https://api.staging.example.com/v1/users",
                    domainExpiryNotification: true,
                };
                const supportInfo = await DomainExpiry.checkSupport(monitor);
                assert.strictEqual(supportInfo.domain, "example.com");
                assert.strictEqual(supportInfo.tld, "com");
            });

            test("supports multi-level public suffix via RDAP fallback (e.g. com.br)", async () => {
                const monitor = {
                    type: "http",
                    url: "https://record.com.br",
                    domainExpiryNotification: true,
                };
                const supportInfo = await DomainExpiry.checkSupport(monitor);
                assert.strictEqual(supportInfo.domain, "record.com.br");
                assert.strictEqual(supportInfo.tld, "br");
            });

            test("handles complex subdomain correctly", async () => {
                const monitor = {
                    type: "http",
                    url: "https://mail.subdomain.example.org",
                    domainExpiryNotification: true,
                };
                const supportInfo = await DomainExpiry.checkSupport(monitor);
                assert.strictEqual(supportInfo.domain, "example.org");
                assert.strictEqual(supportInfo.tld, "org");
            });

            test("handles URL with port correctly", async () => {
                const monitor = {
                    type: "http",
                    url: "https://example.com:8080/api",
                    domainExpiryNotification: true,
                };
                const supportInfo = await DomainExpiry.checkSupport(monitor);
                assert.strictEqual(supportInfo.domain, "example.com");
                assert.strictEqual(supportInfo.tld, "com");
            });

            test("handles URL with query parameters correctly", async () => {
                const monitor = {
                    type: "http",
                    url: "https://example.com/search?q=test&page=1",
                    domainExpiryNotification: true,
                };
                const supportInfo = await DomainExpiry.checkSupport(monitor);
                assert.strictEqual(supportInfo.domain, "example.com");
                assert.strictEqual(supportInfo.tld, "com");
            });
        });
    });

    test("findByDomainNameOrCreate() retrieves the .com expiration date from RDAP", async () => {
        const domain = await DomainExpiry.findByDomainNameOrCreate("example.com");
        assert.deepStrictEqual(await domain.getExpiryDate(), new Date(expiration));
        assert.deepStrictEqual(requests, [ "https://rdap.verisign.com/com/v1/domain/example.com" ]);
    });

    test("checkExpiry() reuses the cached date without a second request", async () => {
        const name = "cache.example.com";
        assert.deepStrictEqual(await DomainExpiry.checkExpiry(name), new Date(expiration));
        const domain = await DomainExpiry.findByName(name);
        assert.ok(domain.lastCheck);
        assert.strictEqual(dayjs.utc(domain.expiry).toISOString(), expiration);
        assert.strictEqual(await DomainExpiry.checkExpiry(name), domain.expiry);
        assert.deepStrictEqual(requests, [ "https://rdap.verisign.com/com/v1/domain/" + name ]);
    });

    test("live RDAP returns a parseable date after renewals", { skip: process.env.TEST_EXTERNAL !== "1" }, async () => {
        globalThis.fetch.mock.mockImplementation(url => fetchLive(url, { signal: AbortSignal.timeout(10000) }));
        const date = await DomainExpiry.createByName("google.com").getExpiryDate();
        assert.ok(date instanceof Date && Number.isFinite(date.getTime()));
    });

    test("sendNotifications() triggers notification for expiring domain", async () => {
        const domainName = "expiring.example.com";
        const domain = DomainExpiry.createByName(domainName);
        domain.expiry = R.isoDateTimeMillis(dayjs.utc().add(30, "day"));
        domain.lastExpiryNotificationSent = null;
        await R.store(domain);

        const hookUrl = "capture";
        const manyDays = 3650;
        await setSetting("domainExpiryNotifyDays", [manyDays], "general");
        const data = await mockWebhook.onAvailablePort(hookUrl, async (port) => {
            const notif = R.convertToBean("notification", {
                config: JSON.stringify({
                    type: "webhook",
                    httpMethod: "post",
                    webhookContentType: "json",
                    webhookURL: `http://127.0.0.1:${port}/${hookUrl}`,
                }),
                active: 1,
                user_id: 1,
                name: "Testhook",
            });
            await DomainExpiry.sendNotifications(domainName, [notif]);
        });
        assert.match(data.msg, new RegExp(`Domain name ${domainName} will expire in`));
    });

    test("sendNotifications() handles domain with null expiry without sending NaN", async () => {
        // Regression test for bug: "Domain name will expire in NaN days"
        // Mock findByDomainNameOrCreate to return a bean with null expiry
        const mockDomain = {
            domain: "test-null.com",
            expiry: null,
            lastExpiryNotificationSent: null,
        };

        mock.method(DomainExpiry, "findByDomainNameOrCreate", async () => mockDomain);

        try {
            const hookUrl = "should-not-be-called-null";
            await mockWebhook.expectNoRequest(hookUrl, async (port) => {
                const notif = {
                    name: "TestNullExpiry",
                    config: JSON.stringify({
                        type: "webhook",
                        httpMethod: "post",
                        webhookContentType: "json",
                        webhookURL: `http://127.0.0.1:${port}/${hookUrl}`,
                    }),
                };
                await DomainExpiry.sendNotifications("test-null.com", [notif]);
            });
        } finally {
            mock.restoreAll();
        }
    });

    test("sendNotifications() handles domain with undefined expiry without sending NaN", async () => {
        try {
            // Mock findByDomainNameOrCreate to return a bean with undefined expiry (newly created bean scenario)
            const mockDomain = {
                domain: "test-undefined.com",
                expiry: undefined,
                lastExpiryNotificationSent: null,
            };

            mock.method(DomainExpiry, "findByDomainNameOrCreate", async () => mockDomain);

            const hookUrl = "should-not-be-called-undefined";
            await mockWebhook.expectNoRequest(hookUrl, async (port) => {
                const notif = {
                    name: "TestUndefinedExpiry",
                    config: JSON.stringify({
                        type: "webhook",
                        httpMethod: "post",
                        webhookContentType: "json",
                        webhookURL: `http://127.0.0.1:${port}/${hookUrl}`,
                    }),
                };
                await DomainExpiry.sendNotifications("test-undefined.com", [notif]);
            });
        } finally {
            mock.restoreAll();
        }
    });
});
