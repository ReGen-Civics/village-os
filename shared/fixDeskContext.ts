/**
 * THE PAGE'S STATE AT THE PRESS (the fix desk, docs/FIX_DESK_SPEC.md section 4.2, version 1).
 *
 * Rye, 4 Dec 2026: "when they click the button after the screenshot we can capture anything else about the page
 * or that we need then." So the form, opened by a press or a paste, captures where the person stood and what the
 * page was doing, before the form covers it, and the report carries it to the desk.
 *
 * THIS FILE IS THE PRIVACY BOUNDARY. `sanitizeReportContext` is the one function the server runs on whatever a
 * client sends, and only what it returns is stored. It keeps exactly the fields below, each checked for its type
 * and bounded in length, and drops every other key. Never in it: a query string, a fragment, a request or response
 * body, a header, a cookie, storage, form values, a person's name or id. Paths are reduced to their pathname, every
 * message is scrubbed of anything shaped like an address, a phone number, a long number or a token, and the whole
 * context is refused (null) when its stored form would be over CONTEXT_MAX_BYTES. A bad context is dropped; the
 * report it came with is never refused for it.
 *
 * Pure: no I/O, no clock beyond what the caller hands in.
 */

export const REPORT_CONTEXT_VERSION = 1;
/** The stored form's ceiling, in bytes of UTF-8 JSON. Over it the context is dropped, never the report. */
export const CONTEXT_MAX_BYTES = 6 * 1024;
/** Each ring holds at most this many. */
export const CONTEXT_RING_MAX = 5;
export const CONTEXT_MESSAGE_MAX = 300;
export const CONTEXT_PATH_MAX = 200;

export interface ReportContext {
  v: 1;
  /** The pathname only: no query, no fragment. */
  path: string;
  /** Admin only: these three keys, nothing else from the query. */
  view?: { place?: string; view?: string; tab?: string };
  viewport: { w: number; h: number; dpr: number };
  touch: boolean;
  theme: "light" | "dark";
  locale: string;
  /** The short family-and-major string crashReport already sends ("Safari 17 iOS"). */
  browser: string;
  /** The entry script the page booted ("index-B6yHa53f"). */
  bundle: string;
  scrollY: number;
  /** The last five at most, scrubbed, 300 characters each. */
  errors: { message: string; at: number }[];
  /** The last five at most, pathname only. */
  failed: { method: string; path: string; status: number; at: number }[];
  /** The last five pathnames. */
  trail: string[];
  capturedAt: string;
}

/** What the server stores: the context, with the server's own version and build stamped beside it. */
export interface StoredReportContext extends ReportContext {
  server: { version: string; build: string };
}

/**
 * Anything that could be a person or a secret, replaced by a marker: the crash report's rules
 * (client/src/lib/crashReport.ts and server/routes/clientCrash.ts carry the same list). Order matters:
 * addresses before the digit runs inside them.
 */
const SCRUBS: Array<[RegExp, string]> = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "<email>"],
  [/\b(?:eyJ[\w-]+\.[\w-]+\.[\w-]+|(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{24,})\b/g, "<token>"],
  [/\+?\d[\d\s().-]{7,}\d/g, "<number>"],
  [/\b\d{5,}\b/g, "<number>"],
];

/** Anything shaped like a person or a secret, replaced by a marker. Pure. */
export function scrubContextText(text: string): string {
  let out = text;
  for (const [re, mark] of SCRUBS) out = out.replace(re, mark);
  return out;
}

/** The two scrubs a PATH keeps: an email address, and a long token (24 or more characters with a digit). */
const PATH_SCRUBS = SCRUBS.filter(([, mark]) => mark !== "<number>");

/**
 * A PATH IS NOT PROSE (the coordinator, 4 Dec 2026; Rye: "The public github issue can have the whole address"). On a
 * path, a run of digits is a page's own id (`/quests/12345`), so it goes out whole, never as `<number>`. Two scrubs stay:
 * an email address, and a long token, which is the safety net for a secret route nobody has listed in
 * SECRET_PATH_SEGMENTS yet. Free text (error messages, briefs, notes) keeps every scrub (`scrubContextText`). Pure.
 */
