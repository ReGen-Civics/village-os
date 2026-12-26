/**
 * AGENT ACCOUNTS AND THE PATHS OPEN TO THEM (End of Moon addendum v6, B6).
 *
 *   GET /api/admin/agent-accounts          the accounts marked as an agent's
 *   PUT /api/admin/players/:id/agent       mark an account as an agent's, or as a person's again
 *   GET /api/admin/agent-admin-paths       the paths `admin_request` may call, and what is always a person's
 *   PUT /api/admin/agent-admin-paths       change that list
 *   GET /api/admin/agent-actions           what agents did through the admin and Sera scopes, newest first
 *   POST /api/admin/agent-actions/:id/undo put back one of Sera's actions (B7), within 30 days
 *   GET /api/admin/agent-accounts/full-access  the full-access switch: which role, if any, and the roles to pick from
 *   PUT /api/admin/agent-accounts/full-access  name one role, or none (the lead, 20 Nov 2026; shared/agentFullAccess.ts)
 *   PUT /api/admin/agent-accounts/full-access/reads-open  open or close that role's agent's reads (the lead, 25 Nov 2026)
 *
 * Every route is an admin's, and the two writes are a PERSON's: an agent
 * account is refused them even with a session, and `admin_request` can never
 * reach them (`ALWAYS_A_PERSON`, shared/agentAdmin.ts), so no agent widens its
 * own reach or marks another account.
 *
 * An account is marked an agent's only while it holds no role, because an
 * agent account holds none (server/lib/orgChart.ts refuses the seating).
 */
import type express from "express";
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import { recordEvent } from "../lib/events";
import { revokeAllTokens } from "../lib/agentTokens";
import { accountById, agentAccountIds, agentStops, holdsFounderRole, isAgentAccount, listAgentActions, liveRoleCount, setAgentAccount, setAgentStop, namesOf } from "../repos/agentAccounts";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { findPerson } from "../lib/foundPerson";
import { AGENT_STOP_REASON_MAX, AGENT_STOP_WORDS } from "../../shared/agentStop";
import { readConfigDocument, writeConfigDocument } from "../repos/appConfigDocs";
import { undoSeraAction } from "../lib/seraAgent";
import { AGENT_ADMIN_PATHS_DOC, ALWAYS_A_PERSON, DEFAULT_AGENT_ADMIN_PATHS, effectiveAgentAdminPaths, LEAD_APPROVED_WRITES, LEAD_APPROVED_WRITES_VARIABLE, parseAgentAdminPaths } from "../../shared/agentAdmin";
import { boolVar } from "../lib/variables";
import { recentApprovedWrites } from "../lib/agentLeadApproval";
import { memoryLink } from "../lib/memberTaskBridge";
import { requeueFailed } from "../repos/memberTaskFeedback";
import { APPROVAL_RECORD_KIND } from "../../shared/agentApprovalRecord";
import { orgRoleForFullAccess } from "../repos/agentAccounts";
import { listOrgRoles } from "../lib/orgChart";
import { noticeFullAccessChange, noticeReadsOpenChange, readFullAccess } from "../lib/agentFullAccess";
import { FULL_ACCESS_DOC, FULL_ACCESS_FLOOR, READS_OPEN_KEPT, type FullAccessDoc } from "../../shared/agentFullAccess";
import { refuse, refuseWith } from "../lib/refuse";

export const AGENT_FOUNDER_REFUSAL = "This account holds the founder role, and an agent account never holds it. A founder takes the role away on the People page first.";

