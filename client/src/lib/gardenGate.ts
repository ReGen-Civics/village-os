/**
 * AN OUTSIDE PAGE'S GARDEN GATE, ONCE (the Admin Garden, the outside pages; shared/gardenOutsideGate.ts holds the text
 * each page carries and says why).
 *
 * Each admin page that lives outside /admin ends with one line, `export default gardenGate(Page)`. A person who may open
 * Admin is sent to the page's address inside it, `/admin?tab=outside&page=<path and search>#<hash>`, replacing the history
 * entry, where Admin draws the page in its place; everybody else gets the page itself, with nothing fetched. On /admin it
 * never sends anywhere: that is where Admin draws the page.
 *
 * AN ADDRESS UNDER /admin/ WAITS FOR WHO IS ASKING. Drawn before the sign-in is known, an admin's own page opened in the
 * site's look with all its reads, and then once more inside the garden. The wait is the sign-in's own, one short read.
 *
 * NOTHING FROM THE ADMIN FOLDER. Member routes import this file, so by the size pass's rule it is member code: it uses
 * only names every page already has (wouter's Redirect, memberReads.ts's reader of who is signed in, hasAdminAccess). One
 * copy here, where sixteen copies in the pages cost the members' side a block. A .ts file (createElement, no JSX), so
 * the build's small-module group takes it into a file members already load instead of a file of its own (vite.config.ts
 * PLAIN_HOME), which would cost another block.
 */
import { createElement, type ComponentProps, type ComponentType } from "react";
import { Redirect } from "wouter";
import { optionalAuth } from "@/lib/memberReads";
import { hasAdminAccess } from "@/lib/adminAccess";

/** The page, gated: sent into the garden for a person who may open Admin, drawn as itself for everyone else. */
export function gardenGate(Page: ComponentType): ComponentType {
  return function InGarden() {
    const auth = optionalAuth() as { user?: unknown; loading?: boolean } | undefined;
    const user = (auth?.user ?? null) as Parameters<typeof hasAdminAccess>[0];
    const where = window.location;
    if (auth?.loading && where.pathname.startsWith("/admin/")) return null;
    if (where.pathname !== "/admin" && hasAdminAccess(user)) {
      return createElement(Redirect, { to: `/admin?tab=outside&page=${encodeURIComponent(where.pathname + where.search)}${where.hash}`, replace: true } as ComponentProps<typeof Redirect>);
    }
    return createElement(Page);
  };
}
