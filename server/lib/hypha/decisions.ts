/**
 * DECISIONS AND HYPHA: the engine (0481). The rules both sides share are in
 * shared/hyphaDecisions.ts, and what Base is asked is in decisionChain.ts.
 *
 * A decision reaches Hypha by people's hands, and its answer comes home by
 * itself:
 *
 *   RECORD   a vote here carries, or a change is taken to Hypha for the vote.
 *            The words to put there are written once and never change.
 *   PUBLISH  a person pastes them on Hypha and names the proposal. Base must say
 *            it is an agreement of this space, opened after the record, that does
 *            nothing else, and that records no other decision.
 *   READ     the words are on Hypha and never on the chain, so a second person
 *            reads them there and says they match.
 *   ANSWER   the job reads what became of the proposal. Passed: a change that
 *            waited gets a whole window again and then lands, and one that was
 *            voted there goes through the village's own verify and apply path.
 *            Turned down by the votes there: it never takes effect. Taken back,
 *            or closed with too few votes: that is no answer, and the record may
 *            be published again.
 *
 * THE VILLAGE KEEPS THE LAST WORD. Only a village that decides on Hypha takes a
 * change there for the vote, and `votedHere` names the ones it never does. One
 * that waits is stopped here by a steward's veto, inside the limits of any veto, and
 * it lapses when a later decision changed the same thing or the village decides in
 * one place again.
 *
 * NO NAMES. What goes to Hypha is public for good, so every record is written
 * without the name of anybody here. ONE SET OF WORDS: every page that hands a change
 * over hands the record's own (`handoff`), and the text its code is made from is
 * served beside the decision, so anybody who may read the decision can check it.
 *
 * NOTHING HERE APPLIES A CHANGE. A change that passed here is applied by the
 * landing job (server/lib/applyDue.ts), which asks `waiting` first. A change
 * voted on Hypha goes through `landHyphaOutcome` (./outcomeLanding.ts), the same
 * path the governance callback takes.
 *
 * A CHAIN THAT DOES NOT ANSWER CHANGES NOTHING, and what one run did not finish
 * the next one does: every step may be taken twice.
 */
import { createHash, randomUUID } from "crypto";
import type { Pool, PoolConnection } from "mysql2/promise";
import {
  RECORDED_SUBJECTS,
  agreementsUrl,
  assistantText,
  confirmChoiceFrom,
  decisionsHomeFrom,
  newAgreementUrl,
  readProposalInput,
  recordText,
  recordTitle,
  spaceAddress,
  waitsForHypha,
  waitsNow,
  type AdminDecisions,
  type ChainSeen,
  type ConfirmChoice,
  type DecisionRecordLine,
  type DecisionsHome,
  type FoundProposal,
  type HyphaRecordView,
  type RecordKind,
  type RecordState,
} from "../../../shared/hyphaDecisions";
import { criticalityOfItems, thresholdsForSubject } from "../../../shared/ballotSubjects";
import type { Criticality } from "../../../shared/governanceEngine";
import { sealWords } from "../../../shared/hyphaSeal";
import { parseMintRuleKey } from "../../../shared/mintRuleKeys";
import { changeSetOf, isOverride, landingRow, type HyphaWait } from "../applyDue";
import { ballotById, type BallotRow } from "../ballots";
import { readGameStart } from "../gameStart";
import { mintRulesByIds } from "../economy";
import { asChangeItem, changeLabel, displayChangeValue, pricingOf, proposalById, type ChangeInput, type ProposalRow } from "../mechanics";
import { publicChangeSet } from "../mechanicsHistory";
import { compileRoster, readRoster, scrubPeople } from "../peopleLock";
import { refusalWords, type RefusalWords } from "../refuse";
import { stringVar } from "../variables";
import * as repo from "../../repos/hyphaDecisions";
import { gpsChangeProposalFor } from "../../repos/gpsChangeProposals";
import { setPublished } from "../../repos/hyphaBooks";
import { BASE_AGREEMENTS_ADDRESS, bindingFault, seenOn, timeIsUp, type BindingFault, type DecisionChain, type DecisionProposal } from "./decisionChain";
import type { HyphaOutcome, Landed } from "./outcomeLanding";

type Refusal = { ok: false; status: number } & RefusalWords;
export type Outcome<T> = ({ ok: true } & T) | Refusal;
const no = (status: number, words: RefusalWords): Refusal => ({ ok: false, status, ...words });

// ── The dials ───────────────────────────────────────────────────────────────

export const decisionsHome = (): DecisionsHome => decisionsHomeFrom(stringVar("hypha.decisions_home"), stringVar("governance.default_method"));
export const confirmChoice = (): ConfirmChoice => confirmChoiceFrom(stringVar("hypha.decisions_confirm"));

