/*!
// Frontend/backend build-version comparison.
//
// DO NOT MODIFY util-version-match.js!
// Need to run "pnpm run tsc" to compile if there are any changes.
//
// Backend uses the compiled file util-version-match.js
// Frontend uses util-version-match.ts
*/

/*
 * Nightly images rewrite package.json after dist is already compiled, so the
 * backend is `<frontend>-nightly-YYYYMMDDHHmmss` while the UI still has
 * `<frontend>`. That pair is the same build. Any other difference is mixed
 * dist and server.
 */
const NIGHTLY_STAMP = /^(.*)-nightly-\d{14}$/;

/**
 * Whether About should treat frontend and backend as the same build.
 * @param backendVersion From the server info payload
 * @param frontendVersion Baked in at `pnpm run build`
 * @returns Same build?
 */
export function frontendBackendVersionsMatch(backendVersion: unknown, frontendVersion: unknown): boolean {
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

/**
 * Whether the server now reports a different version from the last one this
 * page saw, meaning it was upgraded under an open page that should reload.
 *
 * The server leaves the version out until a connection has logged in, so a
 * missing value says nothing about a change. Treating it as one reloaded the
 * page on every reconnect, which on a phone is every return to a tab whose
 * connection dropped in the background.
 * @param lastKnown Last version this page saw, if any
 * @param reported Version in the latest server info, if any
 * @returns Should the page reload?
 */
export function serverVersionChanged(lastKnown: unknown, reported: unknown): boolean {
    return Boolean(lastKnown) && Boolean(reported) && lastKnown !== reported;
}
