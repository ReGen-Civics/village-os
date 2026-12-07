/**
 * THE DESK'S ORDERS: the one contract any builder reads (docs/FIX_DESK_SPEC.md section 8.1).
 *
 * Rye, 4 Dec 2026, on who builds: "Both so that others who are working on this don't have to use claude - while I
 * will and want that route we also want the github or general route for other maintainers (and this is a part of the
 * general village OS tooling that other villages will run and this upgrade path will serve them too with whatever
 * agents they use)". So the village answers a small token-opened API and nothing in it knows which agent, vendor or
 * person is on the other end. The routes are server/routes/fixDeskOrders.ts; the command-line tool and the GitHub
 * bridge (scripts/fix-desk.mjs, another piece) are built against exactly the shapes here.
 *
 * Pure: no I/O.
 */
import type { StoredReportContext } from "./fixDeskContext";

/** The work states an order can be in. Every other work state (live, reopened, gave_up) is not an order. */
export const ORDER_STATES = ["queued", "claimed", "in_review"] as const;
export type OrderState = (typeof ORDER_STATES)[number];
export const isOrderState = (v: unknown): v is OrderState => typeof v === "string" && (ORDER_STATES as readonly string[]).includes(v);

/** The kinds an order can be. `feedback` (how something felt) never becomes an order. */
export const ORDER_KINDS = ["bug", "idea"] as const;
export type OrderKind = (typeof ORDER_KINDS)[number];

/** The lanes an order can be in. A red row is never an order, whatever its work state says. */
export const ORDER_LANES = ["green", "yellow"] as const;
export type OrderLane = (typeof ORDER_LANES)[number];

/** What a builder may report about an order it holds. */
export const REPORT_STATES = ["in_review", "gave_up", "released"] as const;
export type ReportState = (typeof REPORT_STATES)[number];
export const isReportState = (v: unknown): v is ReportState => typeof v === "string" && (REPORT_STATES as readonly string[]).includes(v);

/** The most orders one list answers. */
export const ORDER_LIST_MAX = 20;
/** The most queued rows one list reads, so rows dropped for a blank brief never leave the list short. */
export const ORDER_READ_MAX = 60;
/** A builder's own label for itself, as `claimed_by` holds it. */
export const CLAIM_BY_MAX = 80;
/** The pull request a builder reports, as `work_ref` holds it (`owner/repo#number`). */
export const WORK_REF_MAX = 191;
/** A desk token shorter than this counts as no token at all: every desk route answers 404. */
export const DESK_TOKEN_MIN = 32;
/** A claim nobody reports on for this long returns to the queue (the `fix-desk-claims` job). */
export const CLAIM_LAPSE_HOURS = 48;

// ── A builder's measure of its fix (docs/FIX_DESK_SPEC.md 7b; the fix desk batch's columns fix_files, fix_lines,
// fix_migration). Sent with `in_review`, stored as sent, and never turned into a size here: another piece reads it.

/** The most files a measure may name. A bigger change is not a fix desk order. */
export const MEASURE_FILES_MAX = 5000;
/** The most changed lines a measure may name. */
export const MEASURE_LINES_MAX = 1_000_000;

/** What a builder measured: how many files and changed lines its diff holds, and whether a migration is among them. */
export interface FixMeasure {
  files: number;
  lines: number;
  migration: boolean;
}

const wholeIn = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;

/**
 * A measure as the desk keeps it: `null` when none was sent, the measure when it is well formed, or `false` when one was
 * sent and it is not (whole numbers within bounds and a true or false). Pure.
 */
export function readMeasure(raw: unknown): FixMeasure | null | false {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) return false;
  const m = raw as Record<string, unknown>;
  if (!wholeIn(m.files, MEASURE_FILES_MAX) || !wholeIn(m.lines, MEASURE_LINES_MAX) || typeof m.migration !== "boolean") return false;
  return { files: m.files, lines: m.lines, migration: m.migration };
}

// ── A builder's before and after pictures (docs/FIX_DESK_SPEC.md 7b) ─────────────────────────────────────────────────
// Pictures a BUILDER made of a TEST village, attached to an order it holds, for a person at the desk to look at. They
// are never the member's own picture: that one keeps its own folder, its own route and its own promise.

export const PICTURE_WHICH = ["before", "after"] as const;
export type PictureWhich = (typeof PICTURE_WHICH)[number];
export const isPictureWhich = (v: unknown): v is PictureWhich => typeof v === "string" && (PICTURE_WHICH as readonly string[]).includes(v);

