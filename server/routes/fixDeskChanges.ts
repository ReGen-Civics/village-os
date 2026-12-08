/**
 * WHAT PEOPLE'S REPORTS CHANGED (docs/FIX_DESK_SPEC.md section 7d; piece 11).
 *
 *   GET  /api/feedback/changes            every fix live on this village, newest first, a page at a time (members)
 *   POST /api/feedback/mine/show-name     { on: boolean }: show my name beside fixes I reported, or stop
 *
 * Rye, 4 Dec 2026, on who uses this: "everyday regular users will be using this game and giving feedback and helping
 * co-create it." This is where they see that their reports mattered.
 *
 * Registered by the feedback routes (server/routes/feedback.ts), so server/index.ts does not change.
 *
 * WHO READS. A signed-in person: never a stranger (401, "Sign in..."), never the connector or an agent token, never an
 * agent's account (403). One read is one page of at most CHANGES_PAGE_MAX fixes, with an `older` cursor for the next
 * page, rate limited per person, and costs four bounded statements whatever the page holds (the roots, the counts, the
 * names, and the member names the words are checked against): never a query per fix.
 *
 * WHAT A ROW SAYS, and why each part is safe for every member to read:
 *   - the judge's own short words: the FIRST LINE of the work order (`titleOfBrief`, shared/fixDeskOrders.ts, the same
 *     title a builder and a public GitHub issue already read). The judge writes it in its own words and is told never
 *     to quote or name anybody; it is scrubbed of addresses, phone numbers and long digit runs before it is stored
 *     (server/lib/fixDeskJudge.ts, `applyFloors`), and a work order that names any member is not stored at all. A
 *     person at the desk may write the order instead, and then it is only flagged when it names a member, so the line
 *     is checked against every member's name again here (`loadMemberNameCheck`) and dropped when it names one. Never
 *     the reporter's title or words, the rest of the order, the page's state, a picture, or the lane;
 *   - a RED fix (the judge's red lane: money, sign-in, who may do what, members' data, safety) carries no words of the
 *     judge's at all, only `guarded: true`, and the page says a fix was made in a careful area. The detail of a hole is
 *     not for a list, even after it is closed;
 *   - when it went live, how many different people reported it, and the first names of only those who chose to be
 *     named (server/repos/fixDeskChanges.ts decides that in SQL). Nothing else about a reporter: not even the id of one
 *     who is named.
 *
 * THE SWITCH takes `{ on: true }` or `{ on: false }` and nothing else: a body with any other key is refused, so it can
 * never name another person or a single report. It writes the choice on every report the signed-in person sent.
 */
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { loadMemberNameCheck } from "../lib/fixDeskJudge";
import { isAgentAccount } from "../repos/agentAccounts";
import { liveRoots, namedReporters, peopleCounts, setShowName } from "../repos/fixDeskChanges";
import { memberFirstName } from "../../shared/memberFirstName";
import { titleOfBrief } from "../../shared/fixDeskOrders";
import { changesCursor, changesLimit, readChangesCursor, type ChangeItem, type ChangesAnswer } from "../../shared/fixDeskChanges";
import { refuse } from "../lib/refuse";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "overLimit">;

