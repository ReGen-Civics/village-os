/**
 * THE ROUTES THAT CAN MOVE VALUE, for the connector's money rule (ALWAYS_A_PERSON, shared/agentAdmin.ts).
 *
 * A hard rule of the platform: nothing moves value without a person's press. The connector's rules are patterns on a
 * route's PATH, and a path does not always say that value moves behind it: adjusting a member's library credits,
 * posting the nights of a stay or confirming a role account's redemption all reach the ledger under paths the
 * pattern never named. This table is read from the HANDLERS instead, so the money rule names every route whose
 * handler can reach a ledger posting, whatever its path says.
 *
 * WHERE EACH PART COMES FROM
 *
 *   VALUE_ROUTES_DERIVED   (./valueRoutesDerived.ts) written by `npx tsx scripts/value-routes.ts --write` from the
 *                          handlers' own source (server/testkit/valueRoutes.ts says how it follows a call). Never
 *                          typed. server/valueRoutes.test.ts fails by name when it differs from the source.
 *   VALUE_DECIDED_BY_HAND  the routes the scan could NOT decide, because a call in the handler goes through a table
 *                          or a hook it cannot resolve. A person read each one. A route the scan cannot decide fails
 *                          the test until it is listed here, either way, with the line that decides it. Listing one
 *                          as moving value only ever adds a refusal, so the table fails closed.
 *   OPENED_BY_RULING       the routes that move value on one branch and that a dated ruling opened to an agent. Each
 *                          names its ruling in the ruling's own words, and the check that keeps the value branch
 *                          shut, or says plainly that none does and what the founder is asked.
 *
 * THE INTERIM (Rye, 28 Nov 2026). Rye ruled that agents may move value when expressly told to, with the instruction
 * and its source recorded ("Agents can move value if expressly told to do so and recording the instructions and
 * source of instruction"), and that a small fix closing only the uncovered routes ships first. So the money rule names
 * only CLOSED_NOW: the six admin routes no rule named before. Every other route that moves value is listed by name
 * in AWAITING_INSTRUCTION_CHECK, as it is decided today, until the recorded-instruction design puts all of them
 * behind one check. A route that moves value and is in none of the three lists fails server/valueRoutes.test.ts, so
 * a new one cannot arrive open without a person deciding where it goes.
 *
 * Nothing here decides what a PERSON may do: every route keeps its own door, and the people who may call it call it
 * as before.
 *
 * Pure: no I/O, no clock.
 */
import { VALUE_ROUTES_DERIVED } from "./valueRoutesDerived";

export { VALUE_ROUTES_DERIVED };

/** A route the scan could not decide, as a person read it. */
export interface DecidedByHand {
  /** The method in capitals, a space, and the path exactly as Express registers it. */
  route: string;
  moves: boolean;
  /** The file and line that decides it. */
  at: string;
  /** What decides it, in a sentence or two. */
  why: string;
  /** For a route that moves nothing: every function the unresolved call can be. The test holds that none reaches the ledger. */
  onlyCalls?: readonly string[];
}

