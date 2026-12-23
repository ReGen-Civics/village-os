/**
 * THE SHARE DOCUMENT: what a village publishes when "Share on the hub" is on (the coordinator's reading C2, kept).
 *
 * The village is the record. The hub fetches this document, verifies the village's signature against the key it
 * pinned from the village's `/.well-known/village.json`, and shows the campaign; its join button opens the
 * village's own page (`joinUrl`). The hub never records a village's offers. The human contract for the hub's
 * side is share-contract.md in the crowdpool program folder.
 *
 * PRIVACY BY CONSTRUCTION. The document's type has no field that could hold one person's amount. It carries only
 * the tallies the village made public (R29 item 7: offered and confirmed by default; shortlisted and delivered
 * read null unless made public), and totals obey the public floor (`publicTally`, tally.ts). Draft lots never
 * appear (R23). A person's name appears only when that person ticked to show it (R15),
 * only once their offer is confirmed, never beside a role, a lot, a part or an amount, and in name order so the
 * list carries no rank. Needs of kind `cash` never appear: cash shows only as the floored tier totals and the cash
 * still needed per open place, which are worked from the target alone below the floor.
 *
 * THE DISCLAIMER TRAVELS WITH IT (R16). Every crowdpool surface and this document carry the village's
 * co-founder disclaimer: crowdpooling is for people joining as founders to make the village happen, and anyone
 * investing goes through the investor route. The village writes the words (constitution IV.5); the hub shows them
 * as sent, beside a link to the village's investor route when it has one, and adds no legal claim of its own.
 *
 * SIGNING. The server signs with the village's existing ed25519 key (`signDocument`, server/lib/villageExport.ts):
 * the signature is over `canonicalJson({ ...docWithoutProof, signedAt })`. `signingBody` rebuilds those exact
 * bytes so a verifier never re-derives them by hand.
 *
 * Pure: no clock (the caller hands `generatedAt`), no database, no key.
 */
import { canonicalJson } from "../canonicalJson";
import { CAMPAIGN_MODES, CROWDPOOL_CONTRACT_VERSION, HUB_RESOURCE, PART_KINDS, PLATFORM_PUBLIC_FLOOR, SEAT_KINDS, type CampaignMode, type CampaignNeed, type CampaignSettings, type PartKind, type SeatKind } from "./model";
import { floorOf, isPublicTally, publicCashPerOpenPlace, publicTally, type NeedFill, type PublicTally, type Tally } from "./tally";
import { effectiveTargets, liveLots, lotMinimumMinor } from "./value";
import { visibleText } from "./states";
import { LONG_NUMBER, PUBLISH_STRIP, carriesHiddenText, scriptTesters } from "./plainText";

/** The document's own version. The hub reads it and refuses a version it does not know. */
export const SHARE_DOC_VERSION = 1 as const;
export const SHARE_DOC_TYPE = "crowdpool-campaign" as const;

/** How often the hub may fetch, at most: the village's hint, in seconds. */
export const SHARE_REFRESH_SECONDS = 900;

/** The longest display name the document carries. */
export const NAME_MAX = 60;
export { NAME_HIDDEN_MAX } from "./plainText";
/** The longest disclaimer the document carries. */
export const DISCLAIMER_MAX = 600;

