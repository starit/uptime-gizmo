const { describe, test } = require("node:test");
const assert = require("node:assert");
const { frontendBackendVersionsMatch, serverVersionChanged } = require("../../src/util-version-match");

describe("frontendBackendVersionsMatch()", () => {
    test("treats a missing backend version as matched (boot)", () => {
        assert.strictEqual(frontendBackendVersionsMatch(undefined, "3.0.0-beta.1"), true);
        assert.strictEqual(frontendBackendVersionsMatch("", "3.0.0-beta.1"), true);
    });

    test("requires an exact match for releases", () => {
        assert.strictEqual(frontendBackendVersionsMatch("3.0.0-beta.1", "3.0.0-beta.1"), true);
        assert.strictEqual(frontendBackendVersionsMatch("3.0.0-beta.2", "3.0.0-beta.1"), false);
    });

    test("allows the nightly stamp applied after dist is compiled", () => {
        assert.strictEqual(
            frontendBackendVersionsMatch("3.0.0-beta.1-nightly-20260823010203", "3.0.0-beta.1"),
            true
        );
    });

    test("rejects a nightly stamp on a different base version", () => {
        assert.strictEqual(
            frontendBackendVersionsMatch("3.0.0-beta.2-nightly-20260823010203", "3.0.0-beta.1"),
            false
        );
    });

    test("rejects a loose prefix that is not a 14-digit stamp", () => {
        assert.strictEqual(frontendBackendVersionsMatch("3.0.0-beta.1-nightly-oops", "3.0.0-beta.1"), false);
        assert.strictEqual(frontendBackendVersionsMatch("3.0.0-beta.1-nightly-", "3.0.0-beta.1"), false);
    });
});

describe("serverVersionChanged()", () => {
    test("does not reload on a reconnect, where the version is hidden until login", () => {
        // A reconnect reports no version first, then the same one after login.
        assert.strictEqual(serverVersionChanged("3.0.0-beta.9", undefined), false);
        assert.strictEqual(serverVersionChanged("3.0.0-beta.9", null), false);
        assert.strictEqual(serverVersionChanged("3.0.0-beta.9", "3.0.0-beta.9"), false);
    });

    test("does not reload on the first version a page sees", () => {
        assert.strictEqual(serverVersionChanged(null, "3.0.0-beta.9"), false);
    });

    test("reloads when the server reports a different version", () => {
        assert.strictEqual(serverVersionChanged("3.0.0-beta.9", "3.0.0-beta.10"), true);
    });
});
