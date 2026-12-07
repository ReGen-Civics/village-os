/**
 * THE PAGES THAT DRAW WITHOUT THE SITE'S HEADER AND BAR (Admin, OAuthAuthorize, Reset). Moved here from App.tsx,
 * unchanged, so the loading screen (App.tsx, PageLoading) and the fix desk's root (components/feedback/FixDeskRoot.tsx,
 * which draws the phone's Fixes & features button where no Layout, and so no corner, is drawn) read one rule.
 */
export const SHELL_LESS = /^\/(?:admin|oauth\/authorize|reset)(?:\/|$)/;

/** Whether this path draws no shell of its own. */
export function isShellLess(path: string): boolean {
  return SHELL_LESS.test(path);
}

/**
 * The shell-less pages that still stand the phone's Fixes & features button: Admin (the fix desk, spec section 3: "a
 * founder reports from Admin more than from anywhere"). The other two are a password reset and a sign-in consent,
 * one act each, which keep the quiet the corner keeps on the sign-in pages (mobile/MobileFab.tsx, isBareRoute).
 */
export function standsFixesButtonWithoutShell(path: string): boolean {
  return isShellLess(path) && (path === "/admin" || path.startsWith("/admin/"));
}
