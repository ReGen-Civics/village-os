/**
 * THE ONE PLACE A VOTE HELD ON HYPHA TAKES EFFECT HERE. It was the last half of
 * the governance callback in server/index.ts and moved here whole, because a
 * second caller now needs exactly the same path: the village's own reader of
 * Base (./decisions.ts).
 *
 * A verified PASS upgrades the proposal to passed_verified, then:
 *   auto-apply ON  + the outcome was checked against this village's space -> applies now
 *   auto-apply ON  + nobody could check the space                         -> holds for a person
 *   a delivery tied to it by a number its proposer typed, and no more     -> holds for a person
 *   auto-apply OFF (the founder's brake)                                  -> holds for a human
 *   the change is one this village votes on itself                        -> holds for its own vote
 * A verified FAIL closes the proposal as failed. Either way the proposer and the
 * stewards hear about it, and a repeat changes nothing.
 */
import type { Pool } from "mysql2/promise";
import type { AppDeps } from "../appDeps";
import type { ApplySetResult } from "../changeset";
import { recordEvent } from "../events";
import { asChangeItem, proposalById, type ProposalRow } from "../mechanics";
import type { RefusalWords } from "../refuse";
import { markProposalOutcome } from "../../repos/hyphaDecisions";

export interface HyphaOutcome {
  proposalId: string;
  outcome: "passed" | "failed";
  txHash: string | null;
  hyphaRef: string | null;
  /** What the space check said (`checkSpace` in ./outcomes.ts). Base itself answers `match`. */
  space: "match" | "unstated" | "unconfigured";
  /** A delivery from outside, or this village's own reading of Base. */
  from: "hub" | "chain";
  /** The number on Hypha a delivery is about, and the change its words on Hypha name (`titled` in ./outcomes.ts). */
  number?: string;
  titled?: string;
}

/**
 * Is a delivery from outside about this very change? A proposer links a number to their own change, and nobody checks
 * that number here. So once there is one, the words of the proposal on Hypha have to name this change as well, and the
 * two have to agree. With none linked, the delivery was matched by the change's own mark, as it always was.
 */
export function surelyThisOne(linked: string | null, change: string, delivery: { number?: string; titled?: string }): boolean {
  if (!linked) return true;
  return delivery.titled === change && (!delivery.number || delivery.number === linked);
}

export interface Landed {
  status: number;
  body: Record<string, unknown>;
}

export interface OutcomeLandingDeps {
  getPool(): Pool;
  notify: AppDeps["notify"];
  notifyAdmins: AppDeps["notifyAdmins"];
  proposalLink(proposalId: string): string;
  autoApply(): boolean;
  apply(p: ProposalRow): Promise<ApplySetResult>;
  /** This village is checking the same proposal on Base itself (./decisions.ts). */
  checksItself(proposalId: string): Promise<boolean>;
  /** Why this change is the village's own to vote on, whatever Hypha said, or null (`votedHere` in ./decisions.ts). */
  votedHere(p: ProposalRow): Promise<RefusalWords | null>;
}

