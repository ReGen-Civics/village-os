/**
 * VISITOR DOORS: WHICH MODULES A VISITOR MAY USE (the lead, 7 Dec 2026: "Visitor profile is 'public' so that setting
 * is how we decide what is 'public = visitors' versus 'members'", and then "all modules should have this distinction
 * as nobody can access the site (aka public) without being a visitor").
 *
 * A module's served lifecycle decides its reach, for every module:
 *
 *   public   visitors and members
 *   members  members only: a visitor gets the 404 a closed module gives
 *   preview  admins only (requireModule); never a visitor
 *   off      nobody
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
 * The guard for a visitor door. Closed to visitors (members, preview or off), it answers the same 404 body
 * `requireModule` gives a closed module, so a visitor cannot tell a members-only module from one that is off.
 * It says nothing about WHO is asking: the route still checks the verified visitor itself.
 */
export function requireVisitorModule(moduleId: string) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    if (openToVisitors(moduleId)) return next();
    res.status(404).json({ error: "module_disabled", module: moduleId });
  };
}
