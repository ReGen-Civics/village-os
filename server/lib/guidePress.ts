/**
 * WHAT A PERSON READS BEFORE A PRESS THAT IS THEIRS ALONE (the overseer, 28 Nov 2026).
 *
 * Some acts are the press itself: a publish, opening a vote, a send, a
 * person's own word, an undo, a retirement (`personPresses`,
 * shared/adminActs/types.ts). The guide never does one. She may NAME one, and
 * the dock is then handed a card that says what pressing it does, before the
 * press: what it moves, who is told, and where the person presses it.
 *
 * ── ONLY WHAT THE SERVER READ ──────────────────────────────────────────────
 *
 * The model's answer may carry `press: {"act": "<id>"}`, and nothing else of
 * it is read. The id must be an act of the registry that says a person
 * presses it. Every word on the card is the registry's, or was read here:
 *
 *   title, tells        the act's own entry, held to the act's handler by
 *                       shared/adminActsPresses.test.ts
 *   consequence         what the press moves. For publishing an org chart
 *                       draft it is computed now, from every open draft and
 *                       each circle's real balance (`openDraftSweeps`,
 *                       ./orgDraftDecide.ts): one line for each balance a
 *                       draft would sweep, with the amount and where it goes.
 *                       The destination is the sweep's own
 *                       (`dormancyDestination`, ./circleTreasury.ts), never
 *                       typed here. A draft that retires an empty circle, or
 *                       changes a circle without retiring it, has no line.
 *                       Then the act's own line, where it has one that is true
 *                       of every press (`moves.line`).
 *   href                the registry's address for the act (`actHref`)
 *
 * So a model fooled into saying that nothing moves, or into naming another
 * destination, changes nothing on the card: no amount, no place and no
 * sentence of its is read.
 *
 * ── THE VOICE ──────────────────────────────────────────────────────────────
 *
 * The consequence lines are the Ledger's: the fact, the amount, where it
 * goes. They are never the guide's words, and the dock draws them above the
 * way to the control, so a person reads them before they press.
 *
 * ── ITS LIMIT ──────────────────────────────────────────────────────────────
 *
 * The card is made when the answer names the act. An answer that names no act
 * gets no card, and the reply beside it is the model's own words.
 *
 * It writes nothing, and it is never a gate.
 */
import { ADMIN_ACTS, actHref, adminAct, type AdminAct } from "../../shared/adminActs";
import type { HelperPress } from "../../shared/adminHelper";
import { sweepForecastWords } from "./circleTreasury";
import type { DraftSweep } from "./orgDraftDecide";

/** Publishing an org chart draft: the one press whose consequence is read from the drafts and the balances. */
export const PUBLISH_ORG_DRAFT = "hall.org-drafts.publish";

/** How many consequence lines one card carries before it says how many more there are. */
export const PRESS_MAX_LINES = 8;

/** The server's own sentences on a press card: plain, and never the guide's voice. */
export const PRESS_WORDS = {
  unread: "What publishing would move could not be read just now. Read each draft before it is published.",
  more: (n: number) => `${n} more ${n === 1 ? "balance" : "balances"} would move. Read each draft before it is published.`,
};

export interface PressDeps {
  /** What publishing each open org chart draft would sweep, read from the drafts and the circles' real balances. */
  draftSweeps(): Promise<DraftSweep[]>;
}

/** Every act a person presses, as the registry holds them. */
export const PRESSED_ACTS: readonly AdminAct[] = ADMIN_ACTS.filter((a) => a.personPresses);

/** The act an answer named, when it is one a person presses. Only `act` is read, and only as an address in the registry. */
export function pressedAct(raw: unknown): AdminAct | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const id = (raw as { act?: unknown }).act;
  if (typeof id !== "string" || id.length > 80) return null;
  const a = adminAct(id.trim());
  return a?.personPresses ? a : null;
}

/** A draft's title as a label beside its line: one line of text, clipped. It is data, and never part of the sentence. */
const label = (title: string): string => title.replace(/\s+/g, " ").trim().slice(0, 80);

/** One balance a draft would sweep, as the line a person reads before they publish it. */
export function draftSweepLine(s: DraftSweep): HelperPress["consequence"][number] {
  return {
    about: label(s.draftTitle) || null,
    line: `Publishing this draft retires ${s.circleName}. ${sweepForecastWords({ name: s.circleName, tokenSlug: s.tokenSlug, heldMinor: s.heldMinor, destination: s.destination })}`,
  };
}

/**
 * The presses whose consequence is read when a person asks, by the act's id. An act whose handler can sweep a
 * dormant circle and that types no line of its own must be here (shared/adminActsPresses.test.ts, the retirement
 * path), so no press that sweeps a balance is ever shown without one.
 */
export const PRESS_FORECASTS: Readonly<Record<string, (deps: PressDeps) => Promise<HelperPress["consequence"]>>> = {
  [PUBLISH_ORG_DRAFT]: async (deps) => {
    const sweeps = await deps.draftSweeps();
    const lines = sweeps.slice(0, PRESS_MAX_LINES).map(draftSweepLine);
    return sweeps.length > PRESS_MAX_LINES ? [...lines, { about: null, line: PRESS_WORDS.more(sweeps.length - PRESS_MAX_LINES) }] : lines;
  },
};

/**
 * The card for the act an answer named, or null. A read that fails says so in the server's own sentence: the card
 * never reads as "nothing moves" because the balances could not be reached.
 */
export async function buildPress(raw: unknown, deps: PressDeps): Promise<HelperPress | null> {
  const a = pressedAct(raw);
  if (!a) return null;
  const consequence: HelperPress["consequence"] = [];
  const forecast = PRESS_FORECASTS[a.id];
  if (forecast) {
    try {
      consequence.push(...(await forecast(deps)));
    } catch (e) {
      console.error("[guide] what a press would move could not be read:", a.id, e);
      consequence.push({ about: null, line: PRESS_WORDS.unread });
    }
  }
  if (a.moves?.line) consequence.push({ about: null, line: a.moves.line });
  return {
    act: a.id,
    title: a.title,
    consequence,
    tells: a.tells?.line ?? "",
    href: actHref(a),
  };
}

/** What both answerers are told about a press, and the shape of `press` in the answer. Told only under the wide rules. */
export function pressPromptLines(): { rule: string; shape: string } {
  const acts = PRESSED_ACTS.map((a) => `${a.id} (${a.title})`).join(", ");
  return {
    rule: `- Some acts are a person's press, and you never do them. When the admin asks about one, answer with "press" naming it, by itself, and say in your reply that it is theirs to press. Admin then shows them what pressing it moves and who is told, read from the village's own records. Never say yourself what it moves, how much, or where it goes. The acts, by id: ${acts}.`,
    shape: '"press": null or {"act": "<the id of one of those acts>"}',
  };
}
