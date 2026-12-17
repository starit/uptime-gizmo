import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot, screenshot } from "../util-test";

test.describe("Monitor inventory", () => {
    test.beforeEach(async ({ page }) => {
        await restoreSqliteSnapshot(page);
    });

    test("tablet picker, theme switch and phone status filters work by keyboard", async ({ page }) => {
        await page.setViewportSize({ width: 768, height: 900 });
        await page.goto("./add");
        await login(page);
        await page.getByTestId("monitor-type-select").selectOption("group");
        await page.getByTestId("friendly-name-input").fill("Test group");
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");
        await page.getByRole("link", { name: "Dashboard", exact: true }).click();

        const picker = page.getByRole("button", { name: "Monitors", exact: true });
        await picker.press("Enter");
        const dialog = page.getByRole("dialog", { name: "Monitors" });
        await expect(dialog.getByRole("link", { name: /Test group/ })).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(picker).toBeFocused();

        await page.setViewportSize({ width: 390, height: 844 });
        await expect(picker).toBeHidden();
        for (const theme of ["Dark", "Light"]) {
            await page.getByRole("button", { name: "Theme" }).click();
            await page.getByRole("menuitem", { name: theme }).click();
            await expect(page.locator("body")).toHaveClass(new RegExp(theme.toLowerCase()));
        }

        const stats = page.getByRole("navigation", { name: "Quick Stats" });
        await expect(stats.getByRole("link")).toHaveCount(6);
        await stats.getByRole("link", { name: /Pause/ }).press("Enter");
        await expect(page).toHaveURL(/\/list\?status=pause$/);
        await expect(page.getByText("No monitors match these filters.")).toBeVisible();
        await page.getByRole("button", { name: "Clear current filters" }).first().click();
        await expect(page).toHaveURL(/\/list$/);
        await expect(page.getByTestId("monitor-inventory")).toContainText("Test group");

        const status = page.getByRole("button", { name: "Status", exact: true });
        await status.press("Enter");
        const paused = page.getByRole("dialog").getByRole("button", { name: /^Paused/ });
        await paused.press("Space");
        await expect(paused).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Escape");
        await expect(page.locator(".filter-dropdown-status").first()).toBeFocused();
    });

    test("long names and errors keep status badges readable and the full message accessible", async ({ page }) => {
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("crash", () => errors.push("Page crashed"));
        const name = "Region 华东 " + "W".repeat(128);
        const message = "Timeout " + "X".repeat(2048);
        await page.goto("./add");
        await login(page);
        await page.getByTestId("monitor-type-select").selectOption("push");
        await page.getByTestId("friendly-name-input").fill(name);
        const push = new URL(await page.locator("#push-url").inputValue());
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");
        await page.setViewportSize({ width: 320, height: 844 });
        const heading = page.getByRole("heading", { name: /Region 华东/ });
        await expect(heading).toBeVisible();
        const collapsedHeight = await heading.evaluate((el) => el.clientHeight);
        expect(collapsedHeight).toBeLessThan(120);
        await page.getByRole("button", { name: "Show full monitor details" }).click();
        await expect(heading).toContainText(name);
        expect(await heading.evaluate((el) => el.clientHeight)).toBeGreaterThan(collapsedHeight);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        await page.getByRole("button", { name: "Collapse monitor details" }).click();

        const response = await page.request.get(push.pathname, { params: { status: "down", msg: message } });
        expect((await response.json()).ok).toBe(true);

        await page.goto("./dashboard");
        for (const width of [1120, 768, 320]) {
            await page.setViewportSize({ width, height: 844 });
            const issue = page.locator(".issue-row").first();
            await expect(issue.getByRole("link", { name })).toBeVisible();
            await expect(issue.locator(".gizmo-status")).toHaveText("Down");
            await expect(issue.locator(".gizmo-status__icon")).toBeVisible();
            await expect.poll(() => issue.evaluate((el) => el.clientHeight)).toBeLessThan(160);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        }

        const preview = page.locator(".event-panel .message-preview").first();
        await preview.press("Enter");
        const dialog = page.getByRole("dialog", { name: "Message" });
        await expect(dialog).toContainText(message);
        expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await page.keyboard.press("Escape");
        await expect(preview).toBeFocused();

        // Text-only zoom can leave a narrower content area than a typical phone.
        await page.addStyleTag({ content: "html { font-size: 200% }" });
        await expect(page.locator(".issue-check time").first()).toBeVisible();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        await page.setViewportSize({ width: 768, height: 844 });
        const navigation = page.getByRole("navigation", { name: "Dashboard" });
        for (const tab of ["Dashboard", "Monitors", "Status Pages"]) {
            await expect(navigation.getByRole("link", { name: tab, exact: true })).toBeInViewport({ ratio: 1 });
        }
        const brand = await page.locator(".app-brand").boundingBox();
        expect(brand.x + brand.width).toBeLessThanOrEqual((await navigation.boundingBox()).x);

        await page.goto("./list");
        for (const width of [320, 390, 768, 961, 1440]) {
            await page.setViewportSize({ width, height: 844 });
            const inventory = page.getByTestId("monitor-inventory");
            const row = inventory.locator(width <= 960 ? ".inventory-card" : "tbody tr");
            await expect(row.getByRole("link", { name, exact: true })).toBeVisible();
            await expect.poll(() => row.evaluate((el) => el.clientHeight)).toBeLessThan(140);
            const badge = row.locator(".gizmo-status");
            await expect(badge).toHaveText("Down");
            expect(await badge.evaluate((el) => el.clientHeight)).toBeLessThan(32);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        }
        expect(errors).toEqual([]);
    });

    test("desktop inventory lists a monitor and opens its detail", async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto("./add");
        await login(page);

        await expect(page.getByTestId("monitor-type-select")).toBeVisible();
        await page.getByTestId("monitor-type-select").selectOption("http");
        await page.getByTestId("friendly-name-input").fill("inventory.example");
        await page.getByTestId("url-input").fill("https://www.example.com/");
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");

        await page.getByRole("link", { name: "Monitors", exact: true }).click();
        await page.waitForURL("/list");

        const inventory = page.getByTestId("monitor-inventory");
        await expect(inventory).toBeVisible();
        await expect(inventory).toContainText("inventory.example");
        await expect(inventory).toContainText("HTTP(s)");
        await expect(inventory).toContainText("https://www.example.com/");
        await expect(page.getByRole("heading", { name: "Monitors", exact: true })).toBeVisible();
        await expect(page.getByRole("radio", { name: "List" })).toBeChecked();
        await expect(page.getByRole("radio", { name: "Compact" })).toHaveCount(0);
        await screenshot(testInfo, page);

        await page.locator('label[for="inventory-layout-grid"]').click();
        await expect(inventory.locator(".inventory-cards--grid")).toBeVisible();
        await expect(inventory.locator(".inventory-cards--columns-4")).toBeVisible();
        const renderedColumnCount = () =>
            inventory
                .locator(".inventory-cards")
                .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(" ").length);
        await expect.poll(renderedColumnCount).toBe(4);
        await expect(inventory.locator(".inventory-card")).toHaveCount(1);
        await expect(inventory.locator(".inventory-card__metric-label")).toHaveText(["Uptime", "Last Check"]);
        await expect(inventory.locator(".inventory-card__signal")).toHaveCount(0);
        await expect(inventory.locator(".heartbeat-below")).toHaveCount(0);
        await expect(inventory.locator(".inventory-cards__toolbar .select-all")).toBeVisible();
        await page.locator('label[for="inventory-columns-2"]').click();
        await expect(page.getByRole("radio", { name: "Comfortable" })).toBeChecked();
        await expect(inventory.locator(".inventory-cards--columns-2")).toBeVisible();
        await expect.poll(renderedColumnCount).toBe(2);
        await screenshot(testInfo, page);

        await page.locator('label[for="inventory-layout-cards"]').click();
        await expect(inventory.locator(".inventory-cards--cards")).toBeVisible();
        await expect(inventory.locator(".inventory-cards--columns-2")).toBeVisible();
        await expect(inventory.locator(".inventory-cards--grid")).toHaveCount(0);
        await expect(inventory.locator(".inventory-card__metric-label")).toHaveText([
            "Uptime",
            "Last Check",
            "Interval",
        ]);
        await expect(inventory.locator(".heartbeat-below")).toBeVisible();
        await expect(inventory.locator(".inventory-card__signal")).toContainText("Heartbeat");
        await page.locator('label[for="inventory-columns-4"]').click();
        await expect(page.getByRole("radio", { name: "Dense" })).toBeChecked();
        await expect(inventory.locator(".inventory-cards--columns-4")).toBeVisible();
        await expect.poll(renderedColumnCount).toBe(4);
        await page.locator('label[for="inventory-layout-grid"]').click();
        await expect(inventory.locator(".inventory-cards--columns-2")).toBeVisible();
        await page.locator('label[for="inventory-layout-cards"]').click();
        await expect(inventory.locator(".inventory-cards--columns-4")).toBeVisible();
        await page.setViewportSize({ width: 1024, height: 800 });
        await expect(inventory.locator(".inventory-cards--cards")).toBeVisible();
        await expect
            .poll(async () =>
                page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
            )
            .toBe(true);
        await screenshot(testInfo, page);

        const cardLink = inventory.getByRole("link", { name: "Open monitor inventory.example" });
        await expect(cardLink).toBeVisible();
        await expect(inventory.getByRole("link", { name: "inventory.example", exact: true })).toHaveCount(0);
        const cardCheckbox = inventory.getByRole("checkbox", { name: "Check/Uncheck" });
        await cardCheckbox.check();
        await expect(page).toHaveURL(/\/list$/);
        await cardCheckbox.uncheck();
        await cardLink.focus();
        await expect(cardLink).toBeFocused();
        await cardLink.click();
        await page.waitForURL("/dashboard/*");
        await expect(page.getByRole("heading", { name: /inventory\.example/ })).toBeVisible();
        await screenshot(testInfo, page);
    });

    test("desktop inventory keeps group hierarchy collapsible", async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto("./add");
        await login(page);

        await page.getByTestId("monitor-type-select").selectOption("group");
        await page.getByTestId("friendly-name-input").fill("Inventory Group");
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");

        await page.goto("./add");
        await page.getByTestId("monitor-type-select").selectOption("http");
        await page.getByTestId("friendly-name-input").fill("Grouped Monitor");
        await page.getByTestId("url-input").fill("https://grouped.example.com/");
        await page.getByLabel("Monitor Group").selectOption({ label: "Inventory Group" });
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");

        await page.getByRole("link", { name: "Monitors", exact: true }).click();
        await page.waitForURL("/list");

        const inventory = page.getByTestId("monitor-inventory");
        const groupToggle = inventory.getByRole("button", { name: /group Inventory Group$/ });
        await expect(groupToggle).toBeVisible();

        if ((await groupToggle.getAttribute("aria-expanded")) === "true") {
            await groupToggle.click();
        }
        await expect(inventory.getByRole("link", { name: "Grouped Monitor" })).toBeHidden();

        await groupToggle.click();
        await expect(inventory.getByRole("link", { name: "Grouped Monitor" })).toBeVisible();
        await expect(groupToggle).toHaveAttribute("aria-expanded", "true");

        await page.locator('label[for="inventory-layout-grid"]').click();
        const groupCard = inventory.locator(".inventory-card--group");
        const childCard = inventory.locator(".inventory-card:not(.inventory-card--group)");
        const groupName = inventory.locator(".monitor-name-link").filter({ hasText: "Inventory Group" });
        const childName = inventory.locator(".monitor-name-link").filter({ hasText: "Grouped Monitor" });
        const sameTrackLayout = async () => {
            const [groupBox, childBox, groupNameBox, childNameBox] = await Promise.all([
                groupCard.boundingBox(),
                childCard.boundingBox(),
                groupName.boundingBox(),
                childName.boundingBox(),
            ]);
            return {
                childIndented: childNameBox.x - childBox.x > groupNameBox.x - groupBox.x,
                sameRow: Math.abs(groupBox.y - childBox.y) <= 1,
                sameWidth: Math.abs(groupBox.width - childBox.width) <= 1,
            };
        };
        await expect(groupCard).toBeVisible();
        await expect(childCard).toBeVisible();
        await expect(groupCard.locator(".inventory-card__group-context")).toHaveCount(0);
        await expect(childCard.locator(".inventory-card__group-context")).toHaveText("Inventory Group");
        await expect.poll(sameTrackLayout).toEqual({ childIndented: true, sameRow: true, sameWidth: true });

        await page.setViewportSize({ width: 961, height: 800 });
        await expect.poll(() => childName.evaluate((el) => el.clientWidth)).toBeGreaterThan(72);
        await expect(childCard.locator(".inventory-card__status")).toBeVisible();
        await page.setViewportSize({ width: 1280, height: 800 });

        await page.locator('label[for="inventory-layout-cards"]').click();
        await expect(inventory.locator(".inventory-cards--cards")).toBeVisible();
        await expect(childCard.locator(".inventory-card__group-context")).toHaveText("Inventory Group");
        await expect.poll(sameTrackLayout).toEqual({ childIndented: true, sameRow: true, sameWidth: true });
        await groupToggle.click();
        await expect(childCard).toBeHidden();
        await groupToggle.click();
        await expect(childCard).toBeVisible();
        await screenshot(testInfo, page);

        await page.setViewportSize({ width: 320, height: 844 });
        await expect(inventory.locator(".inventory-cards")).toBeVisible();
        await expect(inventory.getByRole("link", { name: "Grouped Monitor" })).toBeVisible();
        await expect
            .poll(async () =>
                page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
            )
            .toBe(true);
        await screenshot(testInfo, page);
    });

    test("mobile inventory uses the compact list and opens detail", async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto("./add");
        await login(page);

        await expect(page.getByTestId("monitor-type-select")).toBeVisible();
        await page.getByTestId("monitor-type-select").selectOption("http");
        await page.getByTestId("friendly-name-input").fill("inventory.example");
        await page.getByTestId("url-input").fill("https://www.example.com/");
        await page.getByTestId("save-button").click();
        await page.waitForURL("/dashboard/*");

        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByRole("navigation", { name: "Dashboard" }).getByRole("link", { name: "List" }).click();
        await page.waitForURL("/list");

        const inventory = page.getByTestId("monitor-inventory");
        await expect(inventory).toBeVisible();
        await expect(inventory).toContainText("inventory.example");
        await expect(inventory).toContainText("HTTP(s)");
        await expect(inventory).toContainText("https://www.example.com/");
        await expect(page.getByRole("heading", { name: "Monitors", exact: true })).toBeVisible();
        await screenshot(testInfo, page);

        await page.setViewportSize({ width: 1280, height: 800 });
        await page.locator('label[for="inventory-layout-cards"]').click();
        await expect(inventory.locator(".inventory-cards--cards")).toBeVisible();

        for (const width of [960, 768, 390, 320]) {
            await test.step(`${width}px uses compact layout without horizontal overflow`, async () => {
                await page.setViewportSize({ width, height: 844 });
                await expect(page.locator(".layout-toggle")).toBeHidden();
                await expect(inventory.locator(".inventory-cards")).toBeVisible();
                await expect(inventory.locator(".inventory-cards--grid")).toHaveCount(0);
                await expect(inventory.locator(".inventory-cards--cards")).toHaveCount(0);
                await expect
                    .poll(async () =>
                        page.evaluate(() => {
                            const viewportWidth = document.documentElement.clientWidth;
                            const overflow = Math.max(0, document.documentElement.scrollWidth - viewportWidth);
                            const offenders = [...document.body.querySelectorAll("*")]
                                .filter((element) => element.getBoundingClientRect().right > viewportWidth + 1)
                                .map((element) => ({
                                    className: element.className?.toString() || "",
                                    right: Math.round(element.getBoundingClientRect().right),
                                    tagName: element.tagName,
                                }))
                                .slice(0, 10);

                            return {
                                offenders: overflow > 0 ? offenders : [],
                                overflow,
                            };
                        })
                    )
                    .toEqual({ offenders: [], overflow: 0 });
                if (width < 768) {
                    const filtersButton = page.getByRole("button", { name: "Filters", exact: true });
                    await expect(filtersButton).toHaveAttribute("aria-expanded", "false");
                    await filtersButton.click();
                    await expect
                        .poll(async () =>
                            page.locator(".inventory-toolbar").evaluate((toolbar) => {
                                const search = toolbar.querySelector(".search-wrapper").getBoundingClientRect();
                                const filters = [
                                    ...toolbar.querySelectorAll(".filter-dropdown-status"),
                                    toolbar.querySelector(".type-filter"),
                                ].map((control) => control.getBoundingClientRect());
                                const filterButtonTops = filters.slice(0, -1).map(({ top }) => Math.round(top));
                                return {
                                    filterButtonsAligned:
                                        Math.max(...filterButtonTops) - Math.min(...filterButtonTops) <= 1,
                                    searchAboveFilters:
                                        Math.round(search.bottom) <= Math.min(...filters.map(({ top }) => top)),
                                    typeFilterWideEnough: filters.at(-1).width >= 128,
                                };
                            })
                        )
                        .toEqual({
                            filterButtonsAligned: true,
                            searchAboveFilters: true,
                            typeFilterWideEnough: true,
                        });
                    await filtersButton.click();
                }
            });
        }
        await screenshot(testInfo, page);

        await inventory.getByRole("checkbox", { name: "Check/Uncheck" }).check();
        await expect(page.locator(".selection-row")).toBeVisible();
        await expect
            .poll(async () =>
                page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
            )
            .toBe(true);
        await page.getByRole("button", { name: "Cancel" }).click();

        await inventory.getByRole("link", { name: "inventory.example" }).click();
        await page.waitForURL("/dashboard/*");
        await expect(page.getByRole("heading", { name: /inventory\.example/ })).toBeVisible();
        await screenshot(testInfo, page);
    });
});
