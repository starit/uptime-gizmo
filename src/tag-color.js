"use strict";
/*!
// Tag color rules shared by frontend and backend.
//
// DO NOT MODIFY tag-color.js!
// Need to run "pnpm run tsc" to compile if there are any changes.
//
// Backend uses the compiled file tag-color.js
// Frontend uses tag-color.ts
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.safeTagColor = exports.validateTagColor = exports.isValidTagColor = exports.TAG_COLOR_PATTERN = exports.DEFAULT_TAG_HEX_COLOR = exports.DEFAULT_TAG_COLOR = void 0;
exports.DEFAULT_TAG_COLOR = "var(--color-tag-default)";
exports.DEFAULT_TAG_HEX_COLOR = "#4B5563";
exports.TAG_COLOR_PATTERN = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;
function isValidTagColor(value) {
    return typeof value === "string" && exports.TAG_COLOR_PATTERN.test(value);
}
exports.isValidTagColor = isValidTagColor;
function validateTagColor(value) {
    if (!isValidTagColor(value)) {
        throw new Error("Tag color must be a hexadecimal color in #RGB or #RRGGBB format");
    }
}
exports.validateTagColor = validateTagColor;
function safeTagColor(value) {
    return isValidTagColor(value) ? value : exports.DEFAULT_TAG_COLOR;
}
exports.safeTagColor = safeTagColor;
