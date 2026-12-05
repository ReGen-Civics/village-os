/**
 * THANKS IN TOKENS FOR THE FIX DESK, the pure half (docs/FIX_DESK_SPEC.md section 7a, "Thanks in tokens").
 *
 * The founder's words, Rye, 4 Dec 2026, which are the whole authority for this piece:
 *   "Also we want to track who's giving fixes/feature requests and which ones are accepted so that we can give them
 *    tokens for helping evolve it."
 *   "1. Only send tokens when confirmed, token sending is in the store with a list of which accounts did what changes
 *    and how many total tokens (so I can confirm a total amount for an account or piecemeal)"
 *   "2. Let's start simple with 1 token for small fixes 5 for medium and 10 for large with a setting in the store for
 *    me to edit these numbers and you decide what is small vs med vs large."
 *   "3. Yes all with the small." (people who reported the same thing are thanked too, with the small amount)
 *   "2. Let's pay in gratitude for now but have a selector in the store to decide what to pay in."
 *   "Let's have the village mint it from a Game Builder account so their things i "Game builder thanks you for your
 *    feedback abc, about what they did""
 *
 * Here: the three sizes and the one rule that turns a fix's measure into a size, which size a report counts as and who
 * said so, the amount a person is owed, the idempotency key a thanks posts under, the Game Builder's sentences, and the
 * shapes the Store's view reads. Pure: no I/O, no clock.
 */

export const FIX_SIZES = ["small", "medium", "large"] as const;
export type FixSize = (typeof FIX_SIZES)[number];
export const isFixSize = (v: unknown): v is FixSize => typeof v === "string" && (FIX_SIZES as readonly string[]).includes(v);

/** Who set a report's size. `none` is a report nobody sized, which counts as small and says so. */
export const SIZE_BY = ["person", "builder", "judge", "none"] as const;
export type SizeBy = (typeof SIZE_BY)[number];

/**
 * THE GREEN ALLOW-LIST'S BOUNDS (docs/FIX_DESK_SPEC.md section 8.5): client files only, at most 8 files and 150 changed
 * lines. Large is past 20 files or 600 lines, or carries a migration. Everything between is medium.
 */
export const SMALL_MAX_FILES = 8;
export const SMALL_MAX_LINES = 150;
export const LARGE_OVER_FILES = 20;
export const LARGE_OVER_LINES = 600;

/** A fix's own measure, as a builder reports it. `clientOnly` is null when nobody said whether every file was a client file. */
export interface FixMeasure {
  files: number;
  lines: number;
  migration: boolean;
  clientOnly: boolean | null;
}

/**
 * THE ONE RULE: a fix's measure as a size, or null when the measure cannot decide between small and medium (the
 * measure fits small's numbers but nobody said whether it touched only client files). The builders' lane calls this
 * with the diff in hand, where `clientOnly` is known, and stores the answer with `size_by = 'builder'`.
 *
 *   large   more than 20 files, or more than 600 changed lines, or a migration
 *   small   at most 8 files and at most 150 changed lines, client files only, no migration
 *   medium  everything between
 */
export function sizeFromMeasure(m: FixMeasure): FixSize | null {
  const files = Math.max(0, Math.floor(Number(m.files) || 0));
  const lines = Math.max(0, Math.floor(Number(m.lines) || 0));
  if (m.migration || files > LARGE_OVER_FILES || lines > LARGE_OVER_LINES) return "large";
  const fitsSmall = files <= SMALL_MAX_FILES && lines <= SMALL_MAX_LINES;
  if (!fitsSmall) return "medium";
  if (m.clientOnly === true) return "small";
  if (m.clientOnly === false) return "medium";
  return null;
}

/** A report's size as stored, with what the builder measured. */
export interface StoredSize {
  size: string | null;
  sizeBy: string | null;
  fixFiles: number | null;
  fixLines: number | null;
  fixMigration: boolean | null;
}

/**
 * WHICH SIZE A REPORT COUNTS AS, AND WHO SAID SO, in this order:
 *   1. a size a person set is final;
 *   2. a builder's measure: its stored size when the builder stored one, else the size the measure decides on its own
 *      (a measure that cannot decide between small and medium falls through to the judge);
 *   3. the judge's size;
 *   4. nothing: small, and the view says nobody sized it.
 */
export function effectiveSize(s: StoredSize): { size: FixSize; by: SizeBy } {
  if (s.sizeBy === "person" && isFixSize(s.size)) return { size: s.size, by: "person" };
  if (s.sizeBy === "builder" && isFixSize(s.size)) return { size: s.size, by: "builder" };
  if (s.fixFiles !== null && s.fixLines !== null) {
    const measured = sizeFromMeasure({ files: s.fixFiles, lines: s.fixLines, migration: !!s.fixMigration, clientOnly: null });
    if (measured) return { size: measured, by: "builder" };
  }
  if (isFixSize(s.size)) return { size: judgeCap(s.size), by: "judge" };
  return { size: "small", by: "none" };
}

