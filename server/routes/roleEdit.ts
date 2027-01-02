/**
 * "EDIT THIS ROLE": the routes behind the role card's editor (role journey,
 * PR-B). Registered from server/routes/orgDraftDecide.ts, which already holds
 * the publish door, the live holders of `org.decide` and the publish
 * dependencies, so nothing here reaches into server/index.ts.
 *
 *   GET  /api/org/role-edit/access           which door the reader has: "power", "admin" or none
 *   POST /api/org/role-edit/new-from-card    read a card (dryRun) or make a new role from it, unlisted
 *   GET  /api/org/role-edit/:id              the role as the editor opens it
 *   GET  /api/org/role-edit/:id/text         the role as an "Amora role card v1" text
 *   POST /api/org/role-edit/:id/import       read a pasted card, a file or a Google Doc against this role
 *   GET  /api/org/role-edit/:id/sera         Sera's version, and the pay group Sera's figures suggest
 *   POST /api/org/role-edit/:id              SAVE: one human org draft, published at once
 *   GET  /api/org/role-edit/:id/history      who changed this role, when and what
 *   POST /api/org/role-edit/:id/history/:draftId/revert   put the newest change back
 *   GET  /api/org/founding-team              anyone: the roles the founding team section features, and their sections
 *   GET  /api/org/role-card/:id              anyone, for a listed role: its founding sections and who last edited it
 *
 * ── WHO MAY ────────────────────────────────────────────────────────────────
 *
 * The publish door and nobody else: a live holder of `org.decide` ("power"), or
 * an admin until a launch vote has carried ("admin"), exactly who may publish
 * any org draft (`publishDoorFor`). A member without the power meets a 403 on
 * every route here but `/access`, which answers `door: null` to anybody, so the
 * card knows whether to draw the button at all. Admin is asked of the request,
 * not assumed from the account.
 *
 * THE CARD'S OWN CONTENT, FOR THE WELCOMING ROLE ("card"; Rye, 29 Nov 2026: "full ability to ... edit the cards").
 * A person holding the role `org.onboarding_role` names (server/lib/onboardingRole.ts; never an agent, never through
 * the connector) opens the editor and saves a card's words, details, pay, characters and sections, reads its text,
 * history, drafts and Sera's version, reads a card into it, and puts back its newest edit. NOT the structure the
 * power to decide it exists to gate: no new role from a card, and no move to another circle, by saving or by putting
 * a change back.
 *
 * ── READING A CARD WRITES NOTHING ──────────────────────────────────────────
 *
 * The import reads and answers; the gold in the editor is the person's to
 * accept, and only SAVE writes. A file is held in memory and dropped
 * (server/routes/roleCardImport.ts `wordsOf`).
 */
import { roleCardSharedFrom, sharedWithWords } from "../../shared/roleCardShared";
import { overlaySections } from "../../shared/contentTranslationOverlay";
import { roleCardWordsInLanguage, roleNamesInLanguage } from "../lib/roleWords";
import { journeyWordsFor, roleJourneyWordsDoc, villagePayIn, wordsByEnglish } from "../lib/journeyWords";
import { readsAsPlainMember } from "../lib/readAsMember";
import { registerRoleWaitlistRoutes } from "./roleWaitlist";
import type { Express } from "express";
import type { Pool } from "mysql2/promise";
import type { PublishDeps } from "../lib/orgDraftDecide";
import { ORG_DECIDE, publishDoorFor, publishOrgDraft, draftReadiness, type PublishDoor } from "../lib/orgDraftDecide";
import { onboardingRoleId, welcomesPeople } from "../lib/onboardingRole";
import { readHeldBy } from "../../shared/agentHolders";
import { readPayGroup } from "../../shared/roleParameters";
import { addChange, createDraft, getDraft, listDrafts, withdrawDraft } from "../lib/orgDrafts";
import { listOrgAssignments, listOrgRoles, type OrgRole } from "../lib/orgChart";
import { firstNameOf } from "../lib/peopleLock";
import { roleFillsFor } from "../lib/roleFill";
import { namesOf } from "../repos/agentAccounts";
import { publishedFacesOf } from "../lib/holderFaces";
import { villageId } from "../lib/economy";
import { adminUncapped } from "../lib/adminUncapped";
import { publicFill } from "../../shared/commitmentRange";
import { ROLE_WORD_FIELDS } from "../lib/roleProposals";
import { editorState, labelOf, listingProblems, revertEdit, roleHistory, saveRoleEdit, suggestionFor, type EditorState } from "../lib/roleEdit";
import { liveParameterKeys } from "../lib/roleParameterColumns";
import { wordsOf } from "./roleCardImport";
import { isRoleCardText, readRoleCard, writeRoleCard, type RoleCardRoleIn } from "../../shared/roleCardText";
import type { WordValue } from "../../shared/roleProposals";
import {
  interviewerFromLine,
  interviewerToLines,
  payFromLines,
  payToLines,
  PARAMETER_CARD_FIELDS,
  readParameter,
  type Interviewer,
  type ParameterKey,
} from "../../shared/roleParameters";
import { canonicalJson } from "../../shared/canonicalJson";
import type { PaySettings } from "../../shared/seatSettings";
import crypto from "node:crypto";
import { callerIp } from "../lib/clientIp";
import { boolVar, stringVar } from "../lib/variables";
import { villageCircles } from "../repos/roleProposals";
import { isShown } from "../../shared/roleListing";
import { foundingRoles, foundingTeamFilled } from "../../shared/foundingTeam";
import { otherWaysFrom } from "../../shared/otherWays";
import { hasSections, sectionsForReader, villagePayFrom, type PayReader, type RoleCardSections } from "../../shared/roleCardSections";
import { lastEditedOf, sectionsFor, sectionsForMany } from "../lib/roleCardSections";
import { noSharedCache, readerLocale, roleCardTranslation } from "../lib/contentTranslationRead";
import { publishRefusal } from "../lib/publishIsAPerson";
import { refusalWords, refuse, refuseWith } from "../lib/refuse";