export const VALUE_DECIDED_BY_HAND: readonly DecidedByHand[] = [
  {
    route: "POST /api/comms/action",
    moves: true,
    at: "server/lib/comms/recaps.ts:582",
    why: "The route calls the registered one-click handler's act. No one-press door takes a seat that has a price: takeSeatOrQueue (the one function the next-gathering and guest doors seat a person through) refuses it at the press, and the page for such a gathering offers no seat. What still reaches the ledger is a seat given back (withdrawRsvp, refundPlace): it returns the fee of a seat the person holds. Counted as moving value, listed beside the rsvp route; server/lib/comms/pricedSeat.db.test.ts fails if a priced seat can be taken here.",
  },
  {
    route: "POST /api/governance/ballots/:id/close",
    moves: true,
    at: "server/lib/applyDue.ts:1249",
    why: "Closing a ballot runs the passed kind's own outcome (routeOutcome calls the kind's execute), and some kinds release value. Not every kind was read one by one, so the route counts as moving value.",
  },
  {
    route: "POST /api/governance/ballots/:id/vote",
    moves: true,
    at: "server/index.ts:23073",
    why: "A vote that meets the count carries the ballot at once (carryAtOnceIfMet, the launch rule of 27 Nov 2026), which runs the passed kind's own outcome, as closing does. Counted as moving value.",
  },
  {
    route: "POST /api/governance/ballots/:id/withdraw",
    moves: true,
    at: "server/index.ts:23261",
    why: "Withdrawing runs the kind's own onWithdraw. The ones read (funding rounds, agreements, mechanics) only change a status, and not every kind was read, so the route counts as moving value.",
  },
  {
    route: "POST /api/webhooks/stripe",
    moves: true,
    at: "server/lib/payments.ts:313",
    why: "A paid order's handler settles the purchase on the ledger, and a reversal claws it back.",
  },
  // The crowdpool's delivery routes (lane FLOW, K15), read at composition (wt/crowdpool-integration, 12 Dec 2026). Each
  // handler builds deliveryDeps, whose `moneyIn` (server/routes/crowdpoolDeliveries.ts:147) is an injected hook the scan cannot follow; server/index.ts
  // wires it to `moneyInSeamFrom` over ECON's money_in. Before that wiring the hook was `() => null` and the scan decided
  // all four by itself.
  {
    route: "POST /api/admin/crowdpool/deliveries/:id/second-key",
    moves: true,
    at: "server/lib/crowdpoolDelivery.ts:951",
    why: "The second key is money_in's own sign-off (E2): signOffDelivery calls the seam's signOff, which is ECON's signOffMoneyIn, and that issues the record's units at once unless a hold stands (server/lib/moneyIn.ts). Pressed again on a record signed off and not issued, the seam's issue (ECON's issueMoneyIn) issues it (fix wave 4, F3).",
  },
  {
    route: "POST /api/crowdpool/deliveries/:id/yes",
    moves: true,
    at: "server/lib/crowdpoolDelivery.ts:1024",
    why: "The person's own yes (E1, K30 b): personSaysYes calls the seam's personYes, which is ECON's confirmMoneyIn. It posts nothing itself, but it is the person's consent that lets their record's units issue at the second key, so it counts as moving value and is never an agent's act (the coordinator, 13 Dec 2026).",
  },
  {
    route: "POST /api/crowdpool/deliveries/:id/said",
    moves: false,
    at: "server/lib/crowdpoolDelivery.ts:1036",
    why: "\"I've delivered this\" (L14): saySaidDelivered stamps the delivery said and never uses the money_in seam; building the seam calls nothing.",
    onlyCalls: ["moneyInSeamFrom"],
  },
  {
    route: "POST /api/admin/crowdpool/deliveries/:id/pause",
    moves: false,
    at: "server/lib/crowdpoolDelivery.ts:1190",
    why: "Pausing or resuming a delivery's chase: setDeliveryPaused writes the pause and never uses the money_in seam; building the seam calls nothing.",
    onlyCalls: ["moneyInSeamFrom"],
  },
  {
    route: "GET /api/admin/crowdpool/campaigns/:id/deliveries",
    moves: false,
    at: "server/lib/crowdpoolDelivery.ts:160",
    why: "The stewards' list (K60 G1, G2): pressWaits reads each confirmed delivery that waits for a press and plans it with the press's own issuePlan, posting and recording nothing; of the money_in seam it reads only whether one is wired (moneyIn !== null), and building the seam calls nothing.",
    onlyCalls: ["moneyInSeamFrom"],
  },
  // Money in's steward doors (lane ECON, 13 Dec 2026): each handler calls money_in through a seam object a test can stand
  // in for (server/routes/crowdpoolMoneyIn.ts MONEY_IN_SEAM), which the scan cannot follow. A person read them.
  {
    route: "POST /api/admin/crowdpool/money-in/:id/reverse",
    moves: true,
    at: "server/routes/crowdpoolMoneyIn.ts:215",
    why: "The seam's reverseMoneyIn (server/lib/moneyIn.ts) claws an issued record's units back through economy.reverse, so the route moves value.",
  },
];

