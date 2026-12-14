/**
 * ONE ROLE SYSTEM, TAGGED CROWDPOOLING (crowdpool program R3, tasks ROLES-2 to
 * ROLES-5). Rye, 12 Dec 2026: "there is only 1 role system and one crowdpooling
 * system and the crowdpooling points to the roles and using the same
 * application process but just tagged as crowdpooling".
 *
 * So nothing here is a second role system. A role a co-founder offers becomes:
 *
 *   createTaggedApplication   a SEAT APPLICATION through the member door itself
 *                             (`roleApplicationDoor`, server/routes/seatApplications.ts),
 *                             every check that door makes, and the tag written in
 *                             the door's own transaction (`alsoWrite`). Adopted by
 *                             a live holder of `org.seat` or by the village's vote,
 *                             exactly as any other (S5). Nothing here adopts.
 *   createTaggedOpenProposal  an OPEN ROLE PROPOSAL, for somebody with no
 *                             account (or below the member rung), written the way
 *                             the agent door writes one (server/routes/agentRoleProposals.ts):
 *                             the same row, confirmed at once because the address
 *                             is already proved, the circle asked by
 *                             `confirmAndAsk`, decided on the decider page. When it
 *                             is adopted, `placeOnRoles` hands the tag on to the
 *                             application it writes.
 *
 * THE COMMITMENT AND ITS YEARS. A crowdpool role is a percent of a person in
 * tens, never hours, held for years (R20: default 7). The seat underneath is
 * still seasonal and has a term. NOTHING EXTENDS A SEAT BY ITSELF (constitution
 * III.4, K2): at each season turn, a confirmed multi-year commitment opens the
 * READY RENEWAL through the same member door, pre-filled from the commitment,
 * naming the application it renews (`supersedesId`). The village still decides
 * it, by a holder's press or by a vote. A renewal the village does not adopt
 * stands as the last word: the commitment is asked about again never, and the
 * crowdpool reads it as paused (S1).
 *
 * NO CASH FOR A CROWDPOOL ROLE (S2, default): its value is the co-founder's
 * contribution and earns Earned Equity through the crowdpool, so the tagged
 * application carries the role's terms on offer WITHOUT the money groups, and
 * records no pay, allowance or bonus.
 *
 * THE FOUNDING SEEDER (Q25, ruled yes): a co-founder who takes a lot is put on
 * the village's existing resident path (`joinPath`, `path_enrollments`), the
 * record "Founding Seeder" already names. No second "future resident" record.
 *
 * THE ROLE LIBRARY: the village's listed roles that it marked for the
 * crowdpool, each with its band (only where the reader may read it,
 * `readsCeiling`) and its minimum commitment.
 *
 * Every statement is in server/repos/crowdpoolRoles.ts; this file holds none.
 */
import crypto from "node:crypto";
import type { Pool } from "mysql2/promise";
import type { AppDeps } from "./appDeps";
import { hasCapability } from "../../shared/capabilities";
import { CROWDPOOL_TAG, type Offer, type OfferState, type RolePart } from "../../shared/crowdpool";
import { emailKeyOf } from "../../shared/comms/address";
import { civilDateKey } from "../../shared/lunar";
import { isProposedCommitment, OPEN_NAME_MAX, type OpenProposalBody } from "../../shared/openProposals";
import { isTermMode, moonTermFor, type OpenProposalTerm } from "../../shared/openProposalTerm";
import { readsCeiling, type PayCeiling, type PayReader } from "../../shared/roleCardSections";
import { isListed } from "../../shared/roleListing";
import { MONEY_GROUPS, emptySettings, parseSeatSettings, type SeatSettings } from "../../shared/seatSettings";
import { civilDateInstant, type SeatCalendar } from "../../shared/seatTerms";
import { roleApplicationDoor, type ApplyDoor } from "../routes/seatApplications";
import * as repo from "../repos/crowdpoolRoles";
import * as openStore from "../repos/openProposals";
import { inApplicationTransaction } from "../repos/seatApplications";
import { dbDocument } from "../repos/store-db";
import { usersRepo } from "../repos/users";
import { joinPath, resolvePerson, type PathDeps } from "./comms/paths";
import { seatTermsWords, viewText } from "./alignmentSubjects";
import { activeClock } from "./gratitude-cycles";
import { confirmAndAsk, tellTheCircle } from "./openProposalDecide";
import { sectionsForMany } from "./roleCardSections";

export { CROWDPOOL_TAG };
export type { CrowdpoolTagTerms } from "../repos/crowdpoolRoles";

/** The offer states in which a co-founder's role becomes an application: they have confirmed (R4, Q20). */
export const TAGGING_STATES: readonly OfferState[] = ["confirmed", "delivering"];

/** What every creator answers: the row it made or found, or the door's own refusal, status and body as the door sent them. */
export type TaggedAnswer =
  | { ok: true; kind: "application" | "open-proposal"; id: string; status: string; /** Found, not made: a second confirm is a no-op. */ existing: boolean }
  | { ok: false; status: number; body: Record<string, unknown> };

