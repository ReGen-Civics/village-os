/**
 * Whether a string is a path on the village's own site: one slash and then not another, no scheme, no backslash, no control character or space.
 * "//elsewhere", "https://x", "javascript:x" and "/\x" are refused. The server builds a one-click page's `href` only from a gathering's own
 * page and checks it with this; the page draws a link only if it passes. Its own file so the page imports nothing else with it.
 */
export function ownSitePath(value: unknown): value is string {
  return typeof value === "string" && /^\/(?![\/\\])[^\s\u0000-\u001f\u007f\\]*$/.test(value);
}