/** The most pictures one order may carry. A builder replaces one by deleting it first. */
export const PICTURES_MAX = 4;
/** A picture's caption, at most. */
export const PICTURE_CAPTION_MAX = 200;
/** The largest picture a builder may attach: the same ceiling as the report's own picture (shared/feedbackItems.ts). */
export const BUILDER_PICTURE_MAX_BYTES = 4 * 1024 * 1024;

/** One picture as an order lists it. The bytes are read by their own route, never inside an order. */
export interface FixPicture {
  id: string;
  which: PictureWhich;
  caption: string | null;
}

// ── What a person at the desk said of the pictures ──────────────────────────────────────────────────────────────────

export const DESK_REVIEW_VERDICTS = ["looks_right", "not_yet"] as const;
export type DeskReviewVerdict = (typeof DESK_REVIEW_VERDICTS)[number];
export const isDeskReviewVerdict = (v: unknown): v is DeskReviewVerdict => typeof v === "string" && (DESK_REVIEW_VERDICTS as readonly string[]).includes(v);
/** The one sentence with "Not yet", at most. */
export const DESK_REVIEW_NOTE_MAX = 500;

/** A person's word on the builder's pictures. It decides nothing else: landing stays a separate step. */
export interface DeskReview {
  verdict: DeskReviewVerdict;
  note: string | null;
  at: string;
}

/**
 * WHAT THE DESK SAYS WHEN IT CANNOT DO WHAT WAS ASKED, in words a person reads.
 *
 * Rye, 4 Dec 2026: "instead of "wrong token" give a more helpful error to non-technical people - everyday regular
 * users will be using this game and giving feedback and helping co-create it." The person connecting a builder is
 * often a founder or a neighbour helping out. So every error body carries the machine `error` code a builder's tool
 * reads, a plain `message` saying what happened, and, where there is something to do, `whatToDo`. A person reads the
 * key as "the desk key". No sentence here names the key's value, the header, a status number, or the words a
 * stranger to software would stumble on (shared/fixDeskOrders.test.ts walks them all).
 *
 * The 404 a desk that is off, or has no key set, answers stays bare: it confirms nothing to anybody.
 */
export interface DeskError {
  error: string;
  message: string;
  whatToDo?: string;
}

const COPY_KEY_AGAIN = "Copy it again from Admin, under Integrations, where it says Fixes & features desk key, and save it where your builder keeps it.";