const refused = (status: number, error: string, message: string, extra: Record<string, unknown> = {}): TaggedAnswer => ({ ok: false, status, body: { error, message, ...extra } });

/** The civil day as YYYY-MM-DD, or null. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The checks every creator makes before anything is written: a role part of a
 * confirmed offer, a commitment in tens, some years, and a day it runs from.
 * The rules of the offer itself (the card's minimum, the most years) are the
 * contract's `checkOffer`, which the crowdpool ran before the offer got here.
 */
export function tagTermsFor(offer: Pick<Offer, "id" | "campaignId" | "state">, part: RolePart, from: string): { ok: true; terms: repo.CrowdpoolTagTerms } | { ok: false; answer: TaggedAnswer } {
  if (!part || part.kind !== "role") return { ok: false, answer: refused(400, "not_a_role", "Only a role part becomes a role application.") };
  if (!TAGGING_STATES.includes(offer.state)) {
    return { ok: false, answer: refused(409, "offer_not_confirmed", "A role becomes an application once its co-founder has confirmed the offer.") };
  }
  if (!isProposedCommitment(part.commitmentPct)) {
    return { ok: false, answer: refused(400, "commitment", "A commitment is 10 to 100 percent, in steps of 10.") };
  }
  if (!(typeof part.years === "number" && Number.isFinite(part.years) && part.years > 0)) {
    return { ok: false, answer: refused(400, "years", "A role in the crowdpool runs for at least part of a year.") };
  }
  if (!DAY.test(from)) return { ok: false, answer: refused(400, "from", "The day the commitment runs from is a date like 2027-03-21.") };
  const terms = repo.tagTermsOf({
    v: 1,
    campaignId: offer.campaignId,
    offerId: offer.id,
    partId: part.id,
    roleId: part.roleId,
    commitmentPct: part.commitmentPct,
    years: part.years,
    from,
    startSeasonId: part.startSeasonId ?? null,
  });
  if (!terms) return { ok: false, answer: refused(400, "ids", "The offer, the part or the role has an id this village cannot keep.") };
  return { ok: true, terms };
}

/**
 * THE SEAT TERMS A TAGGED APPLICATION CARRIES: the role's own terms on offer,
 * as published (0256), less the money groups (S2), with the co-founder's
 * commitment under Clocks, where an adopted open proposal keeps it too
 * (`settingsOfAgreed`, server/lib/openProposalDecide.ts). Terms that no longer
 * read are left out whole, never half kept.
 */
export function crowdpoolSeatSettings(termsOffer: unknown, commitmentPct: number): SeatSettings {
  const parsed = parseSeatSettings(termsOffer ?? null);
  const base: SeatSettings = parsed.ok && parsed.settings ? { ...parsed.settings } : emptySettings();
  for (const g of MONEY_GROUPS) delete (base as unknown as Record<string, unknown>)[g];
  return { ...base, clocks: { ...(base.clocks ?? {}), commitmentPct } };
}

/**
 * THE ACCOUNT A ROLE PART'S HOLDER IS. `part.holderRef` names a holder on the offer (`OfferHolder.ref`: "self" for the
 * person who made it, "h1" and on for the others), never an account. The holder's `accountRef` answers; a `self`
 * with none is the maker's own account. Null when the ref names nobody on the offer, or nobody with an account.
 */
export function holderAccountOf(offer: Pick<Offer, "holders">, part: Pick<RolePart, "holderRef">, makerAccountId: string | null): string | null {
  const holder = (offer.holders ?? []).find((h) => h.ref === part.holderRef);
  if (!holder) return null;
  const account = typeof holder.accountRef === "string" && holder.accountRef ? holder.accountRef : null;
  if (account) return account;
  return holder.ref === "self" && makerAccountId ? makerAccountId : null;
}

/** The member door's body for one tagged role: the role, its seat terms and the commitment, nobody's words. */
export function taggedApplicationBody(input: { roleId: string; settings: SeatSettings; commitmentPct: number; supersedesId?: string | null; seasonId?: string | null }): Record<string, unknown> {
  return {
    seatIds: [input.roleId],
    seatSettings: input.settings,
    // The terms answer alone. A goals list, even an empty one, asks the door for a first-moon goal: the crowdpool's
    // role carries none, so the key is left out and the door reads the default.
    answers: { terms: { choice: "accept", note: "", commitmentPct: input.commitmentPct } },
    ...(input.supersedesId ? { supersedesId: input.supersedesId } : {}),
    ...(input.seasonId ? { seasonId: input.seasonId } : {}),
  };
}

/**
 * THE WORDS A TAGGED APPLICATION'S CANDIDATE ALIGNS WITH, rendered the way the member door renders them, so a confirm
 * screen can show them and hand them back as `alignedWords`. Null when there is no such role.
 */
