import { expect, test } from "@playwright/test";
import { getSqliteDatabaseExists, login, screenshot, takeSqliteSnapshot } from "../util-test";

test.describe("Uptime Gizmo Setup", () => {
    test.skip(() => getSqliteDatabaseExists(), "Must only run once per session");

    test.afterEach(async ({ page }, testInfo) => {
        await screenshot(testInfo, page);
    });

    /*
     * Setup
     */

    test("setup sqlite", async ({ page }, testInfo) => {
        await page.goto("./");
        await page.setViewportSize({ width: 320, height: 680 });
        await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
        await page.getByRole("radio", { name: "MariaDB/MySQL" }).check();
        await page.locator("#sslCheck").check();
        await expect(page.locator("#caInput")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        await page.getByRole("radio", { name: "SQLite", exact: true }).check();
        await expect(page.locator("#caInput")).toBeHidden();
        await page.getByRole("button", { name: "Next" }).click();
        await screenshot(testInfo, page);
        await page.waitForURL("/setup"); // ensures the server is ready to continue to the next test
    });

    test("setup admin", async ({ page }) => {
        await page.goto("./");
        await page.setViewportSize({ width: 320, height: 680 });
        const username = page.getByLabel("Username", { exact: true });
        await username.fill("admin");
        await username.press("Tab");
        const password = page.getByLabel("Password", { exact: true });
        await expect(password).toBeFocused();
        await password.fill("admin123");
        const repeat = page.getByLabel("Repeat Password", { exact: true });
        await repeat.fill("different");
        await repeat.press("Enter");
        await expect(repeat).toBeFocused();
        await expect(repeat).toHaveAccessibleDescription("Passwords do not match.");
        await repeat.fill("admin123");
        await expect(repeat).not.toHaveAttribute("aria-invalid", "true");
        await page.getByRole("button", { name: "Create" }).click();
        await expect(page.locator(".app-workspace")).toBeVisible();
    });

    /*
     * All other tests should be run after setup
     */

    test("login", async ({ page }) => {
        await page.goto("./dashboard");
        await login(page);
    });

    test("logout", async ({ page }) => {
        await page.goto("./dashboard");
        await login(page);
        await page.getByRole("button", { name: "User" }).click();
        await page.getByRole("menuitem", { name: "Log out" }).click();
    });

    test("take sqlite snapshot", async ({ page }) => {
        await takeSqliteSnapshot(page);
    });
});
