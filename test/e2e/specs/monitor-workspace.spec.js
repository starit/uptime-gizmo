import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot } from "../util-test";

test.describe("Monitor workspace", () => {
    test.beforeEach(async ({ page }) => {
        await restoreSqliteSnapshot();
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto("./add");
        await login(page);
    });

    test("section menu follows the current monitor type and transfers focus", async ({ page }) => {
        const trigger = page.getByRole("button", { name: "Jump to section" });
        const name = page.getByTestId("friendly-name-input");
        await name.fill("Mobile check");
        await trigger.press("Enter");
        await page.getByRole("menuitem", { name: "HTTP Options" }).press("Enter");

        const heading = page.getByRole("heading", { name: "HTTP Options" });
        await expect(heading).toBeFocused();
        await expect(heading).toBeInViewport();
        const bounds = await heading.boundingBox();
        const header = await page.locator(".app-header").boundingBox();
        expect(bounds.y).toBeGreaterThanOrEqual(header.y + header.height);
        await page.keyboard.press("Tab");
        await expect(page.locator("#method")).toBeFocused();
        await expect(name).toHaveValue("Mobile check");

        await page.getByTestId("monitor-type-select").selectOption("push");
        await trigger.click();
        await expect(page.getByRole("menuitem", { name: "General" })).toBeVisible();
        await expect(page.getByRole("menuitem", { name: "HTTP Options" })).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(trigger).toBeFocused();
        await expect(page.getByTestId("save-button")).toBeInViewport();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    });

    test("a live failure reaches the monitor summary and events even with the heartbeat bar hidden", async ({ page }) => {
        const message = "Connection lost " + "X".repeat(640);
        await page.getByTestId("monitor-type-select").selectOption("push");
        await page.getByTestId("friendly-name-input").fill("Scheduled job");
        const push = new URL(await page.locator("#push-url").inputValue());
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");
        await page.evaluate(() => localStorage.setItem("heartbeatBarTheme", "none"));
        await page.reload();

        const summary = page.locator(".detail-health");
        await expect(summary).toBeVisible();
        await expect(summary.locator("canvas")).toHaveCount(0);
        await expect(page.locator(".event-panel .event-hint")).toHaveText("No important events");
        const response = await page.request.get(push.pathname, { params: { status: "down", msg: message } });
        expect((await response.json()).ok).toBe(true);
        await expect(page.getByTestId("monitor-status")).toHaveText("Down");
        await expect(page.locator(".event-panel tbody tr").first()).toContainText("Connection lost");
        const toast = page.locator(".Vue-Toastification__toast").filter({ hasText: "Connection lost" });
        const body = toast.locator(".Vue-Toastification__toast-body");
        await expect(body).toContainText(message);
        expect(await body.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
            return el.clientHeight <= window.innerHeight / 4 && el.scrollTop > 0;
        })).toBe(true);
        await expect(toast.locator(".Vue-Toastification__close-button")).toBeInViewport();
        await summary.getByRole("button", { name: /Connection lost/ }).click();
        await expect(page.getByRole("dialog")).toContainText(message);
        await page.keyboard.press("Escape");
        await toast.locator(".Vue-Toastification__close-button").click();
        const chartToggle = summary.getByRole("button", { name: /Ping/ });
        await chartToggle.press("Space");
        await expect(chartToggle).toHaveAttribute("aria-expanded", "false");
        await expect(page.locator(".ping-chart")).toHaveCount(0);
        await chartToggle.press("Enter");
        await expect(page.locator(".ping-chart canvas")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

        await page.getByRole("button", { name: "Clear Data" }).click();
        await page.getByRole("menuitem", { name: "Events" }).click();
        await page.getByRole("dialog").getByRole("button", { name: "Yes" }).click();
        await expect(page.locator(".event-panel .event-hint")).toHaveText("No important events");
        await expect(summary).not.toContainText("Connection lost");
        await expect(page.getByTestId("monitor-status")).toHaveText("Down");
    });
});
