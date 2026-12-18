import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot, screenshot } from "../util-test";

/**
 * @param {import("@playwright/test").Page} page Page
 * @param {{ name: string, url?: string, type?: string, groupLabel?: string }} options Monitor fields
 * @returns {Promise<void>}
 */
async function createMonitor(page, { name, url, type = "http", groupLabel }) {
    await page.goto("./add");
    await expect(page.getByTestId("monitor-type-select")).toBeVisible();
    await page.getByTestId("monitor-type-select").selectOption(type);
    await page.getByTestId("friendly-name-input").fill(name);

    if (type !== "group") {
        await page.getByTestId("url-input").fill(url);
    }

    if (groupLabel) {
        await page.getByLabel("Monitor Group").selectOption({ label: groupLabel });
    }

    await page.getByTestId("save-button").click();
    await page.waitForURL("/dashboard/*");
}

test.describe("Monitor list rail", () => {
    test.beforeEach(async ({ page }) => {
        await restoreSqliteSnapshot(page);
    });

    test("rail filters remain active when folded and keep the full inventory reachable", async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.goto("./add");
        await login(page);
        await createMonitor(page, { name: "华东 · API Gateway", type: "group" });
        const rail = page.locator(".monitor-rail");
        const filters = rail.getByRole("button", { name: "Filters" });
        const status = rail.locator(".filter-dropdown-status").first();
        await expect(rail.getByRole("link", { name: "Add New Monitor" })).toHaveAttribute("href", "/add");
        await expect(filters).toHaveAttribute("aria-expanded", "false");
        await filters.press("Enter");
        await status.press("Enter");
        const paused = page.getByRole("dialog").getByRole("button", { name: /^Paused/ });
        await paused.press("Space");
        await page.keyboard.press("Escape");
        await expect(status).toBeFocused();
        await filters.press("Space");
        await expect(status).toBeHidden();
        await expect(filters).toHaveText("1");
        await expect(rail.getByRole("status")).toHaveText("No monitors match these filters.");
        await filters.click();
        await status.click();
        await expect(paused).toHaveAttribute("aria-pressed", "true");
        await paused.click();
        await page.keyboard.press("Escape");
        await expect(rail.getByRole("link", { name: /API Gateway/ })).toBeVisible();
        await rail.getByRole("link", { name: "View all" }).click();
        await expect(page).toHaveURL(/\/list$/);
    });

    test("long filters stay scrollable with one or no matching monitors", async ({ page }) => {
        await page.goto("./add");
        await login(page);
        await page.getByTestId("monitor-type-select").selectOption("push");
        await page.getByTestId("friendly-name-input").fill("Only monitor");
        await page.getByTestId("add-tag-button").click();
        for (let index = 0; index < 12; index++) {
            await page.getByTestId("tag-name-input").fill("Team " + index);
            const colors = page.getByTestId("tag-color-select");
            await colors.click();
            await colors.getByRole("option", { name: "Blue" }).click();
            await page.getByRole("button", { name: "Add Another Tag" }).click();
        }
        await page.getByTestId("add-tags-final-button").click();
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");

        for (const [width, height] of [[1280, 540], [860, 600], [320, 568], [568, 320]]) {
            await page.setViewportSize({ width, height });
            await page.goto(width < 768 ? "./list" : "./dashboard");
            if (width === 860) {
                await page.locator(".monitor-picker button").click();
            }
            await page.getByRole("button", { name: "Filters", exact: true }).click();
            const menu = page.locator(".filter-dropdown-menu");
            for (const index of [1, 0]) {
                await page.locator(".filter-dropdown-status").nth(index).click();
                const options = menu.getByRole("button");
                if (index === 1) {
                    await expect(options).toHaveCount(12);
                }
                await expect(menu).toBeInViewport({ ratio: 1 });
                await options.last().scrollIntoViewIfNeeded();
                await expect(options.last()).toBeInViewport({ ratio: 1 });
                await options.last().click();
                await expect(options.last()).toHaveAttribute("aria-pressed", "true");
                await expect(menu).toBeInViewport({ ratio: 1 });
                await options.first().scrollIntoViewIfNeeded();
                await expect(options.first()).toBeInViewport({ ratio: 1 });
                await page.keyboard.press("Escape");
                await expect(menu).toBeHidden();
            }
        }
    });

    test("expanded last group members can be scrolled into view", async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 1280, height: 520 });
        await page.goto("./add");
        await login(page);

        await createMonitor(page, { name: "aaa-filler", url: "https://filler.example.com/" });
        await createMonitor(page, { name: "zzz-group", type: "group" });

        for (let index = 1; index <= 6; index += 1) {
            const suffix = String(index).padStart(2, "0");
            await createMonitor(page, {
                name: `zzz-member-${suffix}`,
                url: `https://member-${suffix}.example.com/`,
                groupLabel: "zzz-group",
            });
        }

        await page.goto("./dashboard");
        const list = page.getByTestId("monitor-list");
        await expect(list).toContainText("zzz-group");

        const chevron = list.getByRole("button", { name: /group zzz-group$/ });
        if (await chevron.getAttribute("aria-expanded") === "true") {
            await chevron.click();
        }

        const lastMember = list.getByText("zzz-member-06", { exact: true });
        const search = page.getByRole("textbox", { name: "Search monitored sites" });
        await search.fill("member-06");
        await expect(lastMember).toBeVisible();
        await page.getByRole("checkbox", { name: "Select all monitors" }).check();
        await expect(list.getByRole("checkbox", { name: /zzz-member-06/ })).toBeChecked();
        await expect(list.getByRole("checkbox", { name: /zzz-group/ })).not.toBeChecked();
        await page.getByRole("button", { name: "Cancel" }).click();
        await search.clear();
        await expect(chevron).toHaveAttribute("aria-expanded", "false");
        await chevron.click();
        await expect(lastMember).toBeAttached();

        const lastMemberVisibleInList = await lastMember.evaluate((element) => {
            const listEl = element.closest("[data-testid='monitor-list']");
            if (!listEl) {
                return false;
            }

            element.scrollIntoView({ block: "end" });
            const listRect = listEl.getBoundingClientRect();
            const elementRect = element.getBoundingClientRect();
            return elementRect.top >= listRect.top - 1 && elementRect.bottom <= listRect.bottom + 1;
        });

        expect(lastMemberVisibleInList).toBe(true);
        await screenshot(testInfo, page);
    });
});
