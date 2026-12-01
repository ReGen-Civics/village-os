/**
 * A PERSON'S OWN WORDS FROM THEIR PROPOSAL, KEPT IN THEIR PROFILE (the lead, 1 Dec 2026; migration 0453).
 *
 * When a person is accepted, their own words from their proposal are COPIED into their own profile data: "this just
 * helps fill out their profile". From then on they are theirs: they edit them, and they choose, part by part, what
 * shows on their public profile. Every part starts private.
 *
 *   OWN WORDS ONLY   where they are based, their languages, their story (About you's facts), the three questions,
 *                    and Beyond the role. References and the background-check consent are other people's data and
 *                    stay on the application.
 *   A COPY           the application stays exactly as the deciders accepted it; an edit here never reaches it.
 *   FILLS, NEVER     a later acceptance fills only the parts still empty, so it never overwrites what they wrote.
 *   OVERWRITES
 *   NEVER JUDGED     nothing filters, ranks or scores anyone on these (shared/beyondTheRole.test.ts' scan covers them).
 */
import { ABOUT_BASED_MAX, ABOUT_LANGUAGES_MAX, ABOUT_STORY_MAX } from "./proposalAbout";
import { beyondOf, emptyBeyond, hasBeyond, parseBeyond, type BeyondAnswers } from "./beyondTheRole";
import { isExperienceYears, isLocationChoice, isWouldLive, type LocationChoice, type WouldLive } from "./proposalPlace";
import { looksLikePaymentDetails } from "./seatSettings";

export const JOINING_PARTS = ["about", "place", "beyond"] as const;
export type JoiningPart = (typeof JOINING_PARTS)[number];

export interface JoiningWords {
  /** About you's facts, the person's own. */
  about: { based: string; languages: string; story: string };
  /** The three questions (shared/proposalPlace.ts). The city and country is `about.based`. */
  place: { location: LocationChoice | null; experienceYears: number | null; wouldLive: WouldLive | null };
  beyond: BeyondAnswers;
}

/** Which parts the person shows on their public profile. Every part starts private. */
export type JoiningShown = Record<JoiningPart, boolean>;

export function emptyJoiningWords(): JoiningWords {
  return { about: { based: "", languages: "", story: "" }, place: { location: null, experienceYears: null, wouldLive: null }, beyond: emptyBeyond() };
}

export const ALL_PRIVATE: JoiningShown = { about: false, place: false, beyond: false };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Read stored words safely: anything missing or odd is empty, never invented. PURE. */
export function joiningWordsOf(raw: unknown): JoiningWords {
  const o = obj(raw);
  const about = obj(o.about);
  const place = obj(o.place);
  return {
    about: { based: str(about.based), languages: str(about.languages), story: str(about.story) },
    place: {
      location: isLocationChoice(place.location) ? place.location : null,
      experienceYears: isExperienceYears(place.experienceYears) ? place.experienceYears : null,
      wouldLive: isWouldLive(place.wouldLive) ? place.wouldLive : null,
    },
    beyond: beyondOf(o.beyond),
  };
}

/** Read the stored choice of what shows: anything but `true` is private. PURE. */
export function joiningShownOf(raw: unknown): JoiningShown {
  const o = obj(raw);
  return { about: o.about === true, place: o.place === true, beyond: o.beyond === true };
}

/**
 * The person's own words from a proposal: About you's facts and the three answers (stored together in `about`),
 * and Beyond the role. References and the check are not read here, so they cannot be copied. PURE.
 */
export function wordsFromProposal(src: { about?: unknown; beyond?: unknown }): JoiningWords {
  const a = obj(src.about);
  return joiningWordsOf({
    about: { based: str(a.based), languages: str(a.languages), story: str(a.story) },
    place: { location: a.location, experienceYears: a.experienceYears, wouldLive: a.wouldLive },
    beyond: src.beyond,
  });
}

/** Whether a part holds anything. */
export function partHasWords(w: JoiningWords, part: JoiningPart): boolean {
  if (part === "about") return [w.about.based, w.about.languages, w.about.story].some((s) => s.trim() !== "");
  if (part === "place") return w.place.location !== null || w.place.experienceYears !== null || w.place.wouldLive !== null;
  return hasBeyond(w.beyond);
}

export function hasJoiningWords(w: JoiningWords): boolean {
  return JOINING_PARTS.some((p) => partHasWords(w, p));
}

