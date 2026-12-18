import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot } from "../util-test";

/**
 * A browser fill alone skips the pre-edit phase of an input method.
 * @param {import("@playwright/test").Locator} field Editable control
 * @param {string} draft Pending composition
 * @returns {Promise<void>}
 */
async function startComposition(field, draft) {
    await field.focus();
    await field.evaluate((el, text) => {
        el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
        el.value = text;
        el.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true, data: text }));
    }, draft);
}

/**
 * @param {import("@playwright/test").Locator} field Editable control
 * @param {string} text Committed text
 * @returns {Promise<void>}
 */
async function finishComposition(field, text) {
    await field.evaluate((el, value) => {
        el.value = value;
        el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: value }));
    }, text);
}

test.describe("Text input", () => {
    test.beforeEach(async () => {
        await restoreSqliteSnapshot();
    });

    test("sign-in keeps the account editable after a rejected submission", async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.goto("./dashboard");
        const user = page.getByLabel("Username", { exact: true });
        const password = page.getByLabel("Password", { exact: true });
        await user.fill("test-" + "W".repeat(100));
        await password.fill("not-a-valid-login");
        const toggle = page.getByRole("button", { name: "Reveal" });
        await toggle.press("Enter");
        await expect(password).toHaveAttribute("type", "text");
        await expect(password).toHaveAttribute("spellcheck", "false");
        const hide = page.getByRole("button", { name: "Hide value" });
        await expect(hide).toBeFocused();
        await hide.press("Space");
        await expect(password).toHaveAttribute("type", "password");
        await password.press("Enter");
        await expect(password).toHaveAttribute("aria-invalid", "true");
        await expect(user).toHaveAccessibleDescription("Incorrect username or password.");
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        await user.clear();
        await expect(page.locator("#login-error")).toBeHidden();
        await login(page);
    });

    test("shared controls wait for composition and preserve edits in the middle of text", async ({ page }) => {
        await page.goto("./settings/appearance");
        await login(page);
        await page.getByRole("button", { name: "UI Components" }).click();
        const input = page.locator("#ui-input");
        const mirror = page.locator("#ui-native");
        await input.fill("API");
        await startComposition(input, "API hangzhou");
        await expect(mirror).toHaveValue("API");
        await finishComposition(input, "API 杭州");
        await expect(mirror).toHaveValue("API 杭州");
        await input.evaluate(el => el.setSelectionRange(3, 3));
        await page.keyboard.insertText(" / 🚦");
        await expect(mirror).toHaveValue("API / 🚦 杭州");
        const notes = page.locator("#ui-textarea");
        await notes.fill("区域 A\nقيد التشغيل");
        await notes.press("Enter");
        await page.keyboard.insertText("第 3 行");
        await expect(notes).toHaveValue("区域 A\nقيد التشغيل\n第 3 行");
    });

    test("accepting a candidate does not stage an incomplete tag", async ({ page }) => {
        await page.goto("./add");
        await login(page);
        await page.getByTestId("add-tag-button").click();
        await page.getByTestId("tag-name-input").fill("Region");
        const colors = page.getByTestId("tag-color-select");
        await colors.click();
        await colors.getByRole("option", { name: "Orange" }).click();
        const value = page.getByTestId("tag-value-input");
        const staged = page.locator(".gizmo-tag-staging");
        await startComposition(value, "huadong");
        await value.dispatchEvent("keydown", { key: "Enter", isComposing: true });
        await expect(staged).toHaveCount(0);
        await finishComposition(value, "华东");
        await value.press("Enter");
        await expect(staged).toContainText("华东");
        await expect(value).toHaveValue("");
    });

    test("composition Escape keeps the search and the next Escape clears it", async ({ page }) => {
        await page.goto("./settings");
        await login(page);
        const search = page.getByRole("searchbox", { name: "Search settings" });
        await search.fill("timezone");
        await startComposition(search, "timezone shi");
        await search.dispatchEvent("keydown", { key: "Escape", isComposing: true });
        await expect(page.getByRole("button", { name: "Clear search" })).toBeVisible();
        await finishComposition(search, "timezone");
        await search.press("Escape");
        await expect(search).toHaveValue("");
    });

    test("long monitor options fit on phones and gRPC labels focus the right inputs", async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 740 });
        await page.goto("./add");
        await login(page);
        const type = page.getByTestId("monitor-type-select");
        await type.selectOption("real-browser");
        await page.getByLabel("Use a Remote Browser").check();
        await expect(page.getByLabel("Remote Browser", { exact: true })).toHaveId("remote-browser");
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        await type.selectOption("globalping");
        await page.getByTestId("monitor-subtype-select").selectOption("ping");
        const hostname = page.getByTestId("hostname-input");
        await hostname.fill("2001:db8::1");
        await expect(hostname).toHaveValue("2001:db8::1");
        await expect(hostname).toHaveAttribute("autocapitalize", "none");
        await type.selectOption("grpc-keyword");
        for (const label of ["Proto Service Name", "Proto Method", "Proto Content"]) {
            await page.getByText(label, { exact: true }).click();
            await expect(page.getByLabel(label, { exact: true })).toBeFocused();
        }
    });

    test("notification providers keep unique labels on their editable fields", async ({ page }) => {
        await page.goto("./add");
        await login(page);
        await page.getByRole("button", { name: "Set Up Notification" }).first().click();
        const dialog = page.getByRole("dialog");
        const providers = dialog.locator("#notification-type");
        const types = await providers.locator("option").evaluateAll(options => options.map(option => option.value));
        expect(types).toContain("OneBot");
        expect(types).toContain("twilio");
        for (const type of types) {
            await providers.selectOption(type);
            if (type === "twilio") {
                await expect(dialog.getByRole("link", { name: "Twilio Messaging Service" })).toBeVisible();
                await expect(dialog.locator("#twilio-auth-token")).toHaveAttribute("type", "password");
            }
            if (type === "OneBot") {
                await expect(dialog.locator("#onebot-access-token")).toHaveAttribute("type", "password");
            }
            const issues = await dialog.locator("input:visible, textarea:visible, select:visible").evaluateAll(fields =>
                fields.filter(field => {
                    if (field.disabled || field.readOnly || ["checkbox", "radio"].includes(field.type)) {
                        return false;
                    }
                    const duplicate = field.id && document.querySelectorAll("#" + CSS.escape(field.id)).length > 1;
                    return duplicate || !(field.labels.length || field.hasAttribute("aria-label") || field.hasAttribute("aria-labelledby"));
                }).map(field => field.id || field.type)
            );
            expect(issues, type).toEqual([]);
        }
    });

    test("monitor text and interval survive validation, save and reopening", async ({ page }) => {
        await page.goto("./add");
        await login(page);
        await page.getByTestId("monitor-type-select").selectOption("push");
        const name = page.getByTestId("friendly-name-input");
        const interval = page.locator("#interval");
        const notes = page.locator("#description");
        const title = "华东 🌏 / Worker-01";
        const description = "مرحبا · Production · A & B";
        await name.fill(title);
        await notes.fill(description);
        await interval.fill("0");
        expect(await interval.evaluate(el => el.validity.rangeUnderflow)).toBe(true);
        await interval.fill("120");
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");
        await page.getByRole("link", { name: "Edit", exact: true }).click();
        await page.waitForURL("/edit/*");
        await page.reload();
        await expect(name).toHaveValue(title);
        await expect(interval).toHaveValue("120");
        await expect(notes).toHaveValue(description);
    });

    test("the two-factor dialog owns its password label and ignores composition Escape", async ({ page }) => {
        await page.goto("./settings/security");
        await login(page);
        await page.getByRole("button", { name: "2FA Settings" }).click();
        const dialog = page.getByRole("dialog");
        const password = dialog.getByLabel("Current Password", { exact: true });
        await expect(password).toHaveAttribute("autocomplete", "current-password");
        await dialog.locator("label").filter({ hasText: "Current Password" }).click();
        await expect(password).toBeFocused();
        await password.dispatchEvent("keydown", { key: "Escape", isComposing: true });
        await expect(dialog).toBeVisible();
        await password.press("Escape");
        await expect(dialog).toBeHidden();
    });

    test("revealing a secret keeps its value without enabling spelling assistance", async ({ page }) => {
        await page.goto("./settings/general");
        await login(page);
        const field = page.locator("#steamAPIKey");
        const toggle = field.locator("..").getByRole("button");
        const sample = "Example-only 9+ / 中文_42";
        await expect(field).toHaveAttribute("type", "password");
        await field.fill(sample);
        await toggle.click();
        await expect(field).toHaveAttribute("type", "text");
        await expect(field).toHaveAttribute("spellcheck", "false");
        await expect(field).toHaveAttribute("autocapitalize", "none");
        await expect(field).toHaveAttribute("autocorrect", "off");
        await expect(field).toHaveValue(sample);
        await toggle.click();
        await expect(field).toHaveAttribute("type", "password");
        await expect(field).toHaveValue(sample);
    });
});
