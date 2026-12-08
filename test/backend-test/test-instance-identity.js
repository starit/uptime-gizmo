const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const {
    INSTANCE_LABEL_MAX,
    INSTANCE_GUIDE_MAX,
    normalizeInstanceIdentity,
} = require("../../server/instance-identity");

describe("Instance identity settings", () => {
    test("trims the label, collapses its whitespace and caps its length", () => {
        assert.equal(normalizeInstanceIdentity({ instanceLabel: "  Prod \n  EU  " }).instanceLabel, "Prod EU");
        assert.equal(
            normalizeInstanceIdentity({ instanceLabel: "x".repeat(100) }).instanceLabel.length,
            INSTANCE_LABEL_MAX
        );
    });

    test("keeps line breaks in the guide, normalises CRLF and caps its length", () => {
        assert.equal(normalizeInstanceIdentity({ instanceGuide: " 1. Look\r\n2. Act\r " }).instanceGuide, "1. Look\n2. Act");
        assert.equal(
            normalizeInstanceIdentity({ instanceGuide: "y".repeat(5000) }).instanceGuide.length,
            INSTANCE_GUIDE_MAX
        );
    });

    test("falls back to neutral for an unknown tone", () => {
        assert.equal(normalizeInstanceIdentity({ instanceLabelTone: "down" }).instanceLabelTone, "neutral");
        assert.equal(normalizeInstanceIdentity({ instanceLabelTone: "brand" }).instanceLabelTone, "brand");
    });

    test("turns non-string values into empty text", () => {
        const data = normalizeInstanceIdentity({ instanceLabel: { a: 1 }, instanceGuide: 42 });
        assert.equal(data.instanceLabel, "");
        assert.equal(data.instanceGuide, "");
    });

    test("leaves absent keys absent so other saves keep the stored values", () => {
        const data = normalizeInstanceIdentity({ serverTimezone: "UTC" });
        assert.deepEqual(data, { serverTimezone: "UTC" });
    });
});
