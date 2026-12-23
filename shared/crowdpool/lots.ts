/**
 * LOTS FROM THE MASTERPLAN (R23): the shape a lot list arrives in, by CSV or by the founder's own agent, and the
 * one validator both go through.
 *
 * The masterplan itself is kept by the existing upload (`POST /api/map/masterplan`, server/routes/mapMasterplan.ts;
 * docs/MAP_FROM_A_MASTERPLAN.md). The platform makes no model call: the founder's own agent reads the plan and
 * drafts the lots, or a steward types them into a CSV. Either way the rows land here, every lot comes out
 * unconfirmed (`confirmed: false`), and a steward confirms them in the Crowdpool room before any offer can name
 * one. A draft never counts toward a target and never shows in public.
 *
 * THE CSV, PINNED. A header row, then one row per lot. Columns by name, in any order, case ignored:
 *   lot                required  the lot's own name or number, unique in the file
 *   category           required  the category's name; rows naming it share one category
 *   category_minimum   required  the category's minimum, in WHOLE units of the campaign's currency, digits with
 *                                at most the currency's decimals ("200000" or "200000.00"); every row of a
 *                                category gives the same figure
 *   lot_minimum        optional  this lot's own minimum (R9), same format; blank means its category's
 *   place_ref          optional  the place this lot is in the places registry (`structure_key`)
 *   category_description  optional  what a place in the category buys, in a line (K34, v1.2.13); it passes
 *                                `descriptionVerdict` (plainText.ts) or the row is refused (`BAD_DESCRIPTION`). A blank
 *                                field says nothing; the rows of a category that give one give the same text
 *                                (`CATEGORY_DESCRIPTION_DIFFERS`), so it can be written once, on the category's first row
 * No thousands separators: "200,000" is refused, since a comma ends a field. A field holding a comma or a quote
 * is wrapped in double quotes, with a quote inside written twice. Every row has exactly as many fields as the
 * header, blank ones included; a row with more or fewer is refused (`BAD_ROW`).
 *
 * Pure: no clock, no database.
 */
import { minorDigits } from "./digits";
import type { Lot, LotCategory, LotSource } from "./model";
import { descriptionVerdict, type DescriptionRefusal } from "./plainText";

export const LOT_CSV_COLUMNS = ["lot", "category", "category_minimum", "lot_minimum", "place_ref", "category_description"] as const;
export const LOT_CSV_REQUIRED = ["lot", "category", "category_minimum"] as const;

/** One lot as the CSV or an agent's draft gives it, before validation. Amounts are the text as written. */
export interface LotRow {
  lot: string;
  category: string;
  categoryMinimum: string;
  lotMinimum?: string | null;
  placeRef?: string | null;
  /** K34: what a place in the category buys. Blank says nothing. */
  categoryDescription?: string | null;
}

export type LotRowProblem =
  | "MISSING_COLUMN"
  | "EMPTY_FILE"
  | "MISSING_LOT"
  | "MISSING_CATEGORY"
  | "BAD_AMOUNT"
  | "CATEGORY_MINIMUM_DIFFERS"
  | "DUPLICATE_LOT"
  | "BAD_ROW"
  | "BAD_DESCRIPTION"
  | "CATEGORY_DESCRIPTION_DIFFERS";

export interface LotImport {
  categories: LotCategory[];
  lots: Lot[];
  /** Line 1 is the header; a problem on a row names its line. A file with any problem imports nothing. */
  problems: Array<{ line: number; code: LotRowProblem; column?: string; reason?: DescriptionRefusal }>;
}