type Gate = {
  authedUser(req: any): Promise<any | null>;
  isAdmin(req: any): Promise<boolean>;
  getPool(): Pool;
  overLimit(key: string, max: number, windowMs: number): Promise<boolean>;
  liveHoldersOf(capability: string): Promise<string[]>;
  publishDeps: PublishDeps;
  circleName(id: string): string | null;
  /** Whether this person holds `terms.read`: Sera's pay range is the same class of fact as the terms. */
  canReadTerms(req: any): Promise<boolean>;
  villageName?(): string | null;
  /** The post office, for the waitlist's confirmation letter (rehearsal finding 17). */
  joinedLetter?: { postOffice: import("../lib/comms/postOffice").PostOfficeDeps; villageName(): string | null };
};

/** The editor's doors: the publish door's two, and "card", the welcoming role's door to a card's own content. */
export type EditDoor = PublishDoor | "card";

/** Said when the card door meets pay, who may hold the role, or its listing (the review of train 154). */
const CARD_DOOR_KEEPS = "Through the card's own door you change its words. Its pay, who may hold it and whether it is listed stay with the people who hold those powers.";

/** A value in one canonical form, keys sorted, so a field sent back unchanged compares equal to the stored one. */
function canonical(v: unknown): string {
  const norm = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(norm) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, norm((x as Record<string, unknown>)[k])])) : x ?? null;
  return JSON.stringify(norm(v));
}

/**
 * THE CARD DOOR KEEPS TO A CARD'S WORDS (review of train 154, blocker 1). Rye gave the welcoming role "edit the cards",
 * and role pay stays with the treasurer until the treasurer hands that power on. So through the "card" door a save may
 * not change the pay on offer, who may hold the role (`heldBy`, which can let an agent hold it), or whether the role is
 * listed (`listed`, `comingSoon`). The editor sends those fields on every save, unchanged or not, so each is compared
 * with the role's stored value: a change is refused, an unchanged value is dropped from the save.
 */
export function cardDoorBody(state: { parameters: Record<string, unknown>; pay: unknown }, body: Record<string, unknown>): { ok: true; body: Record<string, unknown> } | { ok: false; field: string } {
  const out: Record<string, unknown> = { ...body };
  if (body.pay !== undefined) {
    // Read as the save reads it (readPayGroup), so an unchanged pay in another form is not taken for a change.
    const read = readPayGroup(body.pay);
    if (!read.ok || canonical(read.value) !== canonical(state.pay)) return { ok: false, field: "pay" };
    delete out.pay;
  }
  const asked = body.parameters && typeof body.parameters === "object" && !Array.isArray(body.parameters) ? { ...(body.parameters as Record<string, unknown>) } : null;
  if (asked) {
    const same: Record<string, (a: unknown, b: unknown) => boolean> = {
      heldBy: (a, b) => (readHeldBy(a) ?? null) === (readHeldBy(b) ?? null),
      listed: (a, b) => (a === null || a === undefined ? true : a === true || a === "true" || Number(a) === 1) === (b !== false),
      comingSoon: (a, b) => (a === true || a === "true" || Number(a) === 1) === (b === true),
    };
    for (const [k, eq] of Object.entries(same)) {
      if (!(k in asked)) continue;
      if (!eq(asked[k], state.parameters[k])) return { ok: false, field: k };
      delete asked[k];
    }
    out.parameters = asked;
  }
  return { ok: true, body: out };
}

/** Said when the card door meets the structure. */
const CARD_DOOR_STRUCTURE = "Moving a role to another circle, or making a new one, is for a holder of the power to decide the structure.";

const WINDOW_MS = 10 * 60 * 1000;
const READS = 120;
const WRITES = 30;
const IMPORTS = 20;

const fold = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