export async function taggedApplicationWords(pool: Pool, roleId: string, commitmentPct: number): Promise<{ title: string; body: string } | null> {
  const name = await repo.roleNameOf(pool, roleId);
  if (name === null) return null;
  const words = seatTermsWords([name], crowdpoolSeatSettings(await repo.roleTermsOfferOf(pool, roleId), commitmentPct));
  return { title: words.title, body: words.body };
}

// ── ROLES-2: a seat application, tagged ─────────────────────────────────────

export interface TaggedApplicationDeps extends Pick<AppDeps, "getPool" | "capabilityCtx"> {
  /** The member door. Absent: the one the seat application routes registered (`roleApplicationDoor`). */
  door?: ApplyDoor | null;
}

/**
 * A CO-FOUNDER'S ROLE, AS THEIR OWN SEAT APPLICATION (R3). The candidate is the
 * holder of the role part, signed in as a member, and they are the one who
 * confirmed: the member door takes self-applications only, and so does this.
 *
 * Answers the door's own refusal unchanged (a full role, a pending application
 * for the same role, a prerequisite, a seat that is not live), so the crowdpool
 * says what the role system says. `members_only` means the person is below the
 * member rung: the crowdpool writes them an open role proposal instead
 * (`createTaggedOpenProposal`), which the deciders read beside every other.
 *
 * A SECOND CONFIRM IS A NO-OP: an application this part already made is
 * answered as found, whatever became of it.
 */
export async function createTaggedApplication(
  deps: TaggedApplicationDeps,
  input: {
    /** The offer as the contract holds it: its holders carry each person's account (`accountRef`, K16). */
    offer: Pick<Offer, "id" | "campaignId" | "state" | "holders">;
    /** The account that made the offer: whose `self` is, when the `self` holder carries no account of its own. */
    makerAccountId?: string | null;
    part: RolePart;
    candidate: { id: string } & Record<string, unknown>;
    confirmedOn: string;
    /**
     * The seat terms' words exactly as the person was shown them (`taggedApplicationWords`). Given, the door checks
     * they still match and the person aligns with them in the same transaction. Absent, nobody aligns on their behalf:
     * they align from the application's page, as a person whose open proposal was adopted does.
     */
    alignedWords?: string;
  },
): Promise<TaggedAnswer> {
  const judged = tagTermsFor(input.offer, input.part, input.confirmedOn);
  if (!judged.ok) return judged.answer;
  const candidateId = String(input.candidate?.id ?? "");
  // `holderRef` names a holder ON THE OFFER ("self", "h1"), never an account: the account is resolved through the
  // offer's own holders, and only that account's person may apply (E2E phase 2, HIGH: this once compared ids to refs).
  const holderAccount = holderAccountOf(input.offer, input.part, input.makerAccountId ?? null);
  if (!candidateId || !holderAccount || candidateId !== holderAccount) {
    return refused(403, "not_the_holder", "A role application is the holder's own: the person who holds the role part confirms it.");
  }
  const pool = deps.getPool();
  const found = await repo.taggedApplicationsOfPart(pool, candidateId, input.part.id);
  if (found[0]) return { ok: true, kind: "application", id: found[0].id, status: found[0].status, existing: true };
  if (!hasCapability("terms.read", await deps.capabilityCtx(input.candidate))) {
    return refused(403, "members_only", "Applying for a role through the member door opens at the member rung.");
  }
  const door = deps.door ?? roleApplicationDoor();
  if (!door) return refused(503, "door_closed", "The role application door is not open on this server yet.");
  const body = taggedApplicationBody({
    roleId: input.part.roleId,
    settings: crowdpoolSeatSettings(await repo.roleTermsOfferOf(pool, input.part.roleId), input.part.commitmentPct),
    commitmentPct: input.part.commitmentPct,
    // The season the co-founder chose to start in (contract v1.2): the door checks it is on the calendar and not over,
    // and a season still to come sets the first day to its own, as a member's season plan does.
    seasonId: input.part.startSeasonId ?? null,
  });
  if (input.alignedWords !== undefined) body.alignedWords = input.alignedWords;
  const answer = await door(input.candidate, body, {
    candidateAligns: input.alignedWords !== undefined,
    // In the door's own transaction: the application is never written untagged, and a refused tag rolls it back.
    alsoWrite: async (conn, applicationId) => {
      if (!(await repo.tagApplication(conn, applicationId, judged.terms))) {
        throw Object.assign(new Error("the application could not be tagged"), { code: "DOOR_REFUSED", status: 409, body: { error: "not_tagged", message: "The application could not be tagged, so it was not written." } });
      }
    },
  });
  if (answer.status !== 201 || typeof answer.body.id !== "string") return { ok: false, status: answer.status, body: answer.body };
  return { ok: true, kind: "application", id: answer.body.id, status: String(answer.body.status ?? ""), existing: false };
}

// ── ROLES-2: an open role proposal, tagged ──────────────────────────────────

