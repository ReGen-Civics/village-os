/**
 * THE APPROVAL INBOX: what the connector files, and how a person decides it
 * (role journey L13, part A).
 *
 * FILING builds the exact call a thing's own admin route takes, from a fixed
 * template per kind, so a proposal can never name an arbitrary route. A filing
 * that names money, secrets, erasure, invites or power is refused at the door
 * (`neverProposable`). Nothing is written to the thing itself.
 *
 * DECIDING runs that stored call AS THE APPROVER, over the loopback with the
 * approver's own session, so the route's gates answer for the approver and a
 * person without the power is told no by the route. This file holds no
 * permission of its own.
 */
import type { Pool } from "mysql2/promise";
import { changeSummary } from "../../shared/mapScene";
import { isTermMode } from "../../shared/openProposalTerm";
import { isLifecycle } from "../../shared/moduleSwitch";
import { INBOX_WORDS, TERM_WORDS, neverProposable, plain, type InboxBody, type InboxCall } from "../../shared/approvalInbox";
import { getDraft as getMapDraft, publishedVersion } from "./mapScene";
import { hasListingColumn, rolesWithListing } from "../repos/agentProposals";
import { pageSpecForSection } from "../../shared/pageContent";
import { pageChanges, plainChanges, rebasePage, rebasePlain, type PlainChanges } from "../../shared/approvalChanges";
import { refusalWords } from "./refuse";
import { VARIABLES } from "../../shared/gameVariables";
import { readRoleIds, roleIdsIn, roleIdsShort, roleIdsText, type RoleIdsView } from "../../shared/roleIdsValue";

/**
 * A page's words named as Admin Pages names the page ("the Team page" for `page-team`), never by its content key (QA
 * pass 1, item 2: the card read "Change the words on page-team"). A block no page spec claims keeps its key.
 */
export function pageCopyName(section: string): string {
  const spec = pageSpecForSection(section);
  return spec ? `the ${spec.label} page` : section;
}

/** The title a page-words filing carries. */
export function pageCopyTitle(section: string): string {
  return `Change the words on ${pageCopyName(section)}`;
}

/**
 * The title and the first line of a page-words card as they are shown: a row filed before the name, which carries the
 * key ("Change the words on page-team", "Page words: page-team"), reads with the page's name. Anything else is as filed.
 */
export function pageCopyShown(text: string): string {
  const old = /^(Change the words on |Page words: )(page-[A-Za-z0-9_-]+)$/.exec(text);
  return old ? `${old[1]}${pageCopyName(old[2])}` : text;
}

/** What filing reads from the village. Passed in, so the village's own state stays in server/index.ts. */
export interface FilingDeps {
  pool: Pool;
  variable: (key: string) => { key: string; label: string; value: string } | null;
  module: (id: string) => { id: string; name: string; core: boolean; lifecycle: string; sellsToken: boolean } | null;
  openTerm: () => Promise<string>;
  content: (section: string) => unknown;
  contentVersion: (section: unknown) => string;
  pageProblem: (section: string, body: unknown) => string | null;
}

export type Filing = { ok: true; kind: "setting" | "listing" | "page_copy" | "map_publish"; title: string; body: InboxBody; roleId?: string | null } | { ok: false; error: string };

const MAX_JSON = 30_000;
const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const fits = (b: InboxBody) => JSON.stringify(b).length <= MAX_JSON;
const refuse = (subject: string): Filing | null => {
  const never = neverProposable(subject);
  return never ? { ok: false, error: never.words } : null;
};

// ── A setting that holds role ids, read as role names ───────────────────────