export async function landHyphaOutcome(deps: OutcomeLandingDeps, input: HyphaOutcome): Promise<Landed> {
  const pool = deps.getPool();
  const ok = (body: Record<string, unknown>): Landed => ({ status: 200, body: { received: true, ...body } });
  const p = await proposalById(pool, input.proposalId);
  if (!p) return ok({ discarded: `no proposal for marker gm:${input.proposalId}` });
  if (p.status === "applied" || p.status === "failed") return ok({ idempotent: true, status: p.status });
  if (p.status !== "to_hypha" && p.status !== "passed_claimed" && p.status !== "passed_verified") {
    return ok({ discarded: `proposal is ${p.status}, not awaiting an outcome` });
  }
  /*
   * A proposer may link any number to their own proposal, so a delivery that
   * matched on that link proves only that SOME proposal passed. Where the village
   * checks the proposal itself, two people and Base answer, and the delivery waits.
   * Where it does not, `surelyThisOne` below holds it for a person.
   */
  if (input.from === "hub" && (await deps.checksItself(p.id))) {
    return ok({ status: p.status, held: "this village checks that proposal on Base itself" });
  }
  const hyphaRef = input.hyphaRef ?? (String(p.hyphaRef ?? "").slice(0, 500) || null);
  await markProposalOutcome(pool, { id: p.id, passed: input.outcome === "passed", txHash: input.txHash, hyphaRef });
  if (input.outcome === "failed") {
    await deps.notify({
      userId: p.proposerUserId, type: "governance",
      title: `The vote did not pass: ${p.title}`,
      link: deps.proposalLink(p.id), dedupeKey: `gmp:${p.id}:failed`, words: { key: "governance.voteDidNotPass", params: { title: p.title } },
    });
    void recordEvent(pool, { kind: "audit", text: `gmp:failed:${p.id}`, entityType: "mechanics_proposal", entityRef: p.id, audience: "admin" });
    return ok({ status: "failed" });
  }
  void recordEvent(pool, {
    kind: "audit", text: `gmp:verified:${p.id}${input.txHash ? `:${input.txHash}` : ""}`,
    entityType: "mechanics_proposal", entityRef: p.id, audience: "admin",
  });
  const fresh = await proposalById(pool, p.id);
  if (!fresh) return ok({ status: "passed_verified" });
  /*
   * WHAT ARRIVES FROM HYPHA IS RESTRICTED TO THE DIAL NAMESPACE, and stays there
   * until a hub session proves the crossing end to end. A change arriving
   * from somebody else's product may move a number this village governs; it
   * may not seat anybody, move weight, switch the vote mode or turn a part of
   * the Game on. The refusal names the namespace rather than failing quietly.
   */
  const outside = fresh.changeSet.map((c) => asChangeItem(c as never).kind).filter((k) => k !== "dial" && k !== "mint_rule");
  if (outside.length > 0) {
    return { status: 409, body: { received: true, discarded: `an outcome from Hypha may carry dial and minting changes only, and this one carries a ${outside[0]} change` } };
  }
  // Kept as passed_verified, where any member may ask the village itself (the open-ballot route).
  const here = await deps.votedHere(fresh);
  if (here) {
    await deps.notifyAdmins("governance", `Hypha passed this, and the village votes on it here: ${p.title}`, `gmp:${p.id}:voted-here`, undefined, undefined, { words: { key: "alert.hyphaPassedVotedHere", params: { title: p.title } } });
    return ok({ status: "passed_verified", held: here.error });
  }
  if (!deps.autoApply()) {
    await deps.notifyAdmins("governance", `Hypha passed this, and applying is switched off here: ${p.title}`, `gmp:${p.id}:frozen`, undefined, undefined, { words: { key: "alert.hyphaPassedBrakeOn", params: { title: p.title } } });
    return ok({ status: "passed_verified", held: "applying is switched off" });
  }
  // R039: an outcome nobody could check waits for a person
  // (POST /api/admin/mechanics/proposals/:id/apply, or the village's vote after launch).
  // With a space id recorded, an outcome naming no space could be another village's vote.
  // With NO space id recorded, which is the default, nothing was checked at all, and the
  // vote that passed may have been held in anybody's Hypha space: one hub listener serves
  // every village, and a [gm:] marker is just text anyone can put in a proposal. An empty
  // field must never be the setting that applies outcomes on its own.
  if (input.space !== "match") {
    const why = input.space === "unstated" ? "the outcome named no Hypha space" : "this village has recorded no Hypha space to check it against";
    await deps.notifyAdmins("governance", `Hypha passed this, and nobody could check whose space voted, so a person decides: ${p.title}`, `gmp:${p.id}:${input.space}-space`, undefined, undefined, { words: { key: "alert.hyphaPassedUnchecked", params: { title: p.title } } });
    return ok({ status: "passed_verified", held: `${why}, so a person applies it` });
  }
  if (input.from === "hub" && !surelyThisOne(p.hyphaProposalId, p.id, input)) {
    await deps.notifyAdmins("governance", `Hypha passed a proposal whose number was linked to this, so a person looks whether it is the same one: ${p.title}`, `gmp:${p.id}:linked-only`, undefined, undefined, { words: { key: "alert.hyphaPassedLinkedOnly", params: { title: p.title } } });
    return ok({ status: "passed_verified", held: "only a number somebody linked ties this to the proposal that passed, so a person looks first" });
  }
  const result = await deps.apply(fresh);
  return ok({ status: result.ok ? "applied" : "passed_verified", applied: result.applied, failed: result.failed });
}
