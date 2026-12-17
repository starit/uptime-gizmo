import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot } from "../util-test";

test.describe("Maintenance workspace", () => {
    test.use({ timezoneId: "Asia/Tokyo" });

    test.beforeEach(async ({ page }) => {
        await restoreSqliteSnapshot();
        await page.goto("./maintenance");
        await login(page);
        await expect(page.getByText("No maintenance scheduled")).toBeVisible();
    });

    test("keeps long targets readable and manages a saved window on a phone", async ({ page }) => {
        const name = "Order processing · " + "W".repeat(90) + "-east";
        const title = "Maintenance · " + "W".repeat(90) + "-east";
        await page.goto("./add");
        await page.getByTestId("monitor-type-select").selectOption("push");
        await page.getByTestId("friendly-name-input").fill(name);
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");

        await page.setViewportSize({ width: 320, height: 720 });
        await page.goto("./add-maintenance");
        const save = page.getByRole("button", { name: "Save", exact: true });
        await expect(save).toBeInViewport();
        const nav = await page.locator(".bottom-nav").boundingBox();
        const box = await save.boundingBox();
        expect(box.y + box.height).toBeLessThanOrEqual(nav.y);
        await save.click();
        await expect(page.locator("#name")).toBeFocused();
        await page.locator("#name").fill(title);

        const targets = page.getByRole("combobox", { name: "Affected Monitors" });
        await targets.click();
        await targets.getByText("Select All", { exact: true }).click();
        await page.keyboard.press("Escape");
        await expect(targets.getByRole("button", { name: "Remove " + name })).toBeVisible();
        await expect(targets.locator(".selected-target")).toHaveText(name);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

        await page.locator("#timezone").selectOption("UTC");
        await page.locator("#startDateTime").fill("2090-01-01T23:45");
        const shortcut = page.getByRole("button", { name: "30 min", exact: true });
        await shortcut.click();
        await expect(shortcut).toHaveAttribute("aria-pressed", "true");
        await expect(page.locator("#endDateTime")).toHaveValue("2090-01-02T00:15");
        await save.click();
        await page.waitForURL("/maintenance");
        const row = page.getByRole("listitem").filter({ hasText: title });
        await expect(row).toContainText("Scheduled");
        await expect(row).toContainText("2090-01-02 00:15");
        await expect(row).toContainText("UTC+00:00");
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

        await page.getByRole("searchbox").fill("west");
        await expect(page.getByText("No matching maintenance windows")).toBeVisible();
        await page.getByRole("searchbox").press("Escape");
        await row.getByRole("button", { name: "Pause this maintenance schedule" }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toContainText(title);
        await dialog.getByRole("button", { name: "Pause" }).click();
        await expect(row).toContainText("Inactive");
        await row.getByRole("button", { name: "Resume this maintenance schedule" }).click();
        await expect(row).toContainText("Scheduled");
        await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("ended");
        await expect(row).toHaveCount(0);
        await page.getByRole("button", { name: "Clear", exact: true }).click();

        await row.getByRole("link", { name: "Create a copy of this maintenance schedule" }).click();
        await expect(page.locator("#name")).toHaveValue("Clone of " + title);
        await expect(targets.locator(".selected-target")).toHaveText(name);
        await page.getByRole("link", { name: "Cancel" }).click();
        await row.getByRole("button", { name: "Delete this maintenance schedule" }).click();
        await expect(dialog).toContainText(title);
        await dialog.getByRole("button", { name: "Delete" }).click();
        await expect(page.getByText("No maintenance scheduled")).toBeVisible();
    });

    test("confirms page-only maintenance and retains targets and recurrence on edit", async ({ page }) => {
        await page.goto("./add-status-page");
        await page.getByTestId("name-input").fill("Public services");
        await page.getByTestId("slug-input").fill("public-services");
        await page.getByTestId("submit-button").click();
        await page.waitForURL("/status/public-services?edit");
        await page.getByTestId("save-button").click();
        await page.waitForURL("/status/public-services");

        await page.goto("./add-maintenance");
        await page.locator("#name").fill("Database upgrades");
        await page.getByText("All Status Pages", { exact: true }).click();
        await expect(page.locator("#show-on-all-pages")).toBeChecked();
        await page.locator("#strategy").selectOption("manual");
        const save = page.getByRole("button", { name: "Save", exact: true });
        await save.click();
        const confirm = page.getByRole("dialog").getByRole("button", { name: "Yes" });
        await confirm.click();
        await page.waitForURL("/maintenance");
        await expect(page.getByRole("listitem").filter({ hasText: "Database upgrades" })).toContainText("Under Maintenance");
        await page.goto("./status/public-services");
        await expect(page.getByRole("heading", { name: "Database upgrades" })).toBeVisible();

        await page.goto("./maintenance");
        const edit = page.getByRole("link", { name: "Edit this maintenance schedule" });
        await edit.click();
        await expect(page.locator("#show-on-all-pages")).toBeChecked();
        await page.locator("#strategy").selectOption("recurring-weekday");
        await page.locator("#timezone").selectOption("UTC");
        await page.locator("#weekday1").press("Space");
        await expect(page.locator("#weekday1")).toBeChecked();
        await page.locator("#endDateTime").fill("");
        await save.click();
        await confirm.click();
        await page.waitForURL("/maintenance");
        // Times received as UTC instants must stay in the chosen zone, regardless of browser locale.
        await expect(page.locator(".window-time time").first()).toContainText("00:00");
        await edit.click();
        await expect(page.locator("#weekday1")).toBeChecked();
        await expect(page.locator("#strategy")).toHaveValue("recurring-weekday");
        await expect(page.locator("#show-on-all-pages")).toBeChecked();

        // Restoring the SQLite snapshot alone does not stop scheduled jobs.
        await page.getByRole("link", { name: "Cancel" }).click();
        await page.getByRole("button", { name: "Delete this maintenance schedule" }).click();
        await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
        await expect(page.getByText("No maintenance scheduled")).toBeVisible();
    });
});
