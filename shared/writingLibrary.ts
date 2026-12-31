/**
 * THE VILLAGE'S LIBRARY OF WRITING CHOICES (docs/EDIT_WORDS_SPEC.md section 14; asked for on 31 Dec 2026: a history of every
 * change of wording, and a library of the village's writing choices to teach a writing style from).
 *
 * One choice is one change a person made: what the words said, what they say now, where, in which language, and why when the
 * person said. It is read from two places that already hold it: `ui_word_changes` for the app's own sentences (since 5 Dec
 * 2026) and `village_word_changes` for the village's records.
 *
 * WHAT NEVER LEAVES IN THE FILE. Who made a change. Words that only invited people or investors read (`isKeptPrivate`). A
 * sentence a model wrote, which teaches nobody how the village writes. A change that was taken back. Pure, so it is tested alone.
 */

export interface WritingChoice {
  kind: "app" | "village";
  /** The message's id, or the piece of the record. */
  ref: string;
  where: string;
  locale: string;
  before: string;
  after: string;
  reason: string;
  /** ISO time. */
  at: string;
}

/** Pieces of records that only people the village let in can read. They stay in the history, and out of the file. */
const PRIVATE_PLACES = ["camp:", "investor:", "page:journey-investor:"] as const;
export const isKeptPrivate = (placeId: string): boolean => PRIVATE_PLACES.some((p) => placeId.startsWith(p));

/** The parts of the save the server keeps, and the most each holds. */
export const CHOICE_LIMITS = { place: 190, name: 300, words: 20_000, reason: 400 } as const;

const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

/**
 * The choices that still stand, oldest first. For one piece of words, a change that a later one took straight back to what it
 * said before is not a choice, and neither half of that pair is kept.
 */
export function standingChoices(choices: readonly WritingChoice[]): WritingChoice[] {
  const byPlace = new Map<string, WritingChoice[]>();
  for (const c of [...choices].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))) {
    if (same(c.before, c.after)) continue;
    const key = `${c.kind} ${c.ref} ${c.locale}`;
    const kept = byPlace.get(key) ?? [];
    const last = kept[kept.length - 1];
    if (last && same(last.before, c.after) && same(last.after, c.before)) kept.pop();
    else kept.push(c);
    byPlace.set(key, kept);
  }
  return Array.from(byPlace.values())
    .flat()
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/**
 * The file: one JSON object a line (JSON Lines), which every tool that trains or prompts a model reads. `before` and `after`
 * are the pair such a tool calls rejected and chosen.
 */
export function libraryFile(choices: readonly WritingChoice[]): string {
  return standingChoices(choices.filter((c) => !(c.kind === "village" && isKeptPrivate(c.ref))))
    .map((c) => JSON.stringify({ before: c.before, after: c.after, why: c.reason || null, where: c.where, language: c.locale, kind: c.kind, date: c.at.slice(0, 10) }))
    .map((l) => `${l}\n`)
    .join("");
}
