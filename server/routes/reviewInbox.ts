/**
 * THE DECIDERS' READ (docs/REVIEW_INBOX_PLAN.md, lane 3): one list of everything waiting on the person asking.
 *
 *   GET /api/admin/review/inbox            every queue's state and number, and the first page of each queue's rows
 *   GET /api/admin/review/inbox?rows=structure:20   the same, with more rows of the queues named
 *   GET /api/admin/review/find?q=B-71      the items a code or id names, among what this person may see
 *
 * VISIBILITY IS DELEGATED, NEVER RE-DECIDED. Each section is the answer of that queue's OWN read route, called over
 * the loopback with the person's own authorization header (the same loopback `runAs` in server/routes/proposedChanges.ts
 * uses to accept a change). So a section holds exactly what that queue's page shows this person today: the one
 * capability gate, every admin shortcut, every module switch and every limit answer here as they answer there, and
 * nothing in this file can widen them. The pure half (shared/reviewInbox.ts) keeps only what a list needs, which is
 * less than any of those reads carries.
 *
 * PAGED HERE, PER QUEUE (the hall relief, 27 Nov 2026: the live list drew 185 rows with no paging). A page is
 * `INBOX_PAGE` rows of one queue, in the list's one order (shared/reviewInbox.ts, `orderInbox`: what lapses first, then
 * oldest, then what carries no date). A queue that did not load answers `count: null`: its number is unknown, and no
 * page may draw it as zero.
 *
 * BLOCKED is the one fact added to a row: an org chart draft that cannot publish as the village stands, with its
 * first reason. It is worked out only for drafts the person's own reads already listed, and it is what the draft's
 * own decide read (`GET /api/org/drafts/:id/decide`) tells any signed-in person.
 *
 * READ-ONLY. Nothing here writes, decides or moves anything. The `/admin/` prefix names the page, not a gate: a steward
 * who is not an admin reads this, and is refused only by the queues they cannot open.
 */
import type express from "express";
import { governanceNow, nowVoice } from "../../shared/governanceNow";
import { weightModeNow } from "../lib/governanceWeights";
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import {
  findInInbox,
  INBOX_PAGE,
  INBOX_READS,
  INBOX_SOURCES,
  mergeSections,
  pageInbox,
  rowsAsked,
  searchedCode,
  stateOfStatus,
  type InboxBlocked,
  type InboxItem,
  type InboxSection,
  type InboxSource,
  type SectionState,
} from "../../shared/reviewInbox";
import { blockedBySource, decisionsByPlace, decisionsBySource, failedSources, firstAtByPlace, listedSources } from "../../shared/gardenInboxPlaces";
import { towerNeeds, type TowerNeedsOverview, type TowerNeedsSettings } from "../../shared/towerNeeds";
import { getPool } from "../db/pool";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { AGENT_ADMIN_PATHS_DOC, alwaysAPerson, effectiveAgentAdminPaths } from "../../shared/agentAdmin";
import { fullAccessDecision } from "../../shared/agentFullAccess";
import { fullAccessFor, readsOpenFor } from "../lib/agentFullAccess";
import { asPlainMemberHeaders } from "../lib/readAsMember";
import { carriedReadOnlyHeaders, carryWriteRefused } from "../lib/readOnlyMark";
import { APPLICANT_DOOR_PREFIXES } from "../lib/applicantDoorGuard";
import { readConfigDocument } from "../repos/appConfigDocs";
import { AI_APPROVAL_DOC, parseAiApproval } from "../../shared/agentProposals";
import { blockedLinesOf, draftChangeCap, listDrafts, loadPreviewContext, previewLoadedDraft } from "../lib/orgDrafts";
import { communityChanges, communityHands, communityVotes, communityWaiting, type CommunityAnswer, type CommunityRead } from "../../shared/communityReview";

type Deps = Pick<AppDeps, "authedUser" | "overLimit" | "isAdmin"> & {
  port: () => number;
  clientIp: (req: express.Request) => string | null;
  /** A member at the member stage or past it who has not left: the community face's gate (the lead, 25 Nov 2026). */
  isMember: (user: any) => Promise<boolean>;
  /** Left out everywhere but a test: the connector's reach for this holder, as `directReadFrom` builds it. */
  directRead?: (req: express.Request) => Promise<(path: string) => { ok: boolean; asMember?: boolean }>;
  /** The Blocked check for listed drafts. Left out everywhere but a test: the chart's own read (`blockedDraftsNow`). */
  blockedDrafts?: InboxFacts["blockedDrafts"];
};