export function scrubPathText(text: string): string {
  let out = text;
  for (const [re, mark] of PATH_SCRUBS) out = out.replace(re, mark);
  return out;
}

const CONTROL = /[\u0000-\u001f\u007f]/g;

/**
 * A message as it may be stored: control characters out, every address inside it reduced to its path (a query
 * string or a fragment glued to a word goes, whatever the word is), scrubbed, bounded. Pure.
 */
function cleanMessage(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let text = v.replace(CONTROL, " ");
  // A query or fragment attached to anything (a URL, a path, a word) is never ours to keep.
  text = text.replace(/(\S)[?#]\S*/g, "$1");
  // An address's origin can carry credentials (https://user:pass@host); keep its path only.
  text = text.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s/]*/gi, "");
  const out = scrubContextText(text).replace(/\s+/g, " ").trim().slice(0, CONTEXT_MESSAGE_MAX);
  return out || null;
}

/*
 * A SECRET IN A PAGE'S ADDRESS (the security review of the fix desk, 4 Dec 2026). Rye, 4 Dec 2026: "The public github
 * issue can have the whole address". So a page's address goes out whole, and nothing in it is shortened or masked,
 * with one exception: a route whose path segment is a code that GRANTS something (entry, a link made for one person, a
 * share key) carries a credential there, never an address, and that one segment is replaced by SECRET_MARK wherever a
 * path is kept: the path, every entry of the trail, failed requests, the stored page address, and an order.
 *
 * The list is read from the client's router (client/src/App.tsx) and the server's routes. An opaque row id is not a
 * secret: reading the row behind it still asks who you are (`/open-proposals/:id`, `/role-applications/:id`,
 * `/messages/:id`, `/rites/ceremony/:id`, `/sessions/:id`), and a handle is a public name (`/profile/:handle`). The
 * applicant's status page (`/application-status/:ref`) carries its secret in the query, which is never kept at all.
 *
 * `segment` is the secret's place in `path.split("/")`: "/door/<code>" splits as ["", "door", "<code>"], so 2. `keep`
 * names the words that sit at that place as pages of their own (`/propose-a-role/confirm`).
 */
export interface SecretPathSegment {
  prefix: string;
  segment: number;
  keep?: readonly string[];
  why: string;
}

export const SECRET_PATH_SEGMENTS: readonly SecretPathSegment[] = [
  { prefix: "/door", segment: 2, why: "a door code: whoever holds it may ask to come into the village" },
  { prefix: "/propose-a-role", segment: 2, keep: ["confirm"], why: "a link made for one applicant, and the link that resumes a saved draft" },
  { prefix: "/role-proposals/shared", segment: 3, why: "a share key that opens a role proposal to whoever holds it" },
  { prefix: "/api/rites/door", segment: 4, why: "the same door code, as the door page asks the server about it" },
  { prefix: "/api/crews/join", segment: 4, why: "a crew's invite code: whoever holds it joins the crew" },
  { prefix: "/api/governance/role-proposals/shared", segment: 5, why: "the same share key, as the shared proposal page reads it" },
];

/** What a secret segment becomes: the house's one character for "something left out here". */
export const SECRET_MARK = "…";

/**
 * A path with every secret segment (SECRET_PATH_SEGMENTS) replaced by SECRET_MARK, and nothing else changed. The
 * route's words are matched however they are cased, as the router matches them. Pure.
 */
export function blankSecretSegments(path: string): string {
  if (typeof path !== "string" || !path.startsWith("/")) return path;
  const parts = path.split("/");
  let changed = false;
  for (const s of SECRET_PATH_SEGMENTS) {
    const pre = s.prefix.split("/");
    if (parts.length <= s.segment) continue;
    if (!pre.every((word, i) => parts[i].toLowerCase() === word)) continue;
    const seg = parts[s.segment];
    if (!seg || seg === SECRET_MARK || s.keep?.includes(seg.toLowerCase())) continue;
    parts[s.segment] = SECRET_MARK;
    changed = true;
  }
  return changed ? parts.join("/") : path;
}

