/*
 * Requests a dialog locks itself for, sent with the root's emitWithTimeout().
 *
 * socket.io drops a pending reply callback without calling it when the
 * connection closes, which is routine on a phone returning to a backgrounded
 * tab. Without a limit the dialog stayed locked until the page was reloaded.
 */

/** A save, delete or lookup the server answers by itself. */
export const REQUEST_TIMEOUT_MS = 30 * 1000;

/**
 * A "Test" that also waits on an outside system: a notification provider, a
 * Docker host, a remote browser. An SMTP server alone can take a while.
 */
export const PROBE_TIMEOUT_MS = 60 * 1000;

/**
 * The root's emitWithTimeout(timeout, event, ...args, callback). The callback
 * gets the server's response, or `{ ok: false, msg, noReply: true }` when the
 * connection dropped or no reply came in time.
 */
export type EmitWithTimeout = (timeout: number, event: string, ...args: unknown[]) => void;

/**
 * A create that got no reply may still have been saved, and retrying it would
 * save a second copy. Find the item it may have made in the list the server
 * resent on reconnecting: one that is new since `knownIds` was taken and that
 * `matches` the form, so the retry can update it instead.
 * @param list The current list
 * @param knownIds Ids in the list when the unanswered create was sent
 * @param matches Whether an item is the one the form submitted
 * @returns Its id, or null if the create was not saved
 */
export function findUnansweredCreate<T extends { id?: unknown }>(
    list: readonly T[],
    knownIds: readonly unknown[],
    matches: (item: T) => boolean
): NonNullable<T["id"]> | null {
    const found = list.find((item) => !knownIds.includes(item.id) && matches(item));
    return found?.id ?? null;
}
