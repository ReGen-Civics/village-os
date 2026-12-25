/**
 * One line per module saying what a visitor would be walking into.
 *
 * ── WHY THIS IS NOT `shared/modules.ts`'s `description` ───────────────────
 *
 * The registry already carries a sentence per module and this file is
 * deliberately not it. That one is founder-facing catalog copy for the Admin
 * Modules tab, and it reads like it: "Funds-bearing: read the legal card
 * before enabling", "Snapshot COLLECTION runs from the day this ships". A
 * person who has never signed in is owed a different sentence, and the
 * registry sentence would be the wrong one in front of them.
 *
 * The registry is also kept OUT of the client bundle on purpose (the Module
 * Library renders it server-side for exactly that reason), so importing it
 * here to reach one field would carry the whole catalog into main JS.
 *
 * ── WHAT A LINE MAY SAY (R56) ────────────────────────────────────────────
 *
 * State what is true, then get out of the way. A line names what is on the
 * other side and stops. It never says the surface is good, never says the
 * visitor is missing out, and never counts anything a village could feel
 * behind on (R55). "Gatherings with a time, a place, and a seat you can
 * take" is a description; "the heart of village life" is an argument.
 *
 * ── KEYED BY MODULE, OVERRIDDEN BY PAGE ──────────────────────────────────
 *
 * Several pages share one module id and are not the same surface: /places
 * and /village-map are both `map`, /propose and /decisions are both
 * `governance`. A module-level line would be false on one of each pair, so
 * `ModuleGate` takes a `behind` prop and those pages pass their own. The map
 * here is the default, never the only answer.
 *
 * `gateCopy.test.ts` walks every `<ModuleGate>` in the client and fails if a
 * caller has neither an entry here nor a `behind` of its own, so a new gated
 * page cannot quietly go back to saying nothing.
 */

// A value import of the runtime: the build compiles the English of a file that imports it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

/** Module id to the one line a signed-out reader gets. */
export const GATE_LINES: Record<string, MessageDescriptor> = {
  badges: msg({ message: "The skills members declare here, and the badges their finished work has earned them.", context: "sign-in gate, what is behind a module" }),
  canvas: msg({ message: "How this village governs itself, block by block on the Governance Canvas, and a workbook of the canvas to print.", context: "sign-in gate, what is behind a module" }),
  commerce:
    msg({ message: "What this project charges for and what it accepts: application fees, donations, deposits and memberships.", context: "sign-in gate, what is behind a module" }),
  comms:
    msg({ message: "The village's emails: reminders for gatherings you said yes to, letters you asked for, and one click to stop any kind.", context: "sign-in gate, what is behind a module" }),
  crowdpool: msg({ message: "The funding ring, the shelf of what is still needed, and the ledger of who has arrived.", context: "sign-in gate, what is behind a module" }),
  events: msg({ message: "Gatherings with a time, a place, and a seat you can take.", context: "sign-in gate, what is behind a module" }),
  exchange: msg({ message: "Buying this village's own tokens.", context: "sign-in gate, what is behind a module" }),
  feed: msg({ message: "The everyday stream: posts, gatherings, and the village's own milestones.", context: "sign-in gate, what is behind a module" }),
  forum: msg({ message: "Village conversations by topic, and the proposals that come out of them.", context: "sign-in gate, what is behind a module" }),
  protocols: msg({ message: "The village's checklists, the runs walked today, and who ticked each step.", context: "sign-in gate, what is behind a module" }),
  "gene-keys": msg({ message: "Your Gene Keys lines and how you work best, and the six lines your circle holds.", context: "sign-in gate, what is behind a module" }),
  camp: msg({ message: "The camp's page for its guests: what it is for, the days, and the schedule they are shaping together.", context: "sign-in gate, what is behind a module" }),
  rites: msg({ message: "Your card with every rite waiting or stamped, the member who walks beside you, and the ring of marks.", context: "sign-in gate, what is behind a module" }),
  "season-places": msg({ message: "Who takes part this season, the applications waiting on a pick, and each gathering's circles.", context: "sign-in gate, what is behind a module" }),
  "funding-rounds": msg({ message: "This season's funding round: the ideas members have shared, and the quests the village chose to fund.", context: "sign-in gate, what is behind a module" }),
  governance:
    msg({ message: "Proposals on their way to a vote, the ballots running today, and the outcome of every one that has closed.", context: "sign-in gate, what is behind a module" }),
  health: msg({ message: "This village's vital signs, cycle by cycle.", context: "sign-in gate, what is behind a module" }),
  "hidden-map": msg({ message: "The places members have logged, which opens to you once others have vouched for your own.", context: "sign-in gate, what is behind a module" }),
  introductions: msg({ message: "What members say they are looking for, and the introductions waiting on a yes.", context: "sign-in gate, what is behind a module" }),
  journal:
    msg({ message: "Your own morning and evening pages, a weekly pulse, call debriefs, and a kind road for feedback. Only you read what you write.", context: "sign-in gate, what is behind a module" }),
  library: msg({ message: "The village's shared tools and goods, and what is on the shelf today.", context: "sign-in gate, what is behind a module" }),
  map: msg({ message: "The living org chart: the circles, the roles that orbit them, and who holds each role.", context: "sign-in gate, what is behind a module" }),
  messaging: msg({ message: "Private conversations between members, one to one or in a named group.", context: "sign-in gate, what is behind a module" }),
  network: msg({ message: "The needs and offers this village shares with the villages it listens to.", context: "sign-in gate, what is behind a module" }),
  sessions:
    msg({ message: "A circle's calls, held live: who is arriving, the agenda, decisions by consent, and who holds each action, kept for those who were there.", context: "sign-in gate, what is behind a module" }),
  stays: msg({ message: "Rooms on this land, what a night costs, and how to book one.", context: "sign-in gate, what is behind a module" }),
  tools: msg({ message: "One place to find the chat, the documents, and the governance space this village runs on.", context: "sign-in gate, what is behind a module" }),
};

/**
 * Lines a PAGE owns because its module id covers more than one surface.
 * Exported so the test can accept a caller that passes one of these.
 */
export const PAGE_GATE_LINES = {
  places: msg({ message: "Every place on this land somebody has photographed, and the pictures they took of it.", context: "sign-in gate, what is behind one page" }),
  propose: msg({ message: "The walk that takes a proposal from its first sentence to a ballot the village can vote on.", context: "sign-in gate, what is behind one page" }),
  seasonPlans: msg({ message: "Each member's plan for the season: the roles they keep, hand back or ask for, and what they will do.", context: "sign-in gate, what is behind one page" }),
} as const;

/** The line for a module, or null when there is nothing true to say. */
export function gateLine(moduleId?: string): string | null {
  if (!moduleId) return null;
  const line = GATE_LINES[moduleId];
  return line ? i18n._(line) : null;
}

/**
 * "A, B and C" with no serial comma, the house list shape. Used for the
 * names of what a reader can still reach.
 */
export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
