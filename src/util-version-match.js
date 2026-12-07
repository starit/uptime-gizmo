"use strict";
/*!
// Frontend/backend build-version comparison.
//
// DO NOT MODIFY util-version-match.js!
// Need to run "pnpm run tsc" to compile if there are any changes.
//
// Backend uses the compiled file util-version-match.js
// Frontend uses util-version-match.ts
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.serverVersionChanged = exports.frontendBackendVersionsMatch = void 0;
const NIGHTLY_STAMP = /^(.*)-nightly-\d{14}$/;
function frontendBackendVersionsMatch(backendVersion, frontendVersion) {
    if (!backendVersion) {
        return true;
    }
    if (backendVersion === frontendVersion) {
        return true;
    }
    if (typeof backendVersion !== "string" || typeof frontendVersion !== "string") {
        return false;
    }
    const stamped = backendVersion.match(NIGHTLY_STAMP);
    return Boolean(stamped && stamped[1] === frontendVersion);
}
exports.frontendBackendVersionsMatch = frontendBackendVersionsMatch;
function serverVersionChanged(lastKnown, reported) {
    return Boolean(lastKnown) && Boolean(reported) && lastKnown !== reported;
}
exports.serverVersionChanged = serverVersionChanged;