/** The judge's size for a lane (green is always small; yellow is the model's word or medium; red and feelings get none). */
export function judgeSizeFor(lane: string | null, kind: string, said: unknown): FixSize | null {
  if (kind === "feedback") return null;
  if (lane === "green") return "small";
  if (lane === "yellow") return said === "small" ? "small" : "medium";
  return null;
}

/**
 * THE JUDGE ALONE NEVER REACHES LARGE (the coordinator's review, 4 Dec 2026). A judge reads words, never the change,
 * so its word is capped at medium; only a builder's measure or a person's press makes a fix large.
 */
export const judgeCap = (size: FixSize): FixSize => (size === "large" ? "medium" : size);

/** The dials, whole tokens. 0 means nothing is sent for that size: caps fail closed. */
export const THANKS_DIALS = {
  small: "feedback.thanks_small",
  medium: "feedback.thanks_medium",
  large: "feedback.thanks_large",
  token: "feedback.thanks_token",
  gratitudeMoonCap: "feedback.thanks_gratitude_moon_cap",
} as const;

export const THANKS_AMOUNT_MAX = 1000;

export interface ThanksAmounts {
  small: number;
  medium: number;
  large: number;
}

/** A dial's value as a whole amount: anything that is not a whole number of zero or more reads as 0. */
export function wholeAmount(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(THANKS_AMOUNT_MAX, Math.floor(n)) : 0;
}

/** Whether a person reported the root, or reported the same thing again. */
export type ThanksRole = "reported" | "also_reported";

/**
 * WHAT ONE PERSON IS OWED FOR ONE REPORT. The root's own reporter: the amount for the root's size. Someone who reported
 * the same thing: the small amount ("3. Yes all with the small.").
 */
export function amountOwed(role: ThanksRole, size: FixSize, amounts: ThanksAmounts): number {
  return wholeAmount(role === "also_reported" ? amounts.small : amounts[size]);
}

/** The ledger's idempotency key for one thanks: one per (report, person), on every path and whatever the token. */
export const thanksKey = (reportId: string, userId: string): string => `fix_thanks:${reportId}:${userId}`;

/** A thanks key read back into its two ids, or null when it is not exactly one. */
export function parseThanksKey(key: string | null | undefined): { reportId: string; userId: string } | null {
  const m = /^fix_thanks:([^:\s]+):([^:\s]+)$/.exec(String(key ?? ""));
  return m ? { reportId: m[1], userId: m[2] } : null;
}

/** The ledger source of a thanks in a minted token, through the hand-mint's door. */
export const FIX_THANKS_SOURCE = "fix_thanks";

/** The token thanks are paid in by default: Gratitude ("Let's pay in gratitude for now"). */
export const THANKS_GRATITUDE = "gratitude";

/**
 * WHO GIVES A THANKS IN GRATITUDE (Rye, 4 Dec 2026: "Let's have the village mint it from a Game Builder account").
 * NOT A MEMBER ROW: the giver id is a system identity, in the `sys:` shape the ledger's own accounts use, written only
 * as `gratitude_log.from_id` on the Game Builder's thanks. No row in `users` carries it, so it can never sign in,
 * vote, hold a seat or a power, be counted as a member, be erased, or receive anything. A surface that shows a giver
 * and finds no member for this id shows the name the log recorded, which is `GAME_BUILDER`.
 */
export const GAME_BUILDER_ID = "sys:game-builder";
export const GAME_BUILDER = "Game Builder";

/**
 * WHAT THE PUBLIC RECORD OF A GAME BUILDER THANKS SAYS (the coordinator's review, 4 Dec 2026). The gratitude wall and
 * its hero are read by anybody, so the record names nothing of the work beside the person thanked. What it was for
 * stays where only the helper and admins read it: their notice, their own card, and the ledger posting's description.
 * Spanish, for the record's readers (needs-native-review): "Game Builder te agradece por ayudar a mejorar la aldea."
 */
export const GAME_BUILDER_PUBLIC = "Game Builder thanks you for helping improve the village.";

/**
 * The reason a thanks in a minted token carries on the hand-mint's own row. A grant that waits for a second signer can
 * be put to the whole village as a vote (server/lib/mintRequests.ts `putMintRequestToVillage` quotes the reason), so
 * it names nothing of the work either.
 */
export const MINT_THANKS_REASON = "Thanks for helping improve the village's app.";