/** This village's space, as Base numbers it. Null until somebody gives it. */
function spaceId(): string | null {
  const v = stringVar("hypha.space_id").trim();
  return /^[1-9][0-9]{0,29}$/.test(v) ? v : null;
}
const agreementsContract = (): string => stringVar("hypha.agreements_address").trim() || BASE_AGREEMENTS_ADDRESS;

// ── Writing a record ────────────────────────────────────────────────────────

const LETTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
/** A short name for a record, the same one every time it is asked for. */
function codeFor(kind: RecordKind, ref: string): string {
  const bytes = createHash("sha256").update(`${kind}:${ref}`).digest();
  return `V${Array.from({ length: 7 }, (_, i) => LETTERS[bytes[i] % LETTERS.length]).join("")}`;
}

export interface NewRecord {
  kind: RecordKind;
  /** What it records, unique within its kind. */
  ref: string;
  title: string;
  /** The first sentence on Hypha. */
  opening: string;
  url: string | null;
  changes?: readonly string[];
  why?: string;
  /** The whole text, whose digest goes on Hypha. */
  document: string;
  waits?: boolean;
  state?: "waiting" | "prepared";
}

/** The line a decision's document says who asked on. It goes whole, whatever name it carries. */
const WHO_ASKED = /^(?:Asked|Proposed) by .*(?:\r?\n|$)/gm;

/** Words of ours with everybody in the village taken out of them, for a page anybody may read and nobody can unwrite. */
async function nameless(pool: Pool): Promise<(text: string) => string> {
  const roster = compileRoster(await readRoster(pool));
  return (text) => scrubPeople(text.replace(WHO_ASKED, ""), roster);
}

/** What a page hands over for Hypha. `text` is what to paste there, and `document` is the text its code is made from. */
export interface Handoff {
  /** Null where no record was written, so the caller names it its own way. `nameless` is the title it may use then. */
  title: string | null;
  nameless: string;
  text: string;
  document: string;
}

/**
 * Write the one record for a decision, or find the one it has. Any part of the
 * module may record something of its own with kind `note`. No member is named in
 * any of it, the full text kept here included.
 */
export async function prepareRecord(pool: Pool, asked: NewRecord): Promise<repo.DecisionRow> {
  const clean = await nameless(pool);
  const r = { ...asked, title: clean(asked.title), why: clean(asked.why ?? ""), document: clean(asked.document) };
  const code = codeFor(r.kind, r.ref);
  const digest = createHash("sha256").update(r.document).digest("hex");
  await repo.insertRecord(pool, {
    id: `hdr-${randomUUID()}`,
    kind: r.kind,
    ref: r.ref,
    code,
    title: recordTitle(r.title, code),
    body: recordText({ opening: r.opening, title: r.title, url: r.url, changes: r.changes ?? [], why: r.why, code, digest }),
    document: r.document,
    digest,
    waits: !!r.waits,
    state: r.state ?? "prepared",
  });
  const row = await repo.recordFor(pool, r.kind, r.ref);
  // A caller that holds a change back because of this row must never go on without it.
  if (!row) throw new Error(`no Hypha record could be written for ${r.kind} ${r.ref}`);
  return row;
}

/** The kinds of change whose label and values name no person. Anything else is named only on the decision's own page. */
const SAYS_ITSELF: ReadonlySet<string> = new Set(["dial", "mint_rule", "module_lifecycle", "brand_field"]);

async function changeLines(pool: Pool, set: readonly ChangeInput[]): Promise<string[]> {
  const shown = publicChangeSet(set as Array<{ key: string; from?: unknown; to?: unknown }>);
  const ruleIds = shown.map((c) => parseMintRuleKey(String(c.key))?.ruleId ?? "").filter(Boolean);
  const rules = ruleIds.length ? await mintRulesByIds(pool, ruleIds) : new Map();
  const clean = await nameless(pool);
  const lines: string[] = [];
  let others = 0;
  shown.forEach((c, i) => {
    const item = asChangeItem(set[i]);
    if (!SAYS_ITSELF.has(item.kind)) {
      others += 1;
      return;
    }
    const key = String(c.key);
    const said = (v: unknown) => clean(displayChangeValue(key, String(v ?? "")));
    lines.push(`${changeLabel(key, rules as never)}: ${said(c.from)} to ${said(c.to)}`);
  });
  if (others) lines.push(others === 1 ? "One more change, written out in the full decision" : `${others} more changes, written out in the full decision`);
  return lines;
}

