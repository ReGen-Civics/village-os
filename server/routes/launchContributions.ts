/**
 * WHAT PEOPLE GAVE BEFORE THE GAME BEGAN: the list the launch vote carries.
 *
 *   GET    /api/launch/contributions/mine      a member: their own lines, and nothing else
 *   GET    /api/launch/contributions           a founder: the whole list
 *   POST   /api/launch/contributions           a founder: add a line
 *   PUT    /api/launch/contributions/:id       a founder: change a line
 *   DELETE /api/launch/contributions/:id       a founder: take a line off
 *   POST   /api/launch/contributions/import    a founder: preview a sheet, then save it
 *   PUT    /api/launch/contributions/none      a founder: "nobody gave anything before", or take that back
 *
 * A founder is an account with the founder role, the same people a launch asks
 * (server/lib/launchRoll.ts). An admin who is no founder is refused. NOTHING HERE
 * ISSUES ANYTHING: only the closer of a launch vote that carried does
 * (server/lib/launchContributions.ts). This module also owns that vote's two hooks
 * and the job's retry, so server/index.ts holds one line for each.
 */
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import {
  addLine,
  answerNone,
  editLine,
  founderView,
  importSheet,
  isRefusal,
  ownLines,
  removeLine,
} from "../lib/launchContributions";
import { sendAndTell } from "../lib/launchContributionNotices";
import { actsAsFounder } from "../repos/agentAccounts";
import { readsAsPlainMember } from "../lib/readAsMember";
import { refuseWith } from "../lib/refuse";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "members" | "overLimit" | "notify">;

const WRITES_PER_WINDOW = 120;
const PREVIEWS_PER_WINDOW = 60;
const WINDOW_MS = 15 * 60 * 1000;

export function register(app: Express, deps: Deps): void {
  const { authedUser, overLimit } = deps;

  /** The signed-in founder, or null once the refusal has been written. */
  const founder = async (req: Request, res: Response): Promise<string | null> => {
    const user = await authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    // A founder in person: never an agent account, and never a request marked to be read as a plain
    // member (the connector's open read, a QA token).
    // Nor a QA token that reads Admin as its holder (server/lib/liveView.ts): this list is the founders' alone.
    if (readsAsPlainMember(req) || (req as { liveView?: unknown }).liveView || !(await actsAsFounder(deps.getPool(), user))) {
      res.status(403).json({ code: "launch.contributionsFoundersOnly", error: "Only a founder keeps this list." });
      return null;
    }
    return String(user.id);
  };
  const writer = async (req: Request, res: Response, bucket = "write"): Promise<string | null> => {
    const id = await founder(req, res);
    if (!id) return null;
    if (await overLimit(`contributions-${bucket}:${id}`, bucket === "write" ? WRITES_PER_WINDOW : PREVIEWS_PER_WINDOW, WINDOW_MS)) {
      res.status(429).json({ code: "launch.contributionsTooMany", error: "Too many changes at once. Try again in a few minutes." });
      return null;
    }
    return id;
  };
  const answer = (res: Response, out: object) => (isRefusal(out) ? refuseWith(res, out.status, out, out.cell ? { cell: out.cell } : {}) : res.json(out));

  app.get("/api/launch/contributions/mine", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    res.json({ lines: await ownLines(deps, String(user.id)) });
  });
  app.get("/api/launch/contributions", async (req, res) => {
    const by = await founder(req, res);
    if (by) res.json(await founderView(deps, by));
  });
  app.put("/api/launch/contributions/none", async (req, res) => {
    const by = await writer(req, res);
    if (by) answer(res, await answerNone(deps, by, req.body?.none === true));
  });
  app.post("/api/launch/contributions/import", async (req, res) => {
    const by = await writer(req, res, req.body?.dryRun === false ? "write" : "preview");
    if (by) answer(res, await importSheet(deps, by, req.body ?? {}));
  });
  app.post("/api/launch/contributions", async (req, res) => {
    const by = await writer(req, res);
    if (by) answer(res, await addLine(deps, by, req.body ?? {}));
  });
  app.put("/api/launch/contributions/:id", async (req, res) => {
    const by = await writer(req, res);
    if (by) answer(res, await editLine(deps, by, String(req.params.id), req.body?.revision, req.body ?? {}));
  });
  app.delete("/api/launch/contributions/:id", async (req, res) => {
    const by = await writer(req, res);
    if (by) answer(res, await removeLine(deps, by, String(req.params.id), req.query.revision));
  });
}

export { sendAndTell };