/** A route that moves value on one branch and that a dated ruling opened to an agent. */
export interface OpenedByRuling {
  route: string;
  /** The lead-approved kind whose body check keeps the value branch shut (LEAD_APPROVED_WRITES, shared/agentAdmin.ts), or null when nothing does. */
  leadApproved: string | null;
  /** Who ruled, and when. */
  ruling: string;
  /** The ruling's own words, as shared/agentAdmin.ts or shared/agentFullAccess.ts quotes them. */
  words: string;
  /** Where value moves, and what keeps the opened write from reaching it. */
  why: string;
  /** Where nothing keeps the value branch shut: the question for the founder, in a sentence. */
  forTheFounder?: string;
}

/** The full-access ruling, as shared/agentFullAccess.ts quotes it. */
const FULL_ACCESS_RULING = { ruling: "the lead, 20 Nov 2026", words: "For my role only (ops) I should have the power for agents to just about everything for me, and if not using the accept proposal route." } as const;

export const OPENED_BY_RULING: readonly OpenedByRuling[] = [
  {
    route: "POST /api/org/role-edit/:id",
    leadApproved: "role_edit",
    ruling: "the lead, 10 and 11 Nov 2026",
    words: "I want you to extend agent powers to be able to make these changes -",
    why: "Saving a role can publish an org chart draft, and a draft that retires a circle sweeps the circle's balance (saveRoleEdit > publishOrgDraft > applyCircleStatusChanges > sweepDormantCircle). An agent's save is held to the card's word sections (AGENT_SECTION_KEYS) with the lead's approval in the body, so pay and a circle's status stay out of it.",
  },
  // The four below are on the first village's own agent path list, and full access opens every admin path but the
  // floor. Each moves value only on one branch, and no check holds an agent's write off that branch today. They stay
  // open as they are so that this fix takes nothing from the agents a person set up, and each is a question for the
  // founder.
  {
    route: "PUT /api/admin/circles/:id",
    leadApproved: null,
    ...FULL_ACCESS_RULING,
    why: "Retiring a circle sweeps its balance (onCircleStatusChange > sweepDormantCircle). Editing its name, purpose and domain moves nothing.",
    forTheFounder: "May an agent change a circle's status, which can sweep its balance, or only its words?",
  },
  {
    route: "POST /api/admin/seasons/roll",
    leadApproved: null,
    ...FULL_ACCESS_RULING,
    why: "Rolling the season applies its circle changes, and a circle it retires has its balance swept (applyRoll > applyCircleStatusChanges > sweepDormantCircle).",
    forTheFounder: "May an agent roll the season when the roll retires a circle that holds a balance?",
  },
  {
    route: "PUT /api/admin/events/:id",
    leadApproved: null,
    ...FULL_ACCESS_RULING,
    why: "An edit that cancels or moves a gathering refunds its paid places (updateGathering > refundAllPlaces > refundPlace). An edit of its words moves nothing.",
    forTheFounder: "May an agent cancel or move a gathering whose places were paid for, which refunds them?",
  },
  {
    route: "DELETE /api/admin/events/:id",
    leadApproved: null,
    ...FULL_ACCESS_RULING,
    why: "Deleting a gathering refunds its paid places (deleteGathering > removeGatheringRows > refundAllPlaces > refundPlace).",
    forTheFounder: "May an agent delete a gathering whose places were paid for, which refunds them?",
  },
];