/**
 * A later acceptance: fill only the fields still empty, field by field, so nothing the person wrote or edited is
 * ever overwritten. PURE.
 */
export function fillEmpty(current: JoiningWords, incoming: JoiningWords): JoiningWords {
  const t = (a: string, b: string) => (a.trim() !== "" ? a : b);
  const n = <T>(a: T | null, b: T | null) => (a !== null ? a : b);
  return {
    about: { based: t(current.about.based, incoming.about.based), languages: t(current.about.languages, incoming.about.languages), story: t(current.about.story, incoming.about.story) },
    place: {
      location: n(current.place.location, incoming.place.location),
      experienceYears: n(current.place.experienceYears, incoming.place.experienceYears),
      wouldLive: n(current.place.wouldLive, incoming.place.wouldLive),
    },
    beyond: { grow: t(current.beyond.grow, incoming.beyond.grow), team: t(current.beyond.team, incoming.beyond.team), land: t(current.beyond.land, incoming.beyond.land), gift: t(current.beyond.gift, incoming.beyond.gift) },
  };
}

/** What the public profile shows: only the parts the person chose, and only those holding words. PURE. */
export function publicJoiningWords(w: JoiningWords, shown: JoiningShown): Partial<JoiningWords> {
  const out: Partial<JoiningWords> = {};
  for (const p of JOINING_PARTS) if (shown[p] && partHasWords(w, p)) (out as Record<string, unknown>)[p] = w[p];
  return out;
}

export const JOINING_WORDS_REFUSALS = {
  shape: "Your words arrive as the three parts.",
  tooLong: (what: string, max: number) => `${what} is too long. Keep it under ${max} characters.`,
  payment: "This looks like a bank or card number. Payment details are never stored in your profile.",
  choice: "Pick one of the choices offered.",
} as const;

export type ParsedJoiningEdit = { ok: true; words: JoiningWords; shown: JoiningShown } | { ok: false; field: string; error: string };

/**
 * The person's edit of their own words and what they show. PURE. Kept as written: refused when too long or
 * carrying payment details, never cut.
 */
export function parseJoiningEdit(raw: unknown): ParsedJoiningEdit {
  const o = obj(raw);
  if (!o.words || typeof o.words !== "object") return { ok: false, field: "words", error: JOINING_WORDS_REFUSALS.shape };
  const w = obj(o.words);
  const about = obj(w.about);
  const limits: Array<[keyof JoiningWords["about"], string, number]> = [
    ["based", "Where you are based", ABOUT_BASED_MAX],
    ["languages", "Your languages", ABOUT_LANGUAGES_MAX],
    ["story", "Your story with us", ABOUT_STORY_MAX],
  ];
  const outAbout = { based: "", languages: "", story: "" };
  for (const [k, label, max] of limits) {
    const v = about[k];
    if (v !== undefined && v !== null && typeof v !== "string") return { ok: false, field: `words.about.${k}`, error: JOINING_WORDS_REFUSALS.shape };
    const text = str(v);
    if (text.length > max) return { ok: false, field: `words.about.${k}`, error: JOINING_WORDS_REFUSALS.tooLong(label, max) };
    if (looksLikePaymentDetails(text)) return { ok: false, field: `words.about.${k}`, error: JOINING_WORDS_REFUSALS.payment };
    outAbout[k] = text;
  }
  const place = obj(w.place);
  const pick = <T>(v: unknown, ok: (x: unknown) => x is T, field: string): { ok: true; value: T | null } | { ok: false; field: string; error: string } =>
    v === undefined || v === null || v === "" ? { ok: true, value: null } : ok(v) ? { ok: true, value: v } : { ok: false, field, error: JOINING_WORDS_REFUSALS.choice };
  const location = pick(place.location, isLocationChoice, "words.place.location");
  if (!location.ok) return location;
  const years = pick(place.experienceYears, isExperienceYears, "words.place.experienceYears");
  if (!years.ok) return years;
  const wouldLive = pick(place.wouldLive, isWouldLive, "words.place.wouldLive");
  if (!wouldLive.ok) return wouldLive;
  const beyond = parseBeyond(w.beyond, "words.beyond");
  if (!beyond.ok) return beyond;
  return {
    ok: true,
    words: { about: outAbout, place: { location: location.value, experienceYears: years.value, wouldLive: wouldLive.value }, beyond: beyond.value },
    shown: joiningShownOf(o.shown),
  };
}