/**
 * A whole address (`https://host/path` or a bare `/path`) with its path's secret segments blanked; its origin and the
 * rest of the path kept exactly. Anything else comes back as it was. Pure.
 */
export function blankSecretsInAddress(address: string): string {
  if (typeof address !== "string") return address;
  if (address.startsWith("/")) return blankSecretSegments(address);
  const m = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)(\/[^?#]*)?([\s\S]*)$/i.exec(address);
  if (!m || !m[2]) return address;
  return `${m[1]}${blankSecretSegments(m[2])}${m[3]}`;
}

/**
 * A pathname as it may be stored, or null: a string starting with one `/`, with no query and no fragment, no
 * origin, no control characters, its secret segments blanked (above), its emails and long tokens scrubbed (never its
 * digits: `scrubPathText`), and bounded. Pure.
 */
export function cleanContextPath(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const cut = v.split(/[?#]/)[0].replace(CONTROL, "");
  if (!cut.startsWith("/") || cut.startsWith("//") || cut.includes("\\")) return null;
  const out = scrubPathText(blankSecretSegments(cut)).slice(0, CONTEXT_PATH_MAX);
  return out || null;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function boundedNumber(v: unknown, min: number, max: number): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) return null;
  return v;
}

function boundedInt(v: unknown, min: number, max: number): number | null {
  const n = boundedNumber(v, min, max);
  return n === null ? null : Math.round(n);
}

/** A key from Admin's address: a short lowercase word with hyphens, the shape the garden's place kit accepts. */
const VIEW_WORD = /^[a-z0-9][a-z0-9-]{0,39}$/;
const LOCALE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
/** A millisecond time no sooner than 2020 and no later than 2100. */
const AT_MIN = 1_577_836_800_000;
const AT_MAX = 4_102_444_800_000;

function cleanView(v: unknown): ReportContext["view"] | undefined {
  if (!isObject(v)) return undefined;
  const out: NonNullable<ReportContext["view"]> = {};
  for (const k of ["place", "view", "tab"] as const) {
    const word = v[k];
    if (typeof word === "string" && VIEW_WORD.test(word)) out[k] = word;
  }
  return Object.keys(out).length ? out : undefined;
}

function ring<T>(v: unknown, clean: (item: unknown) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  // The last five are the newest: a ring is written oldest first.
  for (const item of v.slice(-CONTEXT_RING_MAX * 4)) {
    const c = clean(item);
    if (c !== null) out.push(c);
  }
  return out.slice(-CONTEXT_RING_MAX);
}

function cleanError(item: unknown): ReportContext["errors"][number] | null {
  if (!isObject(item)) return null;
  const message = cleanMessage(item.message);
  const at = boundedInt(item.at, AT_MIN, AT_MAX);
  return message && at !== null ? { message, at } : null;
}

function cleanFailed(item: unknown): ReportContext["failed"][number] | null {
  if (!isObject(item)) return null;
  const method = typeof item.method === "string" ? item.method.toUpperCase() : "";
  const path = cleanContextPath(item.path);
  const status = boundedInt(item.status, 0, 599);
  const at = boundedInt(item.at, AT_MIN, AT_MAX);
  return METHODS.has(method) && path && status !== null && at !== null ? { method, path, status, at } : null;
}

/** The size the stored form would take, in bytes of UTF-8. */
export function contextBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/**
 * THE ONE SANITISER. Whatever a client sent (an object, or the JSON string a multipart form carries), the context
 * as it may be stored, or null when it is not a version 1 context, a field it needs is missing or the wrong shape,
 * or the result would be over CONTEXT_MAX_BYTES. Unknown keys are dropped at every level. Pure.
 */
export function sanitizeReportContext(raw: unknown): ReportContext | null {
  let input: unknown = raw;
  if (typeof raw === "string") {
    // A body over the ceiling is refused before it is parsed: a stranger's megabyte is never walked.
    if (raw.length > CONTEXT_MAX_BYTES || new TextEncoder().encode(raw).length > CONTEXT_MAX_BYTES) return null;
    try {
      input = JSON.parse(raw);
    } catch {
      return null;
    }
  } else if (isObject(raw)) {
    // A JSON body arrives parsed; its size is measured the same way, as the text it was.
    try {
      if (contextBytes(raw) > CONTEXT_MAX_BYTES) return null;
    } catch {
      return null; // a cycle, or a BigInt: not something a browser sent as JSON
    }
  }
  if (!isObject(input) || input.v !== REPORT_CONTEXT_VERSION) return null;

  const path = cleanContextPath(input.path);
  const vp = isObject(input.viewport) ? input.viewport : null;
  const w = vp ? boundedInt(vp.w, 0, 100_000) : null;
  const h = vp ? boundedInt(vp.h, 0, 100_000) : null;
  const dpr = vp ? boundedNumber(vp.dpr, 0, 16) : null;
  const touch = typeof input.touch === "boolean" ? input.touch : null;
  const theme = input.theme === "light" || input.theme === "dark" ? input.theme : null;
  const locale = typeof input.locale === "string" && LOCALE.test(input.locale) ? input.locale : null;
  const browser = typeof input.browser === "string" ? scrubContextText(input.browser.replace(CONTROL, " ")).replace(/[^\w .-]/g, "").trim().slice(0, 40) : null;
  const bundle = typeof input.bundle === "string" && /^[\w-]{0,60}$/.test(input.bundle) ? input.bundle : null;
  const scrollY = boundedInt(input.scrollY, 0, 10_000_000);
  const capturedAt = typeof input.capturedAt === "string" && input.capturedAt.length <= 40 && ISO.test(input.capturedAt) && !Number.isNaN(Date.parse(input.capturedAt)) ? input.capturedAt : null;
  if (path === null || w === null || h === null || dpr === null || touch === null || theme === null || locale === null || browser === null || bundle === null || scrollY === null || capturedAt === null) {
    return null;
  }

  const view = cleanView(input.view);
  const out: ReportContext = {
    v: 1,
    path,
    ...(view ? { view } : {}),
    viewport: { w, h, dpr: Math.round(dpr * 100) / 100 },
    touch,
    theme,
    locale,
    browser,
    bundle,
    scrollY,
    errors: ring(input.errors, cleanError),
    failed: ring(input.failed, cleanFailed),
    trail: ring(input.trail, cleanContextPath),
    capturedAt,
  };
  return contextBytes(out) > CONTEXT_MAX_BYTES ? null : out;
}

/** Room the server's own stamp may take beyond the client's ceiling. */
const STAMP_ROOM = 256;

/** The context with the server's version and build beside it, as it is stored. Null in, null out. Pure. */
export function stampReportContext(ctx: ReportContext | null, server: { version: string; build: string }): StoredReportContext | null {
  if (!ctx) return null;
  const stored: StoredReportContext = { ...ctx, server: { version: String(server.version).slice(0, 40), build: String(server.build).slice(0, 80) } };
  return contextBytes(stored) > CONTEXT_MAX_BYTES + STAMP_ROOM ? null : stored;
}

/**
 * A stored context with its secret segments blanked again: the path, the trail and failed requests. A context stored
 * before the rule existed may still hold one, so whatever leaves the village (an order) passes through here. Pure.
 */
export function blankStoredContextSecrets<T extends ReportContext>(ctx: T): T {
  return {
    ...ctx,
    path: blankSecretSegments(ctx.path),
    trail: Array.isArray(ctx.trail) ? ctx.trail.map((p) => (typeof p === "string" ? blankSecretSegments(p) : p)) : ctx.trail,
    failed: Array.isArray(ctx.failed) ? ctx.failed.map((f) => (f && typeof f.path === "string" ? { ...f, path: blankSecretSegments(f.path) } : f)) : ctx.failed,
  };
}

/** A stored context read back, or null when the column holds nothing usable. Never throws. */
export function readStoredContext(raw: unknown): StoredReportContext | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isObject(parsed) && parsed.v === REPORT_CONTEXT_VERSION && typeof parsed.path === "string" ? (parsed as unknown as StoredReportContext) : null;
  } catch {
    return null;
  }
}