export const CAMPAIGN_STATUSES = ["open", "accepting", "closed"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export interface ShareNeed {
  id: string;
  kind: PartKind;
  /** The hub's own resource word, or null where it has none. */
  hubResource: string | null;
  label: string;
  wanted: number;
  /** Null for a tally the village keeps in admin. */
  offered: number | null;
  shortlisted: number | null;
  confirmed: number | null;
  delivered: number | null;
}

export interface ShareCategory {
  id: string;
  label: string;
  minimumMinor: number;
  lots: number;
  /** Places taken per tally; null for a tally the village keeps in admin. */
  offered: number | null;
  shortlisted: number | null;
  confirmed: number | null;
}

export interface ShareLot {
  id: string;
  label: string;
  categoryId: string;
  minimumMinor: number;
  /** The furthest PUBLIC tier an offer holding this lot has reached, or null while it is open or held privately. */
  taken: "shortlisted" | "confirmed" | null;
  /** While open: its share of the cash still needed (C6). Null once taken. */
  cashShareMinor: number | null;
}

export interface ShareDocShared {
  type: typeof SHARE_DOC_TYPE;
  v: typeof SHARE_DOC_VERSION;
  contract: typeof CROWDPOOL_CONTRACT_VERSION;
  shared: true;
  instanceId: string;
  village: { name: string; origin: string };
  campaign: { id: string; slug: string; title: string; summary: string; currency: string; status: CampaignStatus; mode: CampaignMode; closesOn: string | null };
  terms: { valuePerSeatMinor: number | null; minCashPerPlaceMinor: number; maxYears: number; roleRequired: true };
  targets: { valueMinor: number; cashMinor: number; places: number };
  tally: PublicTally;
  /** By seats: one figure per open seat. By lots: read each open lot's `cashShareMinor`. */
  /** `basis` is the public tally the figures were read against, or null when worked from the cash target alone. */
  cashPerOpenPlace: { perSeatMinor: number | null; openPlaces: number; basis: "shortlisted" | "confirmed" | null };
  /** By lots: the categories and every lot. Empty by seats. */
  categories: ShareCategory[];
  lots: ShareLot[];
  needs: ShareNeed[];
  cofounders: { confirmed: number | null; named: Array<{ displayName: string; seatKind: SeatKind }> };
  disclaimer: { text: string; investorUrl: string | null };
  joinUrl: string;
  generatedAt: string;
  refreshSeconds: number;
}

/** What a village serves after the switch goes off: the hub hides the campaign at once, outage and unshare told apart. */
export interface ShareDocWithdrawn {
  type: typeof SHARE_DOC_TYPE;
  v: typeof SHARE_DOC_VERSION;
  contract: typeof CROWDPOOL_CONTRACT_VERSION;
  shared: false;
  instanceId: string;
  campaign: { id: string; slug: string };
  generatedAt: string;
}

export type ShareDoc = ShareDocShared | ShareDocWithdrawn;

export interface CofounderEntry {
  displayName: string;
  seatKind: SeatKind;
  /** The person's own tick to show their name (R15). Absent or false: never named. */
  showName: boolean;
  /** Whether their offer is in the confirmed tier. */
  confirmed: boolean;
}

export interface ShareInput {
  instanceId: string;
  village: { name: string; origin: string };
  campaign: { id: string; slug: string; title: string; summary: string; status: CampaignStatus };
  settings: CampaignSettings;
  tally: Tally;
  needs: readonly CampaignNeed[];
  fills: readonly NeedFill[];
  cofounders: readonly CofounderEntry[];
  disclaimer: { text: string; investorUrl: string | null };
  generatedAt: string;
}

// The hidden-text test (`carriesHiddenText`, `NAME_HIDDEN_MAX`), `PUBLISH_STRIP`, `scriptTesters` and `LONG_NUMBER` live in
// plainText.ts since v1.2.13 (K34), unchanged, so a category's description runs the same checks as a name.
/** The scripts a word is told apart by (K28 (f)); any other script reads as one "Other". */
const WORD_SCRIPTS = scriptTesters([
  "Latin", "Greek", "Cyrillic", "Armenian", "Hebrew", "Arabic", "Syriac", "Thaana", "Nko", "Devanagari", "Bengali",
  "Gurmukhi", "Gujarati", "Oriya", "Tamil", "Telugu", "Kannada", "Malayalam", "Sinhala", "Thai", "Lao", "Tibetan",
  "Myanmar", "Georgian", "Hangul", "Ethiopic", "Cherokee", "Canadian_Aboriginal", "Ogham", "Runic", "Khmer",
  "Mongolian", "Hiragana", "Katakana", "Bopomofo", "Han", "Yi", "Coptic", "Tifinagh", "Lisu", "Vai", "Javanese",
  "Balinese", "Sundanese", "Tagalog", "Old_Italic", "Gothic", "Deseret", "Glagolitic", "Samaritan", "Mandaic", "Cham",
  "Ol_Chiki", "Meetei_Mayek", "Adlam", "Osage",
]);
const COMMON_OR_INHERITED = new RegExp("^[\\p{Script=Common}\\p{Script=Inherited}]$", "u");
/** UTS #39's highly restrictive sets beyond a single script: Japanese, Chinese with Bopomofo, Korean, each with Latin. */
const RESTRICTIVE_SETS: ReadonlyArray<readonly string[]> = [
  ["Han", "Hiragana", "Katakana", "Latin"],
  ["Han", "Bopomofo", "Latin"],
  ["Han", "Hangul", "Latin"],
];
/** The Letterlike Symbols and Mathematical Alphanumeric blocks: a letter there is a styled look-alike. */
const STYLED_BLOCK = new RegExp("^[\\u2100-\\u214F\\u{1D400}-\\u{1D7FF}]$", "u");
/** K28 (h): for (f), a word ends at a space or any dash; a dot joins, so "A.B.C." is one word. */
const WORD_BREAK = new RegExp("[\\s\\p{Pd}]+", "u");
/** K28 (h): the scripts of UTS #39's highly restrictive sets count as one script across a name. */
const CJK = ["Han", "Hiragana", "Katakana", "Bopomofo", "Hangul"];
/** K28 (h): at most this many words outside a name's most-used script. */
const OTHER_SCRIPT_WORDS_MAX = 4;
/** K28 (h): the scripts with Latin look-alikes; where a name pairs two of them, a minority word has at least 3 letters. */
const LOOK_ALIKE_SCRIPTS = ["Latin", "Cyrillic", "Greek", "Lisu", "Cherokee", "Armenian", "Coptic"];
const OTHER_SCRIPT_WORD_LETTERS = 3;
/** K28 (i): the Latin presentation ligatures (ff, fi, fl, ffi, ffl, long s t, st): fonts draw those letters that way anyway. */
const LATIN_LIGATURE = new RegExp("^[\\uFB00-\\uFB06]$", "u");
const PLAIN_LETTER = new RegExp("^\\p{L}$", "u");
const LETTER_OR_MARK_ONLY = new RegExp("^[\\p{L}\\p{M}]+$", "u");
const LETTERS = new RegExp("\\p{L}", "gu");

/** The script of one character, Common and Inherited as null, any script not told apart as "Other". */
function scriptOf(ch: string): string | null {
  if (COMMON_OR_INHERITED.test(ch)) return null;
  const found = WORD_SCRIPTS.find(([, test]) => test.test(ch));
  return found ? found[0] : "Other";
}

/**
 * K28 (i): a letter NFKC spells as several letters of its own script stands (the Dutch IJ, the Croatian Dz, the
 * Afrikaans 'n, Armenian and Arabic ligatures such as men-now and the lam-alef). A letter number never does (XII), and
 * the Latin presentation ligatures U+FB00 to U+FB06 are refused, since fonts draw those letters that way anyway.
 */
function sameScriptLigature(ch: string): boolean {
  if (!PLAIN_LETTER.test(ch) || LATIN_LIGATURE.test(ch)) return false;
  const spelled = ch.normalize("NFKC");
  if (!LETTER_OR_MARK_ONLY.test(spelled) || (spelled.match(LETTERS) ?? []).length < 2) return false;
  const own = scriptOf(ch);
  return Array.from(spelled).every((c) => {
    const script = scriptOf(c);
    return script === null || script === own;
  });
}

const LETTER = new RegExp("^[\\p{L}\\p{Nl}]$", "u");
const MODIFIER_LETTER = new RegExp("^\\p{Lm}$", "u");
const WIDTH_FORM = new RegExp("^[\\uFF00-\\uFFEF]$", "u");

/**
 * K28 (f): whether a word mixes scripts, or a letter stands in for another. A word's scripts, Common and Inherited
 * aside, are one script or one of UTS #39's highly restrictive sets, so a Japanese or Korean name passes. A letter
 * from the Letterlike Symbols or Mathematical Alphanumeric blocks, or one NFKC maps to another letter (the Roman
 * numeral l), is refused; full-width and half-width forms and modifier letters (the okina) stand. Look-alikes inside
 * one script are accepted, and whole words in different scripts stay allowed.
 */
function mixesScripts(published: string): boolean {
  const words: Array<{ group: string; letters: number }> = [];
  for (const word of published.split(WORD_BREAK)) {
    const scripts = new Set<string>();
    for (const ch of Array.from(word)) {
      if (LETTER.test(ch) && STYLED_BLOCK.test(ch)) return true;
      if (LETTER.test(ch) && !MODIFIER_LETTER.test(ch) && !WIDTH_FORM.test(ch) && ch.normalize("NFKC") !== ch && !sameScriptLigature(ch)) return true;
      const script = scriptOf(ch);
      if (script !== null) scripts.add(script);
    }
    const used = Array.from(scripts);
    if (used.length > 1 && !RESTRICTIVE_SETS.some((set) => used.every((script) => set.indexOf(script) >= 0))) return true;
    if (used.length === 0) continue;
    // A restrictive set (Japanese, Chinese with Bopomofo, Korean, each with Latin) counts as one script.
    const group = used.some((script) => CJK.indexOf(script) >= 0) ? "CJK" : used[0]!;
    words.push({ group, letters: (word.match(LETTERS) ?? []).length });
  }
  // K28 (h): across the name, at most 4 words outside its most-used script, so no alphabet swap carries more than 4
  // bits. Where the name pairs two scripts with Latin look-alikes, each word outside the most-used one has 3 letters or
  // more, so spaced initials cannot swap alphabets a bit at a time. On a tie the limits cover every tied script.
  const count = new Map<string, number>();
  for (const w of words) count.set(w.group, (count.get(w.group) ?? 0) + 1);
  if (count.size < 2) return false;
  const most = Array.from(count.values()).reduce((top, n) => Math.max(top, n), 0);
  if (words.length - most > OTHER_SCRIPT_WORDS_MAX) return true;
  const mains = Array.from(count.entries()).filter(([, n]) => n === most).map(([group]) => group);
  const lookAlikes = Array.from(count.keys()).filter((group) => LOOK_ALIKE_SCRIPTS.indexOf(group) >= 0);
  if (lookAlikes.length < 2) return false;
  return words.some((w) => LOOK_ALIKE_SCRIPTS.indexOf(w.group) >= 0 && (mains.length > 1 || w.group !== mains[0]) && w.letters < OTHER_SCRIPT_WORD_LETTERS);
}

type GraphemeSegmenter = new (locale?: string, options?: { granularity: "grapheme" }) => { segment(text: string): Iterable<{ segment: string }> };

/** At most `max` UTF-16 units, cut on a grapheme boundary: never half a surrogate pair, never a split emoji. */
function cutAtGrapheme(text: string, max: number): string {
  if (text.length <= max) return text;
  const Segmenter = (Intl as unknown as { Segmenter?: GraphemeSegmenter }).Segmenter;
  const pieces = Segmenter ? Array.from(new Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment) : Array.from(text);
  let out = "";
  for (const piece of pieces) {
    if (out.length + piece.length > max) break;
    out += piece;
  }
  return out;
}

/**
 * A name fit to publish: one line, trimmed, short, and nothing shaped like an address. Null when it is not.
 *
 * Two copies (ADV on v1.2.5). What is PUBLISHED is the person's own text, less controls and bidi controls only, never
 * re-normalised, so running the rule on its own answer changes nothing: the hub's reader re-runs it and must see the
 * same name. What is TESTED is a separate copy in NFKC, so a full-width @ is an @; a name carrying text a viewer cannot
 * see is refused before that (v1.2.7), so no invisible character can split a number or hide an address.
 */
export function publishableName(raw: string): string | null {
  const verdict = nameVerdict(raw);
  return verdict.ok ? verdict.name : null;
}

/** Why a name is not published (K28), so the page can tell a pasted invisible character from a phone number. */
export type NameRefusal = "EMPTY" | "HIDDEN_CHARACTER" | "CONTACT_DETAIL" | "MIXED_SCRIPT";

export type NameVerdict = { ok: true; name: string } | { ok: false; reason: NameRefusal };

/** The name rule with its reason: what `publishableName` publishes, or why it publishes nothing. */
export function nameVerdict(raw: string): NameVerdict {
  // K28 (e): strip, then NFC, then cut, never NFC before the strip; NFC is idempotent, so the rule stays twice-stable.
  const published = cutAtGrapheme(String(raw ?? "").replace(/\s+/g, " ").replace(PUBLISH_STRIP, "").replace(/\s+/g, " ").trim().normalize("NFC"), NAME_MAX).trim();
  if (published === "") return { ok: false, reason: "EMPTY" };
  // Text a viewer cannot see is refused before the checks, so no invisible character can split a number or hide an
  // address; the few kept are no letters, so a digit run counts straight across them.
  if (carriesHiddenText(published)) return { ok: false, reason: "HIDDEN_CHARACTER" };
  // A name nobody can see is no name (HUB, v1.2.3). Since K28 (g) every character that draws nothing is refused just
  // above, so a published name always has something visible: the old emptiness check could no longer fail.
  const test = published.normalize("NFKC");
  if (test.includes("@") || LONG_NUMBER.test(test)) return { ok: false, reason: "CONTACT_DETAIL" };
  if (mixesScripts(published)) return { ok: false, reason: "MIXED_SCRIPT" };
  return { ok: true, name: published };
}

/** The village's own page a hub visitor lands on. Always on the village's origin. */
export function joinUrlFor(origin: string, slug: string): string {
  return `${origin.replace(/\/+$/, "")}/crowdpool/${encodeURIComponent(slug)}?from=hub`;
}

export function buildShareDoc(input: ShareInput): ShareDocShared {
  const s = input.settings;
  const fillById = new Map(input.fills.map((f) => [f.needId, f]));
  const needs: ShareNeed[] = input.needs
    .filter((n) => n.kind !== "cash")
    .map((n) => {
      const f = fillById.get(n.id);
      const show = (tier: "offered" | "shortlisted" | "confirmed" | "delivered") => (isPublicTally(s, tier) ? (f?.[tier] ?? 0) : null);
      return { id: n.id, kind: n.kind, hubResource: HUB_RESOURCE[n.kind], label: n.label, wanted: n.wanted, offered: show("offered"), shortlisted: show("shortlisted"), confirmed: show("confirmed"), delivered: show("delivered") };
    });
  const named = input.cofounders
    .filter((c) => c.showName === true && c.confirmed === true)
    .map((c) => ({ displayName: publishableName(c.displayName), seatKind: c.seatKind }))
    .filter((c): c is { displayName: string; seatKind: SeatKind } => c.displayName !== null)
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "en"));
  const cash = publicCashPerOpenPlace(s, input.tally);
  const basisShown = isPublicTally(s, s.publicBasis) ? s.publicBasis : isPublicTally(s, "confirmed") ? "confirmed" : null;
  const cashBasis = basisShown !== null && input.tally[basisShown].offers >= floorOf(s) ? basisShown : null;
  const shareByLot = new Map(cash.perLot.map((l) => [l.lotId, l.shareMinor]));
  const confirmedLots = new Set(isPublicTally(s, "confirmed") ? input.tally.takenLots.confirmed : []);
  const shortlistedLots = new Set(isPublicTally(s, "shortlisted") ? input.tally.takenLots.shortlisted : []);
  const byLots = s.mode === "lots";
  const lots: ShareLot[] = byLots
    ? liveLots(s).map((l) => {
        const taken = confirmedLots.has(l.id) ? "confirmed" : shortlistedLots.has(l.id) ? "shortlisted" : null;
        return { id: l.id, label: l.label, categoryId: l.categoryId, minimumMinor: lotMinimumMinor(l, s.categories) ?? 0, taken, cashShareMinor: shareByLot.get(l.id) ?? null };
      })
    : [];
  const categories: ShareCategory[] = byLots
    ? s.categories.map((c) => ({
        id: c.id,
        label: c.label,
        minimumMinor: c.minimumMinor,
        lots: liveLots(s).filter((l) => l.categoryId === c.id).length,
        offered: isPublicTally(s, "offered") ? (input.tally.offered.placesByCategory[c.id] ?? 0) : null,
        shortlisted: isPublicTally(s, "shortlisted") ? (input.tally.shortlisted.placesByCategory[c.id] ?? 0) : null,
        confirmed: isPublicTally(s, "confirmed") ? (input.tally.confirmed.placesByCategory[c.id] ?? 0) : null,
      }))
    : [];
  const targets = effectiveTargets(s);
  return {
    type: SHARE_DOC_TYPE,
    v: SHARE_DOC_VERSION,
    contract: CROWDPOOL_CONTRACT_VERSION,
    shared: true,
    instanceId: input.instanceId,
    village: { name: input.village.name, origin: input.village.origin.replace(/\/+$/, "") },
    campaign: { ...input.campaign, currency: s.currency, mode: s.mode, closesOn: s.extendedTo ?? s.closesOn },
    terms: { valuePerSeatMinor: byLots ? null : s.valuePerSeatMinor, minCashPerPlaceMinor: s.minCashPerPlaceMinor, maxYears: s.maxYears, roleRequired: true },
    targets: { valueMinor: targets.valueMinor, cashMinor: targets.cashMinor, places: targets.places },
    tally: publicTally(input.tally, s),
    cashPerOpenPlace: { perSeatMinor: cash.perSeatMinor, openPlaces: cash.openPlaces, basis: cashBasis },
    categories,
    lots,
    needs,
    cofounders: { confirmed: isPublicTally(s, "confirmed") ? input.tally.confirmed.offers : null, named },
    disclaimer: { text: input.disclaimer.text.trim().slice(0, DISCLAIMER_MAX), investorUrl: input.disclaimer.investorUrl },
    joinUrl: joinUrlFor(input.village.origin, input.campaign.slug),
    generatedAt: input.generatedAt,
    refreshSeconds: SHARE_REFRESH_SECONDS,
  };
}

