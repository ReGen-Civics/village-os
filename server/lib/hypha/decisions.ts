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
 *            waited is let go, and one that was voted there goes through the
 *            village's own verify and apply path. Ended: it never takes effect.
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
import type { Pool } from "mysql2/promise";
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
  type AdminDecisions,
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
import { changeSetOf, type HyphaWait } from "../applyDue";
import { ballotById, type BallotRow } from "../ballots";
import { mintRulesByIds } from "../economy";
import { asChangeItem, changeLabel, displayChangeValue, pricingOf, proposalById, type ChangeInput } from "../mechanics";
import { publicChangeSet } from "../mechanicsHistory";
import { refusalWords, type RefusalWords } from "../refuse";
import { stringVar } from "../variables";
import * as repo from "../../repos/hyphaDecisions";
import { setPublished } from "../../repos/hyphaBooks";
import { BASE_AGREEMENTS_ADDRESS, bindingFault, seenOn, type BindingFault, type DecisionChain, type DecisionProposal } from "./decisionChain";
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

/**
 * Write the one record for a decision, or find the one it has. Any part of the
 * module may record something of its own with kind `note`.
 */
export async function prepareRecord(pool: Pool, r: NewRecord): Promise<repo.DecisionRow> {
  const code = codeFor(r.kind, r.ref);
  const digest = createHash("sha256").update(r.document).digest("hex");
  await repo.insertRecord(pool, {
    id: `hdr-${randomUUID()}`,
    kind: r.kind,
    ref: r.ref,
    code,
    title: recordTitle(r.title, code),
    body: recordText({ opening: r.opening, title: r.title, url: r.url, changes: r.changes ?? [], why: r.why ?? "", code, digest }),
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
  const lines: string[] = [];
  let others = 0;
  shown.forEach((c, i) => {
    const item = asChangeItem(set[i]);
    if (!SAYS_ITSELF.has(item.kind)) {
      others += 1;
      return;
    }
    const key = String(c.key);
    lines.push(`${changeLabel(key, rules as never)}: ${displayChangeValue(key, String(c.from ?? ""))} to ${displayChangeValue(key, String(c.to ?? ""))}`);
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
  };
}

export interface SettleReport {
  passed: number;
  ended: number;
  dropped: number;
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
      if (!deps.moduleOn() || decisionsHome() !== "both" || !RECORDED_SUBJECTS.includes(b.subjectType)) return null;
      const set = (await changeSetOf(pool(), b)) as ChangeInput[];
      const waits = waitsForHypha(confirmChoice(), tierOf(b.subjectType, set), set.map((c) => String((c as { key?: unknown }).key ?? asChangeItem(c).kind)));
      const row = await prepareRecord(pool(), {
        kind: "ballot",
        ref: b.id,
        title: b.title,
        opening:
          `${deps.villageName()} decided this by its own vote on ${new Date().toISOString().slice(0, 10)}. ` +
          (waits ? "It takes effect in the village once this agreement passes." : "It is in effect in the village."),
        url: pageOf(`/governance/decisions/${b.id}`),
        changes: await changeLines(pool(), set),
        why: set.length ? ((await proposalById(pool(), b.subjectRef))?.rationale ?? "") : b.docMarkdown,
        document: b.docMarkdown,
        waits,
        state: waits ? "prepared" : "waiting",
      });
      if (!waits) return null;
      await deps.tell.ready(row);
      return WAITS_WHY.prepared!;
    },
    async waiting(ballotId) {
      const r = await repo.recordFor(pool(), "ballot", ballotId);
      if (!r?.waits || r.state === "confirmed") return null;
      return { why: WAITS_WHY[r.state] ?? "Hypha did not pass it.", named: (r.state === "bound" || r.state === "matched") && r.seen !== "over" };
    },
  };

  /** A change was taken to Hypha for the vote, so its words are written for somebody to put there. */
  async function sent(proposalId: string): Promise<void> {
    if (!deps.moduleOn() || decisionsHome() === "village") return;
    const p = await proposalById(pool(), proposalId);
    if (!p) return;
    const set = p.changeSet as ChangeInput[];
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
    return opened.filter((p) => bindingFault(p, wantFor(r, space)) === null && seenOn(p) !== "ended" && (!used.has(p.id) || p.id === r.proposalId));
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
    if (seen === "ended") return no(409, refusalWords("hypha.proposalEnded", "That proposal has already ended without passing"));
    try {
      if (!(await repo.bindRecord(pool(), { id, chainId, spaceId: space, proposalId: p.id, url: said.url, seen, by: input.by }))) return moved();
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
      const note = `${await deps.nameOf(input.by)} read proposal ${proposalId} on Hypha and its words are not these.`;
      return (await repo.unbindRecord(pool(), { id, proposalId, note })) ? { ok: true, matched: false } : moved();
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
    return false;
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
    const report: SettleReport = { passed: 0, ended: 0, dropped: 0, silent: 0 };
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
      if (seen !== r.seen) await repo.noteSeen(pool(), r.id, seen);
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
    return { state: r.state, waits: r.waits, url: r.proposalId ? linkOf(r) : null, proposalId: r.proposalId };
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
        id: r.id, kind: r.kind, state: r.state, waits: r.waits, title: r.title, text: r.body, code: r.code, digest: r.digest, path: pathOf(r),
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

  return { wait, sent, sealed, checksItself, numberOf, find, bind, match, settle, lineFor, adminView };
}

export type HyphaDecisions = ReturnType<typeof createHyphaDecisions>;
