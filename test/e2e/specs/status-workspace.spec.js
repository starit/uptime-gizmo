import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot } from "../util-test";

/**
 * Choose and crop a logo without leaving the page settings.
 * @param {import("@playwright/test").Page} page Status page editor
 * @param {string} file Image fixture
 * @returns {Promise<void>}
 */
async function uploadLogo(page, file) {
    const dialog = page.getByRole("dialog");
    const chooser = page.waitForEvent("filechooser");
    await dialog.getByRole("button", { name: "Choose image" }).click();
    await (await chooser).setFiles(file);
    const apply = dialog.getByRole("button", { name: "Use this logo" });
    await expect(apply).toBeInViewport();
    const body = dialog.locator(".gizmo-dialog__body");
    expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await apply.click();
    await expect(dialog).toBeHidden();
}

test.describe("Status page workspace", () => {
    // WebKit can bypass Playwright routes after the service worker claims the page.
    test.use({ serviceWorkers: "block" });

    test.beforeEach(async ({ page }) => {
        await restoreSqliteSnapshot();
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto("./manage-status-page");
        await login(page);
        await page.getByRole("link", { name: "New Status Page" }).click();
        await page.getByTestId("name-input").fill("Service health");
        await page.getByTestId("slug-input").fill("invalid--path");
        await page.getByTestId("submit-button").click();
        await expect(page.getByTestId("slug-input")).toHaveAttribute("aria-invalid", "true");
        await page.getByTestId("slug-input").fill("Health-Check");
        await expect(page.getByText(/http.*\/status\/health-check/)).toBeVisible();
        await page.getByTestId("submit-button").click();
        await page.waitForURL("/status/health-check?edit");
        await expect(page.getByTestId("save-button")).toBeVisible();
    });

    test("keeps a mobile draft across preview, saves it and manages the page by path", async ({ page }) => {
        const title = "East-" + "W".repeat(90);
        const description = "Check **service health** before retrying.";
        await page.getByRole("button", { name: "Page settings" }).click();
        const sidebar = page.getByTestId("edit-sidebar");
        await sidebar.locator("#title").fill(title);
        await page.getByTestId("description-input").fill(description);
        await sidebar.locator(".sidebar-nav select").selectOption("statusPageHeaderAppearance");
        await expect(sidebar.locator("#statusPageHeaderAppearance")).toBeFocused();
        await page.getByTestId("theme-select").selectOption("dark");
        await page.getByTestId("logo-position-select").selectOption("hidden");

        await page.getByRole("button", { name: "Preview" }).click();
        await expect(sidebar).toBeHidden();
        await expect(page.getByTestId("status-page-title")).toHaveText(title);
        await expect(page.getByTestId("status-page-title").locator("img")).toHaveCount(0);
        await expect(page.getByTestId("description").locator("strong")).toHaveText("service health");
        await expect(page.locator("body")).toHaveClass(/dark/);
        await expect(page.getByTestId("add-group-button")).toBeHidden();

        for (const width of [320, 768, 1280]) {
            await page.setViewportSize({ width, height: 720 });
            const main = page.getByTestId("status-page-main");
            expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        }
        await page.getByRole("button", { name: "Back to editing" }).click();
        await expect(page.getByTestId("description-input")).toHaveValue(description);
        await page.getByTestId("save-button").click();
        await page.waitForURL("/status/health-check");
        await expect(page.getByTestId("status-page-title")).toHaveText(title);
        await expect(page.getByTestId("description").locator("strong")).toHaveText("service health");

        await page.setViewportSize({ width: 320, height: 720 });
        await page.goto("./manage-status-page");
        const search = page.getByRole("searchbox", { name: "Search by title, path or domain" });
        await search.fill("absent");
        await expect(page.getByText("No matching status pages")).toBeVisible();
        await search.fill("HEALTH-CHECK");
        await expect(page.getByText(title)).toBeVisible();
        await page.getByRole("button", { name: /Delete · East-/ }).click();
        await expect(page.getByRole("dialog")).toContainText("/status/health-check");
        await page.getByRole("button", { name: "Cancel" }).click();
        await page.getByRole("link", { name: "Edit", exact: true }).click();
        await page.getByRole("button", { name: "Page settings" }).click();
        await expect(sidebar.locator("#title")).toHaveValue(title);
    });

    test("crops a logo on a narrow screen and deletes only the selected page", async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.getByRole("button", { name: "Page settings" }).click();
        await page.getByTestId("theme-select").selectOption("dark");
        await page.getByRole("button", { name: "Upload logo" }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toHaveAccessibleDescription(/256 × 256.*10 MB/);
        await dialog.locator("input[type=file]").setInputFiles("public/favicon-dark-48x48.png");
        await expect(dialog.getByRole("alert")).toContainText("256");
        await uploadLogo(page, "public/icon-512x512.png");
        await page.getByRole("button", { name: "Preview" }).click();
        await expect(page.getByTestId("status-page-title").locator("img")).toHaveAttribute("src", /^data:image\/png/);
        await page.getByTestId("save-button").click();
        await page.waitForURL("/status/health-check");
        await page.goto("./manage-status-page");
        await page.getByRole("button", { name: "Delete · Service health" }).click();
        await expect(dialog).toContainText("Service health");
        await dialog.getByRole("button", { name: "Delete" }).click();
        await expect(page.getByText("No status pages")).toBeVisible();
    });

    test("moves a monitor across groups, verifies the guest view and removes it from the page", async ({ page, browser }) => {
        const name = "Order API · 上海";
        const monitorTab = await page.context().newPage();
        await monitorTab.goto("./add");
        await monitorTab.getByTestId("monitor-type-select").selectOption("push");
        await monitorTab.getByTestId("friendly-name-input").fill(name);
        await monitorTab.getByTestId("save-button").click();
        await monitorTab.waitForURL("/dashboard/*");
        await monitorTab.close();

        for (const title of ["Primary", "Other"]) {
            await page.getByTestId("add-group-button").click();
            await page.getByTestId("group-name").first().fill(title);
        }
        const choose = page.getByTestId("monitor-select");
        await choose.click();
        await choose.getByRole("option", { name }).click();
        const groups = page.getByTestId("group");
        await expect(groups.first().getByTestId("monitor-name")).toHaveText(name);
        const actions = page.getByRole("button", { name: "Actions · " + name });
        await actions.press("Enter");
        await page.getByRole("menuitem", { name: "Move to Primary" }).press("Enter");
        await expect(groups.last().getByTestId("monitor-name")).toHaveText(name);
        await page.getByRole("button", { name: "Actions · Other" }).click();
        await page.getByRole("menuitem", { name: /Remove Other/ }).click();
        await expect(groups).toHaveCount(1);
        await page.getByTestId("save-button").click();
        await page.waitForURL("/status/health-check");

        const visitor = await browser.newPage({ viewport: { width: 320, height: 640 } });
        try {
            await visitor.goto(page.url());
            await expect(visitor.getByTestId("group-name")).toHaveText("Primary");
            await expect(visitor.getByTestId("monitor-name")).toHaveText(name);
            await expect(visitor.getByTestId("edit-button")).toHaveCount(0);
            await expect(visitor.getByTestId("monitor-settings")).toHaveCount(0);
            expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        } finally {
            await visitor.close();
        }

        await page.getByTestId("edit-button").click();
        await actions.click();
        await page.getByRole("menuitem", { name: /Remove Order API/ }).click();
        await expect(page.getByTestId("monitor-name")).toHaveCount(0);
        await page.getByTestId("save-button").click();
        await expect(page.getByTestId("edit-button")).toBeVisible();
        await expect(page.getByTestId("monitor-name")).toHaveCount(0);
        await page.goto("./list");
        await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
    });

    test("updates a live incident, then edits and removes its resolved history", async ({ page, request }) => {
        // Prime the same anonymous responses a visitor could have cached before publication.
        const publicIncidents = async (path = "") => {
            const response = await request.get("/api/status-page/health-check" + path);
            expect(response.ok()).toBe(true);
            return (await response.json()).incidents.map(({ title }) => title);
        };
        const feed = "/incident-history";
        expect(await publicIncidents()).toEqual([]);
        expect(await publicIncidents(feed)).toEqual([]);
        await page.setViewportSize({ width: 320, height: 640 });
        await page.getByTestId("create-incident-button").click();
        const form = page.getByTestId("incident-edit");
        await form.getByTestId("incident-title").fill("Gateway delayed");
        await form.getByTestId("incident-content-editable").fill("Investigating");
        await form.getByTestId("post-incident-button").click();
        const active = page.getByTestId("incident");
        await active.getByRole("button", { name: "Edit" }).click();
        expect(await publicIncidents()).toEqual(["Gateway delayed"]);
        expect(await publicIncidents(feed)).toEqual(["Gateway delayed"]);
        await form.getByTestId("incident-title").fill("Gateway recovering");
        await form.getByTestId("post-incident-button").click();
        await expect(active).toHaveCount(1);
        await expect(active).toContainText("Gateway recovering");
        expect(await publicIncidents()).toEqual(["Gateway recovering"]);
        expect(await publicIncidents(feed)).toEqual(["Gateway recovering"]);
        await active.getByRole("button", { name: "Resolve" }).click();

        const history = page.getByTestId("incident-group");
        await expect(history).toContainText("Gateway recovering");
        expect(await publicIncidents()).toEqual([]);
        expect(await publicIncidents(feed)).toEqual(["Gateway recovering"]);
        await history.getByRole("button", { name: "Edit" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.locator("#incident-title").fill("Gateway restored");
        await dialog.locator("#incident-content").fill("All regions are available");
        await dialog.locator("#incident-style").selectOption("info");
        await dialog.getByRole("button", { name: "Save" }).click();
        await expect(history).toContainText("Gateway restored");
        await expect(history).toContainText("All regions are available");
        expect(await publicIncidents(feed)).toEqual(["Gateway restored"]);
        await page.getByTestId("save-button").click();
        await page.waitForURL("/status/health-check");
        await expect(active).toHaveCount(0);
        await expect(history).toContainText("Gateway restored");
        await page.getByTestId("edit-button").click();
        await history.getByRole("button", { name: "Delete" }).click();
        await expect(dialog).toContainText("Gateway restored");
        await dialog.getByRole("button", { name: "Cancel" }).click();
        await expect(history).toContainText("Gateway restored");
        await history.getByRole("button", { name: "Delete" }).click();
        await dialog.getByRole("button", { name: "Delete" }).click();
        await expect(history).toHaveCount(0);
        expect(await publicIncidents(feed)).toEqual([]);
    });

    test("keeps both published pages intact when an editor tries to reuse a path", async ({ page, request }) => {
        await page.getByTestId("save-button").click();
        await page.waitForURL("/status/health-check");
        await page.goto("./add-status-page");
        await page.getByTestId("name-input").fill("Second page");
        await page.getByTestId("slug-input").fill("health-check");
        await page.getByTestId("submit-button").click();
        await expect(page.getByTestId("slug-input")).toHaveAccessibleDescription("This path is already in use. Choose another one.");
        await expect(page.getByTestId("slug-input")).toBeFocused();
        await page.getByTestId("slug-input").fill("orders-health");
        await page.getByTestId("submit-button").click();
        await page.waitForURL("/status/orders-health?edit");
        await page.getByRole("button", { name: "Page settings" }).click();
        await page.getByRole("button", { name: "Upload logo" }).click();
        await uploadLogo(page, "public/icon-512x512.png");
        await page.getByTestId("save-button").click();
        await page.waitForURL("/status/orders-health");
        const logo = page.getByTestId("status-page-title").locator("img");
        const readLogo = async (url) => {
            const response = await request.get(url);
            expect(response.ok()).toBe(true);
            return response.body();
        };
        await expect(logo).toHaveAttribute("src", /\/upload\/logo/);
        const logoUrl = await logo.getAttribute("src");
        const original = await readLogo(logoUrl);
        await page.getByTestId("edit-button").click();
        await page.getByRole("button", { name: "Page settings" }).click();
        await page.getByRole("button", { name: "Upload logo" }).click();
        await uploadLogo(page, "public/images/uptime-gizmo-logo-horizontal-on-dark.png");
        const slug = page.locator("#slug");
        await slug.fill("Health-Check");
        await page.getByTestId("save-button").click();
        await expect(slug).toHaveAccessibleDescription("This path is already in use. Choose another one.");
        await expect(slug).toBeFocused();
        await expect(page.locator("#title")).toHaveValue("Second page");
        expect((await readLogo(logoUrl)).equals(original)).toBe(true);
        await slug.fill("orders-health");
        await page.getByTestId("save-button").click();
        await expect(page.getByTestId("edit-button")).toBeVisible();
        await expect(logo).toHaveAttribute("src", /\/upload\/logo/);
        const updated = await readLogo(await logo.getAttribute("src"));
        expect(updated.equals(original)).toBe(false);
        await expect(page.getByTestId("status-page-title")).toHaveText("Second page");
        await page.goto("./status/health-check");
        await expect(page.getByTestId("status-page-title")).toHaveText("Service health");
    });

    test("offers login when a saved session has expired before editing", async ({ page }) => {
        await page.getByTestId("save-button").click();
        await page.waitForURL("/status/health-check");
        await page.evaluate(() => localStorage.setItem("token", "expired-session"));
        await page.goto("./status/health-check?edit");
        const notice = page.getByRole("alert").filter({ hasText: "Log in again" });
        await expect(notice).toBeVisible();
        await expect(page.getByTestId("save-button")).toHaveCount(0);
        await notice.getByRole("link", { name: "Log in" }).click();
        await login(page);
        await page.getByRole("link", { name: "Edit", exact: true }).click();
        await expect(page.getByTestId("save-button")).toBeEnabled();
    });

    test("validates the address, persists domains and discards only the draft", async ({ page }) => {
        await page.getByRole("button", { name: "Page settings" }).click();
        const sidebar = page.getByTestId("edit-sidebar");
        const slug = sidebar.locator("#slug");
        const save = page.getByTestId("save-button");
        await slug.fill("bad--path");
        await page.getByRole("button", { name: "Preview" }).click();
        await save.click();
        await expect(slug).toBeFocused();
        await expect(slug).toHaveAttribute("aria-invalid", "true");
        await expect(sidebar.locator("#slug-error")).toBeInViewport({ ratio: 1 });
        await slug.fill("Regional-Health");
        await sidebar.getByRole("button", { name: "Add a domain" }).click();
        const domain = sidebar.locator(".domain-row input");
        await expect(domain).toBeFocused();
        await domain.fill("status.example.test");
        await page.getByTestId("rss-title-input").fill("Service health feed");
        await save.click();
        await page.waitForURL("/status/regional-health");
        await page.goto("./manage-status-page");
        await page.getByRole("searchbox").fill("status.example.test");
        await expect(page.getByRole("listitem").filter({ hasText: "/status/regional-health" })).toBeVisible();
        await page.getByRole("link", { name: "Edit", exact: true }).click();
        await page.getByRole("button", { name: "Page settings" }).click();
        await expect(domain).toHaveValue("status.example.test");
        await expect(page.getByTestId("rss-title-input")).toHaveValue("Service health feed");
        await sidebar.locator(".domain-row button").click();
        await expect(domain).toHaveCount(0);
        await sidebar.locator("#title").fill("Unsaved name");
        await page.getByRole("button", { name: "Discard" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("button", { name: "Cancel" }).click();
        await expect(sidebar.locator("#title")).toHaveValue("Unsaved name");
        await page.getByRole("button", { name: "Discard" }).click();
        await dialog.getByRole("button", { name: "Discard" }).click();
        await page.waitForURL("/status/regional-health");
        await expect(page.getByRole("heading", { name: "Service health" })).toBeVisible();
        await page.getByTestId("edit-button").click();
        await page.getByRole("button", { name: "Page settings" }).click();
        await expect(domain).toHaveValue("status.example.test");
        await sidebar.getByRole("button", { name: "Delete" }).click();
        await expect(dialog).toContainText("/status/regional-health");
        await dialog.getByRole("button", { name: "Delete" }).click();
        await page.waitForURL("/manage-status-page");
        await expect(page.getByText("/status/regional-health")).toHaveCount(0);
    });

    test("keeps older pinned incidents visible when loading and retrying more history", async ({ page }) => {
        await page.getByTestId("create-incident-button").click();
        await page.getByTestId("incident-title").fill("Ongoing maintenance");
        await page.getByTestId("incident-content-editable").fill("Work continues");
        await page.getByTestId("post-incident-button").click();
        await expect(page.getByTestId("incident")).toBeVisible();

        const history = "**/api/status-page/health-check/incident-history";
        await page.route(history, (route) => route.fulfill({
            json: {
                ok: true,
                incidents: [{ id: 42, title: "Recent repair", createdDate: "2099-01-01 00:00:00", active: false }],
                nextCursor: "2099-01-01 00:00:00",
                hasMore: true,
            },
        }));
        await page.getByTestId("save-button").click();
        await page.waitForURL("/status/health-check");
        await expect(page.getByText("Recent repair")).toBeVisible();
        await expect(page.getByTestId("incident")).toHaveText(/Ongoing maintenance/);
        await page.route(history + "?cursor=*", (route) => route.abort(), { times: 1 });
        const section = page.locator(".past-incidents-section");
        await section.getByRole("button", { name: "Load More" }).click();
        await section.getByRole("button", { name: "Retry" }).click();
        await expect(section.getByRole("button")).toHaveCount(0);
        await expect(page.getByTestId("incident")).toHaveCount(1);
        await expect(section).not.toContainText("Ongoing maintenance");
    });

    test("reorders and collapses groups by keyboard and retries failed public feeds", async ({ page }) => {
        await page.getByTestId("create-incident-button").click();
        await page.getByTestId("incident-title").fill("Unpublished incident");
        await page.getByTestId("save-button").click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toContainText("unpublished incident");
        await dialog.getByRole("button", { name: "Cancel" }).click();
        await expect(page.getByTestId("incident-title")).toHaveText("Unpublished incident");
        await page.getByTestId("incident-edit").getByRole("button", { name: "Cancel" }).click();

        const names = page.getByTestId("group-name");
        for (const name of ["Core", "Edge"]) {
            await page.getByTestId("add-group-button").click();
            await names.first().fill(name);
        }
        await page.getByRole("button", { name: "Actions · Edge" }).press("Enter");
        await page.getByRole("menuitem", { name: "Move down" }).press("Enter");
        await expect(names).toHaveText(["Core", "Edge"]);
        await page.getByTestId("save-button").click();
        await page.waitForURL("/status/health-check");
        await expect(names).toHaveText(["Core", "Edge"]);
        await page.getByRole("button", { name: "Collapse group Core" }).press("Enter");
        await expect(page.getByRole("button", { name: "Expand group Core" })).toHaveAttribute("aria-expanded", "false");
        await expect(page).toHaveURL(/collapse=/);

        await page.route("**/api/status-page/heartbeat/health-check", route => route.abort(), { times: 1 });
        await page.route("**/api/status-page/health-check/incident-history", route => route.abort(), { times: 1 });
        await page.reload();
        await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(2);
        await page.getByRole("button", { name: "Retry" }).first().click();
        await expect(page.getByTestId("update-countdown-text")).toBeVisible();
        await page.getByRole("button", { name: "Retry" }).click();
        await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Expand group Core" })).toBeVisible();
    });
});
