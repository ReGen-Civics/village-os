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
}

/** Every key of an order, in the order the API writes them. A test pins the answer to exactly this list. */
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
] as const satisfies readonly (keyof FixOrder)[];

/** An order's title: the brief's first non-empty line, bounded. Pure. */
export function titleOfBrief(brief: string): string {
  const first = brief.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0) ?? "";
  return first.slice(0, 200);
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
