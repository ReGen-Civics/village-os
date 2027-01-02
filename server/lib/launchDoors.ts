/**
 * THE DIALS THAT DECIDE HOW VOTES PASS CLOSE TO THE PANEL WHEN THE GAME STARTS
 * (launch security decision D2a, 2026-11-15; Rye: ON).
 *
 * The rule sits behind ONE exported constant that defaults to the secure
 * choice, so turning it off is that one line, and the dial write
 * (`server/lib/dialWrite.ts`) is the only place that asks.
 *
 * "After launch" is `readGameStart(pool).started` (server/lib/gameStart.ts),
 * the same reader that gates issuance, so a village that was live before the
 * launch ballot existed reads as started here too.
 *
 * After launch the dials named by `closesAtLaunch` (the vote rules, and the
 * issuance cap beside them) refuse the dial write. They
 * change by the mechanics proposal path, which writes through `setVariable`
 * and never through `writeDial`. The founder seated as a steward who breaks
 * the glass (`verdict.reachedPast`) keeps the door: that path writes a public
 * record of itself and is the village's emergency exit by ruling.
 *
 * D1 (the hand mint) became the `token.mint` power instead
 * (server/lib/tokenMintHandover.ts). D2b (making and removing admins) is
 * deferred: admin grants stay under the 1 Nov steward rule, and an
 * `admin_grant` ballot is a follow-up after launch.
 */
import { isMetaSetting } from "../../shared/ballotSubjects";

/** D2a. true: the vote-rule dials close to the dial write once the Game has started. */
export const GOVERNANCE_DIALS_CLOSE_AT_LAUNCH = true;

/**
 * Vote-rule dials outside the META_SETTING class. `isMetaSetting` already
 * names unity, quorum, every tier and subject floor, the highest tier, the
 * veto map and windows, who counts toward quorum, and when a proposal may
 * reach the vote. These are the rest of "how a vote passes".
 *
 * `governance.auto_apply_enabled` is deliberately absent: it is the founder's
 * emergency brake (founder ring), and closing it would leave no brake.
 */
export const VOTE_RULE_DIAL_EXTRAS: readonly string[] = [
  "governance.launch_min_electorate",
  // Who the launch asks (Rye, 2026-11-27 and 2026-11-06). It matters after
  // the Game has started only for a village that is issuing and has not yet
  // held its launch vote, and there it is exactly a vote rule: the panel must
  // not be able to choose who answers.
  "governance.launch_roll",
  "governance.default_method",
  // Whether a carried change waits for Hypha before it takes effect (0481).
  "hypha.decisions_home",
  "hypha.decisions_confirm",
  "governance.consent_window_days",
  "governance.steward_veto_tiers",
  "governance.hypha_threshold",
];

/**
 * ISSUANCE DIALS THAT CLOSE AT LAUNCH BESIDE THE VOTE RULES (2026-11-18).
 *
 * `ledger.admin_mint_cycle_cap` is the village-wide issuance cap. It is an
 * open-ring dial, so before this an admin could raise it after launch with no
 * vote, which is the one number standing between a steward and issuing more
 * of a token. Before the Game starts the founder still sets it (the journey's
 * `issuance-cap` row asks for exactly that). After, it changes only by the
 * village's vote, or by a founder seated as a steward who broke the glass.
 *
 * Kept apart from VOTE_RULE_DIAL_EXTRAS because it decides how much may be
 * issued, never how a vote passes, so its refusal says that in its own words.
 */
export const ISSUANCE_DIALS_CLOSED_AT_LAUNCH: readonly string[] = ["ledger.admin_mint_cycle_cap"];

/**
 * WHO THE VILLAGE BELIEVES ON HYPHA (2 Jan 2027). The space's number says whose vote there confirms a decision here,
 * and the four contracts are what the village asks for an answer: whether an agreement passed, where tokens come
 * home to, what a mint is. Whoever moves one of them can point the village at a space or a contract of their own and
 * have it say anything. Before the Game starts the founder fills them in; after, they move by the village's vote.
 *
 * A village whose space is gone first votes deciding home, which it can always do here (`bringsDecisionsHome` in
 * shared/hyphaDecisions.ts), and then changes these.
 */
export const HYPHA_TRUST_DIALS: readonly string[] = [
  "hypha.space_id",
  "hypha.proposals_address",
  "hypha.space_factory_address",
  "hypha.token_factory_address",
  "hypha.agreements_address",
  // The server a member signs in to says whose wallet is whose, so what it is, and what it is asked, moves the same way.
  "hypha.oauth_issuer",
  "hypha.oauth_client_id",
  "hypha.oauth_resource",
];

/** Whether this dial decides how a vote passes, who counts, or who may bring one. */
export function isVoteRuleDial(key: string): boolean {
  const k = String(key ?? "");
  return isMetaSetting(k) || VOTE_RULE_DIAL_EXTRAS.includes(k);
}

/** Whether this dial is an issuance dial that closes to the dial write at launch. */
export function isIssuanceDialClosedAtLaunch(key: string): boolean {
  return ISSUANCE_DIALS_CLOSED_AT_LAUNCH.includes(String(key ?? ""));
}

/** Every dial the dial write refuses once the Game has started: the vote rules, the issuance cap and who is believed on Hypha. */
export function closesAtLaunch(key: string): boolean {
  return isVoteRuleDial(key) || isIssuanceDialClosedAtLaunch(key) || HYPHA_TRUST_DIALS.includes(String(key ?? ""));
}

export const VOTE_RULE_DIAL_CLOSED_AT_LAUNCH =
  "The village started its Game, so how its votes pass is the village's to decide. " +
  "This dial changes only by the village's vote now. Raise it as a proposal.";

export const ISSUANCE_DIAL_CLOSED_AT_LAUNCH =
  "The village started its Game, so how much it may issue is the village's to decide. " +
  "The issuance cap changes only by the village's vote now. Raise it as a proposal.";

export const HYPHA_TRUST_DIAL_CLOSED_AT_LAUNCH =
  "The village started its Game, so which space on Hypha it listens to, and who it believes there, is the village's to decide. " +
  "This changes only by the village's vote now. Raise it as a proposal.";

/** The refusal the dial write gives for a closed dial, in the words that fit it. */
export function closedAtLaunchRefusal(key: string): string {
  if (HYPHA_TRUST_DIALS.includes(String(key ?? ""))) return HYPHA_TRUST_DIAL_CLOSED_AT_LAUNCH;
  return isIssuanceDialClosedAtLaunch(key) ? ISSUANCE_DIAL_CLOSED_AT_LAUNCH : VOTE_RULE_DIAL_CLOSED_AT_LAUNCH;
}

/**
 * Whether the dial write refuses this key. `brokeTheGlass` is the founder
 * seated as a steward reaching past the village (`verdict.reachedPast`), which
 * keeps its door.
 */
export function voteRuleDialClosed(
  key: string,
  started: boolean,
  brokeTheGlass: boolean,
  closes: boolean = GOVERNANCE_DIALS_CLOSE_AT_LAUNCH,
): boolean {
  return closes && started && !brokeTheGlass && closesAtLaunch(key);
}