type Read = (path: string) => Promise<{ status: number; body: unknown }>;

/** The answer of a queue whose door is a tab of Admin, for a person who cannot open Admin: refused, with nothing read. */
const NO_ADMIN_DOOR = { status: 403, body: null } as const;

/**
 * Whether the person asking can open Admin, by the server's own admin gate. Without that gate to ask (a test that
 * registers this route with no `isAdmin`), the answer is no: an `adminDoor` queue is then shown to nobody, never to
 * everybody.
 */
async function opensAdminNow(req: express.Request, deps: Deps): Promise<boolean> {
  if (typeof deps.isAdmin !== "function") return false;
  try {
    return (await deps.isAdmin(req)) === true;
  } catch {
    return false;
  }
}

/**
 * The rules of the connector's list that hold applicant data (shared/agentAdmin.ts, `ALWAYS_A_PERSON`): applications,
 * proposals, scores and member details wait on the Anchor's approval of AI agents; an applicant's voice and comparing
 * proposals are a person's alone.
 */
const APPLICANT_RULES: ReadonlySet<string> = new Set(["personal", "voice", "compare"]);

/**
 * THE FORMS QUEUE IS READ WITHOUT THE APPROVAL (Rye, 30 Nov 2026: "should be able to read"). A person's own connector
 * re-reads the forms people sent (`GET /api/admin/submissions`) without waiting on the Anchor's approval of AI agents.
 * Only the read: the doors' guard still refuses every connector write there and every agent account, and the
 * connector's own rule for a direct read (`connectorDirectRead` below) still decides whether this holder reaches it.
 */
export const READ_WITHOUT_APPROVAL: readonly string[] = APPLICANT_DOOR_PREFIXES.submissions;

/**
 * Every path prefix the applicant doors' one guard holds (server/lib/applicantDoorGuard.ts): each carries applicants,
 * and each waits on the approval, apart from the forms queue above.
 */
const APPLICANT_PREFIXES: readonly string[] = Array.from(new Set(Object.values(APPLICANT_DOOR_PREFIXES).flat())).filter((p) => !READ_WITHOUT_APPROVAL.includes(p));

/**
 * Whether the connector may not re-read this path for its holder: it carries applicant data, by the applicant doors'
 * list or by the connector's own rules, and the Anchor has not recorded its approval of AI agents; or it is an
 * applicant's voice or a comparison of proposals, which no approval opens.
 */
/** The connector's decision for a GET of one path, as `admin_request` would decide it for this holder. */
export type DirectRead = (path: string) => { ok: boolean; asMember?: boolean };

/**
 * THE CONNECTOR'S OWN RULE FOR A DIRECT READ (shared/agentFullAccess.ts `fullAccessDecision`, which is
 * `adminRequestDecision` with the full-access switch off): the village's agents' list, the shipped reads, the holder's
 * full access and reads open, and the Anchor's approval of AI agents, read once per inbox read. Reused, never copied.
 * Unreadable reads as closed: nothing is listed that the connector might not have been able to read.
 */
async function connectorDirectRead(req: express.Request, deps: Deps, applicantDataOpen: () => Promise<boolean>): Promise<DirectRead> {
  try {
    const user = await deps.authedUser(req);
    const holder = user?.id != null ? String(user.id) : null;
    if (!holder) return () => ({ ok: false });
    const pool = getPool();
    const [doc, fullAccess, readsOpen, open] = await Promise.all([
      readConfigDocument(pool, AGENT_ADMIN_PATHS_DOC).then((d) => effectiveAgentAdminPaths(d)),
      fullAccessFor(pool, holder).catch(() => false),
      readsOpenFor(pool, holder).catch(() => false),
      applicantDataOpen(),
    ]);
    return directReadFrom(doc, holder, { applicantDataOpen: open, fullAccess, readsOpen });
  } catch {
    return () => ({ ok: false });
  }
}