/** The routes the money rule names now (Rye, 28 Nov 2026): the six admin routes that moved value under no rule, and a vote. */
export const CLOSED_NOW: readonly string[] = [
  "POST /api/admin/library/adjust",
  "POST /api/admin/library/sweep",
  "POST /api/admin/stays/adjust",
  "POST /api/admin/stays/post-nights",
  "POST /api/admin/org-redemptions/:id/confirm",
  "POST /api/admin/org-redemptions/:id/refuse",
  // Found in composition with train 150, which carries a ballot at once when a vote meets the count. Voting is a
  // person's own act, and no ruling lets an agent vote (the coordinator, 28 Nov 2026): closed under every setting.
  "POST /api/governance/ballots/:id/vote",
  // Thanks for fixes (server/routes/fixThanks.ts, 4 Dec 2026): it mints, or gives Gratitude as the Game Builder, and
  // exists only to move value. Rye: "1. Only send tokens when confirmed, token sending is in the store". A person's
  // press, holding the mint power; born closed to every agent setting.
  "POST /api/admin/fix-thanks/send",
  // The crowdpool's delivery keys (lane FLOW, K15, 12 Dec 2026): a steward's confirm posts a role period or other
  // help as Earned Equity, and the issue press settles what a confirmed delivery still owes. A person's press behind
  // crowdpool.manage, never the person the delivery pays; born closed to every agent setting.
  "POST /api/admin/crowdpool/deliveries/:id/confirm",
  "POST /api/admin/crowdpool/deliveries/:id/issue",
  // A confirmed co-founder leaves (K63, 28 Dec 2026): the part of a role period they worked posts Earned Equity as the
  // delivery keys do. A steward's press behind crowdpool.manage, never on their own offer; born closed to every agent setting.
  "POST /api/admin/crowdpool/offers/:id/leaving",
  // The second key on crowdpool cash and goods, which is money_in's sign-off and issues the record's units (composition,
  // 12 Dec 2026, once money_in was wired into FLOW's seam). Closed like its sibling keys: a steward's press, never an agent's.
  "POST /api/admin/crowdpool/deliveries/:id/second-key",
  // Money in's reverse (lane ECON, K17, 13 Dec 2026): taking back money that never arrived claws its units back,
  // or records what was spent as a debt. A steward's press behind crowdpool.manage and the cash key, never on their own
  // record; born closed to every agent setting, like the crowdpool's delivery keys.
  "POST /api/admin/crowdpool/money-in/:id/reverse",
  // E1, the person's own yes to a money_in record (K30 b, the coordinator, 13 Dec 2026): it is never given by an agent
  // acting for them, like a vote. Closed under every setting.
  "POST /api/crowdpool/deliveries/:id/yes",
  // The Hypha bridge (0479, 2 Jan 2027): a member's own move to Hypha and its cancelling, and the stewards' presses
  // that can give tokens back here. Each is a person's own act about value leaving or entering the village; born
  // closed to every agent setting.
  "POST /api/hypha/bridge/move",
  "POST /api/hypha/bridge/moves/:id/cancel",
  "POST /api/admin/hypha/bridge/links/:slug/release",
  "POST /api/admin/hypha/bridge/run",
  "POST /api/admin/hypha/bridge/unclaimed/:id/assign",
  "POST /api/admin/hypha/bridge/unclaimed/:id/close",
  // A token that lives on Hypha (0480, 2 Jan 2027): a balance kept here is sent on to its owner's wallet there.
  "POST /api/hypha/bridge/tokens/:slug/send-on",
  "POST /api/admin/hypha/homes/:slug/send-on",
];

/**
 * Every other route that can move value, as it stands today, until the recorded-instruction check covers them all.
 * Each keeps whatever the connector's rules said of it before (many are refused already by the path pattern). A route
 * leaves this list for CLOSED_NOW or for that check; it never arrives here without a person writing it in.
 */