/** The admin switch's document for open proposals: the same key `server/routes/openProposals.ts` keeps as `OPEN_SETTINGS_KEY`. */
export const OPEN_SETTINGS_DOC = "open-proposals";

/** What a proposal made now is for, the open form's own rule: next season, or this moon inside the season running now. */
export async function openProposalTarget(
  pool: Pool,
  calendar: SeatCalendar,
  now: Date,
  /** The season the co-founder chose to start in, when they chose one. It wins, unless it has ended. */
  chosenSeasonId: string | null = null,
): Promise<{ seasonId: string; term: OpenProposalTerm | null } | null> {
  const doc = dbDocument<Record<string, unknown>>(pool, OPEN_SETTINGS_DOC, { publicLink: true });
  await doc.load();
  const mode = (doc.get() ?? {}).term;
  const tz = calendar.timezone || "UTC";
  if (chosenSeasonId) {
    const chosen = calendar.seasons.find((s) => s.id === chosenSeasonId);
    const today = civilDateKey(now, tz);
    if (!chosen || (chosen.endsOn && chosen.endsOn <= today)) return null;
    // The season running now, in a village whose proposals are for the moon: this moon, as the open form would.
    const running = chosen.startsOn <= today;
    return { seasonId: chosen.id, term: running && isTermMode(mode) && mode === "moon" ? moonTermFor(now, activeClock(), tz) : null };
  }
  if (isTermMode(mode) && mode === "moon") {
    const current = calendar.currentSeasonId ? calendar.seasons.find((s) => s.id === calendar.currentSeasonId) : null;
    return current ? { seasonId: current.id, term: moonTermFor(now, activeClock(), tz) } : null;
  }
  const today = civilDateKey(now, tz);
  const next = [...calendar.seasons].filter((s) => s.id && s.startsOn).sort((a, b) => a.startsOn.localeCompare(b.startsOn)).find((s) => s.startsOn > today);
  return next ? { seasonId: next.id, term: null } : null;
}

export interface TaggedOpenDeps {
  /** The decision's work, as the open form and the agent door hand it to `confirmAndAsk` and `tellTheCircle`. */
  decide: Parameters<typeof confirmAndAsk>[0] & Parameters<typeof tellTheCircle>[0] & { now(): Date };
}

/**
 * A CO-FOUNDER WITH NO ACCOUNT (or below the member rung), AS AN OPEN ROLE
 * PROPOSAL (R3). The same row the open form writes, for one role, with the
 * commitment where a one-role proposal keeps it (`card.commitmentPct`), tagged
 * in the same transaction, then confirmed at once and the circle asked, as the
 * agent door does. No confirmation email: the address is already proved, by the
 * crowdpool's own emailed link or a Portal session that proved this address.
 * An address nobody proved is refused, never written.
 *
 * The same role waiting from the same address is refused as the open form
 * refuses it: one proposal for a role at a time. A second confirm is a no-op.
 */
export async function createTaggedOpenProposal(
  deps: TaggedOpenDeps,
  input: {
    offer: Pick<Offer, "id" | "campaignId" | "state">;
    part: RolePart;
    holder: { name: string; email: string; addressProved: boolean; locale?: OpenProposalBody["locale"] };
    confirmedOn: string;
  },
): Promise<TaggedAnswer> {
  const judged = tagTermsFor(input.offer, input.part, input.confirmedOn);
  if (!judged.ok) return judged.answer;
  const name = String(input.holder?.name ?? "").trim().slice(0, OPEN_NAME_MAX);
  const email = String(input.holder?.email ?? "").trim();
  if (!name || !email.includes("@")) return refused(400, "holder", "A proposal names the person and the address their role's news goes to.");
  if (input.holder.addressProved !== true) {
    return refused(409, "address_unproved", "The address has not been proved yet, so no proposal is written for it.");
  }
  const pool = deps.decide.getPool();
  const emailKey = emailKeyOf(email);
  const found = await repo.taggedOpenProposalsOfPart(pool, emailKey, input.part.id);
  if (found[0]) return { ok: true, kind: "open-proposal", id: found[0].id, status: found[0].status, existing: true };
  const waiting = await openStore.waitingFromAddress(pool, emailKey, [input.part.roleId]);
  if (waiting) return refused(409, "already_waiting", "A proposal for this role from this address is already waiting on a decision.", { proposalId: waiting.id });
  const now = deps.decide.now();
  const target = await openProposalTarget(pool, deps.decide.calendar(), now, input.part.startSeasonId ?? null);
  if (!target) {
    return input.part.startSeasonId
      ? refused(409, "start_season", "The season this role was to start in is not on the village's calendar, or has ended.")
      : refused(409, "no_season", "There is no season on the village's calendar for a proposal to be for.");
  }
  const id = `op-${crypto.randomBytes(10).toString("hex")}`;
  const confirmHash = crypto.createHash("sha256").update(crypto.randomBytes(24)).digest("hex");
  const body: OpenProposalBody = {
    roles: [{ roleId: input.part.roleId, note: "" }],
    why: "",
    aim: "",
    ...(target.term ? { term: target.term } : {}),
    // One role: the commitment lives on the card, where `agreedOf` reads a one-role proposal's.
    card: { roles: [{ roleId: input.part.roleId, moves: [], firstMoon: [] }], serves: [], hours: "", commitmentPct: input.part.commitmentPct, agreed: { loveLetter: false, nda: false } },
    ...(input.holder.locale ? { locale: input.holder.locale } : {}),
  };
  await inApplicationTransaction(pool, async (conn) => {
    await openStore.insertOpenProposal(conn, { id, name, email, emailKey, targetSeasonId: target.seasonId, body, confirmHash, linkId: null, now });
    if (!(await repo.tagOpenProposal(conn, id, judged.terms))) throw new Error("the open proposal could not be tagged");
  });
  // Confirmed at once, and the circle asked in the same transaction, as the agent door and a proved address do.
  const confirmed = await confirmAndAsk(deps.decide, confirmHash, new Date(now.getTime() - 60_000), now);
  if (!confirmed) {
    await openStore.deleteOpenProposal(pool, id);
    return refused(409, "not_confirmed", "The proposal could not be confirmed, so it was not kept.");
  }
  await tellTheCircle(deps.decide, confirmed);
  return { ok: true, kind: "open-proposal", id, status: confirmed.proposal.status, existing: false };
}