export function withdrawnShareDoc(input: { instanceId: string; campaign: { id: string; slug: string }; generatedAt: string }): ShareDocWithdrawn {
  return { type: SHARE_DOC_TYPE, v: SHARE_DOC_VERSION, contract: CROWDPOOL_CONTRACT_VERSION, shared: false, instanceId: input.instanceId, campaign: { ...input.campaign }, generatedAt: input.generatedAt };
}

/** The exact bytes a signature covers: the document without `proof`, with `signedAt` from the proof. */
export function signingBody(signed: Record<string, unknown> & { proof?: { signedAt?: unknown } }): string {
  const { proof, ...doc } = signed;
  return canonicalJson({ ...doc, signedAt: proof?.signedAt });
}

export type ShareProblem =
  | "NOT_AN_OBJECT"
  | "WRONG_TYPE"
  | "UNKNOWN_VERSION"
  | "MISSING_FIELD"
  | "JOIN_OFF_ORIGIN"
  | "NAMED_ENTRY_CARRIES_MORE"
  | "CASH_NEED_PRESENT"
  | "TOTAL_BELOW_FLOOR"
  | "NO_DISCLAIMER";

const NAMED_KEYS = ["displayName", "seatKind"];

/**
 * Read a document a village served, as the hub must: refuse what it does not know, and refuse anything that
 * breaks the privacy rules or drops the disclaimer even when the signature is good (a village running old or
 * altered code). The signature itself is checked by the caller against its pinned key, before this.
 */