export function registerRoleEditRoutes(app: Express, gate0: Gate): void {
  // A plain member's read (server/lib/readAsMember.ts, the lead, 25 Nov 2026) is never an admin's and never reads
  // terms here, whatever the gate it was handed says, so the pay ceiling and the editor stay out of it.
  const g: Gate = {
    ...gate0,
    isAdmin: async (req: any) => !readsAsPlainMember(req) && (await gate0.isAdmin(req)),
    canReadTerms: async (req: any) => !readsAsPlainMember(req) && (await gate0.canReadTerms(req)),
  };
  const BASE = "/api/org/role-edit";
  // The coming-soon waitlist (0414, shared/roleWaitlist.ts), beside the role card's own reads.
  registerRoleWaitlistRoutes(app, g);

  const door = async (req: any): Promise<{ userId: string; door: EditDoor | null } | null> => {
    const user = await g.authedUser(req);
    if (!user) return null;
    const userId = String(user.id);
    // A plain member's read has no editor's door (server/lib/readAsMember.ts).
    if (readsAsPlainMember(req)) return { userId, door: null };
    const publish = await publishDoorFor(g.getPool(), { userId, isAdmin: await g.isAdmin(req) }, await g.liveHoldersOf(ORG_DECIDE));
    if (publish) return { userId, door: publish };
    // The welcoming role edits a card's own content (Rye, 29 Nov 2026), never the structure.
    return { userId, door: onboardingRoleId() && (await welcomesPeople(req, g.getPool(), user)) ? "card" : null };
  };

  /**
   * The one gate every route but /access asks. Answers the request when the answer is no. `structure`: the route
   * changes the org chart's shape (a new role), which the card door does not open.
   */
  async function gate(req: any, res: any, bucket: string, max: number, opts: { structure?: boolean } = {}): Promise<{ userId: string; door: EditDoor } | null> {
    const who = await door(req);
    if (!who) {
      res.status(401).json({ error: "auth_required", message: "Sign in to edit a role." });
      return null;
    }
    if (!who.door || (who.door === "card" && opts.structure)) {
      res.status(403).json({ error: "not_a_holder", message: "Editing a role is for a holder of the power to decide the structure." });
      return null;
    }
    // A person who is a village admin is not throttled here; an agent always is (server/lib/adminUncapped.ts).
    if (!(await adminUncapped(req, who.userId, g.isAdmin, g.getPool())) && (await g.overLimit(`role-edit-${bucket}:${who.userId}`, max, WINDOW_MS))) {
      res.status(429).json({ error: "too_many_asks", message: "That is a lot in a few minutes. Wait a little and try again." });
      return null;
    }
    return { userId: who.userId, door: who.door };
  }

  const roleOf = async (res: any, id: string): Promise<{ role: OrgRole; roles: OrgRole[] } | null> => {
    const roles = await listOrgRoles(g.getPool());
    const role = roles.find((r) => r.id === id);
    if (!role) {
      res.status(404).json({ error: "no_such_role", message: "There is no role by that id." });
      return null;
    }
    return { role, roles };
  };

  // ── The full card's founding sections and the founding team (phase A, lane A3) ──
  //
  // Read by every reader of the Roles page. Only a LISTED, live role answers, so
  // nothing here reaches a role the village keeps out of view; a holder of the
  // editor's door reads every role, as the editor does.

  /** The village's pay shape, read fresh on each ask so a changed setting shows at once (lead, 11 Nov). */
  const villagePay = () =>
    villagePayFrom({ shape: stringVar("org.pay_shape"), atRisk: stringVar("org.pay_shape_at_risk"), note: stringVar("org.pay_shape_note"), splitAmounts: boolVar("org.pay_split_amounts") });

  /**
   * WHO READS THE PAY CEILING: the reader as `readsCeiling` (shared/roleCardSections.ts) weighs them
   * against each card's own choice. The village's switch (`org.show_pay_ranges`); a holder of
   * `terms.read`; and an admin or the editor's door, who write the figure. A signed-out reader is
   * nobody but the switch.
   */
  const payReader = async (req: any, editor?: boolean): Promise<PayReader> => {
    const villageShows = boolVar("org.show_pay_ranges");
    if (!(await g.authedUser(req))) return { villageShows, readsTerms: false, edits: false };
    const edits = (editor ?? !!(await door(req))?.door) || (await g.isAdmin(req));
    return { villageShows, readsTerms: edits || (await g.canReadTerms(req)), edits };
  };

  app.get("/api/org/founding-team", async (req, res) => {
    const key = (await g.authedUser(req))?.id ?? callerIp(req);
    if (await g.overLimit(`founding-team:${String(key)}`, READS, WINDOW_MS)) return res.status(429).json({ error: "too_many_asks" });
    const on = boolVar("org.founding_team");
    const roles = on ? await listOrgRoles(g.getPool()) : [];
    const featured = foundingRoles(on, stringVar("org.founding_team_roles"), roles);
    const sections = await sectionsForMany(g.getPool(), featured.map((r) => r.id));
    const pay = await payReader(req);
    // The current team beside the open roles (Rye, 14 Nov 2026): the filled roles of the founding
    // circles, for anyone, holders by first name only where the village shows its people publicly.
    let team: ReturnType<typeof foundingTeamFilled> = [];
    const namesShown = boolVar("org.public_people");
    // The live people (no agents, no examples) holding each role: who the page can name.
    const peopleOn = new Map<string, number>();
    if (featured.length > 0) {
      const seatings = await listOrgAssignments(g.getPool());
      const circles = new Set(featured.map((f) => f.circleId).filter((c): c is string => !!c));
      const inCircles = new Set(roles.filter((r) => r.circleId && circles.has(r.circleId)).map((r) => r.id));
      const live = seatings.filter((s) => !s.isExample && !s.isAgent && !s.endedAt && !s.lapsed);
      for (const s of live) peopleOn.set(s.orgRoleId, (peopleOn.get(s.orgRoleId) ?? 0) + 1);
      const firstNames = new Map<string, string | null>();
      // Each named holder's face: a portrait they have published, read only where names are shown at all.
      let faces = new Map<string, string>();
      if (namesShown) {
        // One batched read, of the live people in the founding circles only (security sweep L4): an anonymous
        // ask used to read every account that ever held any role, one query each.
        const ids = Array.from(new Set(live.filter((s) => inCircles.has(s.orgRoleId) && s.userId).map((s) => s.userId as string)));
        const names = await namesOf(g.getPool(), ids);
        for (const id of ids) firstNames.set(id, names[id] ? firstNameOf(names[id]) || null : null);
        faces = await publishedFacesOf(g.getPool(), villageId(), ids);
      }
      team = foundingTeamFilled(
        featured,
        roles,
        seatings,
        (s) => (!namesShown ? null : s.userId ? (firstNames.get(s.userId) ?? null) : s.displayName ? firstNameOf(s.displayName) || null : null),
        namesShown ? (s) => (s.userId ? (faces.get(s.userId) ?? null) : null) : undefined,
      );
    }
    // How full each role is (Rye, 14 Nov 2026, ruling 4): what its holders give in all against what it needs.
    // A role one named person holds says only covered or open, never their commitment (security sweep L3).
    const fills = featured.length > 0 ? await roleFillsFor(g.getPool(), [...featured, ...roles.filter((r) => team.some((m) => m.id === r.id))]) : new Map();
    const fill = Object.fromEntries(Array.from(fills, ([id, f]) => [id, publicFill(f, peopleOn.get(id) ?? 0, namesShown)]));
    // The featured roles whose card sets no pay ceiling (the lead, 1 Dec 2026): for an ADMIN only, who can
    // set it, so the card can say "No pay ceiling set yet" where they read it. Nobody else is sent the list.
    const noCeiling = (await g.isAdmin(req)) ? featured.filter((r) => !(sections.get(r.id) as RoleCardSections | undefined)?.payCeiling).map((r) => r.id) : undefined;
    // In the reader's language (Nikita's review, 9 Dec 2026): the roles' names and the sections' words a person
    // accepted a translation of, the same as the roles list (server/lib/roleWords.ts). A read with no language is English.
    const locale = readerLocale(req);
    const teamRoles = roles.filter((r) => team.some((m) => m.id === r.id));
    const nameIn = await roleNamesInLanguage(g.getPool(), [...featured, ...teamRoles], locale);
    const wordsIn = new Map(
      locale
        ? await Promise.all(featured.map(async (r) => [r.id, await roleCardTranslation(g.getPool(), r as unknown as Record<string, unknown> & { id: string }, (sections.get(r.id) as RoleCardSections | undefined) ?? null, locale, { approvedOnly: true })] as const))
        : [],
    );
    if (locale) noSharedCache(res);
    res.set("Cache-Control", "no-store").json({
      ...(noCeiling ? { noCeiling } : {}),
      team: team.map((m) => (nameIn.has(m.id) ? { ...m, name: nameIn.get(m.id) as string } : m)),
      fill,
      on: on && featured.length > 0,
      roleIds: featured.map((r) => r.id),
      // Each featured role's name, so a page that speaks of the founding team (the steward page's
      // band) names the roles that are open today and never a list typed once and left to go stale.
      names: Object.fromEntries(featured.map((r) => [r.id, nameIn.get(r.id) ?? r.name])),
      sections: Object.fromEntries(featured.map((r) => [r.id, sectionsForReader(overlaySections(sections.get(r.id) as RoleCardSections, wordsIn.get(r.id) ?? null) as RoleCardSections, pay)])),
      showPayRanges: boolVar("org.show_pay_ranges"),
      // The share names, the at-risk line and the note in the reader's language (server/lib/journeyWords.ts).
      villagePay: villagePayIn(villagePay(), await journeyWordsFor(g.getPool(), (k) => stringVar(k), locale)),
      // The "Other ways to join" tiles beside the section (QA2-07): village words, sent whether the section is on or off.
      otherWays: otherWaysFrom((k) => stringVar(k)),
      // Land tours and potlucks running (shared/toursPaused.ts): off, the steward page shows only the webinar's first step.
      toursResumed: boolVar("org.tours_resumed"),
    });
  });

  app.get("/api/org/role-card/:id", async (req, res) => {
    const user = await g.authedUser(req);
    const key = user?.id ?? callerIp(req);
    if (await g.overLimit(`role-card:${String(key)}`, READS, WINDOW_MS)) return res.status(429).json({ error: "too_many_asks" });
    const roles = await listOrgRoles(g.getPool());
    const role = roles.find((r) => r.id === String(req.params.id ?? ""));
    const editor = user ? !!(await door(req))?.door : false;
    if (!role || role.isExample || (!editor && (role.active === false || !isShown(role)))) {
      return res.status(404).json({ error: "no_such_role", message: "There is no role by that id." });
    }
    const pool = g.getPool();
    const { sections: held } = await sectionsFor(pool, role.id);
    const sections = sectionsForReader(held, await payReader(req, editor));
    // The card in the reader's language, where it has been translated (Rye, 15 Nov 2026). Only fresh
    // translations of the words the card says now; a machine draft is named so the card marks it.
    // The translation reads the sections' words alone (never the ceiling), so it is handed the held set.
    const locale = readerLocale(req);
    const translation = locale ? await roleCardTranslation(pool, role as unknown as Record<string, unknown> & { id: string }, hasSections(sections) ? held : null, locale) : null;
    noSharedCache(res);
    // The words every card shares, and the village's pay words, in the reader's language where a person translated
    // them (the "role-cards" document, server/lib/roleWords.ts and server/lib/journeyWords.ts).
    const en = roleJourneyWordsDoc((k) => stringVar(k));
    const mine = locale ? await roleCardWordsInLanguage(pool, en, locale) : en;
    res.json({
      roleId: role.id,
      sections: hasSections(sections) ? sections : null,
      translation,
      lastEdited: await lastEditedOf(pool, role.id, { peopleShown: !!user || boolVar("org.public_people") }),
      showPayRanges: boolVar("org.show_pay_ranges"),
      villagePay: villagePayIn(villagePay(), wordsByEnglish(en, mine)),
      // The words every card shares (shared/roleCardShared.ts), said once in the village's settings.
      shared: locale ? sharedWithWords(roleCardSharedFrom((k) => stringVar(k)), mine) : roleCardSharedFrom((k) => stringVar(k)),
      mayEdit: editor,
    });
  });

  app.get(`${BASE}/access`, async (req, res) => {
    // Read by every card to decide whether to draw a button, so anybody may ask; the answer names no one.
    const key = (await g.authedUser(req))?.id ?? callerIp(req);
    if (await g.overLimit(`role-edit-access:${String(key)}`, READS, WINDOW_MS)) return res.status(429).json({ error: "too_many_asks" });
    const who = await door(req);
    res.set("Cache-Control", "no-store").json({ door: who?.door ?? null });
  });

  // ── A new role from a card ──────────────────────────────────────────────

  app.post(`${BASE}/new-from-card`, async (req, res) => {
    // A new role changes the structure: the card door does not reach it.
    const me = await gate(req, res, "new", IMPORTS, { structure: true });
    if (!me) return;
    const got = await wordsOf(req, res);
    if (!got) return;
    res.set("Cache-Control", "no-store");
    if (!got.ok) return res.status(got.status).json({ error: got.error, source: got.source });
    if (!isRoleCardText(got.text)) return res.json({ isCard: false, text: got.text, source: got.source });
    const pool = g.getPool();
    const roles = (await listOrgRoles(pool)).filter((r) => !r.isExample);
    const circles = circlesOf(g, roles);
    const chosen = typeof (req.body ?? {}).circleId === "string" ? String(req.body.circleId) : "";
    const read = readRoleCard(got.text, { words: ROLE_WORD_FIELDS, roles: roleIn(roles), circles, orgGoals: [], maxRoles: 5 });
    const made = read.proposalBody.newRoles ?? [];
    const problems = read.problems.filter((p) => !(chosen && p.kind === "circle"));
    const extra: string[] = [];
    if (made.length !== 1 || (read.proposalBody.roles ?? []).length > 0) extra.push("Bring in one new role at a time: a card with exactly one role that this village does not have yet.");
    const circleId = chosen || made[0]?.circleId || "";
    if (!circleId || !circles.some((c) => String(c.id) === circleId)) extra.push("Choose the circle the new role sits in.");
    const section = read.sections.find((s) => s.path.startsWith("newRoles.")) ?? null;
    const preview = {
      isCard: true,
      source: got.source,
      text: got.text,
      title: typeof made[0]?.words.name === "string" ? made[0].words.name : null,
      circleId: circleId || null,
      circleName: circleId ? g.circleName(circleId) : null,
      problems: [...problems.map((p) => ({ field: p.field, sentence: p.sentence, blocks: p.blocks })), ...extra.map((sentence) => ({ field: "card", sentence, blocks: true }))],
      parameterKeys: Object.keys(section?.parameters ?? {}),
    };
    const create = (req.body ?? {}).create === true || (req.body ?? {}).create === "true";
    if (!create) return res.json({ ...preview, created: false });
    // Making the role publishes it: a person's press, never an agent's (server/lib/publishIsAPerson.ts).
    const refused = await publishRefusal(req, g.getPool(), me.userId);
    if (refused) return res.status(refused.status).json(refused.body);
    if (preview.problems.some((p) => p.blocks)) return res.status(409).json({ ...preview, created: false, error: preview.problems.find((p) => p.blocks)?.sentence });
    const role = made[0];
    const id = `role-${crypto.randomBytes(6).toString("hex")}`;
    const params = await parametersFromSection(section?.parameters ?? {}, roles, null);
    if (!params.ok) return res.status(400).json({ ...preview, created: false, error: params.error });
    const live = await liveParameterKeys(pool);
    const wanted = Object.keys(params.values).filter((k) => k !== "recruiting");
    if (wanted.some((k) => !live.includes(k as ParameterKey))) {
      return res.status(409).json({ ...preview, created: false, error: "This village's roles do not carry the listing details yet, so a card that gives them cannot be brought in whole." });
    }
    const draft = await createDraft(pool, {
      title: `New role from a card: ${String(role.words.name ?? "a role")}`.slice(0, 200),
      rationale: "Brought in from a role card by a holder of the power to decide the structure. It starts unlisted.",
      createdBy: me.userId,
      sourceKind: "human",
      openCap: null,
    });
    if (!draft.ok) return refuseWith(res, 409, draft);
    const creates: Record<string, unknown> = { ...wordsPayload(role.words), circleId, seats: 1, recruiting: false };
    if (params.pay) creates.termsOffer = { v: 1, pay: params.pay };
    const steps: Array<{ op: "create_seat" | "update_seat"; payload: Record<string, unknown> }> = [{ op: "create_seat", payload: creates }];
    // Unlisted by saying so: a role with no listing answer reads as listed.
    const details: Record<string, unknown> = { ...Object.fromEntries(Object.entries(params.values).filter(([k]) => k !== "recruiting")) };
    if (live.includes("listed")) details.listed = false;
    if (Object.keys(details).length) steps.push({ op: "update_seat", payload: details });
    for (const step of steps) {
      const added = await addChange(pool, draft.id, { op: step.op, orgRoleId: id, payload: step.payload });
      if (!added.ok) {
        await withdrawDraft(pool, draft.id);
        return refuseWith(res, 409, added);
      }
    }
    const loaded = await getDraft(pool, draft.id);
    const ready = loaded ? await draftReadiness(pool, loaded) : { blocked: 1, blockedLines: [], changes: 0 };
    if (ready.blocked > 0) {
      await withdrawDraft(pool, draft.id);
      return res.status(409).json({ error: `${ready.blockedLines[0]?.blocked ?? "This does not fit the village as it stands"}. Nothing was made.` });
    }
    const published = await publishOrgDraft(g.publishDeps, draft.id, me.userId, me.userId);
    if (!published.ok) {
      await withdrawDraft(pool, draft.id);
      return res.status(409).json({ error: `${published.error}. Nothing was made.` });
    }
    res.json({ ...preview, created: true, roleId: id, draftId: draft.id, listed: live.includes("listed") ? false : null });
  });

  // ── One role ───────────────────────────────────────────────────────────

  app.get(`${BASE}/:id`, async (req, res) => {
    const me = await gate(req, res, "read", READS);
    if (!me) return;
    const found = await roleOf(res, String(req.params.id ?? ""));
    if (!found) return;
    const pool = g.getPool();
    const state = await editorState(pool, found.role);
    res.set("Cache-Control", "no-store").json({
      state,
      door: me.door,
      // The gate as the card stands (a coming soon or future venture card needs only its aim and domain), and the
      // gate as an open role, which the editor shows when the form is switched to open.
      lacksToList: listingProblems(state),
      lacksToOpen: listingProblems(state, { asOpen: true }),
      mayReadTerms: await g.canReadTerms(req),
      roles: found.roles.filter((r) => !r.isExample && r.id !== found.role.id).map((r) => ({ id: r.id, name: r.name })),
      // The circles a role can move to (Rye, 16 Nov 2026), the village's own, dormant ones included. None through the
      // card door: moving a role is the structure's, so the editor draws no circle to choose.
      circles: me.door === "card" ? [] : (await villageCircles(pool)).map((c) => ({ id: c.id, name: c.name })),
      words: PARAMETER_CARD_FIELDS.map((f) => ({ key: f.key, heading: f.heading, limit: f.limit })),
    });
  });

  app.get(`${BASE}/:id/text`, async (req, res) => {
    const me = await gate(req, res, "read", READS);
    if (!me) return;
    const found = await roleOf(res, String(req.params.id ?? ""));
    if (!found) return;
    const state = await editorState(g.getPool(), found.role);
    const text = writeRoleCard({
      village: g.villageName?.() ?? null,
      roles: [{ title: state.name, id: state.id, circle: state.circleId ? g.circleName(state.circleId) : null, words: wordsOnly(state), parameters: parameterLines(state, found.roles) }],
      measures: [],
      season: null,
    });
    res.status(200).set("Content-Type", "text/plain; charset=utf-8").set("Content-Disposition", 'attachment; filename="role-card.txt"').set("Cache-Control", "no-store").send(text);
  });

  app.post(`${BASE}/:id/import`, async (req, res) => {
    const me = await gate(req, res, "import", IMPORTS);
    if (!me) return;
    const found = await roleOf(res, String(req.params.id ?? ""));
    if (!found) return;
    const got = await wordsOf(req, res);
    if (!got) return;
    res.set("Cache-Control", "no-store");
    if (!got.ok) return res.status(got.status).json({ error: got.error, source: got.source });
    if (!isRoleCardText(got.text)) return res.json({ isCard: false, text: got.text, source: got.source });
    const pool = g.getPool();
    const live = found.roles.filter((r) => !r.isExample);
    const read = readRoleCard(got.text, { words: ROLE_WORD_FIELDS, roles: roleIn(live), circles: circlesOf(g, live), orgGoals: [], maxRoles: 5 });
    const idx = (read.proposalBody.roles ?? []).findIndex((r) => r.roleId === found.role.id);
    const section = idx >= 0 ? read.sections.find((s) => s.path === `roles.${idx}`) ?? null : null;
    if (idx < 0 || !section) {
      const named = read.sections.map((s) => s.title).filter(Boolean);
      return res.json({
        isCard: true,
        matched: false,
        text: got.text,
        sentence: named.length
          ? `This card is for ${named.map((n) => `"${n}"`).join(" and ")}, not for ${found.role.name}. To bring it in as a new role, use New role from a card.`
          : "This card does not name a role. Start it with a Role title.",
        problems: read.problems.map((p) => ({ field: p.field, sentence: p.sentence, blocks: p.blocks })),
      });
    }
    const state = await editorState(pool, found.role);
    const words = (read.proposalBody.roles ?? [])[idx].words;
    const wordChanges: Record<string, { before: WordValue; after: WordValue; label: string }> = {};
    for (const [k, after] of Object.entries(words)) {
      if (k === "name") continue;
      wordChanges[k] = { before: state.words[k] ?? null, after, label: labelOf(k) };
    }
    const params = await parametersFromSection(section.parameters ?? {}, found.roles, state);
    const mine = read.problems.filter((p) => p.field.startsWith(section.path) || p.field === "card");
    res.json({
      isCard: true,
      matched: true,
      source: got.source,
      text: got.text,
      renamed: typeof words.name === "string" ? { before: state.name, after: words.name } : null,
      words: wordChanges,
      parameters: params.ok ? params.changes : {},
      pay: params.ok && params.payChange ? params.payChange : null,
      problems: [
        ...mine.map((p) => ({ field: p.field, sentence: p.sentence, blocks: p.blocks })),
        ...(params.ok ? [] : [{ field: "parameters", sentence: params.error, blocks: true }]),
      ],
    });
  });

  app.get(`${BASE}/:id/sera`, async (req, res) => {
    const me = await gate(req, res, "sera", READS);
    if (!me) return;
    const found = await roleOf(res, String(req.params.id ?? ""));
    if (!found) return;
    try {
      const s = await suggestionFor(g.getPool(), found.role.id);
      // The range is a term-class fact: without `terms.read` the differences stay and the pay is left out.
      const terms = await g.canReadTerms(req);
      res.set("Cache-Control", "no-store").json(terms ? s : { ...s, pay: null, payFrom: null });
    } catch {
      refuse(res, 500, "role.couldNotReadSeraS", "Could not read Sera's version.");
    }
  });

  app.post(`${BASE}/:id`, async (req, res) => {
    const me = await gate(req, res, "save", WRITES);
    if (!me) return;
    let body: Record<string, unknown> = req.body && typeof req.body === "object" ? req.body : {};
    const pool = g.getPool();
    // Through the card door a save may not move the role to another circle: that is the structure's.
    if (me.door === "card" && body.circleId !== undefined && body.circleId !== null) {
      const now = (await listOrgRoles(pool)).find((r) => r.id === String(req.params.id ?? ""));
      if (!now || String(body.circleId).trim() !== (now.circleId ?? "")) return res.status(403).json({ error: "structure", message: CARD_DOOR_STRUCTURE });
    }
    // Nor change the pay, who may hold the role, or its listing (cardDoorBody above).
    if (me.door === "card") {
      const role = (await listOrgRoles(pool)).find((r) => r.id === String(req.params.id ?? ""));
      if (!role) return res.status(404).json({ error: "not_found" });
      const kept = cardDoorBody(await editorState(pool, role), body);
      if (!kept.ok) return res.status(403).json({ error: "card_door", field: kept.field, message: CARD_DOOR_KEEPS });
      body = kept.body;
    }
    const out = await saveRoleEdit({ pool, publish: g.publishDeps }, String(req.params.id ?? ""), me.userId, {
      words: body.words,
      parameters: body.parameters,
      pay: body.pay,
      archetypes: body.archetypes,
      sections: body.sections,
      circleId: body.circleId,
    });
    if (!out.ok) return refuseWith(res, out.status, out, { message: out.error, ...(out.fields ? { fields: out.fields } : {}) });
    const found = await roleOf(res, String(req.params.id ?? ""));
    if (!found) return;
    res.json({ success: true, draftId: out.draftId, changed: out.changed, state: await editorState(pool, found.role) });
  });

  app.get(`${BASE}/:id/history`, async (req, res) => {
    const me = await gate(req, res, "history", READS);
    if (!me) return;
    const found = await roleOf(res, String(req.params.id ?? ""));
    if (!found) return;
    res.set("Cache-Control", "no-store").json({ entries: await roleHistory(g.getPool(), found.role.id) });
  });

  /**
   * The open org drafts that change this role (the draft page, PR E): the role card's "a change is waiting" link.
   * Behind the editor's own gate, the people who may decide drafts, so a draft's title reaches nobody else. Ids and
   * titles only; the draft page (/governance/decisions/drafts/:id) says the rest.
   */
  app.get(`${BASE}/:id/drafts`, async (req, res) => {
    const me = await gate(req, res, "drafts", READS);
    if (!me) return;
    const found = await roleOf(res, String(req.params.id ?? ""));
    if (!found) return;
    const open = await listDrafts(g.getPool(), { status: "open" });
    const drafts = open.filter((d) => d.changes.some((c) => c.orgRoleId === found.role.id)).map((d) => ({ id: d.id, title: d.title }));
    res.set("Cache-Control", "no-store").json({ drafts });
  });

  app.post(`${BASE}/:id/history/:draftId/revert`, async (req, res) => {
    const me = await gate(req, res, "revert", WRITES);
    if (!me) return;
    const found = await roleOf(res, String(req.params.id ?? ""));
    if (!found) return;
    // Through the card door, only an edit of this card's own content is put back, never a move or another role's change.
    if (me.door === "card") {
      const d = await getDraft(g.getPool(), String(req.params.draftId ?? ""));
      // Nor a change of the pay on offer, who may hold the role, or its listing (cardDoorBody above).
      const kept = ["circleId", "termsOffer", "heldBy", "listed", "comingSoon"];
      const contentOnly = !!d && d.changes.every((c) => c.op === "update_seat" && c.orgRoleId === found.role.id && !kept.some((k) => Object.prototype.hasOwnProperty.call(c.payload ?? {}, k)));
      if (!contentOnly) return res.status(403).json({ error: "structure", message: CARD_DOOR_STRUCTURE });
    }
    const out = await revertEdit({ pool: g.getPool(), publish: g.publishDeps }, found.role.id, String(req.params.draftId ?? ""), me.userId);
    if (!out.ok) return refuseWith(res, out.status, out, { message: out.error });
    const again = await roleOf(res, found.role.id);
    if (!again) return;
    res.json({ success: true, state: await editorState(g.getPool(), again.role) });
  });
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function roleIn(roles: readonly OrgRole[]): RoleCardRoleIn[] {
  return roles.map((r) => ({ id: r.id, name: r.name, circleId: r.circleId, posted: r as unknown as Record<string, unknown> }));
}

function circlesOf(g: Gate, roles: readonly OrgRole[]): Array<{ id: string; name: string }> {
  const ids = Array.from(new Set(roles.map((r) => r.circleId).filter((x): x is string => !!x)));
  return ids.map((id) => ({ id, name: g.circleName(id) ?? id }));
}

/** A role's words as a draft payload: a list cleared goes as an empty list, as the proposal path does. */
function wordsPayload(words: Record<string, WordValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(words)) out[k] = v === null && ROLE_WORD_FIELDS.lists.has(k) ? [] : v;
  return out;
}

