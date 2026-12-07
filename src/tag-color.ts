/*!
// Tag color rules shared by frontend and backend.
//
// DO NOT MODIFY tag-color.js!
// Need to run "pnpm run tsc" to compile if there are any changes.
//
// Backend uses the compiled file tag-color.js
// Frontend uses tag-color.ts
*/

export const DEFAULT_TAG_COLOR = "var(--color-tag-default)";
export const DEFAULT_TAG_HEX_COLOR = "#4B5563";
export const TAG_COLOR_PATTERN = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;

/**
 * Whether a value is a supported tag color rather than an arbitrary CSS value.
 * @param value Candidate color
 * @returns true for #RGB or #RRGGBB
 */
export function isValidTagColor(value: unknown): value is string {
    return typeof value === "string" && TAG_COLOR_PATTERN.test(value);
}

/**
 * Reject a tag color before it can be persisted.
 * @param value Candidate color
 * @returns {void}
 * @throws {Error} when the value is not a supported hex color
 */
export function validateTagColor(value: unknown): void {
    if (!isValidTagColor(value)) {
        throw new Error("Tag color must be a hexadecimal color in #RGB or #RRGGBB format");
    }
}

/**
 * Keep legacy or externally-written invalid values out of inline CSS.
 * @param value Stored tag color
 * @returns Safe CSS color
 */
export function safeTagColor(value: unknown): string {
    return isValidTagColor(value) ? value : DEFAULT_TAG_COLOR;
}
