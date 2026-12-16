import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot } from "../util-test";

test.describe("Status page workspace", () => {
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
        const chooser = page.waitForEvent("filechooser");
        await dialog.getByRole("button", { name: "Choose image" }).click();
        await (await chooser).setFiles("public/icon-512x512.png");
        const apply = dialog.getByRole("button", { name: "Use this logo" });
        await expect(apply).toBeInViewport();
        const body = dialog.locator(".gizmo-dialog__body");
        expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await apply.click();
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
