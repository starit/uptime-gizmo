import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot } from "../util-test";

test.describe("Settings workspace", () => {
    test.beforeEach(async ({ page }) => {
        await restoreSqliteSnapshot();
        await page.setViewportSize({ width: 320, height: 700 });
        await page.goto("./settings");
        await login(page);
    });

    test("finds a field, moves keyboard focus and keeps the mobile filter on return", async ({ page }) => {
        const search = page.getByRole("searchbox", { name: "Search settings" });
        await search.fill("zzzzz");
        await expect(page.getByText(/No matching settings/)).toBeVisible();
        await search.press("Escape");
        await expect(search).toHaveValue("");

        await search.fill("timezone");
        await page.getByRole("link", { name: /General.*Timezone/ }).press("Enter");
        const heading = page.getByRole("heading", { name: "Time zones" });
        await expect(heading).toBeFocused();
        await expect(heading).toBeInViewport();
        await page.keyboard.press("Tab");
        await expect(page.getByLabel("Display Timezone")).toBeFocused();
        await expect(page.getByLabel("Server Timezone")).toHaveId("serverTimezone");
        await expect(page.locator(".settings-content #primaryBaseURL")).toHaveCount(1);

        await page.locator(".settings-content-header").getByRole("link").click();
        await expect(search).toHaveValue("timezone");
        await page.getByRole("button", { name: "Clear search" }).click();
        await expect(search).toBeFocused();
        await expect(page.getByRole("link", { name: "Appearance" })).toBeVisible();
    });

    test("keeps long label previews readable and manual save above the bottom nav", async ({ page }) => {
        await page.locator(".settings-menu").getByRole("link", { name: "General" }).click();
        const label = "W".repeat(40);
        await page.locator("#instanceLabel").fill(label);
        const previews = page.locator(".instance-tone-options .instance-badge__text");
        await expect(previews).toHaveCount(3);
        expect(await previews.evaluateAll(items => items.every(item => item.scrollWidth <= item.clientWidth + 1))).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

        await page.getByRole("button", { name: "Jump to section" }).press("Enter");
        await page.getByRole("menuitem", { name: "Site address & home page" }).press("Enter");
        await expect(page.locator("#access")).toBeFocused();
        const save = page.getByRole("button", { name: "Save", exact: true });
        await expect(save).toBeInViewport({ ratio: 1 });
        const bounds = await save.boundingBox();
        expect(bounds.y + bounds.height).toBeLessThanOrEqual((await page.locator(".bottom-nav").boundingBox()).y);
        await save.click();
        await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
        await page.reload();
        await expect(page.locator("#instanceLabel")).toHaveValue(label);
    });

    test("edits both expiry lists independently and saves them together", async ({ page }) => {
        await page.setViewportSize({ width: 1200, height: 800 });
        await page.locator(".settings-menu").getByRole("link", { name: "Notifications" }).click();
        const tls = page.locator("#tls-days");
        const domain = page.locator("#domain-days");
        await tls.fill("3");
        await tls.press("Enter");
        await tls.fill("3");
        await expect(tls).toHaveAttribute("aria-invalid", "true");
        await expect(page.getByText("This reminder is already on the list.")).toBeVisible();
        await tls.clear();
        await domain.fill("5");
        await domain.press("Enter");
        const certificate = page.getByRole("form", { name: "TLS Certificate Expiry" });
        await certificate.getByRole("button", { name: /· 7 days/ }).click();
        await page.getByRole("button", { name: "Save", exact: true }).click();
        await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
        await page.reload();
        await expect(certificate.locator(".expiry-days button")).toHaveText([ "3 days", "14 days", "21 days" ]);
        const registration = page.getByRole("form", { name: "Domain Expiry" });
        await expect(registration.locator(".expiry-days button")).toHaveText([ "5 days", "7 days", "14 days", "21 days" ]);
    });

    test("keeps retention validation separate from clearing statistics", async ({ page }) => {
        await page.goto("./settings/monitor-history");
        const field = page.locator("#keepDataPeriodDays");
        await field.fill("-1");
        await expect(field).toHaveAttribute("aria-invalid", "true");
        await expect(page.getByText("Retention period must be 0 or greater")).toBeVisible();
        await field.fill("0");
        await expect(field).toHaveAttribute("aria-invalid", "false");
        await expect(page.getByText("Set to 0 for infinite retention.")).toBeVisible();
        await page.locator("#clearAllStats-btn").click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toBeHidden();
        await expect(field).toHaveValue("0");
    });

    test("keeps the settings filter without carrying unsaved changes into another form", async ({ page }) => {
        await page.setViewportSize({ width: 1200, height: 800 });
        const label = page.locator("#instanceLabel");
        const original = await label.inputValue();
        await label.fill("Unsaved instance name");
        const search = page.getByRole("searchbox", { name: "Search settings" });
        await search.fill("timezone");
        await page.locator(".settings-menu").getByRole("link", { name: /General/ }).click();
        await expect(page.locator("#timezones")).toBeFocused();
        await expect(label).toHaveValue("Unsaved instance name");
        await search.clear();
        await page.getByRole("link", { name: "Monitor History" }).click();
        await page.getByRole("button", { name: "Save", exact: true }).click();
        await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
        await page.locator(".settings-menu").getByRole("link", { name: "General" }).click();
        await expect(label).toHaveValue(original);
    });

    test("creates and reopens a tag with a custom color and a long name on a phone", async ({ page }) => {
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.goto("./settings/tags");
        await page.getByRole("button", { name: "Add New Tag" }).click();
        const name = "Payments-" + "W".repeat(32);
        const dialog = page.getByRole("dialog");
        await dialog.locator("#tag-name").fill(name);
        await dialog.getByLabel("Hex color").fill("#123456");
        await expect(dialog.locator(".multiselect__single")).toContainText("Custom");
        await dialog.getByRole("button", { name: "Save" }).click();
        await expect(dialog).toBeHidden();
        const row = page.locator(".tags-list-row").filter({ hasText: name });
        await expect(row).toBeVisible();
        expect(await row.locator(".gizmo-tag__text").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await row.getByRole("button", { name: /Edit/ }).press("Enter");
        await expect(dialog.getByLabel("Hex color")).toHaveValue("#123456");
        await page.keyboard.press("Escape");
        expect(errors).toEqual([]);
    });
});