export const DESK_ERRORS = {
  keyNotRecognised: {
    error: "desk_token_required",
    message: "This village did not recognise that desk key.",
    whatToDo: COPY_KEY_AGAIN,
  },
  pausedAfterWrongKeys: {
    error: "too_many_wrong_keys",
    message: "The desk is paused for this connection for a while, to keep the village safe. It saw several desk keys it did not recognise from here in the last hour.",
    whatToDo: `Wait an hour, then try again. ${COPY_KEY_AGAIN}`,
  },
  busyConnection: {
    error: "rate_limited",
    message: "This connection has asked the desk a great deal in the last hour, so the desk is resting for a while to keep the village safe.",
    whatToDo: "Wait an hour, then try again.",
  },
  busyKey: {
    error: "rate_limited",
    message: "The desk key has been used a great deal in the last hour, so the desk is resting for a while to keep the village safe.",
    whatToDo: "Wait an hour, then try again.",
  },
  notOnTheList: {
    error: "not_on_the_list",
    message: "That piece of work is not on the list any more. It may have been taken, finished or set aside.",
    whatToDo: "Ask for the list again to see what is waiting.",
  },
  noPicture: {
    error: "no_picture",
    message: "There is no picture a builder may see for this one.",
    whatToDo: "Work from the written description. It says where the problem is and what done looks like.",
  },
  listWaitingOnly: {
    error: "list_waiting_only",
    message: "Only the work that is waiting for a builder can be listed.",
    whatToDo: "Ask for state=queued, or leave state out.",
  },
  nameNeeded: {
    error: "by_required",
    message: "The desk needs to know who is taking this piece of work.",
    whatToDo: "Send by with a short name for yourself or your builder, up to 80 characters.",
  },
  alreadyTaken: {
    error: "already_taken",
    message: "Someone else has already taken this one.",
    whatToDo: "Ask for the list again and choose another.",
  },
  unknownReport: {
    error: "unknown_report",
    message: "The desk does not know that kind of report.",
    whatToDo: "Send in_review with the pull request once it is open, gave_up with a note saying why, or released to hand the work back.",
  },
  pullRequestNeeded: {
    error: "ref_required",
    message: "The desk needs to know which pull request holds the change.",
    whatToDo: "Send ref with the pull request, written owner/repo#number.",
  },
  notTakenYet: {
    error: "claim_first",
    message: "This piece of work is waiting and nobody has taken it yet, so there is nothing to report on it.",
    whatToDo: "Take it first by claiming it. From then on you can report in_review, gave_up or released.",
  },
  movedMeanwhile: {
    error: "moved",
    message: "This piece of work changed while your report was on its way.",
    whatToDo: "Read it again to see where it stands now, then report from there.",
  },
  badMeasure: {
    error: "measure_unreadable",
    message: "The desk could not read the measure of the change that came with this report, so nothing was changed.",
    whatToDo: `Send measure with files and lines as whole numbers (files up to ${MEASURE_FILES_MAX}) and migration as true or false, or leave measure out.`,
  },
  measureInReviewOnly: {
    error: "measure_in_review_only",
    message: "A measure of the change goes with the report that the work is in review, so nothing was changed.",
    whatToDo: "Send it with in_review, or leave measure out of this report.",
  },
  holdFirst: {
    error: "claim_first",
    message: "Pictures go on a piece of work you are building, and nobody has taken this one yet.",
    whatToDo: "Take it first by claiming it, then attach your pictures.",
  },
  whichPicture: {
    error: "which_required",
    message: "The desk needs to know whether this picture shows the page before your change or after it.",
    whatToDo: "Send which as before or after.",
  },
  pictureMissing: {
    error: "picture_required",
    message: "No picture arrived with this.",
    whatToDo: "Send one picture as the file named picture, a PNG, JPEG or WebP.",
  },
  notAPicture: {
    error: "not_a_picture",
    message: "That file is not a picture the desk can keep. Drawings made of code, such as SVG, are not kept either.",
    whatToDo: "Send a PNG, JPEG or WebP picture of the page.",
  },
  pictureUnreadable: {
    error: "picture_unreadable",
    message: "The desk could not open that picture, so it was not kept.",
    whatToDo: "Take the picture again and send the new one as a PNG, JPEG or WebP.",
  },
  pictureTooManyPixels: {
    error: "picture_too_many_pixels",
    message: "That picture is far larger, in width and height, than a screen, so it was not kept.",
    whatToDo: "Take the picture again at a normal screen size and send that one.",
  },
  oneStillPicture: {
    error: "one_still_picture",
    message: "That file moves or holds several pages, and the desk keeps one still picture at a time, so it was not kept.",
    whatToDo: "Send one still picture of the page, as a PNG, JPEG or WebP.",
  },
  pictureTooBig: {
    error: "picture_too_large",
    message: "That picture is larger than 4 MB, so it was not kept.",
    whatToDo: "Send a smaller one: the page at a normal screen size is plenty.",
  },
  picturesFull: {
    error: "pictures_full",
    message: `This piece of work already has ${PICTURES_MAX} pictures, which is as many as it can carry.`,
    whatToDo: "Remove one you no longer need with detach, then attach the new one.",
  },
  noSuchPicture: {
    error: "no_such_picture",
    message: "That picture is not on this piece of work any more.",
    whatToDo: "List the pictures again to see what is there.",
  },
  pictureNotKept: {
    error: "picture_not_kept",
    message: "The village could not store that picture just now, so nothing was kept.",
    whatToDo: "Try again in a few minutes.",
  },
  busyPictures: {
    error: "rate_limited",
    message: "The desk key has sent a great many pictures in the last hour, so the desk is resting for a while to keep the village safe.",
    whatToDo: "Wait an hour, then try again.",
  },
} as const satisfies Record<string, DeskError>;

/** One work order, exactly as the desk API answers it. Never who reported, their words, or a note. */
export interface FixOrder {
  /** The report's id. */
  id: string;
  state: OrderState;
  /** The label the claiming builder gave, or null while it is queued. */
  claimedBy: string | null;
  kind: OrderKind;
  /** The judge's lane. A person's acceptance the judge never saw has none, and reads `yellow`. */
  lane: OrderLane;
  /** The judge's own title: the brief's first line. */
  title: string;
  /** The whole work order (docs/FIX_DESK_SPEC.md section 6.3). */
  brief: string;
  pagePath: string | null;
  view: { place?: string; view?: string; tab?: string } | null;
  /** The page's state at the press (section 4.2), with the server's stamp from capture. */
  context: StoredReportContext | null;
  /** True exactly when `GET /api/fix-desk/orders/:id/picture` would answer 200 right now. */
  hasPicture: boolean;
  acceptedHow: "person" | "founder" | "green";
  /** The version and build this village runs now. */
  village: { version: string; build: string };
  createdAt: string;
  /** The before and after pictures a builder attached (section 7b), oldest first. Never the member's own picture. */
  pictures: FixPicture[];
  /** What a person at the desk said of them, or null before anybody did. */
  deskReview: DeskReview | null;
}