// ── ROLES-3: the crowdpool's role library ───────────────────────────────────

export interface CrowdpoolLibraryRole {
  roleId: string;
  name: string;
  circleId: string | null;
  aim: string | null;
  /** The card's band at 100% (`PayCeiling`). Null when the card lists none, or when this reader may not read it. */
  band: PayCeiling | null;
  /** True when the card has a band this reader may not read (`readsCeiling`): the server values the role, the page does not. */
  bandHidden: boolean;
  /** The card's least commitment, in tens (0385), or null when it sets none (R8). */
  commitmentMin: number | null;
  /** A coming-soon role (0399): it keeps a waitlist before it opens. */
  comingSoon: boolean;
}

/**
 * THE ROLES A CO-FOUNDER MAY PICK (R3): every role the village marked for the
 * crowdpool that is also listed (0362), live, the village's own and not a
 * future venture, in the chart's order. The band goes only to a reader the
 * ceiling gate lets read it; everyone else reads that it is hidden. The server,
 * valuing an offer, asks with an editor's reader.
 */
export async function crowdpoolRoleLibrary(pool: Pool, reader: PayReader): Promise<CrowdpoolLibraryRole[]> {
  const marked = (await repo.rolesMarkedForCrowdpool(pool)).filter((r) => r.active && !r.isExample && !r.futureVenture && isListed(r));
  const sections = await sectionsForMany(pool, marked.map((r) => r.id));
  return marked.map((r) => {
    const s = sections.get(r.id) ?? null;
    const card = s?.payCeiling ?? null;
    const reads = readsCeiling(s, reader);
    return {
      roleId: r.id,
      name: r.name,
      circleId: r.circleId,
      aim: r.aim,
      band: reads ? card : null,
      bandHidden: !!card && !reads,
      commitmentMin: r.commitmentMin,
      comingSoon: r.comingSoon,
    };
  });
}

/** A steward's mark: this role is (or is no longer) in the crowdpool's library. False when there is no such role. */
export async function markCrowdpoolRole(pool: Pool, roleId: string, listed: boolean): Promise<boolean> {
  return repo.setCrowdpoolListed(pool, roleId, listed);
}

export interface CrowdpoolRoleMark {
  roleId: string;
  name: string;
  circleId: string | null;
  /** The steward's mark for the crowdpool (`org_roles.crowdpool_listed`): the same word the mark route takes. */
  listed: boolean;
  /** The role card's own listing (0362): an unlisted role stays out of the library even when marked. */
  roleListed: boolean;
  comingSoon: boolean;
  /** What the library serves now: marked and the card listed (every role here is live and the village's own). */
  inLibrary: boolean;
}

/**
 * THE STEWARD'S TOGGLE LIST: every live role of the village's own, with the crowdpool's mark beside it and whether the
 * library serves it now. A future venture and an example are not offered, so they are not listed to mark. The same
 * rules as `crowdpoolRoleLibrary`, so `inLibrary` is exactly what a co-founder sees.
 */
export async function crowdpoolRoleMarks(pool: Pool): Promise<CrowdpoolRoleMark[]> {
  return (await repo.rolesWithCrowdpoolMark(pool))
    .filter((r) => r.active && !r.isExample && !r.futureVenture)
    .map((r) => {
      const roleListed = isListed(r);
      return { roleId: r.id, name: r.name, circleId: r.circleId, listed: r.crowdpoolListed, roleListed, comingSoon: r.comingSoon, inLibrary: r.crowdpoolListed && roleListed };
    });
}

