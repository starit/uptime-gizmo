/*
 * How long a dialog waits for the server's reply before giving up, for use
 * with the root's emitWithTimeout().
 *
 * Dialogs lock while a request is out. socket.io drops a pending reply
 * callback without calling it when the connection closes, so without a limit
 * a connection lost mid-request (routine on a phone returning to a
 * backgrounded tab) left the dialog locked until the page was reloaded.
 */

/** A save, delete or lookup the server answers by itself. */
export const REQUEST_TIMEOUT_MS = 30 * 1000;

/**
 * A "Test" that also waits on an outside system: a notification provider, a
 * Docker host, a remote browser. An SMTP server alone can take a while.
 */
export const PROBE_TIMEOUT_MS = 60 * 1000;