/**
 * Every key of an order, in the order the API writes them. A test pins the answer to exactly this list.
 * `pictures` and `deskReview` joined it with the before and after pictures (docs/FIX_DESK_SPEC.md 7b, 4 Dec 2026).
 */
export const FIX_ORDER_KEYS = [
  "id",
  "state",
  "claimedBy",
  "kind",
  "lane",
  "title",
  "brief",
  "pagePath",
  "view",
  "context",
  "hasPicture",
  "acceptedHow",
  "village",
  "createdAt",
  "pictures",
  "deskReview",
] as const satisfies readonly (keyof FixOrder)[];

// ── A fix's title, as people read it ────────────────────────────────────────────────────────────────────────────────
// Tested on a live village (4 Dec 2026): the judge wrote a whole paragraph on the brief's first line and the old rule
// cut it at 200 characters, mid-sentence, with no mark. A title now reads as a title wherever it is shown (the /fixes
// page, the Store's thanks list, the thanks notice, a builder's order, the GitHub issue the bridge opens).

/** The longest title, in characters as a person counts them (an emoji or an accented letter is one). */
export const TITLE_MAX = 90;
/** The shortest first sentence that stands as a title alone. A shorter one ("Bug.") would say nothing. */
export const TITLE_SENTENCE_MIN = 12;

/** Short words a full stop follows without ending a sentence, English and Spanish, compared in lower case. */
const ABBREVIATIONS = new Set([
  "e.g", "i.e", "etc", "vs", "approx", "cf", "fig", "no", "nos", "vol", "mr", "mrs", "ms", "dr", "st", "sr", "sra", "srta",
  "dra", "prof", "jr", "mt", "ud", "uds", "p.ej", "pág", "núm", "aprox", "av", "avda", "tel",
]);

/** Words a title never ends on: a cut that leaves one drops it. Compared in lower case. */
const CONNECTIVES = new Set([
  "and", "or", "but", "nor", "so", "to", "the", "a", "an", "of", "with", "without", "for", "from", "in", "on", "at", "by",
  "into", "that", "which", "when", "while", "if", "as", "is", "are", "y", "e", "o", "u", "ni", "pero", "de", "del", "la",
  "el", "los", "las", "un", "una", "unos", "unas", "para", "con", "sin", "que", "en", "por", "al", "si", "cuando", "como",
]);

/** A text's characters as a person counts them: grapheme clusters where the runtime can tell, code points otherwise. */
function charsOf(s: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: "grapheme" }) => { segment(t: string): Iterable<{ segment: string }> } }).Segmenter;
  if (Seg) return Array.from(new Seg(undefined, { granularity: "grapheme" }).segment(s), (x) => x.segment);
  return Array.from(s);
}

/**
 * Where the line's first sentence ends (the index just past its closing mark), or -1 when the line is one sentence.
 * A mark ends a sentence only when whitespace follows it and the next word starts like a sentence (a capital, a digit,
 * or an opening mark such as ¿ ¡ or a quote). So a full stop inside 1.4.48, 3.5, village.example.org or fixDesk.ts never ends one,
 * nor does one after an abbreviation (e.g., etc., Sr.) or a single initial.
 */
const SENTENCE_MARK = String.raw`[.!?…]+["'”’)\]]*(?=\s+["'“‘(¿¡]?[\p{Lu}\p{N}])`;
const ONE_LETTER = new RegExp(String.raw`^\p{L}$`, "u");
const DOTTED_SHORT = new RegExp(String.raw`^(\p{L}{1,2}\.)+\p{L}{1,2}$`, "u");
/** Spaces, commas, colons, dashes (the hyphen, U+2013 and U+2014, written as codes) and opening marks. */
const CUT_END_MARKS = new RegExp(String.raw`[\s,;:\-` + String.fromCharCode(0x2013, 0x2014) + String.raw`(\[{"'“‘¿¡]+$`, "u");
const SPACE = new RegExp(String.raw`^\s$`, "u");