/** The decision for one holder's reach, as a function of the path. Exported so a test reads the very same rule. */
export function directReadFrom(doc: ReturnType<typeof effectiveAgentAdminPaths>, holder: string, opts: { applicantDataOpen: boolean; fullAccess: boolean; readsOpen: boolean }): DirectRead {
  return (path) => {
    const d = fullAccessDecision("GET", path, doc, holder, opts);
    return d.ok ? { ok: true, asMember: d.asMember === true } : { ok: false };
  };
}

export async function applicantReadClosed(path: string, applicantDataOpen: () => Promise<boolean>): Promise<boolean> {
  const open = await applicantDataOpen();
  const rule = alwaysAPerson("GET", path, null, { applicantDataOpen: open });
  if (rule && APPLICANT_RULES.has(rule.key)) return true;
  const lower = path.toLowerCase();
  return !open && APPLICANT_PREFIXES.some((p) => lower === p || lower.startsWith(`${p}/`));
}

/**
 * Each queue's own read, as the person in this request. Timed out or unreadable is a failed section, never empty.
 *
 * THE CONNECTOR'S MARK IS KEPT (30 Nov 2026, Rye's "Go with the rest of your suggestions"). A request that came through
 * the connector re-reads every queue carrying `x-village-connector`, so each queue's own guard answers it as the
 * connector it is, and a queue that carries applicant data is read only when the connector could read that path
 * itself: once the Anchor has recorded its approval of AI agents. Refused, it is a refused section, never an empty one.
 */
