/**
 * VISITOR DOORS: WHICH MODULES A VISITOR MAY USE (the lead, 7 Dec 2026: "Visitor profile is 'public' so that setting
 * is how we decide what is 'public = visitors' versus 'members'", and then "all modules should have this distinction
 * as nobody can access the site (aka public) without being a visitor").
 *
 * A module's served lifecycle decides its reach, for every module:
 *
 *   public   visitors and members
 *   members  members only: a visitor gets 401 auth_required, as requireModule answers a request with no member
 *   preview  admins only (requireModule); a visitor gets the 404 a closed module gives
 *   off      nobody; the same 404
 *
 * Core modules are always public (`effectiveLifecycle`), so a visitor door on a core module is always open, and
 * goes through here anyway so that no visitor route decides this on its own.
 *
 * Every route a VISITOR reaches (the vos_portal cookie, never a member token) mounts behind `requireVisitorModule`.
 * A visitor has no users row, so `requireModule` cannot serve them: its `members` branch asks for a member sign-in.
 * Code that needs the answer outside a route (a flag in a response, a block on a page) asks `openToVisitors`. A
 * visitor's request is not metered as module use: the meter counts members living in a module.
 */
import type { NextFunction, Request, Response } from "express";
import { effectiveLifecycle } from "./modules";

/** Whether a visitor may use this module now: only while it is served `public`. */
export function openToVisitors(moduleId: string): boolean {
  return effectiveLifecycle(moduleId) === "public";
}

/**
 * The guard for a visitor door, answering as `requireModule` answers a request with no member behind it: at
 * `members`, 401 `auth_required` (the module is there, for members); at `preview` or `off`, the 404 a closed module
 * gives, so its existence stays hidden. It says nothing about WHO is asking: the route still checks the verified
 * visitor itself.
 */
export function requireVisitorModule(moduleId: string) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    const lc = effectiveLifecycle(moduleId);
    if (lc === "public") return next();
    if (lc === "members") {
      res.status(401).json({ error: "auth_required", module: moduleId });
      return;
    }
    res.status(404).json({ error: "module_disabled", module: moduleId });
  };
}
