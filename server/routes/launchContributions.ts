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
 * and the hourly retry, so server/index.ts holds one line for each.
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
  sendLaunchContributions,
  type SentLine,
} from "../lib/launchContributions";
import { refuse, refuseWith } from "../lib/refuse";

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
    if (user.role !== "founder") {
      refuse(res, 403, "launch.contributionsFoundersOnly", "Only a founder keeps this list.");
      return null;
    }
    return String(user.id);
  };
  const writer = async (req: Request, res: Response, bucket = "write"): Promise<string | null> => {
    const id = await founder(req, res);
    if (!id) return null;
    if (await overLimit(`contributions-${bucket}:${id}`, bucket === "write" ? WRITES_PER_WINDOW : PREVIEWS_PER_WINDOW, WINDOW_MS)) {
      refuse(res, 429, "launch.contributionsTooMany", "Too many changes at once. Try again in a few minutes.");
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
    if (!(await founder(req, res))) return;
    res.json(await founderView(deps));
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
    if (by) answer(res, await removeLine(deps, String(req.params.id), req.query.revision));
  });
}

/**
 * Send what the carried vote carries and tell the people concerned: each member once when theirs
 * arrives, each founder once for a line that could not be sent. Run by the launch closer and by the
 * hourly job; both halves are safe to repeat (occurrence keys, notice dedupe keys).
 */
export async function sendAndTell(deps: Pick<Deps, "getPool" | "members" | "notify">): Promise<string> {
  const lines = await sendLaunchContributions(deps.getPool());
  if (lines.length === 0) return "nothing to send";
  const everyone = await deps.members.all();
  const founders = everyone.filter((m: any) => m.role === "founder");
  for (const line of lines) {
    if (line.state === "posted") await tellMember(deps, line);
    if (line.state === "refused") {
      const name = String((everyone.find((m: any) => String(m.id) === line.userId) as any)?.name ?? "A member");
      for (const f of founders) await tellFounder(deps, String((f as any).id), name, line);
    }
  }
  const count = (s: SentLine["state"]) => lines.filter((l) => l.state === s).length;
  return `${count("posted")} sent, ${count("owed")} still owed, ${count("refused")} could not be sent`;
}

async function tellMember(deps: Pick<Deps, "notify">, line: SentLine): Promise<void> {
  const { tokenName: token, reason } = line;
  const amount = String(line.amount);
  await deps.notify({
    userId: line.userId,
    type: "wallet",
    title: `You received ${amount} ${token}`,
    body: `For what you gave before the Game began: ${reason}`,
    link: "/wallet",
    dedupeKey: `launch-contribution:${line.rowId}`,
    words: { key: "wallet.launchContribution", params: { amount, token, reason } },
  });
}

async function tellFounder(deps: Pick<Deps, "notify">, founderId: string, name: string, line: SentLine): Promise<void> {
  const { tokenName: token } = line;
  const amount = String(line.amount);
  const why = line.why ?? "the ledger refused it";
  await deps.notify({
    userId: founderId,
    type: "governance",
    title: `A contribution could not be sent to ${name}`,
    body: `${amount} ${token} stays unsent: ${why}. If it is still owed, send it with an ordinary mint request.`,
    link: "/journey-to-launch",
    dedupeKey: `launch-contribution-held:${line.rowId}:${founderId}`,
    words: { key: "governance.launchContributionHeld", params: { name, amount, token, why } },
  });
}
