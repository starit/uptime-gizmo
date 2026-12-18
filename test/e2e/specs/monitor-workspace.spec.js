import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot } from "../util-test";

/**
 * Assert that the user can actually see the end of a string, including text
 * that a line clamp would leave in the DOM.
 * @param {import("@playwright/test").Locator} locator Text block
 * @param {string} text Expected full value
 * @returns {Promise<void>}
 */
async function expectReadable(locator, text) {
    await expect(locator).toBeVisible();
    await expect(locator).toHaveText(text);
    await expect.poll(() => locator.evaluate((el) =>
        el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1
    )).toBe(true);
}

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

    test("similar monitor names and their failure reasons stay distinguishable on phones", async ({ page }) => {
        const checks = [ "01", "02" ].map((id) => ({
            name: "订单结算与支付回调 · production-ap-southeast-1 / worker-" + id,
            message: "Upstream timed out while waiting for the payment callback from worker-" + id,
        }));
        for (const { name, message } of checks) {
            await page.goto("./add");
            await page.getByTestId("monitor-type-select").selectOption("push");
            await page.getByTestId("friendly-name-input").fill(name);
            const push = new URL(await page.locator("#push-url").inputValue());
            await page.getByTestId("save-button").click();
            await page.waitForURL("/dashboard/*");
            const response = await page.request.get(push.pathname, { params: { status: "down", msg: message } });
            expect((await response.json()).ok).toBe(true);
            await expectReadable(page.locator(".detail-name"), name);
            await expectReadable(page.locator(".health-message .message-text"), message);
        }

        await page.goto("./dashboard");
        for (const { name, message } of checks) {
            const issue = page.locator(".issue-row").filter({ hasText: name });
            await expectReadable(issue.getByRole("link"), name);
            await expectReadable(issue.locator(".message-text"), message);
            const event = page.locator(".event-panel tbody tr").filter({ hasText: name });
            await expectReadable(event.getByRole("link"), name);
            await expectReadable(event.locator(".message-text"), message);
        }

        // Column labels remain accessible when the timeline stacks on phones.
        for (const width of [ 320, 1280 ]) {
            await page.setViewportSize({ width, height: 800 });
            const issue = page.locator(".issue-row .monitor-identity").first();
            const event = page.locator(".event-panel .monitor-identity").first();
            const feed = page.locator(".event-panel");
            await expect(feed.getByRole("columnheader")).toHaveCount(4);
            const time = feed.locator(".event-time time").first();
            const day = await feed.locator("header .event-date").innerText();
            await expect(time).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
            await expect(time).toHaveAttribute("title", day + " " + await time.innerText());
            await expect.poll(() => feed.locator(".event-row").first().evaluate((row) => {
                const name = row.querySelector(".event-content").getBoundingClientRect();
                const message = row.querySelector(".event-message").getBoundingClientRect();
                return message.top >= name.bottom;
            })).toBe(width === 320);
            await expect.poll(async () => {
                const a = await issue.boundingBox();
                const b = await event.boundingBox();
                return Math.abs(a.x - b.x);
            }).toBeLessThanOrEqual(1);
            const stats = page.locator(".stat-link");
            await expect(stats.first()).toBeVisible();
            for (const stat of await stats.all()) {
                const cell = await stat.boundingBox();
                const value = await stat.locator(".stat-value").boundingBox();
                expect(Math.abs(value.x + value.width / 2 - cell.x - cell.width / 2)).toBeLessThanOrEqual(1);
                const label = stat.locator(".stat-label");
                expect(await label.evaluate((el) => el.scrollHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        }

        for (const { name } of checks) {
            await expectReadable(page.locator(".monitor-rail .monitor-row__name").filter({ hasText: name }), name);
        }
        await page.setViewportSize({ width: 390, height: 844 });
        for (const { name } of checks) {
            await expectReadable(page.locator(".issue-row").getByRole("link", { name }), name);
            await expectReadable(page.locator(".event-panel").getByRole("link", { name }).first(), name);
        }

        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto("./list");
        for (const { name } of checks) {
            await expectReadable(page.locator(".monitor-name-link").filter({ hasText: name }), name);
        }
        await page.locator(".monitor-name-link").filter({ hasText: checks[0].name }).click();
        const more = page.getByRole("button", { name: "More", exact: true });
        await more.press("Enter");
        await page.getByRole("menuitem", { name: "Delete" }).press("Enter");
        const confirm = page.getByRole("dialog", { name: "Delete monitor" });
        await expect(confirm).toContainText(checks[0].name);
        await confirm.getByRole("button", { name: "Cancel" }).click();
        await expectReadable(page.locator(".detail-name"), checks[0].name);
        await more.click();
        await page.getByRole("menuitem", { name: "Clone" }).click();
        await page.waitForURL("/clone/*");
        await expect(page.getByTestId("friendly-name-input")).toHaveValue(/worker-01$/);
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
        await page.getByRole("dialog", { name: "Clear events" }).getByRole("button", { name: "Clear", exact: true }).click();
        await expect(page.locator(".event-panel .event-hint")).toHaveText("No important events");
        await expect(summary).not.toContainText("Connection lost");
        await expect(page.getByTestId("monitor-status")).toHaveText("Down");
    });
});
