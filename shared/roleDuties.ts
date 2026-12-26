/**
 * WHAT A PERSON LOOKS AFTER IN A ROLE, read out of the words their application was decided on.
 *
 * One text (`seat_applications.deliverables`) holds everything the people deciding had to read: the person's aim, what
 * they will move, their goals, and under them the small print of the offer: how much they give, their time zone, when
 * they can start, what they wanted to talk about. My moon read every line of it as a duty, so somebody seated an hour
 * ago found "Commitment: 100%" and "Time zone: Europe/London" among the things they look after, each one marked as
 * resting soil.
 *
 * IT IS READ CLEAN HERE AND NEVER CUT WHERE IT IS WRITTEN. The proposal's record stays exactly as it was decided on,
 * which the final terms rely on, and people who were seated before this read right too.
 *
 * Two doors write that text, each in its own order:
 *
 *   the open form's card   `cardSummary`, shared/openProposalCard.ts
 *   the member's door      `doorDeliverables`, client/src/components/governance/roleApplicationType.ts
 *
 * The tests send a whole application through each door and read it back here, so a line added or reworded there fails a
 * test by name. A stored text keeps the words it was written with: when an opening below changes, keep the old one too.
 */
import { SUMMARY_MORE } from "./applyLimits";

/** Openings that say something about the offer, or about a season goal the page already lists under its own heading. */
const SMALL_PRINT = [
  "Time zone: ",
  "Usual times: ",
  "Earliest start: ",
  "Accepts the terms on offer.",
  "Serves the season goal: ",
  "Serves the village goal: ",
  SUMMARY_MORE,
] as const;

/** Opens the notes on the terms, one line for each setting and as many lines as the person wrote. */
const TALK = "Wants to talk about the terms:";

/** An older card named its season goals once, as a list under this line. */
const SEASON_GOALS_LIST = "Serves the season's goals:";

/** The labels that told the deciders one kind of line from another. The words after them are the person's own. */
const MOVE = "I'll move: ";
const GOAL = "Goal: ";
const LABELS = [MOVE, GOAL, "Aim: "] as const;

const BULLET = /^\s*(?:[-*•]|\d+[.)])\s*/;
const COMMITMENT = /^Commitment: \d{1,3}%$/;

const bare = (line: string): string => line.replace(BULLET, "").trim();

/** Two lines a person would call the same, whatever the spacing and the capitals. */
export const sameWords = (a: string, b: string): boolean => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/** "Publish the weekly view: done when every circle has read it. Moves: Clear books. By 2026-12-30" as its own words. */
function withoutTail(words: string): string {
  const by = /\. By \d{4}-\d{2}-\d{2}$/.exec(words);
  const undated = by ? words.slice(0, by.index) : words;
  const moves = undated.lastIndexOf(". Moves: ");
  return moves > 0 ? undated.slice(0, moves) : undated;
}

/**
 * One line in the person's own words: no bullet, no label, and a goal without the role goal and the date the deciders
 * read after it. Work tagged with a line before the lines were read clean is matched through this too.
 */
export function dutyWords(line: string): string {
  const words = bare(line);
  const label = LABELS.find((l) => words.startsWith(l));
  if (!label) return words;
  const own = words.slice(label.length).trim();
  return label === GOAL ? withoutTail(own) : own;
}

/**
 * The text without its notes on the terms. A note may run over several lines, so what follows one is still the note:
 *   on the card the terms come last, under the commitment, and nothing after them is work;
 *   the member's door writes the commitment after the terms, and the person's own list under it;
 *   before the commitment was asked, a blank line stood between the terms and that list.
 */
function withoutTermsNotes(lines: readonly string[]): string[] {
  const at = lines.findIndex((l) => bare(l).startsWith(TALK));
  if (at < 0) return [...lines];
  const before = lines.slice(0, at);
  const after = lines.slice(at + 1);
  const commitment = after.findIndex((l) => COMMITMENT.test(bare(l)));
  const blank = after.findIndex((l) => !l.trim());
  const resume = commitment >= 0 ? commitment + 1 : before.some((l) => COMMITMENT.test(bare(l))) || blank < 0 ? after.length : blank;
  return [...before, ...after.slice(resume)];
}

/**
 * The duties in an application's text, in the order the person wrote them: the aim, what they will move, their goals,
 * and anything they put in words of their own. `roleNames` are the roles the text may head a list with; a role renamed
 * since is still known by the card's own lines under it.
 */
export function dutiesFrom(text: string | null | undefined, roleNames: readonly string[] = []): string[] {
  const lines = withoutTermsNotes(String(text ?? "").split(/\r?\n/)).filter((l) => l.trim());
  const cardLine = (l: string | undefined): boolean => !!l && BULLET.test(l) && [MOVE, GOAL, "Serves the season goal: "].some((x) => bare(l).startsWith(x));
  const out: string[] = [];
  let inGoalsList = false;
  lines.forEach((line, i) => {
    const words = bare(line);
    const bulleted = BULLET.test(line);
    if (inGoalsList && bulleted) return;
    inGoalsList = words === SEASON_GOALS_LIST;
    if (inGoalsList || !words || COMMITMENT.test(words) || SMALL_PRINT.some((x) => words.startsWith(x))) return;
    if (!bulleted && (roleNames.some((n) => sameWords(n, words)) || cardLine(lines[i + 1]))) return;
    const own = dutyWords(line);
    if (own && !out.some((o) => sameWords(o, own))) out.push(own);
  });
  return out;
}
