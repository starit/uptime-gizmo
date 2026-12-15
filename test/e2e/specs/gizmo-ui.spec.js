import { expect, test } from "@playwright/test";
import { login, restoreSqliteSnapshot } from "../util-test";

test.describe("Gizmo UI", () => {
    test.beforeEach(async ({ page }) => {
        await restoreSqliteSnapshot();
        await page.goto("./settings/appearance");
        await login(page);
        const toggle = page.getByRole("button", { name: "UI Components" });
        await toggle.press("Enter");
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        await expect(page.locator("#ui-input")).toBeVisible();
    });

    test("native and Vue controls stay aligned in both themes and on phones", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        const preview = page.locator(".ui-preview");
        for (const width of [1280, 320]) {
            await page.setViewportSize({ width, height: 800 });
            for (const theme of ["dark", "light"]) {
                await page.locator(`input[name="theme"][value="${theme}"]`).press("Space");
                await expect(page.locator("body")).toHaveClass(new RegExp(theme));

                const pairs = await preview.evaluate((root) => {
                    const style = (selector) => {
                        const css = getComputedStyle(root.querySelector(selector));
                        return [css.height, css.fontSize, css.border, css.borderRadius, css.color, css.backgroundColor];
                    };
                    return [
                        [style("#ui-input"), style("#ui-native")],
                        [style("#ui-component-select"), style("#ui-select")],
                        [style(".gizmo-button--secondary"), style(".gizmo-native-button--secondary")],
                        [style(".gizmo-switch__input"), style("#ui-native-switch")],
                    ];
                });
                for (const [component, native] of pairs) {
                    expect(component).toEqual(native);
                }
                await expect(preview.locator("#ui-native")).toHaveCSS("height", "40px");
                await expect(preview.locator("#ui-native")).toHaveCSS("font-size", width === 320 ? "16px" : "14px");
                await expect(preview.locator(".gizmo-button--sm").first()).toHaveCSS("height", width === 320 ? "40px" : "32px");
                expect(await preview.evaluate((root) => root.scrollWidth - root.clientWidth)).toBe(0);
            }
        }
    });

    test("keyboard controls, validation and long dialog content", async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        const preview = page.locator(".ui-preview");
        const input = preview.locator("#ui-input");
        await input.fill("https://example.com/" + "x".repeat(1024));
        await expect(preview.locator("#ui-native")).toHaveValue(await input.inputValue());
        await expect(preview.locator("#ui-input-error")).toHaveAttribute("aria-invalid", "true");
        await expect(preview.locator("#ui-input-error")).toHaveAccessibleDescription("Timeout after 48 seconds");
        await expect(preview.locator("#ui-readonly")).not.toBeEditable();
        await expect(preview.locator("#ui-disabled")).toBeDisabled();
        const loading = preview.locator("button.is-icon-only[aria-busy=true]");
        await expect(loading).toBeDisabled();
        await expect(loading).toHaveCSS("width", "40px");

        const checkbox = preview.getByRole("checkbox", { name: "GizmoCheckbox" });
        await checkbox.press("Space");
        await expect(preview.locator("#ui-native-check")).not.toBeChecked();
        await page.keyboard.press("Tab");
        const toggle = preview.getByRole("switch");
        await expect(toggle).toBeFocused();
        await expect(toggle).toHaveCSS("outline-style", "solid");
        await toggle.press("Space");
        await expect(preview.locator("#ui-native-switch")).not.toBeChecked();

        const menu = preview.getByRole("button", { name: /GizmoMenu/ });
        await menu.press("ArrowDown");
        await expect(page.getByRole("menu")).toBeVisible();
        await page.keyboard.press("End");
        await page.keyboard.press("Enter");
        await expect(preview.locator("#ui-select")).toHaveValue("7d");
        await expect(menu).toBeFocused();

        const open = preview.getByRole("button", { name: "GizmoDialog" });
        await open.press("Enter");
        const dialog = page.getByRole("dialog", { name: "GizmoDialog" });
        await expect(dialog).toBeVisible();
        const body = dialog.locator(".gizmo-dialog__body");
        expect(await body.evaluate((el) => el.scrollWidth === el.clientWidth && el.scrollHeight > el.clientHeight)).toBe(true);
        await expect(dialog.locator("footer button")).toBeInViewport();
        await page.setViewportSize({ width: 568, height: 320 });
        await dialog.locator("footer button").scrollIntoViewIfNeeded();
        await expect(dialog.locator("footer button")).toBeInViewport();
        expect(await dialog.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(true);
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(open).toBeFocused();
    });
});
