/**
 * AN OUTSIDE PAGE'S GARDEN GATE, ONCE (the Admin Garden, the outside pages; shared/gardenOutsideGate.ts holds the text
 * each page carries and says why).
 *
 * Each admin page that lives outside /admin ends with one line, `export default gardenGate(Page)`. A person in the
 * garden is sent to the page's address inside it, `/admin?tab=outside&page=<path and search>#<hash>`, replacing the
 * history entry, where Admin draws the page in its place; everybody else gets the page itself, with nothing fetched.
 *
 * "In the garden" is read from what the browser already holds, the same three facts the garden's own reader keeps
 * (components/admin/gardenMount/useGardenDial.ts; a test holds the keys equal): the person may open Admin; the
 * village's garden dial was not last seen off (`admin.gardenDial` is not "0"); this person has not chosen the old admin
 * (`admin.gardenOldAdmin:<id>` is not "1"). On /admin itself it never sends anywhere: that is where Admin draws the page.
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

function kept(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // A browser that keeps nothing cannot be told "off": the page is drawn as itself, or Admin and this gate would send a
    // person back and forth in a village whose garden is off.
    return "0";
  }
}

/** The page, gated: sent into the garden for a person in it, drawn as itself for everyone else. */
export function gardenGate(Page: ComponentType): ComponentType {
  return function InGarden() {
    const user = (optionalAuth()?.user ?? null) as Parameters<typeof hasAdminAccess>[0] & { id?: unknown };
    const where = window.location;
    if (where.pathname !== "/admin" && hasAdminAccess(user) && kept("admin.gardenDial") !== "0" && kept(`admin.gardenOldAdmin:${user?.id ?? ""}`) !== "1") {
      return createElement(Redirect, { to: `/admin?tab=outside&page=${encodeURIComponent(where.pathname + where.search)}${where.hash}`, replace: true } as ComponentProps<typeof Redirect>);
    }
    return createElement(Page);
  };
}
