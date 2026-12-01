/**
 * THREE QUESTIONS ON EVERY PROPOSAL (the lead, 30 Nov 2026: "Yes love all your suggestions. Let's get it done"):
 * where the person lives, how many years they have done this kind of work, and whether they would want to live in the
 * village themselves. Asked on the role proposal form, a member's seat proposal and Work with us.
 *
 *   location        "nearby" | "moving" | "not_nearby", with the city and country in the about block's own `based` box
 *   experienceYears 0 to 20, where 20 means twenty or more
 *   wouldLive       "yes" | "later" | "no"
 *
 * Stored in the proposal's own body (`about`), so no table changes. A proposal made before the questions existed
 * reads as NOT ASKED (`null` here, "Not asked" in words), never as blank and never as a guess.
 *
 * THE GUARDRAIL, in the lead's words: "these answers are only shown to the people reviewing. The platform never
 * filters, ranks or hides anyone on them by itself." Nothing in the platform orders, scores or drops a proposal on
 * these answers; a filter a reviewer chooses for themselves is theirs. They never reach an AI
 * (shared/proposalAbout.ts `AI_SAFE_PROPOSAL_FIELDS` names roles, why and aim only).
 */

export const LOCATION_CHOICES = ["nearby", "moving", "not_nearby"] as const;
export type LocationChoice = (typeof LOCATION_CHOICES)[number];

export const WOULD_LIVE_CHOICES = ["yes", "later", "no"] as const;
export type WouldLive = (typeof WOULD_LIVE_CHOICES)[number];

/** The slider's top: 20 reads "20 or more". */
export const EXPERIENCE_MAX = 20;

export const isLocationChoice = (v: unknown): v is LocationChoice => typeof v === "string" && (LOCATION_CHOICES as readonly string[]).includes(v);
export const isWouldLive = (v: unknown): v is WouldLive => typeof v === "string" && (WOULD_LIVE_CHOICES as readonly string[]).includes(v);
export const isExperienceYears = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= EXPERIENCE_MAX;

/** What a proposal stores in its `about` block. Each absent on a proposal made before the questions. */
export interface PlaceStored {
  location?: LocationChoice;
  experienceYears?: number;
  wouldLive?: WouldLive;
}

/**
 * What the reviewers' reads carry (the Gate's card among them), as the shape the Gate lane draws:
 * `location: { choice, place }`, `experienceYears`, `wouldLive`. Null is "Not asked".
 */
export interface PlaceAnswers {
  location: { choice: LocationChoice; place: string } | null;
  experienceYears: number | null;
  wouldLive: WouldLive | null;
}

/** The answers as a reviewer reads them, from a stored `about` block of any age. Never throws. */
export function placeAnswersOf(about: unknown): PlaceAnswers {
  const o = about && typeof about === "object" && !Array.isArray(about) ? (about as Record<string, unknown>) : {};
  const place = typeof o.based === "string" ? o.based.trim() : "";
  return {
    location: isLocationChoice(o.location) ? { choice: o.location, place } : null,
    experienceYears: isExperienceYears(o.experienceYears) ? o.experienceYears : null,
    wouldLive: isWouldLive(o.wouldLive) ? o.wouldLive : null,
  };
}

/** The three answers from a form's body: each kept when it is one of its values, dropped when absent. A wrong value is refused. */
export function parsePlace(raw: unknown): { ok: true; value: PlaceStored } | { ok: false; field: "location" | "experienceYears" | "wouldLive"; error: string } {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const value: PlaceStored = {};
  if (o.location !== undefined && o.location !== null && o.location !== "") {
    if (!isLocationChoice(o.location)) return { ok: false, field: "location", error: PLACE_WORDS.en.refusal.location };
    value.location = o.location;
  }
  if (o.experienceYears !== undefined && o.experienceYears !== null) {
    if (!isExperienceYears(o.experienceYears)) return { ok: false, field: "experienceYears", error: PLACE_WORDS.en.refusal.experienceYears };
    value.experienceYears = o.experienceYears;
  }
  if (o.wouldLive !== undefined && o.wouldLive !== null && o.wouldLive !== "") {
    if (!isWouldLive(o.wouldLive)) return { ok: false, field: "wouldLive", error: PLACE_WORDS.en.refusal.wouldLive };
    value.wouldLive = o.wouldLive;
  }
  return { ok: true, value };
}

/** The years as words: "Under a year", "1 year", "7 years", "20 or more years". */
export function yearsWords(lang: "en" | "es", n: number): string {
  if (lang === "es") return n >= EXPERIENCE_MAX ? `${EXPERIENCE_MAX} años o más` : n === 0 ? "Menos de un año" : n === 1 ? "1 año" : `${n} años`;
  return n >= EXPERIENCE_MAX ? `${EXPERIENCE_MAX} or more years` : n === 0 ? "Under a year" : n === 1 ? "1 year" : `${n} years`;
}

/**
 * The words a reviewer reads, for the server's own pages and letters (the client draws its own through the catalog,
 * with the same English). `village` is the brand's name, never typed here.
 */
export const PLACE_WORDS = {
  en: {
    notAsked: "Not asked",
    location: { nearby: "Lives nearby", moving: "Planning to move nearby", not_nearby: "Doesn't plan to live nearby" } satisfies Record<LocationChoice, string>,
    wouldLive: { yes: "Would love to live here", later: "Maybe later", no: "Wants to help, not live here" } satisfies Record<WouldLive, string>,
    refusal: {
      location: "Choose where you live: nearby, planning to move nearby, or not planning to live nearby.",
      experienceYears: "Say how many years you've done this kind of work, from 0 to 20 or more.",
      wouldLive: "Say whether you'd want to live in the village yourself.",
    },
  },
  es: {
    notAsked: "No se preguntó",
    location: { nearby: "Vive cerca", moving: "Planea mudarse cerca", not_nearby: "No planea vivir cerca" } satisfies Record<LocationChoice, string>,
    wouldLive: { yes: "Le encantaría vivir aquí", later: "Quizás más adelante", no: "Quiere ayudar, sin vivir aquí" } satisfies Record<WouldLive, string>,
    refusal: {
      location: "Elija dónde vive: cerca, planea mudarse cerca, o no planea vivir cerca.",
      experienceYears: "Diga cuántos años ha hecho este tipo de trabajo, de 0 a 20 o más.",
      wouldLive: "Diga si querría vivir en la aldea usted.",
    },
  },
} as const;
