/**
 * The sentences the powers page says (0098). Pure, so they are testable.
 *
 * The page's whole job is to answer "who looks after this?" in words a member
 * would use out loud, and to answer it identically for a village holding one
 * power and a village holding every one. The R55 rules live in the page's own
 * header; what lives here is the wording, because wording is the part that
 * drifts and the part a test can hold still.
 */
import { i18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";

export interface PowerHolderRow {
  roleName: string;
  byBallot: boolean;
  people: string[];
}

export interface PowerRow {
  capability: string;
  title: string;
  surface: string;
  consequence: string;
  /** Whether this power is one that can move to a role at all. */
  movable: boolean;
  heldBy: PowerHolderRow | null;
  /** Before the village holds it: who holds it today through a role, as "Role (FirstName)". */
  heldToday?: string[];
  /** The stage that gives it to every member, by its name. */
  stage?: string | null;
  /** The family it belongs to, by what it does (shared/powerBoard.ts). */
  family?: string;
  /** What a village usually does with it at launch. */
  guidance?: string;
  /** Where a suggested change goes. */
  suggestionsGoTo?: "holders" | "vote";
}

/** Names as a person would say them out loud. */
export function namesSentence(people: readonly string[]): string {
  if (people.length === 0) return "";
  if (people.length === 1) return people[0];
  if (people.length === 2) return `${people[0]} and ${people[1]}`;
  return `${people.slice(0, -1).join(", ")} and ${people[people.length - 1]}`;
}

/**
 * WHO HOLDS THIS, in one sentence.
 *
 * Three states and no fourth: the village holds it and people sit there, the
 * village holds it and the seats are empty, or the scaffolding is looking
 * after it.
 *
 * The empty-seat sentence is the one worth defending. A village that took a
 * power on and never seated anybody has a real problem, and the honest thing
 * is to say so plainly and then stop. It carries no exclamation and no call
 * to action: a fact is a fact, and a warning is an argument.
 */
export function holderSentence(power: PowerRow): string {
  if (power.heldBy) {
    const who = power.heldBy.roleName;
    if (power.heldBy.people.length === 0) {
      return i18n._(msg({ message: `${who} holds this, and nobody is sitting there yet.`, context: "powers, who holds a power, the role has no holder yet" }));
    }
    // The house form, Rye 2026-10-30: the role first, the holders' first names in parentheses.
    return i18n._(msg({ message: `${who} (${namesSentence(power.heldBy.people)}) holds this.`, context: "powers, who holds a power, a role and its holders" }));
  }
  // Role powers (2026-11-05): a power a role carries is held by that role's
  // holders today, for the stewards, and saying the panel has it would be false.
  const today = power.heldToday ?? [];
  if (today.length) {
    const names = namesSentence(today);
    return i18n._(msg({ message: `${names} ${plural(today.length, { one: "holds", other: "hold" })} this today, for the stewards.`, context: "powers, who holds a power, the holders of a role it carries" }));
  }
  if (power.stage) return i18n._(msg({ message: `Everyone at the ${power.stage} stage or past it holds this.`, context: "powers, who holds a power, held by a stage" }));
  if (power.movable) return i18n._(msg({ message: "The admin panel looks after this one. It is one the village can take on.", context: "powers, who holds a power, the panel holds it and the village could take it on" }));
  return i18n._(msg({ message: "The admin panel looks after this one.", context: "powers, who holds a power, the panel holds it" }));
}

/**
 * SAY THE USUAL ONCE (admin phone pass, 7 Dec 2026). Most cards on the page
 * read the same two lines: the admin panel looks after it and the village can
 * take it on, and a suggested change goes to a vote. Repeated on every card,
 * they buried the line that differs. The page now says the usual once, above
 * the list, and a card carries only what is not the usual. Every card reads
 * the same way whoever holds what (R55): which line shows is the row's own
 * fact, never a count off the list.
 */
export function heldTheUsualWay(power: PowerRow): boolean {
  return !power.heldBy && !(power.heldToday ?? []).length && !power.stage;
}

/** The card's holder line, or null when the row is held the usual way the page says once at the top. */
export function holderLine(power: PowerRow, visitor: boolean): string | null {
  if (!heldTheUsualWay(power)) return visitor ? visitorHolderSentence(power) : holderSentence(power);
  if (power.movable) return null;
  return visitor
    ? i18n._(msg({ message: "The village's administrators keep this one for now.", context: "powers card, for a visitor, the administrators keep a power for now" }))
    : i18n._(msg({ message: "This one stays with the admin panel for now.", context: "powers card, the admin panel keeps a power for now" }));
}

/** The card's suggestion line, or null when it goes to a vote, the usual the page says once. */
export function suggestionLine(power: PowerRow): string | null {
  return power.suggestionsGoTo === "holders" ? suggestionSentence(power) : null;
}

/** Where a suggested change to this power goes, in one sentence. */
/**
 * The same fact for a visitor, in plain words (public launch, 24 Nov 2026).
 * A stranger does not know what "the admin panel" is and should not have to:
 * the panel is the village's administrators, so the sentence says that. Every
 * branch says the same thing holderSentence says, true to the row; only the
 * vocabulary changes. Still no count, no order by held, no pace (R55).
 */
export function visitorHolderSentence(power: PowerRow): string {
  if (power.heldBy) {
    const who = power.heldBy.roleName;
    if (power.heldBy.people.length === 0) return i18n._(msg({ message: `This sits with the ${who} role, which is open for now.`, context: "powers, for a visitor, the role has no holder yet" }));
    return i18n._(msg({ message: `${who} (${namesSentence(power.heldBy.people)}) looks after this.`, context: "powers, for a visitor, a role and its holders" }));
  }
  const today = power.heldToday ?? [];
  if (today.length) {
    const names = namesSentence(today);
    return i18n._(msg({ message: `${names} ${plural(today.length, { one: "looks", other: "look" })} after this today.`, context: "powers, for a visitor, the holders of a role it carries" }));
  }
  if (power.stage) return i18n._(msg({ message: `Every member from the ${power.stage} stage on shares this.`, context: "powers, for a visitor, held by a stage" }));
  if (power.movable) return i18n._(msg({ message: "The village's administrators look after this for now. The village can take it on by its own decision.", context: "powers, for a visitor, the administrators hold it and the village could take it on" }));
  return i18n._(msg({ message: "The village's administrators look after this.", context: "powers, for a visitor, the administrators hold it" }));
}

export function suggestionSentence(power: PowerRow): string {
  return power.suggestionsGoTo === "holders"
    ? i18n._(msg({ message: "A suggested change to this goes to its holders to review.", context: "powers, where a suggested change goes, to the holders" }))
    : i18n._(msg({ message: "A suggested change to this goes to a village vote.", context: "powers, where a suggested change goes, to a vote" }));
}

/**
 * The powers in their families, in the families' own order and the server's
 * own order inside each. A family is what a power DOES, so this groups the
 * same way for a village holding none of them and one holding every one: it
 * never reads who holds what.
 */
export function inFamilies<T extends { family?: string }>(
  powers: readonly T[],
  families: ReadonlyArray<{ id: string; title: string }>,
): Array<{ id: string; title: string; powers: T[] }> {
  return families
    .map((f) => ({ ...f, powers: powers.filter((p) => p.family === f.id) }))
    .filter((f) => f.powers.length > 0);
}