function wordsOnly(state: EditorState) {
  const out: Record<string, WordValue> = {};
  for (const [k, v] of Object.entries(state.words)) if (k !== "name" && v !== null) out[k] = v;
  return out as never;
}

/** The card lines a role's parameters and pay are written as. */
function parameterLines(state: EditorState, roles: readonly OrgRole[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const p = state.parameters;
  const titleOf = (id: string) => roles.find((r) => r.id === id)?.name ?? id;
  const put = (k: string, v: string[]) => v.length && (out[k] = v);
  if (p.listed !== undefined) put("listed", [p.listed ? "Yes" : "No"]);
  if (p.comingSoon !== undefined) put("comingSoon", [p.comingSoon ? "Yes" : "No"]);
  if (p.futureVenture !== undefined) put("futureVenture", [p.futureVenture ? "Yes" : "No"]);
  if (p.alwaysChecked !== undefined) put("alwaysChecked", [p.alwaysChecked ? "Yes" : "No"]);
  if (p.heldBy) put("heldBy", [p.heldBy]);
  if (typeof p.commitmentPct === "number") put("commitmentPct", [`${p.commitmentPct}%`]);
  if (p.commitmentRequired !== undefined) put("commitmentRequired", [p.commitmentRequired ? "Required" : "Flexible"]);
  if (typeof p.commitmentMin === "number") put("commitmentMin", [`${p.commitmentMin}%`]);
  if (typeof p.commitmentTarget === "number") put("commitmentTarget", [`${p.commitmentTarget}%`]);
  if (p.recruiting !== undefined) put("recruiting", [p.recruiting ? "Open" : "Closed"]);
  if (p.track) put("track", [p.track]);
  if (p.whereWorked) put("whereWorked", [p.whereWorked]);
  put("languages", p.languages ?? []);
  put("villageGoals", p.villageGoals ?? []);
  if (p.budgetLine) put("budgetLine", [p.budgetLine]);
  if (p.fundedFrom) put("fundedFrom", [p.fundedFrom]);
  if (p.reviewAfterDays) put("reviewAfterDays", [String(p.reviewAfterDays)]);
  put("selectionCriteria", p.selectionCriteria ?? []);
  put("conversations", interviewerToLines((p.conversations ?? []) as Interviewer[], titleOf));
  put("accessBundle", p.accessBundle ?? []);
  if (p.bookingUrl) put("bookingUrl", [p.bookingUrl]);
  put("pay", payToLines(state.pay));
  return out;
}

type FromSection =
  | {
      ok: true;
      /** The values, for a new role. */
      values: Record<string, unknown>;
      pay: PaySettings | null;
      /** The ones that differ from the role as it stands, for the gold. */
      changes: Record<string, { before: unknown; after: unknown; label: string }>;
      payChange: { before: unknown; after: unknown; label: string } | null;
    }
  | { ok: false; error: string };

/** Card lines into parameter values, judged by the one reader. A role title in the interview order must be a role the village has. */
async function parametersFromSection(lines: Record<string, string[]>, roles: readonly OrgRole[], state: EditorState | null): Promise<FromSection> {
  const values: Record<string, unknown> = {};
  const changes: Record<string, { before: unknown; after: unknown; label: string }> = {};
  let pay: PaySettings | null = null;
  let payChange: { before: unknown; after: unknown; label: string } | null = null;
  const ids = new Set(roles.map((r) => r.id));
  for (const spec of PARAMETER_CARD_FIELDS) {
    const given = lines[spec.key];
    if (!given) continue;
    if (spec.key === "pay") {
      const r = payFromLines(given);
      if (!r.ok) return { ok: false, error: `${spec.heading}: ${r.problem}` };
      pay = r.value;
      if (canonicalJson(pay) !== canonicalJson(state?.pay ?? null)) payChange = { before: state?.pay ?? null, after: pay, label: spec.heading };
      continue;
    }
    let raw: unknown = spec.list ? given : given[0];
    if (spec.key === "conversations") {
      const list: Interviewer[] = [];
      for (const line of given) {
        const it = interviewerFromLine(line);
        if (!it) continue;
        const hits = roles.filter((r) => fold(r.name) === fold(it.title));
        if (hits.length !== 1) return { ok: false, ...refusalWords("role.notOneRoleVillage", "{heading}: \"{title}\" is not one role in this village.", { heading: spec.heading, title: it.title }) };
        if (it.minutes === null) return { ok: false, ...refusalWords("role.sayHowManyMinutesLike", "{heading}: say how many minutes \"{title}\" is, like {title2} | 20 minutes.", { heading: spec.heading, title: it.title, title2: it.title }) };
        list.push({ roleId: hits[0].id, minutes: it.minutes, final: it.final });
      }
      raw = list;
    }
    const r = readParameter(spec.key as ParameterKey, raw, (id) => ids.has(id));
    if (!r.ok) return { ok: false, error: `${spec.heading}: ${r.problem}` };
    values[spec.key] = r.value;
    const before = state ? (state.parameters as Record<string, unknown>)[spec.key] : undefined;
    if (state && canonicalJson(r.value ?? null) !== canonicalJson(before ?? null)) changes[spec.key] = { before: before ?? null, after: r.value, label: spec.heading };
  }
  return { ok: true, values, pay, changes, payChange };
}