/** How big a decision is, read off what it changes. */
function tierOf(subjectType: string, set: readonly ChangeInput[]): Criticality {
  if (!set.length) return thresholdsForSubject(subjectType)?.criticality ?? "routine";
  return criticalityOfItems(set.map((c) => pricingOf(asChangeItem(c)).criticality));
}

/** What a record of a sealed moon is named by, before the seal's own id. */
const SEAL_REF = "seal:";

const WAITS_WHY: Partial<Record<RecordState, string>> = {
  prepared: "It waits until the stewards put it on Hypha and it passes there.",
  bound: "It is on Hypha, and a second steward has still to read it there.",
  matched: "It waits for the vote on Hypha.",
};

// ── The engine ──────────────────────────────────────────────────────────────

export interface DecisionsDeps {
  getPool(): Pool;
  chain: DecisionChain;
  /** The Hypha module is on for members. */
  moduleOn(): boolean;
  villageName(): string;
  /** The module's own switch stands at off, by a person's hand or the village's vote. */
  switchedOff(): boolean;
  /** Members can vote here: the Governance module is on for them. */
  votesHere(): boolean;
  /** This village's own address, with no slash at the end, or null when it has none set. */
  origin(): string | null;
  /** The full text of a change taken to Hypha, as its own page shows it. */
  proposalDocument(proposalId: string): Promise<string>;
  /** Everybody who could press these buttons today. */
  stewards(): Promise<string[]>;
  nameOf(userId: string): Promise<string>;
  /** The village's own verify and apply path for a vote held on Hypha. */
  land(outcome: HyphaOutcome): Promise<Landed>;
  /** Let a waiting change go, or stop it for good (server/lib/applyDue.ts). */
  release(ballotId: string): Promise<void>;
  stop(ballotId: string): Promise<boolean>;
  tell: {
    ready(r: repo.DecisionRow): Promise<void>;
    read(r: repo.DecisionRow, except: string): Promise<void>;
    ended(r: repo.DecisionRow, openedBy: string | null, title: string): Promise<void>;
    /** Hypha closed it with no answer, so it can be put there again. */
    again(r: repo.DecisionRow): Promise<void>;
    /** It stopped waiting for Hypha and is its proposer's again. `why` is a sentence. */
    returned(to: { userId: string; title: string; path: string; ref: string }, why: string): Promise<void>;
  };
}

export interface SettleReport {
  passed: number;
  ended: number;
  dropped: number;
  /** Records Hypha closed with no answer, ready to be put there again. */
  freed: number;
  /** Records whose proposal Base did not answer for. */
  silent: number;
}

const FAULT: Record<BindingFault, RefusalWords> = {
  other_space: refusalWords("hypha.proposalOtherSpace", "That proposal belongs to another space on Hypha"),
  too_early: refusalWords("hypha.proposalTooEarly", "That proposal was opened before this record was made, so it cannot be carrying it"),
  does_more: refusalWords("hypha.proposalDoesMore", "That proposal does something besides agreeing to words. Only a plain agreement can carry a record"),
  not_agreement: refusalWords("hypha.proposalNotAgreement", "That proposal is not a plain agreement. On Hypha, choose Collective Agreement"),
  wrong_number: refusalWords("hypha.proposalWrongNumber", "Hypha gave that proposal another number than the one written inside it, which happens when two are published at once. Publish it again"),
};
/** It closed there, with an answer or without one, so no record can be tied to it any more. */
const closedThere = (seen: ChainSeen): boolean => seen === "ended" || seen === "gone";
const silent = () => no(503, refusalWords("hypha.chainSilent", "Base did not answer, so nothing was changed. Try again in a few minutes"));
const noSpace = () => no(409, refusalWords("hypha.spaceMissing", "Give this village's space number on Hypha first"));
const noRecord = () => no(404, refusalWords("hypha.noSuchRecord", "There is no such record"));
const moved = () => no(409, refusalWords("hypha.recordMoved", "That record changed a moment ago. Look at it again"));
const taken = () => no(409, refusalWords("hypha.proposalTaken", "That proposal already records another decision"));

