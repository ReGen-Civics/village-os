/**
 * BEYOND THE ROLE (the lead, 1 Dec 2026): four optional prompts on a member's role proposal and on the member
 * door's seat application, after the roles are picked. "How your work serves the role we're asking is already
 * covered, but what is missing is how you might show up for the whole team and your own personal evolution and
 * our shared evolution and regenerative growth as well as the territory we're inhabiting."
 *
 *   KEPT AS WRITTEN    each answer is the person's own words, written or spoken, never rewritten or cut
 *   OPTIONAL           nothing is ever held for it, and an empty section reads as nothing at all
 *   NEVER JUDGED       nothing filters, ranks, scores or hides anyone on the answers or on whether they were
 *                      given (shared/beyondTheRole.test.ts holds every server reader to it)
 *   WHO READS IT       the people who decide the application, the welcoming role and the people asked
 *                      (`readsAboutThem`, server/routes/seatApplications.ts), and the person themselves,
 *                      read-only. Never another applicant, never an AI (server/lib/proposalAbout.privacy.test.ts),
 *                      never a notice, a tension, the decided words or the Hub outbox. Erased with the person.
 *
 * Stored inside JSON the rows already have: a role proposal's `body_json` (season.beyond) and a seat
 * application's `answers` (beyond), so there is no migration.
 */
import { looksLikePaymentDetails } from "./seatSettings";

export const BEYOND_KEYS = ["grow", "team", "land", "gift"] as const;
export type BeyondKey = (typeof BEYOND_KEYS)[number];
export type BeyondAnswers = Record<BeyondKey, string>;

/** How long one answer may be. A ramble fits; longer is refused, never cut (as OWN_WORDS_MAX). */
export const BEYOND_MAX = 4000;

/**
 * The platform's prompts, naming no village. The client draws them through its catalog, so a Spanish reader
 * reads them in Spanish (client/src/components/beyond/beyondWords.ts mirrors them, held equal by its test).
 * A village rewords any of them in Admin (`BEYOND_PROMPT_KEYS`), and its words are then read as written.
 */
export const BEYOND_PROMPTS: Record<BeyondKey, string> = {
  grow: "What do you want to grow in yourself through this work?",
  team: "How would you like to show up for the people beside you, and for how we grow together?",
  land: "What do you hope your work makes possible for the land and the community around us?",
  gift: "Is there a gift, craft or idea you'd love to bring beyond this role? A side project, a practice, something you'd start.",
};

/** The village's own wording for each prompt (shared/gameVariables.ts). Empty means the platform's prompt. */
export const BEYOND_PROMPT_KEYS: Record<BeyondKey, string> = {
  grow: "org.beyond_prompt_grow",
  team: "org.beyond_prompt_team",
  land: "org.beyond_prompt_land",
  gift: "org.beyond_prompt_gift",
};

/** The village's wording per prompt, or null where it keeps the platform's. `get` reads a setting ("" when unset). */
export function villagePromptsFrom(get: (key: string) => string): Record<BeyondKey, string | null> {
  const out = {} as Record<BeyondKey, string | null>;
  for (const k of BEYOND_KEYS) {
    const v = String(get(BEYOND_PROMPT_KEYS[k]) ?? "").trim();
    out[k] = v ? v : null;
  }
  return out;
}

export function emptyBeyond(): BeyondAnswers {
  return { grow: "", team: "", land: "", gift: "" };
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Read stored answers. A missing or non-string answer is empty, never invented. PURE. */
export function beyondOf(raw: unknown): BeyondAnswers {
  const o = isObject(raw) ? raw : {};
  const out = emptyBeyond();
  for (const k of BEYOND_KEYS) out[k] = typeof o[k] === "string" ? (o[k] as string) : "";
  return out;
}

/** Whether anything was written. Whitespace alone is nothing. */
export function hasBeyond(b: BeyondAnswers | null | undefined): boolean {
  return !!b && BEYOND_KEYS.some((k) => b[k].trim() !== "");
}

/** The answers a reader is shown: the written ones, or null when nothing was written (a reader then draws nothing). */
export function beyondForReader(raw: unknown): BeyondAnswers | null {
  const b = beyondOf(raw);
  return hasBeyond(b) ? b : null;
}

export const BEYOND_WORDS = {
  shape: "Beyond the role arrives as the four answers.",
  ownWords: "Write this in your own words.",
  tooLong: `Keep this to ${BEYOND_MAX} characters.`,
  /** The same sentence the role proposal uses (shared/roleProposals.ts PROPOSAL_WORDS.paymentInWords). */
  payment: "This looks like a bank or card number. Payment details are never stored in a proposal.",
} as const;

export type ParsedBeyond = { ok: true; value: BeyondAnswers } | { ok: false; field: string; error: string };

/**
 * Accept the four answers, or the first reason one cannot be kept. PURE. The text is not rewritten or trimmed:
 * an answer is kept exactly as written. `field` is the path the caller names it by (e.g. "season.beyond").
 */
export function parseBeyond(raw: unknown, field = "beyond"): ParsedBeyond {
  if (raw === null || raw === undefined) return { ok: true, value: emptyBeyond() };
  if (!isObject(raw)) return { ok: false, field, error: BEYOND_WORDS.shape };
  const out = emptyBeyond();
  for (const k of BEYOND_KEYS) {
    const v = raw[k];
    if (v === undefined || v === null) continue;
    if (typeof v !== "string") return { ok: false, field: `${field}.${k}`, error: BEYOND_WORDS.ownWords };
    if (v.length > BEYOND_MAX) return { ok: false, field: `${field}.${k}`, error: BEYOND_WORDS.tooLong };
    if (looksLikePaymentDetails(v)) return { ok: false, field: `${field}.${k}`, error: BEYOND_WORDS.payment };
    out[k] = v;
  }
  return { ok: true, value: out };
}