/** How many different PEOPLE gave: the Game Builder is the village, never a person, and is never counted. */
export function distinctGivers(fromIds: Iterable<string>): number {
  const people = new Set<string>();
  for (const id of Array.from(fromIds)) if (!isGameBuilder(id)) people.add(String(id));
  return people.size;
}

/** Whether a gratitude row's giver is the Game Builder. */
export const isGameBuilder = (fromId: unknown): boolean => fromId === GAME_BUILDER_ID;

/** The giver's name as a surface shows it: the Game Builder by its own name, anyone else as the log recorded them. */
export function giverName(fromId: string, recorded: string): string {
  return isGameBuilder(fromId) ? GAME_BUILDER : recorded;
}

/**
 * THE WORDS A HELPER READS, never their own words and never another person's name. `title` is the judge's title of the
 * work order; with none, the sentence stands without it.
 */
export function thanksSentence(role: ThanksRole, title: string | null, viaGameBuilder: boolean): string {
  const what = (title ?? "").trim();
  if (viaGameBuilder) {
    const head = role === "also_reported" ? `${GAME_BUILDER} thanks you for also reporting` : `${GAME_BUILDER} thanks you for your feedback`;
    // A title that already closes (a question, or one cut with an ellipsis: shared/fixDeskOrders.ts titleOfBrief) takes no second mark.
    return what ? `${head}: ${what}${/[.!?…]$/.test(what) ? "" : "."}` : `${head}.`;
  }
  const head = role === "also_reported" ? "Thanks for also reporting" : "Thanks for helping fix";
  return what ? `${head}: ${what}` : `${head} the village's app`;
}

/** The statuses of a thanks row. `sending` is a claim taken before the door is called; a crash can leave one. */
export const THANKS_STATUSES = ["sending", "sent", "pending", "skipped"] as const;
export type ThanksStatus = (typeof THANKS_STATUSES)[number];

/** One change a person helped with, as the Store reads it. */
export interface ThanksItem {
  reportId: string;
  rootId: string;
  /** The judge's title of what was fixed, or null when it wrote no work order. */
  title: string | null;
  role: ThanksRole;
  size: FixSize;
  sizeBy: SizeBy;
  /** When it was confirmed, and how: a reporter said "fixed", or a founder confirmed it. */
  confirmedAt: string | null;
  confirmedHow: "reporter" | "founder" | null;
  /** What it is owed now, in whole units of the chosen token. */
  amount: number;
  /** Where it stands. `owed` has no row; the others are the row's status. */
  state: "owed" | ThanksStatus | "waiting";
  /** For a row: what was sent or asked for, in which token, and a note. */
  sentAmount: number | null;
  sentToken: string | null;
  note: string | null;
  /** The second signature this waits on, when it went to one. */
  mintRequestId: string | null;
}

export interface ThanksAccount {
  userId: string;
  name: string;
  items: ThanksItem[];
  /** Total owed now, in the chosen token. */
  owed: number;
  /** Total already sent, per token slug. */
  sent: Record<string, number>;
}

/** A live root nobody has said is fixed: a founder may confirm it works. */
export interface WaitingRoot {
  rootId: string;
  title: string | null;
  liveAt: string | null;
  people: number;
}

/** The settings the Store shows. */
export interface ThanksSettings {
  small: number;
  medium: number;
  large: number;
  token: string;
  gratitudeMoonCap: number;
}

/** A token the selector offers, with what choosing it means. */
export interface ThanksTokenChoice {
  slug: string;
  name: string;
  way: "game_builder" | "mint";
}

export interface ThanksView {
  settings: ThanksSettings;
  /** The chosen token's name, or null when it is not one thanks can be paid in. */
  tokenName: string | null;
  /** Why nothing can be sent now, in plain words, or null. */
  blocked: string | null;
  choices: ThanksTokenChoice[];
  accounts: ThanksAccount[];
  waiting: WaitingRoot[];
  /** Whether the reader may press Send (the server's own answer), and who may when they cannot. */
  maySend: boolean;
  mayConfirm: boolean;
  whoMaySend: string;
  /** The Game Builder's room this moon, when thanks are paid in Gratitude. */
  gameBuilderLeft: number | null;
  me: string | null;
}

/** One item's outcome after a press, as the server answers it. */
export interface SendOutcomeItem {
  reportId: string;
  userId: string;
  outcome: "sent" | "already_sent" | "pending" | "refused" | "still_owed";
  amount: number;
  token: string;
  /** Plain words: what happened and what to do next. */
  said: string;
  requestId?: string;
}

export interface SendAnswer {
  sent: number;
  pending: number;
  stillOwed: number;
  items: SendOutcomeItem[];
  /** The one sentence the Store shows first. */
  summary: string;
}