// ── ROLES-4: the season turn opens the ready renewal ────────────────────────

/** How many days before a seat's term ends its crowdpool renewal opens: a moon, so the village has time to decide. */
export const RENEWAL_LEAD_DAYS = 28;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether the crowdpool still holds this commitment live (confirmed or delivering, not withdrawn or paused). The crowdpool answers it. */
export type CommitmentLive = (terms: repo.CrowdpoolTagTerms) => Promise<boolean>;

let commitmentLive: CommitmentLive | null = null;

/**
 * THE CROWDPOOL SAYS WHICH COMMITMENTS ARE LIVE. Its offers and parts are its
 * own tables, so it answers this once at registration. Until it has, no
 * renewal is ever opened: a renewal is a question put to the village, and one
 * put for a commitment the co-founder withdrew would be a false one.
 */
export function answerCommitmentLive(fn: CommitmentLive | null): void {
  commitmentLive = fn;
}

/** The last civil day a commitment covers, YYYY-MM-DD: `from` plus `years`, whole days, in the village's zone. */
export function commitmentEndsOn(terms: Pick<repo.CrowdpoolTagTerms, "from" | "years">, timezone: string, startsOn: string | null = null): string | null {
  // A role that starts in a later season runs its years from that season's first day.
  const first = startsOn && startsOn > terms.from ? startsOn : terms.from;
  const start = civilDateInstant(first, timezone || "UTC");
  if (!start) return null;
  return civilDateKey(new Date(start.getTime() + Math.round(terms.years * 365.25) * DAY_MS), timezone || "UTC");
}

/**
 * WHETHER ONE TAGGED SEAT'S RENEWAL IS DUE NOW, and for which season. Pure.
 *
 *   - the seat's term is still running, and ends within `RENEWAL_LEAD_DAYS`;
 *   - the calendar has the season that follows, starting by the term's end;
 *   - the commitment still has years left on that season's first day.
 *
 * Anything else is a reason, never a renewal.
 */
export function renewalDue(
  a: { termEndsAt: Date | null; terms: repo.CrowdpoolTagTerms | null },
  calendar: SeatCalendar,
  now: Date,
): { due: true; seasonId: string } | { due: false; why: "no-terms" | "term-ended" | "not-yet" | "no-next-season" | "commitment-done" } {
  if (!a.terms) return { due: false, why: "no-terms" };
  if (!a.termEndsAt || a.termEndsAt.getTime() <= now.getTime()) return { due: false, why: "term-ended" };
  if (a.termEndsAt.getTime() - now.getTime() > RENEWAL_LEAD_DAYS * DAY_MS) return { due: false, why: "not-yet" };
  const tz = calendar.timezone || "UTC";
  const endsOn = civilDateKey(a.termEndsAt, tz);
  const today = civilDateKey(now, tz);
  const next = [...calendar.seasons]
    .filter((s) => s.id && s.startsOn && s.startsOn > today && s.startsOn <= endsOn)
    .sort((x, y) => x.startsOn.localeCompare(y.startsOn))
    .pop();
  if (!next) return { due: false, why: "no-next-season" };
  const startSeason = a.terms.startSeasonId ? calendar.seasons.find((s) => s.id === a.terms!.startSeasonId) : null;
  const lastDay = commitmentEndsOn(a.terms, tz, startSeason?.startsOn ?? null);
  if (!lastDay || lastDay <= next.startsOn) return { due: false, why: "commitment-done" };
  return { due: true, seasonId: next.id };
}

export interface RenewalDeps {
  getPool(): Pool;
  calendar(): SeatCalendar;
  now?(): Date;
  /** The member door. Absent: the one the seat application routes registered. */
  door?: ApplyDoor | null;
  /** The candidate's member record, as the door reads a user. Absent: the users table. */
  memberById?: (id: string) => Promise<({ id: string } & Record<string, unknown>) | null>;
  /** Absent: the crowdpool's own answer (`answerCommitmentLive`). */
  live?: CommitmentLive | null;
}

/**
 * THE READY RENEWAL, OPENED AT THE SEASON TURN (ROLES-4, K2, S1). For every
 * tagged application the village adopted, whose seat is held now and that no
 * later application supersedes: when `renewalDue` says so and the crowdpool
 * holds the commitment live, the candidate's renewal goes through the member
 * door, pre-filled: the same role, the same terms, the commitment, for the
 * season that follows, naming the application it renews, tagged with the same
 * commitment. The door decides whether a holder adopts it or the village votes.
 * Nothing here seats, extends or adopts anything.
 *
 * Idempotent: a renewal written is the successor, and an application with a
 * successor is never read again. Run by `runSeasonTurn` after its own steps.
 */