const VARIABLE_PATH = /^\/api\/admin\/variables\/([^/?#]+)$/;
const valueOf = (c: InboxCall | null | undefined): string => {
  const v = (c?.body as { value?: unknown } | undefined)?.value;
  return typeof v === "string" ? v : "";
};

/**
 * The setting a card's stored call sets, when that setting holds role ids (`valueKind: "roleIds"`), with its value before
 * and after. Read from the call, so a card filed before names were shown reads with names too. Null for anything else.
 */
export function roleIdsSetting(body: InboxBody | null): { key: string; label: string; before: string; after: string } | null {
  const m = VARIABLE_PATH.exec(String(body?.call?.path ?? ""));
  if (!m) return null;
  let key: string;
  try {
    key = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  const def = VARIABLES.find((d) => d.key === key);
  if (!def || def.valueKind !== "roleIds") return null;
  return { key, label: def.label, before: valueOf(body?.revert), after: valueOf(body?.call) };
}

/** Every role id the cards' role-id settings name, before and after, for one read of the chart. */
export function roleIdsOnCards(bodies: readonly (InboxBody | null)[]): string[] {
  const ids = new Set<string>();
  for (const b of bodies) {
    const s = roleIdsSetting(b);
    if (s) for (const id of [...roleIdsIn(s.before), ...roleIdsIn(s.after)]) ids.add(id);
  }
  return Array.from(ids);
}

/**
 * A role-id setting's card as people read it (the lead, 8 Dec 2026): the title names the roles, shortened ("Set The
 * roles that consent ... to the Source Steward and 6 more"), the before and after name every role, and `roles` carries
 * each id with its name, or null for an id that names no role, so the card can list them and keep the ids to hand.
 */
export function roleIdsCard(s: NonNullable<ReturnType<typeof roleIdsSetting>>, nameOf: (id: string) => string | null | undefined): {
  title: string;
  words: { what: string; before: string; after: string };
  roles: { before: RoleIdsView; after: RoleIdsView };
} {
  const before = readRoleIds(s.before, nameOf);
  const after = readRoleIds(s.after, nameOf);
  // "Set the roles that consent ...": a label that opens with "The" reads mid-sentence.
  const named = s.label.replace(/^The /, "the ");
  return { title: `Set ${named} to ${roleIdsShort(after)}`, words: { what: s.label, before: roleIdsText(before), after: roleIdsText(after) }, roles: { before, after } };
}

// ── Filing ───────────────────────────────────────────────────────────────────

export async function fileSetting(deps: FilingDeps, args: Record<string, unknown>): Promise<Filing> {
  const target = args.target;
  if (target === "variable") {
    const key = clip(args.key, 120);
    const def = deps.variable(key);
    if (!def) return { ok: false, ...refusalWords("approval.thereNoVillageSettingKey", "There is no village setting by that key.") };
    const refused = refuse(`${def.key} ${def.label}`);
    if (refused) return refused;
    const value = clip(args.value, 300);
    if (value === def.value) return { ok: false, ...refusalWords("approval.valueAlready", "That is the value it already has.") };
    const call: InboxCall = { method: "PUT", path: `/api/admin/variables/${encodeURIComponent(def.key)}`, body: { value } };
    const revert: InboxCall = { method: "PUT", path: call.path, body: { value: def.value } };
    return { ok: true, kind: "setting", title: `Set ${def.label} to ${plain(value, 60)}`, body: { words: { what: def.label, before: plain(def.value), after: plain(value) }, call, revert } };
  }
  if (target === "module") {
    const id = clip(args.id, 80);
    const def = deps.module(id);
    if (!def || def.core) return { ok: false, ...refusalWords("approval.thereNoModuleIdSwitched", "There is no module by that id that can be switched.") };
    const refused = refuse(`${def.id} ${def.name}`) ?? (def.sellsToken ? { ok: false as const, ...refusalWords("approval.moneyAlwaysPersonsActModule", "Money is always a person's act. A module that sells tokens cannot be switched by a proposal.") } : null);
    if (refused) return refused;
    const lifecycle = clip(args.lifecycle, 12);
    if (!isLifecycle(lifecycle)) return { ok: false, ...refusalWords("approval.lifecycleOffPreviewMembersPublic", "lifecycle is off, preview, members or public.") };
    if (lifecycle === def.lifecycle) return { ok: false, ...refusalWords("approval.stateAlready", "That is the state it is already in.") };
    const call: InboxCall = { method: "PUT", path: `/api/admin/modules/${encodeURIComponent(def.id)}/lifecycle`, body: { lifecycle, examples: false } };
    const revert: InboxCall = { method: "PUT", path: call.path, body: { lifecycle: def.lifecycle, examples: false } };
    return { ok: true, kind: "setting", title: `Set ${def.name} to ${lifecycle}`, body: { words: { what: `${def.name} module`, before: def.lifecycle, after: lifecycle }, call, revert } };
  }
  if (target === "open_proposals_term") {
    const term = args.term;
    if (!isTermMode(term)) return { ok: false, ...refusalWords("approval.termSeasonMoon", "term is season or moon.") };
    const was = await deps.openTerm();
    if (was === term) return { ok: false, ...refusalWords("approval.termAlready", "That is the term it already has.") };
    const call: InboxCall = { method: "PUT", path: "/api/admin/open-proposals/settings", body: { term } };
    const revert: InboxCall = { method: "PUT", path: call.path, body: { term: was } };
    return { ok: true, kind: "setting", title: `Public proposals for ${TERM_WORDS[term] ?? term}`, body: { words: { what: "What public proposals are for", before: TERM_WORDS[was] ?? was, after: TERM_WORDS[term] ?? term }, call, revert } };
  }
  return { ok: false, ...refusalWords("approval.targetVariableModuleOpenProposals", "target is variable, module or open_proposals_term.") };
}

export async function fileListing(deps: FilingDeps, args: Record<string, unknown>): Promise<Filing> {
  if (!(await hasListingColumn(deps.pool))) return { ok: false, ...refusalWords("approval.listingNotAvailableVillageYet", INBOX_WORDS.listingNotHere) };
  const roles = await rolesWithListing(deps.pool);
  const byId = new Map(roles.map((r) => [String(r.id), r]));
  if (Array.isArray(args.only)) {
    const ids = args.only.map((x) => clip(x, 64)).filter(Boolean).slice(0, 200);
    if (!ids.length) return { ok: false, ...refusalWords("org.nameLeastOneRoleList", "Name at least one role to list. Listing none would empty every list.") };
    const unknown = ids.filter((id) => !byId.has(id));
    if (unknown.length) return { ok: false, ...refusalWords("approval.thoseRolesNotHere", "Those roles are not here: {unknown}", { unknown: unknown.slice(0, 5).join(", ") }) };
    const nowListed = roles.filter((r) => r.listed === null || Number(r.listed) === 1).length;
    const names = ids.map((id) => String(byId.get(id)?.name ?? id));
    const call: InboxCall = { method: "POST", path: "/api/admin/org/listing/only", body: { ids } };
    const revert: InboxCall = { method: "POST", path: "/api/admin/org/listing/undo", body: {} };
    return { ok: true, kind: "listing", title: `List only ${ids.length === 1 ? names[0] : `${ids.length} roles`}`, body: { words: { what: "Which roles are listed", before: `${nowListed} roles listed`, after: `Only ${plain(names.join(", "), 300)} listed. Every other role is unlisted.` }, call, revert } };
  }
  const roleId = clip(args.roleId, 64);
  const role = byId.get(roleId);
  if (!role) return { ok: false, ...refusalWords("approval.thereNoRoleIdRead", "There is no role by that id. Read the chart with get_roles.") };
  if (typeof args.listed !== "boolean") return { ok: false, ...refusalWords("approval.sayListedTrueFalseSend", "Say listed: true or false, or send only: [role ids].") };
  const was = role.listed === null || Number(role.listed) === 1;
  if (was === args.listed) return { ok: false, error: `${String(role.name)} is already ${was ? "listed" : "unlisted"}.` };
  const path = `/api/admin/org/roles/${encodeURIComponent(roleId)}`;
  return {
    ok: true,
    kind: "listing",
    roleId,
    title: `${args.listed ? "List" : "Unlist"} ${String(role.name)}`,
    body: { words: { what: `${String(role.name)} in the lists`, before: was ? "Listed" : "Not listed", after: args.listed ? "Listed" : "Not listed" }, call: { method: "PUT", path, body: { listed: args.listed } }, revert: { method: "PUT", path, body: { listed: was } } },
  };
}

export async function filePageCopy(deps: FilingDeps, args: Record<string, unknown>): Promise<Filing> {
  const section = clip(args.section, 80);
  if (!/^[A-Za-z0-9_-]+$/.test(section)) return { ok: false, ...refusalWords("approval.namePagesContentBlockSection", "Name the Pages content block: section.") };
  const refused = refuse(section);
  if (refused) return refused;
  const content = args.content;
  if (content === undefined || content === null || typeof content !== "object") return { ok: false, ...refusalWords("approval.contentBlockSavedAdminPages", "content is the block as it is saved in Admin Pages (an object or a list).") };
  const problem = deps.pageProblem(section, content);
  if (problem) return { ok: false, error: problem };
  const current = deps.content(section);
  if (current === undefined) return { ok: false, ...refusalWords("approval.thereNoPageContentBlock", "There is no page content block by that name.") };
  const path = `/api/admin/content/${encodeURIComponent(section)}`;
  const body: InboxBody = {
    words: { what: `Page words: ${pageCopyName(section)}`, before: plain(current, 700), after: plain(content, 700) },
    call: { method: "PUT", path, body: content, headers: { "x-content-was": deps.contentVersion(current) } },
    revert: { method: "PUT", path, body: current },
  };
  if (!fits(body)) return { ok: false, ...refusalWords("approval.longerThanProposalCarry", INBOX_WORDS.tooLong) };
  return { ok: true, kind: "page_copy", title: pageCopyTitle(section), body };
}

/** Publishing the current map draft: the scene itself is read when a person approves, so it is the draft as it stands then. */
export async function fileMapPublish(deps: FilingDeps, proposerId: string, args: Record<string, unknown>): Promise<Filing> {
  const draft = await getMapDraft(deps.pool, proposerId);
  if (!draft) return { ok: false, ...refusalWords("approval.thereNoMapDraftTheirs", INBOX_WORDS.mapNothing) };
  let lines: string[] = [];
  try {
    lines = changeSummary(JSON.parse(draft.scene), 12).map((c) => c.text);
  } catch {
    lines = [];
  }
  const live = await publishedVersion(deps.pool);
  return {
    ok: true,
    kind: "map_publish",
    title: "Publish the map draft",
    body: {
      words: { what: "The live map", before: `Version ${live}`, after: lines.length ? lines.join("; ") : "The draft's changes" },
      call: null,
      revert: null,
      facts: { draftOwnerId: proposerId, baseVersion: draft.baseVersion, note: clip(args.note, 500) || null },
    },
  };
}

// ── Deciding ─────────────────────────────────────────────────────────────────

export interface RouteRunner {
  (call: InboxCall): Promise<{ status: number; body: unknown }>;
}

const failureWords = (a: { status: number; body: unknown }): string => {
  const b = (a.body && typeof a.body === "object" ? a.body : {}) as Record<string, unknown>;
  return typeof b.message === "string" ? b.message : typeof b.error === "string" ? b.error : `The route answered ${a.status}.`;
};

/**
 * Run an approval: the stored call through `run`, which is the approver's own session. A map publish reads the proposer's draft now.
 * Returns the route's refusal in words, and changes nothing when the route refuses.
 */
export async function runApproval(pool: Pool, body: InboxBody, kind: string, run: RouteRunner): Promise<{ ok: true; result: string } | { ok: false; error: string }> {
  let call = body.call;
  if (kind === "map_publish") {
    const owner = String(body.facts?.draftOwnerId ?? "");
    const draft = owner ? await getMapDraft(pool, owner) : null;
    if (!draft) return { ok: false, ...refusalWords("approval.thereNoMapDraftTheirs", INBOX_WORDS.mapNothing) };
    call = { method: "POST", path: "/api/map/publish", body: { scene: draft.scene, baseVersion: draft.baseVersion, note: body.facts?.note ?? null } };
  }
  if (!call) return { ok: false, ...refusalWords("approval.thereNothingRunProposal", "There is nothing to run for this proposal.") };
  const a = await run(call);
  return a.status < 300 ? { ok: true, result: `The route answered ${a.status}.` } : { ok: false, error: failureWords(a) };
}

export async function runRevert(body: InboxBody, run: RouteRunner): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!body.revert) return { ok: false, ...refusalWords("approval.oneCannotUndoneHereChange", INBOX_WORDS.noRevert) };
  const a = await run(body.revert);
  return a.status < 300 ? { ok: true } : { ok: false, error: failureWords(a) };
}

// ── Plain words, and filing again on today's words (6B item 9) ───────────────

/** The content block a page-words proposal names, from its stored call. */
export function pageCopySection(body: InboxBody): string | null {
  const m = /^\/api\/admin\/content\/([A-Za-z0-9_-]+)$/.exec(String(body.call?.path ?? ""));
  return m ? decodeURIComponent(m[1]) : null;
}

/** A block's changes in plain words: through its page's spec where one claims it, leaf by leaf otherwise. */
export function blockChanges(section: string, before: unknown, after: unknown): PlainChanges {
  const spec = pageSpecForSection(section);
  return spec ? pageChanges(spec, before, after) : plainChanges(before, after);
}

/** The same intended edits carried onto today's block. */
export function blockRebased(section: string, filedAgainst: unknown, proposed: unknown, today: unknown): unknown {
  const spec = pageSpecForSection(section);
  return spec ? rebasePage(spec, filedAgainst, proposed, today) : rebasePlain(filedAgainst, proposed, today);
}

export interface PageCopyView {
  /** What it was filed to change. */
  changes: PlainChanges;
  /** The live words moved since it was filed, so its own route will refuse it as it is. */
  moved: boolean;
  /** When moved: what filing it again on today's words would change. Empty when today already says it. */
  today: PlainChanges | null;
}

/** How a page-words card reads: what it changes, and, where the live words moved, what filing again would change. */
export function pageCopyView(body: InboxBody, deps: Pick<FilingDeps, "content" | "contentVersion">): PageCopyView | null {
  const section = pageCopySection(body);
  if (!section || !body.call) return null;
  const filedAgainst = body.revert?.body;
  const proposed = body.call.body;
  const changes = blockChanges(section, filedAgainst, proposed);
  const was = body.call.headers?.["x-content-was"];
  const live = deps.content(section);
  const moved = typeof was === "string" && was !== deps.contentVersion(live);
  return { changes, moved, today: moved ? blockChanges(section, live, blockRebased(section, filedAgainst, proposed, live)) : null };
}

/**
 * File a page-words proposal again on today's words: the same edits on the block as it stands now, read against the
 * page's rules exactly as a first filing is (`filePageCopy`). Nothing is written to the page: the result waits for a
 * person like any filing.
 */
export async function refilePageCopy(deps: FilingDeps, body: InboxBody): Promise<Filing> {
  const section = pageCopySection(body);
  if (!section || !body.call) return { ok: false, ...refusalWords("approval.onlyProposalPageWordsFiled", INBOX_WORDS.notRefilable) };
  const live = deps.content(section);
  const content = blockRebased(section, body.revert?.body, body.call.body, live);
  if (JSON.stringify(content) === JSON.stringify(live)) return { ok: false, ...refusalWords("approval.todaysWordsAlreadySayWhat", INBOX_WORDS.alreadySays) };
  return filePageCopy(deps, { section, content });
}