const HOUR = 60 * 60 * 1000;
/** Reads of the list one person may make in an hour. */
export const CHANGES_READS_PER_HOUR = 120;
/** Presses of the switch one person may make in an hour. */
export const SHOW_NAME_PER_HOUR = 30;
/** The most names drawn beside one fix; everyone else is in the count. */
export const NAMES_PER_FIX_MAX = 12;

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, overLimit } = deps;

  /** A signed-in person, or null after answering: 401 for a stranger, 403 for the connector or an agent's account. */
  async function person(req: Request, res: Response, words: { signIn: string; agent: string }): Promise<{ id: string } | null> {
    if (cameThroughAnAgent(req)) {
      res.status(403).json({ error: words.agent, reason: "connector" });
      return null;
    }
    const user = await authedUser(req);
    if (!user?.id) {
      res.status(401).json({ error: "auth_required", message: words.signIn });
      return null;
    }
    if (await isAgentAccount(getPool(), String(user.id))) {
      res.status(403).json({ error: words.agent, reason: "agent_account" });
      return null;
    }
    return { id: String(user.id) };
  }

  app.get("/api/feedback/changes", async (req, res) => {
    const me = await person(req, res, {
      signIn: "Sign in to see what people's reports changed in the village.",
      agent: "This page is for the village's people. Open the village yourself to read it.",
    });
    if (!me) return;
    if (await overLimit(`feedback-changes:${me.id}`, CHANGES_READS_PER_HOUR, HOUR)) {
      return refuse(res, 429, "fix.openedManyTimesHourWait", "You have opened this many times this hour. Wait a little, then try again.");
    }
    const rawOlder = req.query.older;
    const after = rawOlder === undefined || rawOlder === "" ? null : readChangesCursor(rawOlder);
    if (rawOlder !== undefined && rawOlder !== "" && !after) {
      return refuse(res, 400, "fix.pageListCouldNotFound", "That page of the list could not be found. Go back to the newest fixes and look again.");
    }
    const limit = changesLimit(req.query.limit);
    const pool = getPool();
    const rows = await liveRoots(pool, { after, limit });
    const page = rows.slice(0, limit);
    const ids = page.map((r) => r.id);
    const [counts, named] = await Promise.all([peopleCounts(pool, ids), namedReporters(pool, ids)]);
    // The judge's words are checked against every member's name once for the page, and only when there are words to check.
    const titles = new Map(page.map((r) => [r.id, r.judgeLane === "red" || !r.workBrief ? null : titleOfBrief(r.workBrief) || null]));
    const namesMember = Array.from(titles.values()).some(Boolean) ? await loadMemberNameCheck(pool) : null;
    const names = new Map<string, string[]>();
    const seen = new Set<string>();
    for (const n of named) {
      const key = `${n.root}\u0000${n.who}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const first = memberFirstName(n.name, "");
      if (!first) continue;
      const list = names.get(n.root) ?? [];
      if (list.length < NAMES_PER_FIX_MAX) list.push(first);
      names.set(n.root, list);
    }
    const items = page.map((r): ChangeItem => {
      const guarded = r.judgeLane === "red";
      const title = titles.get(r.id) ?? null;
      const people = Math.max(1, counts.get(r.id) ?? 1);
      return {
        id: r.id,
        kind: r.kind,
        title: guarded || !title || namesMember?.(title) ? null : title,
        guarded,
        liveAt: new Date(r.liveSeconds * 1000).toISOString(),
        people,
        names: (names.get(r.id) ?? []).slice(0, people),
      };
    });
    const last = page[page.length - 1];
    const answer: ChangesAnswer = { items, older: rows.length > limit && last ? changesCursor(last.liveSeconds, last.id) : null };
    res.set("Cache-Control", "private, no-store");
    res.json(answer);
  });

  app.post("/api/feedback/mine/show-name", async (req, res) => {
    const me = await person(req, res, {
      signIn: "Sign in to choose whether your name shows beside fixes you reported.",
      agent: "Only you can choose this, from your own browser. Open the village yourself to change it.",
    });
    if (!me) return;
    if (await overLimit(`feedback-show-name:${me.id}`, SHOW_NAME_PER_HOUR, HOUR)) {
      return refuse(res, 429, "fix.changedManyTimesHourWait", "You have changed this many times this hour. Wait a little, then try again.");
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const keys = typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : ["?"];
    if (typeof body.on !== "boolean" || keys.some((k) => k !== "on")) {
      return refuse(res, 400, "fix.turnSwitchOffThenTry", "Turn the switch on or off, then try again.");
    }
    await setShowName(getPool(), me.id, body.on);
    res.json({ success: true, on: body.on });
  });
}