function readAs(req: express.Request, deps: Deps): Read {
  const viaConnector = cameThroughAnAgent(req);
  let approved: Promise<boolean> | null = null;
  // Unreadable (the database unreachable, or no pool at all) reads as not recorded: the applicant queues stay closed.
  const applicantDataOpen = () => (approved ??= Promise.resolve().then(() => readConfigDocument(getPool(), AI_APPROVAL_DOC)).then((d) => parseAiApproval(d).approved).catch(() => false));
  let direct: Promise<DirectRead> | null = null;
  const connectorRead = () => (direct ??= deps.directRead ? deps.directRead(req) : connectorDirectRead(req, deps, applicantDataOpen));
  return async (path) => {
    let asMember = false;
    if (viaConnector) {
      const bare = path.split("?")[0]!;
      if (await applicantReadClosed(bare, applicantDataOpen)) return { status: 403, body: null };
      // The connector's own decision for reading this queue directly (the coordinator, 30 Nov 2026): a queue it could
      // not read itself is refused here too, so the inbox never shows what the connector could not open.
      const decision = (await connectorRead())(bare);
      if (!decision.ok) return { status: 403, body: null };
      asMember = decision.asMember === true;
    }
    try {
      const r = await fetch(`http://127.0.0.1:${deps.port()}${path}`, { // module-review-ok: the loopback to this same process, read as the person asking, never an outside host
        method: "GET",
        headers: {
          authorization: String(req.headers.authorization ?? ""),
          accept: "application/json",
          ...(viaConnector ? { "x-village-connector": "1" } : {}),
          ...carriedReadOnlyHeaders(),
          // A read the connector would make as a plain member, outside /api/admin/ with reads open, is made the same way.
          ...(asMember ? asPlainMemberHeaders() : {}),
          ...(deps.clientIp(req) ? { "x-forwarded-for": deps.clientIp(req)! } : {}),
        },
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      carryWriteRefused(r.headers);
      const text = await r.text();
      let body: unknown = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        return { status: 502, body: null };
      }
      return { status: r.status, body };
    } catch {
      return { status: 504, body: null };
    }
  };
}

/**
 * WHAT WAITS ON THIS PERSON IN THE TOWER, beside the decisions (shared/towerNeeds.ts, the one function the Tower's own
 * "Needs you" calls on the same two reads): its rows, counted. Read as the person, so somebody who may not look at the
 * village's mail is told nothing. Null when it cannot be said: the Mail settings read was refused or failed, or the
 * Overview failed for any reason but comms being off (404). A null (refused) leaves the Tower's lantern as the decisions
 * say; "failed" (the read was theirs and did not load) makes it unknown unless something it can see already waits.
 */
export async function towerWaitsOf(read: Read, nowS: number): Promise<number | null | "failed"> {
  const [settings, overview] = await Promise.all([read("/api/admin/comms/settings"), read("/api/admin/comms/overview")]);
  const refused = (status: number) => status === 401 || status === 403;
  // Not this person's to look at: nothing is said, and the Tower is as its decisions say.
  if (refused(settings.status)) return null;
  // Theirs to look at, and it could not be read: "failed", so the Tower is unknown, never quiet.
  if (settings.status !== 200 || !settings.body || typeof settings.body !== "object") return "failed";
  if (overview.status !== 200 && overview.status !== 404) return refused(overview.status) ? null : "failed";
  const facts = overview.status === 200 && overview.body && typeof overview.body === "object" ? (overview.body as TowerNeedsOverview) : null;
  try {
    return towerNeeds(settings.body as TowerNeedsSettings, facts, nowS).length;
  } catch {
    return "failed";
  }
}

/** What the list adds to a row beyond its queue's own read. Injected, so the visibility test runs without it. */
export interface InboxFacts {
  /** Of these org chart drafts, the ones that cannot publish as the village stands, each with its first reason. */
  blockedDrafts: (draftIds: readonly string[]) => Promise<Map<string, InboxBlocked>>;
}

const DRAFT_KEY = "structure:";

/**
 * The open drafts among `draftIds` that cannot publish now. One read of the open drafts and one of the chart, then
 * each draft previewed in memory by the rule its own decide read uses (`draftReadiness`). A draft that cannot be
 * previewed at all is blocked too, and says so.
 */
export async function blockedDraftsNow(draftIds: readonly string[]): Promise<Map<string, InboxBlocked>> {
  const out = new Map<string, InboxBlocked>();
  if (!draftIds.length) return out;
  const want = new Set(draftIds);
  const pool = getPool();
  const [drafts, context] = await Promise.all([listDrafts(pool, { status: "open" }), loadPreviewContext(pool)]);
  for (const d of drafts) {
    if (!want.has(d.id)) continue;
    try {
      const preview = previewLoadedDraft(d, context, draftChangeCap());
      if (preview.blocked <= 0) continue;
      const first = blockedLinesOf(preview.lines)[0];
      out.set(d.id, { count: preview.blocked, reads: first?.reads || null, why: first?.blocked ?? "Something in it cannot be applied" });
    } catch {
      out.set(d.id, { count: 1, reads: null, why: "This draft could not be previewed, so it cannot be published" });
    }
  }
  return out;
}

/**
 * Every queue, read as the person, in one shape. Exported for the test that holds the visibility rule.
 *
 * A source fed by more than one read (the agent's items are on the approvals read and the agent read; open proposals
 * on waiting-on-me and the intake desk) is `ok` when every read that answered it answered, `failed` when any of them
 * failed (and still lists what the others gave), `refused` when none would let this person in, and `off` when its
 * module is off.
 */
export async function readInbox(read: Read, facts?: InboxFacts, opensAdmin = false): Promise<InboxSection[]> {
  // A queue whose rows are decided on a tab of Admin is not read for a person who cannot open Admin (`adminDoor`,
  // shared/reviewInbox.ts). It answers as a queue that refused them, so it lists nothing and counts nothing.
  const answers = await Promise.all(INBOX_READS.map(async (r) => ({ r, a: r.adminDoor && !opensAdmin ? NO_ADMIN_DOOR : await read(r.path) })));
  const states = new Map<InboxSource, SectionState[]>();
  const items = new Map<InboxSource, Map<string, InboxItem>>();
  // Rows a queue's own route holds beyond the ones it sent (it stops at a read limit), by source.
  const beyond = new Map<InboxSource, number>();
  for (const { r, a } of answers) {
    let state = stateOfStatus(a.status);
    let got: InboxItem[] = [];
    let more: Partial<Record<InboxSource, number>> = {};
    if (state === "ok") {
      try {
        got = r.read(a.body);
        more = r.unlisted?.(a.body) ?? {};
      } catch {
        // An answer its reader cannot read is a queue that did not load: failed, never an empty queue that says "ok".
        got = [];
        more = {};
        state = "failed";
      }
    }
    for (const [source, n] of Object.entries(more) as [InboxSource, number][]) if (n > 0) beyond.set(source, (beyond.get(source) ?? 0) + n);
    for (const source of r.sources) {
      states.set(source, [...(states.get(source) ?? []), state]);
      const bucket = items.get(source) ?? new Map<string, InboxItem>();
      for (const item of got) if (item.source === source && !bucket.has(item.key)) bucket.set(item.key, item);
      items.set(source, bucket);
    }
  }
  const sections: InboxSection[] = [];
  for (const source of INBOX_SOURCES) {
    const s = states.get(source);
    if (!s) continue;
    const state: SectionState = s.includes("failed") ? "failed" : s.includes("ok") ? "ok" : s.includes("refused") ? "refused" : "off";
    const unlisted = beyond.get(source);
    sections.push({ source, state, items: Array.from(items.get(source)?.values() ?? []), ...(unlisted ? { unlisted } : {}) });
  }
  if (facts) await markBlocked(sections, facts);
  return sections;
}

/** Marks the listed drafts that cannot publish. A check that fails marks nothing: unknown is never said as blocked. */
async function markBlocked(sections: InboxSection[], facts: InboxFacts): Promise<void> {
  const drafts = sections.flatMap((s) => s.items).filter((i) => i.key.startsWith(DRAFT_KEY));
  if (!drafts.length) return;
  let blocked: Map<string, InboxBlocked>;
  try {
    blocked = await facts.blockedDrafts(Array.from(new Set(drafts.map((i) => i.key.slice(DRAFT_KEY.length)))));
  } catch {
    return;
  }
  for (const item of drafts) {
    const b = blocked.get(item.key.slice(DRAFT_KEY.length));
    if (b) item.blocked = b;
  }
}

/**
 * THE COMMUNITY FACE'S READ (lane 6, shared/communityReview.ts): the four reads a member takes part through, made as
 * the member, each projected by its allowlist. A read that failed says so; nothing else of the source row survives.
 */
export async function readCommunity(read: Read, me: string): Promise<CommunityAnswer> {
  const [ballots, changes, hands, waiting] = await Promise.all([
    read("/api/governance/ballots"),
    read("/api/change-requests"),
    read("/api/powers/hands"),
    read("/api/governance/waiting-on-me"),
  ]);
  const ok = (a: { status: number }) => stateOfStatus(a.status) === "ok";
  const safe = <T,>(f: () => T, empty: T): T => {
    try {
      return f();
    } catch {
      return empty;
    }
  };
  const c = ok(changes) ? safe(() => communityChanges(changes.body), { open: [], yours: [] }) : { open: [], yours: [] };
  const h = ok(hands) ? safe(() => communityHands(hands.body, me), { open: [], yours: [] }) : { open: [], yours: [] };
  const reads: CommunityAnswer["reads"] = (
    [
      ["ballots", ballots],
      ["changes", changes],
      ["hands", hands],
      ["waiting", waiting],
    ] as [CommunityRead, { status: number }][]
  ).map(([name, a]) => ({ name, state: stateOfStatus(a.status) }));
  return {
    open: [...(ok(ballots) ? safe(() => communityVotes(ballots.body), []) : []), ...c.open, ...h.open],
    waiting: ok(waiting) ? safe(() => communityWaiting(waiting.body), []) : [],
    yours: [...c.yours, ...h.yours],
    reads,
  };
}

export function register(app: Express, deps: Deps): void {
  const { authedUser, overLimit } = deps;
  const facts: InboxFacts = { blockedDrafts: deps.blockedDrafts ?? blockedDraftsNow };

  app.get("/api/admin/review/inbox", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required", message: "Sign in first." });
    if (await overLimit(`review-inbox:${String(user.id)}`, 60, 60_000)) return res.status(429).json({ error: "too_many" });
    // `?rows=structure:20`: more of a queue a person opened past its first page. Every queue is read again each time,
    // because one item is listed once ACROSS queues and only the whole read knows which queue it sits in.
    const as = readAs(req, deps);
    const [read, towerWaits] = await Promise.all([readInbox(as, facts, await opensAdminNow(req, deps)), towerWaitsOf(as, Math.floor(Date.now() / 1000))]);
    const paged = pageInbox(read, rowsAsked(req.query.rows));
    res.set("Cache-Control", "no-store");
    res.json({
      sections: paged.sections,
      items: paged.items,
      // THE ONE COUNT (shared/reviewInbox.ts, `decisionCounts`): worked out for this person on this read, from their
      // own queues, and kept nowhere. `waiting` is every row listed, for a page that needs to know the list is empty.
      counts: { ...paged.counts, waiting: paged.waiting },
      // The same decisions by the page each is decided on, for a number drawn on one door (`decisionsByDoor`).
      byDoor: paged.byDoor,
      // The same decisions by the garden's place each belongs to (shared/gardenInboxPlaces.ts): the lanterns on the grounds.
      byPlace: decisionsByPlace(mergeSections(read)),
      // And where each place's first waiting decision is made: a lit place's door opens there.
      firstAt: firstAtByPlace(mergeSections(read)),
      // And by kind, so a place that names the kinds that light it (its place.ts `lights`) reads its own.
      bySource: decisionsBySource(mergeSections(read)),
      // And what waits on this person in the Tower that is not a decision (a broken connection, failed letters): a
      // number; null when the person may not look at the village's mail; "failed" when they may and it did not load.
      // Never part of `counts.decisions`.
      towerWaits,
      // What else a lantern needs, by kind: rows that wait and cannot apply yet, and the queues that did not load.
      blockedBySource: blockedBySource(mergeSections(read)),
      failedSources: failedSources(read),
      // And the kinds listed and never counted (applications, proposals from outside) that have a row waiting on this
      // person, by name only: they light their place, and no count of applicants travels.
      listedSources: listedSources(mergeSections(read)),
      pageSize: INBOX_PAGE,
    });
  });

  // Members only: signed out is asked to sign in, and a visitor or a former member is refused, reading nothing.
  app.get("/api/review/community", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required", message: "Sign in first." });
    if (!(await deps.isMember(user))) return res.status(403).json({ error: "members_only", message: "This is for members of the village." });
    if (await overLimit(`review-community:${String(user.id)}`, 60, 60_000)) return res.status(429).json({ error: "too_many" });
    res.set("Cache-Control", "no-store");
    res.json(await readCommunity(readAs(req, deps), String(user.id)));
  });

  /**
   * THE GOVERNANCE PAGE'S NOW (the Governance brief, step 2): what waits for this member's voice, what closes soon,
   * what they brought, and their voice. Members only, refused before any read. Every part is an allowlisted projection
   * (shared/governanceNow.ts), built from the member's own reads, never from a deciders' payload.
   */
  app.get("/api/governance/now", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required", message: "Sign in first." });
    if (!(await deps.isMember(user))) return res.status(403).json({ error: "members_only", message: "This is for members of the village." });
    if (await overLimit(`governance-now:${String(user.id)}`, 60, 60_000)) return res.status(429).json({ error: "too_many" });
    res.set("Cache-Control", "no-store");
    const read = readAs(req, deps);
    const [community, progression] = await Promise.all([readCommunity(read, String(user.id)), read("/api/game/progression")]);
    const catalogue = stateOfStatus(progression.status) === "ok" ? (progression.body as { capabilityCatalogue?: unknown } | null)?.capabilityCatalogue : [];
    res.json(governanceNow(community, nowVoice(weightModeNow(), catalogue), new Date()));
  });

  app.get("/api/admin/review/find", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required", message: "Sign in first." });
    if (await overLimit(`review-inbox:${String(user.id)}`, 60, 60_000)) return res.status(429).json({ error: "too_many" });
    const q = String(req.query.q ?? "").slice(0, 80);
    const found = findInInbox(mergeSections(await readInbox(readAs(req, deps), facts, await opensAdminNow(req, deps))), q);
    res.set("Cache-Control", "no-store");
    // A code that does not exist and a code this person may not see answer the same, so codes cannot be probed.
    if (!found.length) return res.status(404).json({ error: "not_found", code: searchedCode(q) });
    res.json({ items: found, code: searchedCode(q) });
  });
}
