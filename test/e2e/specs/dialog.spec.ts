import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot } from "../util-test";

test.describe("Dialog primitives", () => {
    test.beforeEach(async ({ page }) => {
        await restoreSqliteSnapshot(page);
        await page.goto("./add");
        await login(page);
        // Clear All Events lives on the overview that only renders once
        // something is being watched.
        await page.getByTestId("monitor-type-select").selectOption("http");
        await page.getByTestId("friendly-name-input").fill("Dialog probe");
        await page.getByTestId("url-input").fill("https://www.example.com/");
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");
        await page.goto("./dashboard");
    });

    test("confirmation dialog manages keyboard focus and dismissals", async ({ page, browserName }) => {
        const trigger = page.getByRole("button", { name: "Clear All Events" });
        await expect(trigger).toBeEnabled();
        await trigger.press("Enter");

        const dialog = page.getByRole("dialog", { name: "Clear All Events" });
        const closeButton = dialog.getByRole("button", { name: "Close" });
        const cancelButton = dialog.getByRole("button", { name: "Cancel", exact: true });
        const confirmButton = dialog.getByRole("button", { name: "Clear", exact: true });

        await expect(dialog).toBeVisible();
        await expect(dialog).toHaveAttribute("aria-labelledby", /reka-dialog-title/);
        await expect(dialog).toHaveAttribute("aria-describedby", /reka-dialog-description/);
        await expect(cancelButton).toBeFocused();
        await expect(page.locator("body")).toHaveCSS("overflow", "hidden");

        // WebKit on macOS uses Option+Tab to include buttons in keyboard navigation.
        await page.keyboard.press(browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab");
        await expect(confirmButton).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(closeButton).toBeFocused();

        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(trigger).toBeFocused();
        await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");

        await trigger.click();
        await page.locator(".gizmo-dialog__overlay").click({ position: { x: 8, y: 8 } });
        await expect(dialog).toBeHidden();
        await expect(trigger).toBeFocused();

        await page.setViewportSize({ width: 320, height: 568 });
        await trigger.click();
        await expect(confirmButton).toBeInViewport({ ratio: 1 });
        await expect(cancelButton).toBeInViewport({ ratio: 1 });
        expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        await cancelButton.click();
        await expect(dialog).toBeHidden();
        await expect(trigger).toBeFocused();
    });
});