/** `notify` and `circlesRepo` tell the Anchor Circle when the full-access switch moves; without them it is only recorded. */
type Deps = Pick<AppDeps, "authedUser" | "getPool" | "isAdmin"> &
  Partial<Pick<AppDeps, "notify" | "circlesRepo" | "members">> & {
    /**
     * What "Sign out everywhere" ends for an account, beside its sessions (server/lib/agentTokens.ts `endAgentReach`):
     * every agent key, inbox, own model key and calendar address. Answers how many agent keys ended. Absent (a test):
     * the keys alone end.
     */
    endAgentReach?: (userId: string) => Promise<number>;
  };

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, isAdmin } = deps;

  /** An admin who is a person, or an answer and null. */
  const person = async (req: express.Request, res: express.Response): Promise<{ id: string } | null> => {
    if (!(await isAdmin(req))) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    const user = await authedUser(req);
    if (!user) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    if (await isAgentAccount(getPool(), String(user.id))) {
      res.status(403).json({ error: "person_only", message: "A person makes this change, never an agent account." });
      return null;
    }
    return { id: String(user.id) };
  };

  /** The id of the account a request names, as it was found; empty when there is none. */
  const accountNamed = async (named: unknown): Promise<string> => (await findPerson({ byId: (id) => accountById(getPool(), id) }, named))?.id ?? "";

  app.get("/api/admin/agent-accounts", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    // The stops standing now, beside the ids: when, by whom and why (shared/agentStop.ts).
    res.json({ agents: await agentAccountIds(getPool()), stops: await agentStops(getPool()) });
  });

  /*
   * A STOP THAT HOLDS (Rye, 28 Nov 2026, item 22: "Let's go with yes"; shared/agentStop.ts). A person who is an admin
   * stops one agent account, with a reason, or lifts its stop. Stopping ends every key and session the account holds,
   * so lifting it opens nothing old. Never an agent: an agent account is refused by `person`, and any call through
   * the connector or an agent token is refused here as well, so no agent stops or lifts a stop, its own or another's.
   */
  app.put("/api/admin/agent-accounts/:id/stop", async (req, res) => {
    if (cameThroughAnAgent(req)) return res.status(403).json({ error: "person_only", message: "A person makes this change, never an agent." });
    const actor = await person(req, res);
    if (!actor) return;
    const userId = await accountNamed(req.params.id);
    const body = (req.body ?? {}) as { stop?: unknown; reason?: unknown };
    if (typeof body.stop !== "boolean") return refuse(res, 400, "agent.stopTrueFalse", "stop is true or false.");
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (reason.length > AGENT_STOP_REASON_MAX) return refuse(res, 400, "agent.keepReasonUnderCharacters", AGENT_STOP_WORDS.reasonTooLong);
    if (body.stop) {
      if (!(await isAgentAccount(getPool(), userId))) return res.status(409).json({ error: "not_an_agent", message: AGENT_STOP_WORDS.notAnAgent });
      if (!(await setAgentStop(getPool(), userId, { by: actor.id, reason: reason || null }))) return refuse(res, 404, "common.notFound", "Not found");
      // Everything "Sign out everywhere" ends ends here too (Rye's rule 1, equal or greater), and its sessions with it, so
      // nothing it held before the stop comes back when the stop is lifted.
      const ended = deps.endAgentReach ? await deps.endAgentReach(userId) : await revokeAllTokens(getPool(), userId);
      await deps.members?.update(userId, (u: any) => { u.tokenVersion = (u.tokenVersion ?? 0) + 1; });
      await recordEvent(getPool(), { kind: "audit", text: `stopped an agent account, ending ${ended} agent token${ended === 1 ? "" : "s"}${reason ? `: "${reason}"` : ""}`, actorUserId: actor.id, entityType: "user", entityRef: userId, audience: "admin" });
      return res.json({ userId, stopped: true, tokensEnded: ended });
    }
    if (!(await setAgentStop(getPool(), userId, null))) return refuse(res, 404, "common.notFound", "Not found");
    await recordEvent(getPool(), { kind: "audit", text: `lifted the stop on an agent account${reason ? `: "${reason}"` : ""}`, actorUserId: actor.id, entityType: "user", entityRef: userId, audience: "admin" });
    res.json({ userId, stopped: false });
  });

  app.put("/api/admin/players/:id/agent", async (req, res) => {
    const actor = await person(req, res);
    if (!actor) return;
    const on = (req.body as { isAgent?: unknown } | undefined)?.isAgent === true;
    if (!req.params.id) return refuse(res, 400, "agent.whichAccount", "Which account?");
    const userId = await accountNamed(req.params.id);
    if (!userId) return refuse(res, 404, "common.notFound", "Not found");
    if (userId === actor.id) return refuse(res, 400, "agent.markAnotherAccountNeverOwn", "Mark another account, never your own.");
    // An agent account never holds the founder role: the founder's acts (opening the launch vote, naming its
    // slate, deciding admin access before the Game) belong to people. Refused, never stripped, so the role
    // changes only by the founder's own act on the People page.
    if (on && (await holdsFounderRole(getPool(), userId))) {
      return res.status(409).json({ error: AGENT_FOUNDER_REFUSAL, code: "agent_holds_founder_role" });
    }
    if (on && (await liveRoleCount(getPool(), userId)) > 0) {
      return refuse(res, 409, "agent.accountHoldsRolePowerAgent", "This account holds a role or a power. An agent account holds neither, so end them first.");
    }
    if (!(await setAgentAccount(getPool(), userId, on))) return refuse(res, 404, "common.notFound", "Not found");
    // A token never outlives what its account was when it was minted: both directions end every live token.
    const ended = await revokeAllTokens(getPool(), userId);
    await recordEvent(getPool(), {
      kind: "audit",
      text: `${on ? "marked an account as an agent's" : "marked an account as a person's"}, ending ${ended} agent token${ended === 1 ? "" : "s"}`,
      actorUserId: actor.id,
      entityType: "user",
      entityRef: userId,
      audience: "admin",
    });
    res.json({ userId, isAgent: on });
  });

  // The connector's approved writes, newest first: when, what, who approved it, their note, and whether the
  // organisational memory holds the record yet (server/lib/agentLeadApproval.ts). A person reads it, never an agent.
  app.get("/api/admin/agent-approvals", async (req, res) => {
    const actor = await person(req, res);
    if (!actor) return;
    res.json({ writes: await recentApprovedWrites(getPool(), 50), memoryLink: memoryLink() });
  });

  // A person asks for the records that did not reach the memory to be tried again, with a fresh count. It only queues:
  // the `member-task-bridge` job sends them, so a press never races the job and saves a record twice.
  app.post("/api/admin/agent-approvals/retry", async (req, res) => {
    if (cameThroughAnAgent(req)) return res.status(403).json({ error: "person_only", message: "A person makes this change, never an agent." });
    const actor = await person(req, res);
    if (!actor) return;
    const queued = await requeueFailed(getPool(), APPROVAL_RECORD_KIND);
    if (queued) await recordEvent(getPool(), { kind: "audit", text: `asked for ${queued} approved agent write record${queued === 1 ? "" : "s"} to be sent to the memory again`, actorUserId: actor.id, entityType: "agent_approval_retry", entityRef: null, audience: "admin" });
    res.json({ queued });
  });

  app.get("/api/admin/agent-admin-paths", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    const stored = await readConfigDocument(getPool(), AGENT_ADMIN_PATHS_DOC);
    res.json({
      document: effectiveAgentAdminPaths(stored),
      shipped: DEFAULT_AGENT_ADMIN_PATHS,
      edited: stored !== null,
      alwaysAPerson: ALWAYS_A_PERSON.map((r) => ({ key: r.key, words: r.words })),
      // The lead-approved writes (shared/agentAdmin.ts): whether this village has them on, and which routes they reach.
      leadApprovedWrites: { on: boolVar(LEAD_APPROVED_WRITES_VARIABLE), routes: LEAD_APPROVED_WRITES.map((e) => ({ kind: e.kind, method: e.method, path: e.path })) },
    });
  });

  app.put("/api/admin/agent-admin-paths", async (req, res) => {
    const actor = await person(req, res);
    if (!actor) return;
    // With the village's opt-in on, a lead-approved write may be saved on the list (shared/agentAdmin.ts).
    const parsed = parseAgentAdminPaths((req.body as { document?: unknown } | undefined)?.document ?? req.body, { leadApprovedWrites: boolVar(LEAD_APPROVED_WRITES_VARIABLE) });
    if (!parsed.ok) return refuseWith(res, 400, parsed);
    await writeConfigDocument(getPool(), AGENT_ADMIN_PATHS_DOC, parsed.value as unknown as Record<string, unknown>);
    await recordEvent(getPool(), {
      kind: "audit",
      text: `changed the agent paths list (${parsed.value.paths.length} paths)`,
      actorUserId: actor.id,
      entityType: "app_config",
      entityRef: AGENT_ADMIN_PATHS_DOC,
      audience: "admin",
    });
    res.json({ document: parsed.value });
  });

  // ── The full-access switch (the lead, 20 Nov 2026) ─────────────────────────
  // One role, never a person. A person sets it, never an agent account, and `ALWAYS_A_PERSON` keeps the connector off
  // this path (the `agents` rule reads agent-accounts). It reaches only the agent of whoever holds a live seat in it.

  app.get("/api/admin/agent-accounts/full-access", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    const doc = await readFullAccess(getPool());
    const roles = (await listOrgRoles(getPool())).filter((r: any) => !r.isExample && r.active !== false).map((r: any) => ({ id: String(r.id), name: String(r.name ?? r.id) }));
    const role = doc.roleId ? await orgRoleForFullAccess(getPool(), doc.roleId) : null;
    const setByName = doc.setBy ? (await namesOf(getPool(), [doc.setBy]))[doc.setBy] ?? null : null;
    res.json({
      on: !!doc.roleId,
      roleId: doc.roleId,
      roleName: role?.name ?? null,
      setBy: setByName,
      setAt: doc.setAt,
      roles,
      floor: FULL_ACCESS_FLOOR.map((f) => f.why).filter((w, i, all) => all.indexOf(w) === i),
      readsOpen: doc.readsOpen,
      readsSetBy: doc.readsSetBy ? (await namesOf(getPool(), [doc.readsSetBy]))[doc.readsSetBy] ?? null : null,
      readsSetAt: doc.readsSetAt,
      readsKept: READS_OPEN_KEPT,
    });
  });

  // ── Reads open, beside the switch (the lead, 25 Nov 2026) ─────────────────
  // A person's act, as the switch is: `person` refuses an agent account, and the `agents` rule keeps the connector
  // off this path. It opens reads only for the agent the switch already names, under the read floor.
  app.put("/api/admin/agent-accounts/full-access/reads-open", async (req, res) => {
    const actor = await person(req, res);
    if (!actor) return;
    const raw = (req.body as { on?: unknown } | undefined)?.on;
    if (typeof raw !== "boolean") return refuse(res, 400, "agent.sendTrueOpenReadsFalse", "Send on: true to open reads, or on: false to close them.");
    const before = await readFullAccess(getPool());
    if (before.readsOpen === raw) return res.json({ readsOpen: raw, unchanged: true });
    const after: FullAccessDoc = { ...before, readsOpen: raw, readsSetBy: actor.id, readsSetAt: new Date().toISOString() };
    await writeConfigDocument(getPool(), FULL_ACCESS_DOC, after as unknown as Record<string, unknown>);
    const told = await noticeReadsOpenChange(
      getPool(),
      { notify: deps.notify ? (n) => deps.notify!(n) : async () => undefined, circles: () => (deps.circlesRepo ? (deps.circlesRepo.all() as any[]) : []) },
      { actorUserId: actor.id, before, after },
    );
    res.json({ readsOpen: raw, anchorNotified: told.anchorNotified });
  });

  app.put("/api/admin/agent-accounts/full-access", async (req, res) => {
    const actor = await person(req, res);
    if (!actor) return;
    const raw = (req.body as { roleId?: unknown } | undefined)?.roleId;
    const roleId = typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 120) : null;
    if (raw !== undefined && raw !== null && raw !== "" && typeof raw !== "string") return refuse(res, 400, "agent.sendRoleidRoleSId", "Send roleId: a role's id, or null to turn full access off.");
    if (roleId) {
      const role = await orgRoleForFullAccess(getPool(), roleId);
      if (!role) return refuse(res, 404, "common.thereNoRoleId", "There is no role by that id.");
      if (!role.usable) return refuse(res, 409, "agent.nameLiveRoleStandingExample", "Name a live role. A standing example or a retired role cannot carry full access.");
    }
    const before = await readFullAccess(getPool());
    if ((before.roleId ?? null) === roleId) return res.json({ on: !!roleId, roleId, unchanged: true });
    // Reads open is its own act, so naming or changing the role carries it over as it stands.
    const after: FullAccessDoc = { ...before, roleId, setBy: actor.id, setAt: new Date().toISOString() };
    await writeConfigDocument(getPool(), FULL_ACCESS_DOC, after as unknown as Record<string, unknown>);
    const told = await noticeFullAccessChange(
      getPool(),
      { notify: deps.notify ? (n) => deps.notify!(n) : async () => undefined, circles: () => (deps.circlesRepo ? (deps.circlesRepo.all() as any[]) : []) },
      { actorUserId: actor.id, before, after },
    );
    res.json({ on: !!roleId, roleId, anchorNotified: told.anchorNotified });
  });

  app.get("/api/admin/agent-actions", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    const scope = typeof req.query.scope === "string" ? req.query.scope.slice(0, 32) : undefined;
    const actions = await listAgentActions(getPool(), { scope, limit: Number(req.query.limit ?? 100) });
    // Which member each action touched, by name, so a steward sees whom an Undo is for.
    const names = await namesOf(getPool(), actions.map((a) => a.subjectUserId ?? ""));
    res.json({ actions: actions.map((a) => ({ ...a, subjectName: a.subjectUserId ? names[a.subjectUserId] ?? null : null })) });
  });

  app.post("/api/admin/agent-actions/:id/undo", async (req, res) => {
    const actor = await person(req, res);
    if (!actor) return;
    const out = await undoSeraAction(getPool(), String(req.params.id ?? "").slice(0, 64), actor.id, null);
    if (!out.ok) return refuseWith(res, out.status, out);
    res.json({ undone: true });
  });
}