export async function openCrowdpoolRenewals(deps: RenewalDeps): Promise<{ opened: string[]; refused: Array<{ applicationId: string; status: number; error: string }> }> {
  const out = { opened: [] as string[], refused: [] as Array<{ applicationId: string; status: number; error: string }> };
  const live = deps.live === undefined ? commitmentLive : deps.live;
  if (!live) return out;
  const pool = deps.getPool();
  const now = deps.now?.() ?? new Date();
  const calendar = deps.calendar();
  const door = deps.door ?? roleApplicationDoor();
  if (!door) return out;
  const memberById = deps.memberById ?? ((id: string) => usersRepo(pool).byId(id) as Promise<any>);
  for (const a of await repo.adoptedTaggedWithoutSuccessor(pool)) {
    const due = renewalDue(a, calendar, now);
    if (!due.due || !a.terms) continue;
    if (!(await repo.liveSeatingOfApplication(pool, a.id))) continue;
    // The door renews only terms in force. Terms the candidate never aligned with are not, and asking would be refused
    // every hour: they are skipped until the candidate aligns from the application's page.
    const view = a.textId ? await viewText(pool, a.textId, civilDateKey(new Date(), calendar.timezone || "UTC"), calendar.timezone || "UTC") : null;
    if (view?.derived.state !== "in-force") continue;
    if (!(await live(a.terms))) continue;
    const member = await memberById(a.candidateUserId);
    if (!member) continue;
    const settings = parseSeatSettings(await repo.applicationSettingsOf(pool, a.id));
    const body = taggedApplicationBody({
      roleId: a.seatIds[0] ?? a.terms.roleId,
      settings: parsedOrEmpty(settings),
      commitmentPct: a.terms.commitmentPct,
      supersedesId: a.id,
      seasonId: due.seasonId,
    });
    // The same seats as the terms it renews: the door refuses an amendment naming other roles.
    body.seatIds = a.seatIds;
    const terms = a.terms;
    // Nobody clicked at the season turn, so nobody aligns on the candidate's behalf: they align from the application's page.
    const answer = await door(member, body, {
      candidateAligns: false,
      alsoWrite: async (conn, applicationId) => {
        if (!(await repo.tagApplication(conn, applicationId, terms))) {
          throw Object.assign(new Error("the renewal could not be tagged"), { code: "DOOR_REFUSED", status: 409, body: { error: "not_tagged" } });
        }
      },
    });
    if (answer.status === 201 && typeof answer.body.id === "string") out.opened.push(answer.body.id);
    else out.refused.push({ applicationId: a.id, status: answer.status, error: String(answer.body.error ?? answer.body.code ?? "refused") });
  }
  return out;
}

function parsedOrEmpty(p: ReturnType<typeof parseSeatSettings>): SeatSettings {
  return p.ok && p.settings ? p.settings : emptySettings();
}

/**
 * WHERE A CROWDPOOL ROLE STANDS IN THE ROLE SYSTEM, for the crowdpool to read
 * (S1): every application this part made, oldest first, the last one deciding.
 * A last one `not-adopted` is a renewal the village refused: the crowdpool
 * pauses the commitment and keeps what was delivered.
 */
export async function crowdpoolSeatOf(pool: Pool, candidateUserId: string, partId: string): Promise<{ applications: Array<{ id: string; status: string; termEndsAt: string | null }>; refusedRenewal: boolean }> {
  const rows = chainOrder(await repo.taggedApplicationsOfPart(pool, candidateUserId, partId));
  const last = rows[rows.length - 1];
  return {
    applications: rows.map((r) => ({ id: r.id, status: r.status, termEndsAt: r.termEndsAt ? r.termEndsAt.toISOString() : null })),
    refusedRenewal: !!last && !!last.supersedesId && last.status === "not-adopted",
  };
}

/**
 * The applications of one part in the order the chain runs: the first, then the one that supersedes it, and so on.
 * Never by the clock alone: an application and its renewal can be written in the same second. Anything off the chain
 * follows, oldest first.
 */
export function chainOrder<T extends { id: string; supersedesId: string | null }>(rows: readonly T[]): T[] {
  const ids = new Set(rows.map((r) => r.id));
  const out: T[] = [];
  const seen = new Set<string>();
  let at = rows.find((r) => !r.supersedesId || !ids.has(r.supersedesId)) ?? null;
  while (at && !seen.has(at.id)) {
    out.push(at);
    seen.add(at.id);
    const from: string = at.id;
    at = rows.find((r) => r.supersedesId === from && !seen.has(r.id)) ?? null;
  }
  for (const r of rows) if (!seen.has(r.id)) out.push(r);
  return out;
}

export interface CrowdpoolRoleSeat {
  partId: string;
  roleId: string;
  candidateUserId: string;
  /** Every application this part made, in the order the chain runs: the first, then each renewal. */
  applications: Array<{ id: string; status: string; termEndsAt: string | null }>;
  /** The village refused the last renewal: the steward pauses the commitment (S1); nothing pauses it on a timer. */
  refusedRenewal: boolean;
}