export function readShareDoc(raw: unknown): { ok: true; doc: ShareDoc } | { ok: false; problem: ShareProblem } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, problem: "NOT_AN_OBJECT" };
  const d = raw as Record<string, any>;
  if (d.type !== SHARE_DOC_TYPE) return { ok: false, problem: "WRONG_TYPE" };
  if (d.v !== SHARE_DOC_VERSION) return { ok: false, problem: "UNKNOWN_VERSION" };
  if (typeof d.instanceId !== "string" || !d.campaign || typeof d.campaign.slug !== "string" || typeof d.generatedAt !== "string") return { ok: false, problem: "MISSING_FIELD" };
  if (d.shared === false) return { ok: true, doc: d as ShareDocWithdrawn };
  if (
    d.shared !== true || !d.village || typeof d.village.origin !== "string" || !d.tally || !Array.isArray(d.needs) || !Array.isArray(d.lots) || !Array.isArray(d.categories) ||
    !d.cofounders || !Array.isArray(d.cofounders.named) || typeof d.joinUrl !== "string" || !(CAMPAIGN_MODES as readonly string[]).includes(d.campaign.mode) || typeof d.campaign.currency !== "string"
  ) {
    return { ok: false, problem: "MISSING_FIELD" };
  }
  // Visible words, after zero-width and space characters are stripped (K12).
  if (!d.disclaimer || visibleText(d.disclaimer.text) === "") return { ok: false, problem: "NO_DISCLAIMER" };
  let join: URL;
  let origin: URL;
  try {
    join = new URL(d.joinUrl);
    origin = new URL(d.village.origin);
  } catch {
    return { ok: false, problem: "JOIN_OFF_ORIGIN" };
  }
  if (join.origin !== origin.origin || join.protocol !== "https:") return { ok: false, problem: "JOIN_OFF_ORIGIN" };
  for (const n of d.cofounders.named) {
    if (!n || typeof n !== "object" || Object.keys(n).some((k) => !NAMED_KEYS.includes(k)) || !(SEAT_KINDS as readonly string[]).includes(n.seatKind)) {
      return { ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" };
    }
    // The reader re-runs the builder's own name rule: no address, no long number, nothing blank.
    if (typeof n.displayName !== "string" || publishableName(n.displayName) !== n.displayName) return { ok: false, problem: "NAMED_ENTRY_CARRIES_MORE" };
  }
  for (const n of d.needs) {
    if (!n || !(PART_KINDS as readonly string[]).includes(n.kind)) return { ok: false, problem: "MISSING_FIELD" };
    if (n.kind === "cash") return { ok: false, problem: "CASH_NEED_PRESENT" };
  }
  // The reader's own floor (K11): the document's if higher, never below the platform's 3, whatever it says.
  const floor = Math.max(PLATFORM_PUBLIC_FLOOR, floorOf({ publicFloor: Number(d.tally.floor) }));
  // The waiting count travels only with a public shortlist (share contract section 4.3).
  if (d.tally.shortlisted === null && d.tally.waitingOnPerson !== null && d.tally.waitingOnPerson !== undefined) return { ok: false, problem: "TOTAL_BELOW_FLOOR" };
  for (const key of ["offered", "shortlisted", "confirmed", "delivered"] as const) {
    if (!(key in d.tally)) return { ok: false, problem: "MISSING_FIELD" };
    const t = d.tally[key];
    if (t === null) continue;
    if (typeof t !== "object" || typeof t.offers !== "number") return { ok: false, problem: "MISSING_FIELD" };
    if (t.offers < floor && (t.valueMinor !== null || t.cashMinor !== null)) return { ok: false, problem: "TOTAL_BELOW_FLOOR" };
    // Money is exact (R45): a whole count of minor units, never negative, never text.
    for (const money of [t.valueMinor, t.cashMinor]) {
      if (money !== null && !(Number.isSafeInteger(money) && money >= 0)) return { ok: false, problem: "MISSING_FIELD" };
    }
  }
  return { ok: true, doc: d as ShareDocShared };
}