export const AWAITING_INSTRUCTION_CHECK: readonly string[] = [
  "DELETE /api/admin/players/:id",
  "DELETE /api/events/:id/rsvp",
  "DELETE /api/events/:id/time-poll/options/:optionId",
  "DELETE /api/events/:id/waitlist",
  "POST /api/admin/cycles/close",
  "POST /api/admin/exchange/stock",
  "POST /api/admin/exits/:id/resolve",
  "POST /api/admin/exits/:id/settle-balances",
  "POST /api/admin/library/intake",
  "POST /api/admin/library/items/:id/approve",
  "POST /api/admin/library/loans/:id/settle",
  "POST /api/admin/mint-requests/:id/approve",
  "POST /api/admin/org/drafts/:id/publish",
  "POST /api/admin/products/purchases/:id/confirm",
  "POST /api/admin/quest-claims/:id/consent",
  "POST /api/admin/quest-claims/:id/owed/pay",
  "POST /api/admin/resources/budgets/:id/bonus",
  "POST /api/admin/resources/budgets/:id/fund",
  "POST /api/admin/resources/budgets/:id/return",
  "POST /api/admin/resources/budgets/:id/spend",
  "POST /api/admin/stays/comp",
  "POST /api/admin/stays/purchases/:id/refund",
  "POST /api/admin/stays/purchases/manual",
  "POST /api/admin/tokens/:slug/mint",
  "POST /api/agent/drafts/:id/confirm",
  "POST /api/agent/v1/events/:id/rsvp",
  "POST /api/comms/action",
  "POST /api/events/:id/rsvp",
  "POST /api/events/:id/time-poll",
  "POST /api/events/:id/time-poll/lock",
  "POST /api/events/:id/time-poll/options",
  "POST /api/events/:id/time-poll/pin",
  "POST /api/events/:id/time-poll/reopen",
  "POST /api/events/:id/waitlist",
  "POST /api/exchange/swap",
  "POST /api/feed/threads/:id/heart",
  "POST /api/game/gratitude/send",
  "POST /api/governance/ballots/:id/close",
  "POST /api/governance/ballots/:id/withdraw",
  "POST /api/gratitude",
  "POST /api/library/items/:id/reserve",
  "POST /api/library/loans/:id/cancel",
  "POST /api/map/promise",
  "POST /api/me/voice-claim",
  "POST /api/me/wallet/claim",
  "POST /api/moon-review/invoices/approve",
  "POST /api/moon-review/rewards/approve",
  "POST /api/org-redemptions",
  "POST /api/org-redemptions/:id/cancel",
  "POST /api/org/arrangements",
  "POST /api/org/drafts/:id/publish-by-power",
  "POST /api/org/role-edit/new-from-card",
  "POST /api/profile/delete-account",
  "POST /api/redemptions",
  "POST /api/redemptions/:id/confirm",
  "POST /api/redemptions/:id/refuse",
  "POST /api/redemptions/:id/withdraw",
  "POST /api/review/erasure/retry",
  "POST /api/wallet/send",
  "POST /api/webhooks/stripe",
  "PUT /api/admin/submissions/:id/status",
  "PUT /api/events/:id/time-poll",
  "PUT /api/events/:id/time-poll/vote",
];

const segmentsOf = (path: string): string[] => path.split("/").filter((s, i) => i > 0 || s !== "");

interface Pattern {
  method: string;
  segments: string[];
}

function parse(route: string): Pattern {
  const space = route.indexOf(" ");
  return { method: route.slice(0, space), segments: segmentsOf(route.slice(space + 1)) };
}

/** Every route that can move value: the derived table and the routes decided by hand as moving value. */
export function valueRoutesFound(): string[] {
  return Array.from(new Set([...Object.keys(VALUE_ROUTES_DERIVED), ...VALUE_DECIDED_BY_HAND.filter((d) => d.moves).map((d) => d.route)])).sort();
}

/** Every route the money rule names now. */
export function valueRoutesNamed(): string[] {
  return [...CLOSED_NOW].sort();
}

const NAMED: readonly Pattern[] = valueRoutesNamed().map(parse);

/**
 * Whether a call is one of the routes the money rule names now (CLOSED_NOW), by method and path. The path may be concrete
 * (`/api/redemptions/r1/confirm`) or a pattern with its own `:names` or a placeholder in their place.
 */
export function namesValueRoute(method: string, path: string): boolean {
  const m = String(method ?? "").toUpperCase();
  // Without regard to case, as Express matches a route (security fix, 28 Nov 2026).
  const got = segmentsOf(String(path ?? "")).map((s) => s.toLowerCase());
  return NAMED.some((p) => p.method === m && p.segments.length === got.length && p.segments.every((s, i) => s.startsWith(":") || s.toLowerCase() === got[i]));
}