/**
 * WHERE ONE OFFER'S ROLES STAND IN THE ROLE SYSTEM, for the steward's offer card (S1): each role part with its
 * applications in chain order and whether its last renewal was refused. A read only. Nothing here pauses a
 * commitment: nothing in the crowdpool moves on a timer but a lapse (C5), so a refused renewal is shown to the
 * steward, who decides.
 */
export async function crowdpoolSeatsOfOffer(pool: Pool, offerId: string): Promise<CrowdpoolRoleSeat[]> {
  const byPart = new Map<string, repo.TaggedApplicationRow[]>();
  for (const a of await repo.taggedApplicationsOfOffer(pool, offerId)) {
    const part = a.terms?.partId;
    if (!part) continue;
    byPart.set(part, [...(byPart.get(part) ?? []), a]);
  }
  return Array.from(byPart.entries()).map(([partId, rows]) => {
    const chain = chainOrder(rows);
    const last = chain[chain.length - 1];
    return {
      partId,
      roleId: chain[0].terms?.roleId ?? chain[0].seatIds[0] ?? "",
      candidateUserId: chain[0].candidateUserId,
      applications: chain.map((r) => ({ id: r.id, status: r.status, termEndsAt: r.termEndsAt ? r.termEndsAt.toISOString() : null })),
      refusedRenewal: !!last && !!last.supersedesId && last.status === "not-adopted",
    };
  });
}

// ── ROLES-5: the Founding Seeder on the resident path ───────────────────────

/** The resident path's id (shared/comms: `PATHWAY_OF_PATH`), and the source a crowdpool lot writes on it. */
export const RESIDENT_PATH = "resident";
export const SEEDER_SOURCE = "crowdpool-lot";

/**
 * A CO-FOUNDER WHO TAKES A LOT IS A FOUNDING SEEDER (Q25, R27: "Yes!"). The word
 * already names somebody who means to live in the village and starts on the
 * resident path now (`CardTips.tsx`, `/resident`), so the record is the path
 * row itself: `joinPath` onto `resident`, source `crowdpool-lot`. No second
 * "future resident" record, and no journey email started here: the row is the
 * fact, and the crowdpool sends its own mail. Joining again is `already`.
 *
 * Only a confirmed offer that takes a lot. A seat or no place is not a home.
 */
export async function foundingSeederOnResidentPath(
  deps: PathDeps,
  input: { offer: Pick<Offer, "place" | "state">; holder: { userId?: string | null; email?: string | null; name?: string | null } },
): Promise<{ ok: true; outcome: "created" | "reactivated" | "already"; personKey: string } | { ok: false; why: "not-a-lot" | "not-confirmed" | "nobody" }> {
  if (input.offer.place.kind !== "lot") return { ok: false, why: "not-a-lot" };
  if (!TAGGING_STATES.includes(input.offer.state) && input.offer.state !== "complete") return { ok: false, why: "not-confirmed" };
  const person = await resolvePerson(deps, { userId: input.holder.userId ?? null, email: input.holder.email ?? null, name: input.holder.name ?? null, source: SEEDER_SOURCE });
  const joined = await joinPath(deps, person, RESIDENT_PATH, SEEDER_SOURCE, { walk: false });
  if (!joined || !person.personKey) return { ok: false, why: "nobody" };
  return { ok: true, outcome: joined.outcome, personKey: person.personKey };
}

/** An offer as the seeder reads it: its place, its state and who is on it. The composition maps the crowdpool's own record to this. */
export interface SeederOffer {
  place: Offer["place"];
  state: OfferState;
  holders: Array<{ userId?: string | null; email?: string | null; name?: string | null }>;
}

/**
 * THE FOUNDING SEEDER, ON THE CROWDPOOL'S OWN EVENT (Q25). The crowdpool announces `offer-confirmed` once an offer is
 * confirmed; this listener reads the offer and, when it takes a lot, puts each person on it on the resident path.
 * Wired at composition: `onCrowdpoolEvent(crowdpoolSeederListener({ ..., offerOf }))`, where `offerOf` maps the
 * crowdpool's record. A listener never fails the confirm it follows: a refusal or a throw is logged and left.
 * Joining again is `already`, so a repeated event changes nothing.
 */
export function crowdpoolSeederListener(
  deps: PathDeps & {
    offerOf(offerId: string): Promise<SeederOffer | null>;
    /** Absent: `foundingSeederOnResidentPath`. A test hands its own. */
    seat?: typeof foundingSeederOnResidentPath;
  },
): (event: { kind: string; offerId?: string }) => Promise<void> {
  const seat = deps.seat ?? foundingSeederOnResidentPath;
  return async (event) => {
    if (event.kind !== "offer-confirmed" || !event.offerId) return;
    try {
      const offer = await deps.offerOf(event.offerId);
      if (!offer || offer.place.kind !== "lot") return;
      for (const holder of offer.holders) {
        if (!holder.userId && !holder.email) continue;
        await seat(deps, { offer, holder });
      }
    } catch (e) {
      console.error(`[crowdpool roles] the Founding Seeder for ${event.offerId} was not recorded: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
}