function firstSentenceEnd(line: string): number {
  const re = new RegExp(SENTENCE_MARK, "gu");
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (m[0].startsWith(".") && !m[0].startsWith("...")) {
      const word = (line.slice(0, m.index).match(/(\S+)$/)?.[1] ?? "").replace(/^["'“‘(¿¡]+/, "");
      const lower = word.toLowerCase();
      if (ABBREVIATIONS.has(lower)) continue;
      // A single letter (an initial) or dotted short pieces (U.S, p.ej) are abbreviations; example.org is not.
      if (ONE_LETTER.test(word) || DOTTED_SHORT.test(word)) continue;
    }
    return m.index + m[0].length;
  }
  return -1;
}

/** A trailing comma, colon, dash or connective word off a cut title, never leaving it empty. */
function tidyCutEnd(s: string): string {
  let out = s;
  for (;;) {
    const next = out.replace(CUT_END_MARKS, "");
    const words = next.split(/\s+/);
    const last = (words[words.length - 1] ?? "").toLowerCase();
    const dropped = words.length > 1 && CONNECTIVES.has(last) ? words.slice(0, -1).join(" ") : next;
    if (dropped === out || !dropped) return dropped || out;
    out = dropped;
  }
}

/** A title cut to `max` characters at a word boundary, closed with an ellipsis. A single word longer than the limit is
 * the one case cut inside a word, since keeping nothing would leave no title at all. */
function cutAtWord(text: string, max: number): string {
  const chars = charsOf(text);
  if (chars.length <= max) return text;
  const room = chars.slice(0, max - 1);
  // The last whitespace inside the room, or the space just after it when the room ends exactly on a word.
  let cut = chars[max - 1] && SPACE.test(chars[max - 1]) ? max - 1 : -1;
  if (cut < 0) for (let i = room.length - 1; i > 0; i--) if (SPACE.test(room[i])) { cut = i; break; }
  const head = cut > 0 ? tidyCutEnd(room.slice(0, cut).join("")) : room.join("").trimEnd();
  return `${head}…`;
}

/**
 * A person's line shortened for a notice's title (server/lib/fixDesk.ts, the live job, the desk's own "done"): its
 * spaces folded to one, at most `max` characters, cut at a whole word with an ellipsis like a fix's title. Pure.
 */
export function clipToWord(text: string, max: number): string {
  return cutAtWord(String(text ?? "").replace(/\s+/g, " ").trim(), Math.max(2, Math.floor(max)));
}

/**
 * An order's title, from its brief. Pure, and the one rule every reader of a title uses.
 *   1. The brief's first non-empty line, without a Markdown heading mark.
 *   2. When that line holds more than one sentence and its first sentence has TITLE_SENTENCE_MIN to TITLE_MAX
 *      characters, that sentence alone.
 *   3. Still longer than TITLE_MAX: cut at the last whole word that fits, with no trailing comma or connective, and
 *      an ellipsis (…) to show it was cut.
 *   4. A single closing full stop comes off, as a title has none. The answer is empty only when the brief is.
 * Characters are counted as a person sees them, never as bytes.
 */
export function titleOfBrief(brief: string): string {
  const first = String(brief ?? "").split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0) ?? "";
  const line = first.replace(/^#{1,6}\s+/, "").trim() || first;
  let title = line;
  const end = firstSentenceEnd(line);
  if (end > 0) {
    const sentence = line.slice(0, end).trim();
    const n = charsOf(sentence).length;
    if (n >= TITLE_SENTENCE_MIN && n <= TITLE_MAX) title = sentence;
  }
  title = cutAtWord(title, TITLE_MAX);
  const bare = title.replace(/(?<![.])\.$/, "").trimEnd();
  return bare || title;
}

/**
 * THE LINE A FIX ADDS TO shared/fixDeskLanded.ts for a report: its id, or `<id>#<n>` when the report was reopened n
 * times, so a fix that lands again after "Not yet" is a new line and the old one never counts for it. Pure.
 */
export function landedEntry(id: string, reopenCount: number): string {
  const n = Math.max(0, Math.floor(Number(reopenCount) || 0));
  return n > 0 ? `${id}#${n}` : id;
}

const LANDED_LINE = /^[A-Za-z0-9_-]{1,64}(#[1-9][0-9]{0,5})?$/;

/** The landed list's lines that are well formed, trimmed, as a set. A malformed line matches nothing. Pure. */
export function landedSet(lines: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const raw of lines) {
    const line = String(raw ?? "").trim();
    if (LANDED_LINE.test(line)) out.add(line);
  }
  return out;
}

/** The report ids the landed list names, with or without a `#n`, for one bounded read. Pure. */
export function landedIds(lines: ReadonlySet<string>): string[] {
  return Array.from(new Set(Array.from(lines, (l) => l.split("#")[0])));
}