/** An id from a name: lowercase letters and digits joined by single hyphens. */
export function slugOf(name: string): string {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Whole units as written, to minor units, or null when the text is not a plain amount in the currency's decimals. */
export function amountToMinor(text: string, currency: string): number | null {
  const t = String(text ?? "").trim();
  const digits = minorDigits(currency);
  const m = digits > 0 ? new RegExp(`^(\\d+)(?:\\.(\\d{1,${digits}}))?$`).exec(t) : /^(\d+)$/.exec(t);
  if (!m) return null;
  const minor = Number(m[1]) * 10 ** digits + (m[2] ? Number(m[2].padEnd(digits, "0")) : 0);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

/** Split CSV text into rows of fields (RFC 4180's quoting; CRLF or LF). */
export function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = String(text ?? "").replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

/**
 * Validate lot rows from either door and build the categories and the unconfirmed lots. `firstLine` is the line
 * number of the first row, for the problems (2 for a CSV with its header on line 1).
 */
export function validateLotRows(rows: readonly LotRow[], currency: string, source: Exclude<LotSource, "hand">, firstLine = 1): LotImport {
  const problems: LotImport["problems"] = [];
  const categories = new Map<string, LotCategory>();
  const lots: Lot[] = [];
  const lotIds = new Set<string>();
  rows.forEach((r, i) => {
    const line = firstLine + i;
    const lotName = String(r.lot ?? "").trim();
    const catName = String(r.category ?? "").trim();
    if (lotName === "") return void problems.push({ line, code: "MISSING_LOT", column: "lot" });
    if (catName === "") return void problems.push({ line, code: "MISSING_CATEGORY", column: "category" });
    const catMin = amountToMinor(r.categoryMinimum, currency);
    if (catMin === null) return void problems.push({ line, code: "BAD_AMOUNT", column: "category_minimum" });
    const lotMinText = String(r.lotMinimum ?? "").trim();
    const lotMin = lotMinText === "" ? null : amountToMinor(lotMinText, currency);
    if (lotMinText !== "" && lotMin === null) return void problems.push({ line, code: "BAD_AMOUNT", column: "lot_minimum" });
    const descText = String(r.categoryDescription ?? "").trim();
    const desc = descText === "" ? null : descriptionVerdict(descText);
    if (desc && !desc.ok) return void problems.push({ line, code: "BAD_DESCRIPTION", column: "category_description", reason: desc.reason });
    const catId = slugOf(catName);
    const lotId = slugOf(lotName);
    if (catId === "" || lotId === "") return void problems.push({ line, code: "BAD_ROW" });
    const known = categories.get(catId);
    if (known && known.minimumMinor !== catMin) return void problems.push({ line, code: "CATEGORY_MINIMUM_DIFFERS", column: "category_minimum" });
    if (desc?.ok && known?.description !== undefined && known.description !== desc.description) return void problems.push({ line, code: "CATEGORY_DESCRIPTION_DIFFERS", column: "category_description" });
    if (lotIds.has(lotId)) return void problems.push({ line, code: "DUPLICATE_LOT", column: "lot" });
    if (!known) categories.set(catId, { id: catId, label: catName, minimumMinor: catMin });
    if (desc?.ok) categories.get(catId)!.description = desc.description;
    lotIds.add(lotId);
    const placeRef = String(r.placeRef ?? "").trim();
    lots.push({ id: lotId, label: lotName, categoryId: catId, minimumMinor: lotMin, placeRef: placeRef === "" ? null : placeRef, source, confirmed: false });
  });
  if (rows.length === 0) problems.push({ line: firstLine, code: "EMPTY_FILE" });
  return problems.length > 0 ? { categories: [], lots: [], problems } : { categories: Array.from(categories.values()), lots, problems };
}

/** Read the pinned CSV into categories and unconfirmed lots. A file with any problem imports nothing. */
export function parseLotCsv(text: string, currency: string): LotImport {
  const rows = splitCsv(text);
  if (rows.length === 0) return { categories: [], lots: [], problems: [{ line: 1, code: "EMPTY_FILE" }] };
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const missing = LOT_CSV_REQUIRED.filter((c) => !header.includes(c));
  if (missing.length > 0) return { categories: [], lots: [], problems: missing.map((column) => ({ line: 1, code: "MISSING_COLUMN" as const, column })) };
  // Every row has exactly the header's fields (ROOM, v1.2.2): an unquoted "200,000" is two fields, and reading
  // only the first would import a minimum of 200 with no problem reported. A file with any such row imports nothing.
  const ragged = rows.slice(1).flatMap((r, i) => (r.length !== header.length ? [{ line: i + 2, code: "BAD_ROW" as const }] : []));
  if (ragged.length > 0) return { categories: [], lots: [], problems: ragged };
  const at = (name: string) => header.indexOf(name);
  const field = (r: string[], name: string) => (at(name) >= 0 ? (r[at(name)] ?? "") : "");
  const body = rows.slice(1).map((r) => ({
    lot: field(r, "lot"),
    category: field(r, "category"),
    categoryMinimum: field(r, "category_minimum"),
    lotMinimum: field(r, "lot_minimum"),
    placeRef: field(r, "place_ref"),
    categoryDescription: field(r, "category_description"),
  }));
  return validateLotRows(body, currency, "csv", 2);
}