export function createHyphaDecisions(deps: DecisionsDeps) {
  const pool = () => deps.getPool();
  const pageOf = (path: string | null) => (path && deps.origin() ? `${deps.origin()}${path}` : null);

  // ── The landing job's two questions ─────────────────────────────────────

  const wait: HyphaWait = {
    async carried(b) {
      if (!RECORDED_SUBJECTS.includes(b.subjectType)) return null;
      // What the voters were told when the vote opened stands, and only the village's own choice to decide in one place ends it.
      const kept = decidesInOnePlace() ? null : await repo.keptWhetherItWaits(pool(), b.id);
      if (!kept && (!deps.moduleOn() || decisionsHome() !== "both")) return null;
      const set = (await changeSetOf(pool(), b)) as ChangeInput[];
      const waits = kept ?? wouldWait(b.subjectType, set);
      const row = await prepareRecord(pool(), {
        kind: "ballot",
        ref: b.id,
        title: b.title,
        opening:
          `${deps.villageName()} decided this by its own vote on ${new Date().toISOString().slice(0, 10)}. ` +
          (waits ? "It takes effect in the village once this agreement passes." : "It is in effect in the village."),
        url: pageOf(`/governance/decisions/${b.id}`),
        changes: set.length ? await changeLines(pool(), set) : await purposeLine(b.id),
        why: set.length ? ((await proposalById(pool(), b.subjectRef))?.rationale ?? "") : "",
        document: b.docMarkdown,
        waits,
        state: waits ? "prepared" : "waiting",
      });
      if (!waits) return null;
      await deps.tell.ready(row);
      return WAITS_WHY.prepared!;
    },
    async waiting(ballotId, at = new Date()) {
      const r = await repo.recordFor(pool(), "ballot", ballotId);
      if (!r?.waits || r.state === "confirmed") return null;
      // By the end Base gave when it was named, so a Base that stops answering cannot keep it here for good.
      const votable = (r.state === "bound" || r.state === "matched") && r.seen !== "over" && r.endsAt !== null && !timeIsUp(r.endsAt, at.getTime());
      return { why: WAITS_WHY[r.state] ?? "Hypha did not pass it.", named: votable };
    },
    async letGo(b) {
      const r = await repo.recordFor(pool(), "ballot", b.id);
      if (!r?.waits) return null;
      const why = (await changedSince(b))
        ? "A later decision of the village changed the same thing, so this one no longer takes effect."
        : waitsNow(r) && decidesInOnePlace()
          ? "The village decides in one place again, so nothing waits for Hypha any more. It can go to a vote here."
          : null;
      if (!why || !(await deps.stop(b.id))) return null;
      await deps.tell.returned({ userId: b.openedBy, title: b.title, path: `/governance/decisions/${b.id}`, ref: b.id }, why);
      return why;
    },
  };

  const wouldWait = (subjectType: string, set: readonly ChangeInput[]): boolean =>
    waitsForHypha(confirmChoice(), tierOf(subjectType, set), set.map((c) => String((c as { key?: unknown }).key ?? asChangeItem(c).kind)));

  /**
   * A vote opens. While the village decides in both places, whether its decision waits for Hypha is fixed now, in the
   * same transaction. Once the Game has started that choice is the village's vote, so a module that stands at preview
   * by somebody's hand does not undo it.
   */
  async function opened(conn: PoolConnection, b: { id: string; subjectType: string; subjectRef: string }): Promise<void> {
    if (!RECORDED_SUBJECTS.includes(b.subjectType) || deps.switchedOff() || decisionsHome() !== "both") return;
    if (!deps.moduleOn() && !(await readGameStart(conn)).started) return;
    await repo.keepWhetherItWaits(conn, b.id, wouldWait(b.subjectType, (await changeSetOf(conn, b)) as ChangeInput[]));
  }

  /** The module was switched off, or the village chose to keep its decisions here only. */
  const decidesInOnePlace = (): boolean => deps.switchedOff() || decisionsHome() === "village";

  /** Did a later decision of the village change something this one changes too? */
  async function changedSince(b: BallotRow): Promise<boolean> {
    const keyOf = (c: unknown) => String((c as { key?: unknown }).key ?? "");
    const mine = new Set((await changeSetOf(pool(), b)).map(keyOf));
    if (!mine.size) return repo.sameVoteSince(pool(), b.id);
    return (await repo.changesDecidedAfter(pool(), b.id)).some((c) => mine.has(keyOf(c)));
  }

  /** What the village voted to be for. The sentence alone: the document it was read in says who asked. */
  async function purposeLine(ballotId: string): Promise<string[]> {
    const asked = await gpsChangeProposalFor(pool(), ballotId);
    return asked ? [`What this village is for: ${(await nameless(pool()))(asked.statement)}`] : [];
  }

  /** A vote on the Game's rules is held here: the village decides in both places, or here alone with its votes switched on. */
  const rulesVotedHere = (): boolean => decisionsHome() === "both" || (decisionsHome() === "village" && deps.votesHere());

  /**
   * Why this change is voted here and never on Hypha, or null when Hypha's vote may decide it. The door that takes a
   * change there asks it, the door that opens a vote here asks it, and so does the path an outcome lands on.
   */
  async function votedHere(p: Pick<ProposalRow, "id" | "changeSet" | "ballotId">): Promise<RefusalWords | null> {
    const why = await whyHere(p);
    // The other door is shut too while nobody can vote here, so the answer names what opens it.
    return !why || deps.votesHere()
      ? why
      : refusalWords("hypha.voteIsHereSwitchOn", "This one is always voted here, and voting here is switched off. An admin switches on the Governance module, and then the village can vote on it");
  }

  async function whyHere(p: Pick<ProposalRow, "id" | "changeSet" | "ballotId">): Promise<RefusalWords | null> {
    if (rulesVotedHere()) {
      return refusalWords("hypha.voteIsHere", "This village votes on its rules here, so open the vote here. What carries here may then be recorded on Hypha");
    }
    if (tierOf("mechanics", p.changeSet as ChangeInput[]) === "constitutional") {
      return refusalWords("hypha.voteIsHereConstitutional", "A constitutional change is always voted here, even in a village that decides the rest on Hypha");
    }
    const stopped = p.ballotId ? (await landingRow(pool(), p.ballotId))?.vetoedAt : null;
    return stopped || (await isOverride(pool(), "mechanics", p.id))
      ? refusalWords("hypha.voteIsHereStopped", "A steward stopped this one, so the village votes here on whether it comes back")
      : null;
  }

  /** A change was taken to Hypha for the vote, so its words are written for somebody to put there. */
  async function sent(proposalId: string): Promise<void> {
    if (!deps.moduleOn() || decisionsHome() !== "hypha") return;
    const p = await proposalById(pool(), proposalId);
    if (!p || (await votedHere(p))) return;
    const set = p.changeSet as ChangeInput[];
    // One that came back here and goes there again is a new ask, with new words and a new proposal on Hypha.
    await repo.clearDropped(pool(), "proposal", p.id);
    await prepareRecord(pool(), {
      kind: "proposal",
      ref: p.id,
      title: p.title,
      opening: `${deps.villageName()} brings this change to a vote here. It takes effect in the village if this agreement passes.`,
      url: pageOf("/game/mechanics"),
      changes: await changeLines(pool(), set),
      why: p.rationale,
      document: await deps.proposalDocument(p.id),
      waits: true,
    });
  }

  /**
   * What a page hands over for a change, with nobody named in any of it: the record's own words once it has one.
   * While this village puts its changes on Hypha as records, one that has none yet is refused, because a proposal
   * published before its record could never be tied to it.
   */
  async function handoff(p: ProposalRow): Promise<Outcome<{ handoff: Handoff }>> {
    const clean = await nameless(pool());
    const r = await repo.recordFor(pool(), "proposal", p.id);
    if (r && r.state !== "dropped") {
      return { ok: true, handoff: { title: r.title, nameless: clean(p.title), text: r.body, document: (await repo.documentOf(pool(), r.id))! } };
    }
    if (p.status === "open") {
      const here = await votedHere(p);
      if (here) return no(409, here);
      if (deps.moduleOn() && decisionsHome() === "hypha") {
        return no(409, refusalWords("hypha.takeItFirst", "Press Take it to Hypha first. That writes the words to put there, and a proposal published before them cannot be tied to this change"));
      }
    }
    const text = clean(await deps.proposalDocument(p.id));
    return { ok: true, handoff: { title: null, nameless: clean(p.title), text, document: text } };
  }

  /** The text a proposal's code is made from, or its document with nobody named while it has no record. */
  async function documentFor(p: ProposalRow): Promise<{ markdown: string; digest: string | null }> {
    const r = await repo.recordFor(pool(), "proposal", p.id);
    const kept = r ? await repo.documentOf(pool(), r.id) : null;
    return kept === null ? { markdown: (await nameless(pool()))(await deps.proposalDocument(p.id)), digest: null } : { markdown: kept, digest: r!.digest };
  }

  /**
   * Each sealed moon gets a record of its own while decisions live in both places, so its seal reaches Hypha by the
   * same road (kind `note`: it records, and nothing here waits for it). Asked twice, it finds the one it wrote.
   */
  async function sealed(s: { id: string; moon: string; until: string; seal: string }): Promise<void> {
    if (!deps.moduleOn() || decisionsHome() !== "both") return;
    const line = sealWords(s.moon, s.seal);
    await prepareRecord(pool(), {
      kind: "note",
      ref: `${SEAL_REF}${s.id}`,
      title: `Sealed books: ${s.moon}`,
      opening: `${deps.villageName()} sealed its books up to ${s.until.slice(0, 10)}. ${line}`,
      url: null,
      why: "Anybody with the sealed file can work this code out again and see that no row was changed since. It names every seal before it.",
      document: line,
    });
  }

  /** A record for this change exists and its own check has not finished. The governance callback then leaves it alone. */
  async function checksItself(proposalId: string): Promise<boolean> {
    const r = await repo.recordFor(pool(), "proposal", proposalId);
    return !!r && (r.state === "prepared" || r.state === "bound" || r.state === "matched");
  }

  // ── Naming the proposal on Hypha ────────────────────────────────────────

  const wantFor = (r: repo.DecisionRow, space: string) => ({ spaceId: space, agreements: agreementsContract(), madeAt: r.createdAt.getTime() });

  /** The space's agreements that could be this record. Null when Base did not answer. */
  async function candidates(r: repo.DecisionRow, space: string): Promise<DecisionProposal[] | null> {
    const chainId = await deps.chain.chainId();
    const opened = chainId === null ? null : await deps.chain.openedSince(space, r.createdAt.getTime() - 2 * 60 * 1000);
    if (chainId === null || !opened) return null;
    const used = await repo.boundNumbers(pool(), chainId);
    return opened.filter((p) => bindingFault(p, wantFor(r, space)) === null && !closedThere(seenOn(p)) && (!used.has(p.id) || p.id === r.proposalId));
  }

  async function find(id: string): Promise<Outcome<{ found: FoundProposal[] }>> {
    const r = await repo.recordById(pool(), id);
    if (!r) return noRecord();
    const space = spaceId();
    if (!space) return noSpace();
    const fits = await candidates(r, space);
    if (!fits) return silent();
    return { ok: true, found: fits.map((p) => ({ id: p.id, openedAt: new Date(p.openedAt).toISOString(), seen: seenOn(p) })) };
  }

  /** The number Base knows a change's proposal by, when exactly one agreement fits it. */
  async function numberOf(proposalId: string): Promise<string | null> {
    const r = await repo.recordFor(pool(), "proposal", proposalId);
    const space = spaceId();
    const fits = r && space ? await candidates(r, space) : null;
    return fits?.length === 1 ? fits[0].id : null;
  }

  async function bind(id: string, input: { proposal: unknown; by: string }): Promise<Outcome<{ record: repo.DecisionRow }>> {
    const r = await repo.recordById(pool(), id);
    if (!r) return noRecord();
    const space = spaceId();
    if (!space) return noSpace();
    const said = readProposalInput(String(input.proposal ?? ""));
    // Members are shown this address as the proposal's page, so only the site the village's own space is on may stand there.
    const home = spaceAddress(stringVar("hypha.org_url"))?.root;
    if (said.url && (!home || new URL(said.url).origin !== new URL(home).origin)) said.url = null;
    if (!said.number && !said.url) {
      return no(400, refusalWords("hypha.proposalUnreadable", "Paste the proposal's address on Hypha, or its number"));
    }
    let number = said.number;
    if (!number) {
      const fits = await candidates(r, space);
      if (!fits) return silent();
      if (!fits.length) return no(404, refusalWords("hypha.proposalNotFound", "No agreement in your space fits this record yet. A new one takes about twenty minutes to settle on Base"));
      if (fits.length > 1) return no(409, refusalWords("hypha.proposalSeveral", "More than one agreement fits this record. Look for them, and choose which one it is"));
      number = fits[0].id;
    }
    const chainId = await deps.chain.chainId();
    const p = chainId === null ? null : await deps.chain.proposal(number);
    if (chainId === null || p === null) return silent();
    if (p === "none") return no(404, refusalWords("hypha.proposalNotSettled", "Base has not settled a proposal with number {id}. A new one takes about twenty minutes", { id: number }));
    const fault = bindingFault(p, wantFor(r, space));
    if (fault) return no(409, FAULT[fault]);
    const seen = seenOn(p);
    if (closedThere(seen)) return no(409, refusalWords("hypha.proposalEnded", "That proposal has already ended without passing"));
    try {
      if (!(await repo.bindRecord(pool(), { id, chainId, spaceId: space, proposalId: p.id, url: said.url, seen, endsAt: p.endsAt, by: input.by }))) return moved();
    } catch (e) {
      if ((e as { code?: string }).code === "ER_DUP_ENTRY") return taken();
      throw e;
    }
    const record = (await repo.recordById(pool(), id))!;
    await deps.tell.read(record, input.by);
    return { ok: true, record };
  }

  /**
   * Somebody read the words on Hypha. Two people stand behind each record: the
   * one who named the proposal and the one who read it. A village with one
   * steward has nobody to ask, so that one person may do both and the record
   * says so.
   */
  async function match(id: string, input: { proposalId: unknown; matches: boolean; by: string }): Promise<Outcome<{ matched: boolean }>> {
    const r = await repo.recordById(pool(), id);
    if (!r) return noRecord();
    const proposalId = String(input.proposalId ?? "");
    if (r.state !== "bound" || r.proposalId !== proposalId) return moved();
    if (!input.matches) {
      const note = `A steward read proposal ${proposalId} on Hypha and its words are not these.`;
      return (await repo.unbindRecord(pool(), { id, proposalId, note, from: "bound" })) ? { ok: true, matched: false } : moved();
    }
    const same = r.boundBy === input.by;
    if (same && (await deps.stewards()).some((u) => u !== input.by)) {
      return no(409, refusalWords("hypha.secondReader", "You named this proposal, so somebody else reads it and says whether the words match"));
    }
    return (await repo.matchRecord(pool(), { id, proposalId, by: input.by, alone: same })) ? { ok: true, matched: true } : moved();
  }

  // ── The answer coming home ──────────────────────────────────────────────

  /** What happened here since, for a record that follows a decision here. True when the record moved. */
  async function followVillage(r: repo.DecisionRow, report: SettleReport): Promise<boolean> {
    if (r.kind === "note") return false;
    const drop = async (note: string) => {
      if (await repo.settleRecord(pool(), { id: r.id, from: r.state, to: "dropped", note })) report.dropped += 1;
      return true;
    };
    if (r.kind === "proposal") {
      const status = await repo.proposalStanding(pool(), r.ref);
      if ((status === "to_hypha" || status === "passed_claimed") && rulesVotedHere()) {
        const p = await proposalById(pool(), r.ref);
        const why = "The village votes on its rules here again, so this one goes to a vote here.";
        if (p && (await repo.returnFromHypha(pool(), r.ref))) await deps.tell.returned({ userId: p.proposerUserId, title: p.title, path: "/game/mechanics", ref: p.id }, why);
        return drop(why);
      }
      if (status && ["to_hypha", "passed_claimed", "passed_verified"].includes(status)) return false;
      // Ours to finish: the last run wrote the outcome and stopped before it closed the record.
      if (r.state === "matched" && ((r.seen === "passed" && status === "applied") || (r.seen === "ended" && status === "failed"))) return false;
      return drop("The village settled this one another way.");
    }
    if (r.state !== "waiting" && !r.waits) return false;
    const b = await repo.ballotStanding(pool(), r.ref);
    if (r.state === "matched" && r.seen === "ended" && b?.landing === "expired") return false;
    if (!b || b.status !== "passed" || b.landing === "vetoed" || b.landing === "expired") return drop("The village stopped this one, so it does not take effect.");
    if (r.state === "waiting" && b.landing === "applied") return repo.markPrepared(pool(), r.id);
    const ballot = r.waits ? await ballotById(pool(), r.ref) : null;
    const why = ballot && (await wait.letGo(ballot));
    return why ? drop(why) : false;
  }

  async function passedThere(r: repo.DecisionRow): Promise<string | null> {
    if (r.kind === "ballot" && r.waits) await deps.release(r.ref);
    if (r.kind === "note" && r.ref.startsWith(SEAL_REF)) await setPublished(pool(), r.ref.slice(SEAL_REF.length), r.proposalId);
    if (r.kind !== "proposal") return null;
    const landed = await deps.land({ proposalId: r.ref, outcome: "passed", txHash: null, hyphaRef: r.proposalUrl ?? r.proposalId, space: "match", from: "chain" });
    const held = landed.body.held ?? landed.body.discarded;
    return held ? `Hypha passed it, and it waits here: ${String(held)}.` : null;
  }

  /** False when the decision here was no longer waiting, and then the record is left for the next run to follow. */
  async function endedThere(r: repo.DecisionRow): Promise<boolean> {
    if (r.kind === "proposal") {
      await deps.land({ proposalId: r.ref, outcome: "failed", txHash: null, hyphaRef: r.proposalUrl ?? r.proposalId, space: "match", from: "chain" });
      return true;
    }
    if (r.kind !== "ballot" || !r.waits) return true;
    return (await deps.stop(r.ref)) || (await repo.ballotStanding(pool(), r.ref))?.landing === "expired";
  }

  /** One pass over every open record. The job runs it, and a steward may. */
  async function settle(): Promise<SettleReport> {
    const report: SettleReport = { passed: 0, ended: 0, dropped: 0, freed: 0, silent: 0 };
    const named: repo.DecisionRow[] = [];
    for (const r of await repo.openRecords(pool())) {
      if (!(await followVillage(r, report)) && (r.state === "bound" || r.state === "matched")) named.push(r);
    }
    if (!named.length) return report;
    const chainId = await deps.chain.chainId();
    for (const r of named) {
      // Another chain's answer is no answer about this one's proposal.
      const p = chainId === null || chainId !== r.chainId || !r.proposalId ? null : await deps.chain.proposal(r.proposalId);
      if (!p || p === "none" || p.spaceId !== r.spaceId) {
        report.silent += 1;
        continue;
      }
      const seen = seenOn(p);
      if (seen === "gone" && (r.state === "bound" || r.state === "matched")) {
        // Whoever published it can take it back, and too few may have voted. Neither is an answer, so the decision here stands.
        const note = p.withdrawn
          ? `Proposal ${p.id} was taken back on Hypha before its vote ended. Put this there again.`
          : `Proposal ${p.id} closed on Hypha without enough votes to settle it. Put this there again.`;
        if (await repo.unbindRecord(pool(), { id: r.id, proposalId: p.id, note, from: r.state })) {
          report.freed += 1;
          await deps.tell.again(r);
        }
        continue;
      }
      if (seen !== r.seen || (p.endsAt || null) !== r.endsAt) await repo.noteSeen(pool(), r.id, seen, p.endsAt);
      // Until somebody has read the words, what became of the proposal says nothing about this decision.
      if (r.state !== "matched" || seen === "open" || seen === "over") continue;
      if (seen === "passed") {
        const note = await passedThere(r);
        if (await repo.settleRecord(pool(), { id: r.id, from: "matched", to: "confirmed", note })) report.passed += 1;
      } else if (await endedThere(r)) {
        const b = r.kind === "ballot" ? await ballotById(pool(), r.ref) : null;
        const note = r.waits
          ? "Hypha ended it without passing it, so it does not take effect here."
          : "Hypha ended it without passing it. The decision here stands, and it can be put on Hypha again.";
        if (await repo.settleRecord(pool(), { id: r.id, from: "matched", to: "refused", note })) {
          report.ended += 1;
          await deps.tell.ended(r, r.waits ? (b?.openedBy ?? null) : null, b?.title ?? r.title);
        }
      }
    }
    return report;
  }

  // ── What people see ─────────────────────────────────────────────────────

  const linkOf = (r: repo.DecisionRow): string | null => r.proposalUrl ?? agreementsUrl(stringVar("hypha.org_url"));

  /** The line on a decision's own page. Null when nothing was recorded, which is every village that did not choose this. */
  async function lineFor(ballotId: string): Promise<DecisionRecordLine | null> {
    const r = await repo.recordFor(pool(), "ballot", ballotId);
    if (!r || r.state === "waiting" || r.state === "dropped") return null;
    return { state: r.state, waits: r.waits, url: r.proposalId ? linkOf(r) : null, proposalId: r.proposalId, digest: r.digest, document: await repo.documentOf(pool(), r.id) };
  }

  const pathOf = (r: repo.DecisionRow): string | null =>
    r.kind === "ballot" ? `/governance/decisions/${r.ref}` : r.kind === "proposal" ? "/game/mechanics" : null;

  async function adminView(viewerId: string | null): Promise<AdminDecisions> {
    const orgUrl = stringVar("hypha.org_url");
    const slug = spaceAddress(orgUrl)?.slug ?? "";
    const stewards = await deps.stewards();
    const names = new Map<string, string>();
    const nameOf = async (id: string | null) => {
      if (!id) return null;
      if (!names.has(id)) names.set(id, await deps.nameOf(id));
      return names.get(id)!;
    };
    const records: HyphaRecordView[] = [];
    for (const r of await repo.listRecords(pool())) {
      records.push({
        id: r.id, kind: r.kind, state: r.state, waits: r.waits, title: r.title, text: r.body, document: (await repo.documentOf(pool(), r.id)) ?? "", code: r.code, digest: r.digest, path: pathOf(r),
        proposalId: r.proposalId, proposalUrl: r.proposalId ? linkOf(r) : null, seen: r.seen,
        boundBy: await nameOf(r.boundBy), matchedBy: await nameOf(r.matchedBy), alone: r.matchedAlone, note: r.note, createdAt: r.createdAt.toISOString(),
        mayMatch: r.state === "bound" && (r.boundBy !== viewerId || !stewards.some((u) => u !== viewerId)),
        assistant: assistantText({ slug, title: r.title, text: r.body }),
      });
    }
    return {
      home: decisionsHome(), confirm: confirmChoice(), moduleOn: deps.moduleOn(), spaceId: spaceId(),
      createUrl: newAgreementUrl(orgUrl), stewards: stewards.length, records,
    };
  }

  return { wait, opened, votedHere, sent, handoff, documentFor, sealed, checksItself, numberOf, find, bind, match, settle, lineFor, adminView };
}

export type HyphaDecisions = ReturnType<typeof createHyphaDecisions>;
