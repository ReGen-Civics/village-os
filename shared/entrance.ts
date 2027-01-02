/**
 * THE ENTRANCE TO THE PORTAL (the lead, 24 Nov 2026, from a team member's feedback, and the gate design
 * the lead confirmed that evening).
 *
 * "Before anyone can access the game and roles they have to give us their name and email", with a
 * WhatsApp number and a website or social link if they want, and a check that they are a person.
 * The game site is the village's inner workings: roles and their pay, the game, quests, circles,
 * powers, the calendar, members' first names. While the village keeps an entrance, ALL of it waits
 * behind one calm screen, which offers an honest taste of what is inside. The village's public site
 * is elsewhere (the entrance links to it).
 *
 * ── AN ALLOW-LIST, BOTH SIDES ───────────────────────────────────────────────
 *
 * Everything is behind the entrance except what `OPEN_PAGES` and `OPEN_APIS` name: signing in and
 * its email links, an applicant's own status, the legal pages, and what link previews and the hub
 * read. The client draws the entrance in front of every other page; the server
 * (server/lib/entrance.ts, installed in front of every route the way the people lock is) refuses
 * every other read. An allow-list is the safe direction: a page added tomorrow is gated by default.
 *
 * WHO PASSES: a signed-in member, an agent token, our own automation by its pass header, a visitor
 * with a live entry cookie (signed by the server, `ENTRY_DAYS` long), and an invited guest for their
 * one gathering. A QA viewer's `live.view` token passes as its holder, for reads only, while their
 * seat carries `qa.live_view` (server/lib/liveView.ts, mounted ahead of this gate).
 * Everybody, while the village's dial `entrance.required` is off, which is the
 * platform default: a fork turns its entrance on.
 *
 * WHAT IS KEPT: the name, the address, the optional fields, what draws them, the answer to the
 * keep-in-touch question (yes, no or unanswered) and the words they saw with each answer, the page
 * the entrance caught them on, the pages they open afterwards, the language and how the human check
 * was passed. No device fingerprint, no third-party tracking. The list is read only by whoever holds
 * `intake.moderate` (Admin, Portal visitors), and no email is ever sent to it by the platform.
 */

/**
 * A hint, not a pass: the server sets this readable cookie on every page it serves while the village
 * keeps an entrance, and clears it when the dial goes off. The client's gate reads it synchronously,
 * so a village without an entrance draws its pages with no extra round trip, and one with an
 * entrance asks `/api/entrance` before drawing a page behind it. The server's gate is the rule
 * either way.
 */
export const GATE_HINT_COOKIE = "vos_gate";

/** How long one entry is remembered on one device. */
export const ENTRY_DAYS = 90;
export const ENTRY_COOKIE = "vos_portal";

export const NAME_MAX = 120;
export const EMAIL_MAX = 320;
export const WHATSAPP_MAX = 40;
export const LINK_MAX = 500;
/** The fallback human check: a person takes at least this long to fill the form. */
export const MIN_FILL_MS = 2500;
/** Entries one connection may make in an hour before the door asks them to wait. */
export const ENTRIES_PER_HOUR = 8;

// ── A SHORT LOOK, THEN THE CODE (the lead, 24 Nov 2026) ─────────────────────
//
// While the village can send email, entering sends a 6-digit code to the address and the visitor
// goes straight in. They may look around until either `entrance.look_minutes` pass or they open
// `entrance.look_pages` pages, whichever comes first; the next page they open asks for the code.
// The step only ever appears on a page change, never over a page being read. The server holds the
// same window (with `LOOK_GRACE_MS` for a slow page), so the step is the friendly face of a rule.

export const CODE_LENGTH = 6;
/** The query a page carries after a Google entry, so the entrance asks its keep-in-touch question there. */
export const KEEP_IN_TOUCH_PARAM = "keep-in-touch";
/** A code works this long after it is sent. */
export const CODE_TTL_MS = 15 * 60 * 1000;
/** Wrong tries a code survives; the next one spends it, and a new code is needed. */
export const CODE_TRIES = 5;
/** A new code may be asked for this long after the last one. */
export const RESEND_AFTER_MS = 30 * 1000;
/** The server lets a page finish loading this long after the look ends. */
export const LOOK_GRACE_MS = 60 * 1000;

/** Six digits, nothing else (spaces and dashes a person types between them are dropped first). */
export function cleanCode(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const digits = v.replace(/[\s-]/g, "");
  return /^[0-9]{6}$/.test(digits) ? digits : null;
}

/** What the entrance says about this device's look, while it has one. */
export interface LookStatus {
  /** True while the address still needs its code. */
  needsCode: boolean;
  /** When the entry was made, ms since the epoch. */
  startedAt: number;
  /** Pages opened since, as the server counted them when the status was read. */
  pages: number;
  lookMs: number;
  lookPages: number;
  /** The address the code went to, for the step's sentence. */
  sentTo: string;
  /**
   * True once the server has closed the look: every read past the entrance now answers 401 `code_required` until the
   * code comes, so the client asks none of them (lib/entranceStatus.ts, the lead, 10 Dec 2026). `entered` stays true,
   * because the device did enter and the code step is its way back. Absent from a server older than this field.
   */
  over?: boolean;
}

/**
 * THE PAGES A HIRING VISITOR READS FREE (the lead, 10 Dec 2026, on rehearsal finding 2). With the default look of three
 * pages or three minutes, the code step met an applicant on their fourth page, between reading two role cards and
 * pressing Apply. The roles list, each role's card and every step of the application (the form and the short
 * conversation, both /propose-a-role) neither count toward the look nor start its clock. They are still recorded as
 * the visitor's journey. Their data reads keep their own gate: once the look is closed by other pages or by its time,
 * these pages ask for the code too.
 */
export const LOOK_FREE_PREFIXES = ["/roles", "/propose-a-role"] as const;

/** Whether a path is one of the pages read free of the look. */
export function lookFree(path: string): boolean {
  const p = String(path ?? "").split(/[?#]/)[0];
  return LOOK_FREE_PREFIXES.some((x) => p === x || p.startsWith(`${x}/`));
}

/**
 * Whether the look is over at a page change: the time has run, or this page would be one past the
 * pages allowed. `openedBefore` counts the pages already opened before this one.
 */
export function lookOver(look: Pick<LookStatus, "needsCode" | "startedAt" | "lookMs" | "lookPages">, openedBefore: number, now: number): boolean {
  if (!look.needsCode) return false;
  return now - look.startedAt >= look.lookMs || openedBefore >= look.lookPages;
}

/**
 * Whether the server has closed the look, so that every read past the entrance is refused until the code comes: the
 * time has run and a minute more (`LOOK_GRACE_MS`), or a page past the pages allowed was opened. One rule, read on both
 * sides: the server refuses by it, and the gate knows by it when the pages read free of the look need the code too.
 */
export function lookClosed(look: Pick<LookStatus, "startedAt" | "lookMs" | "lookPages">, opened: number, now: number): boolean {
  return now - look.startedAt > look.lookMs + LOOK_GRACE_MS || opened > look.lookPages;
}

/**
 * The pages that stay open while the village keeps an entrance, as leading path segments. A path
 * is open when it equals one of these or begins with one followed by `/`. Every other page draws
 * the entrance (which is itself the taste: it says what is inside before it asks).
 */
export const OPEN_PAGES: readonly string[] = [
  // Signing in, and the links signing in sends.
  "/login",
  "/register",
  "/forgot-password",
  "/set-password",
  "/verify-email",
  "/oauth",
  "/claim",
  "/reset",
  // A visitor signing back in with a code (shared/visitorProfile.ts). The profile itself, /visitor, stays behind.
  "/visitor/sign-in",
  // Links in the village's emails: preferences, unsubscribing, one-click answers.
  "/email",
  // An applicant's own links: confirming an application, and its status.
  "/propose-a-role/confirm",
  "/application-status",
  // A person named on a crowdpool offer confirming their address (K16): they may have no account.
  "/crowdpool/holders/confirm",
  // The camp (shared/camp.ts): an invited guest may have no account and never have entered. The page itself says nothing
  // until their own link or code lets them in, and its desk asks the capability gate.
  "/camp",
  // The legal pages.
  "/privacy",
  "/terms",
  "/404",
];

/**
 * The read APIs that stay open, as path prefixes. Every other GET under `/api` is refused to a
 * visitor who has not entered. Reads only: a write already asks who is writing.
 */
export const OPEN_APIS: readonly string[] = [
  // The entrance itself, and what every page needs to draw at all.
  "/api/entrance",
  "/api/game/config",
  "/api/settings",
  "/api/platform",
  "/api/i18n",
  "/api/brand",
  "/api/art",
  "/api/uploads",
  "/api/feedback/config",
  "/api/assistant/status",
  "/api/fx/rates",
  // Signing in, and its own token-checked doors.
  "/api/auth",
  "/api/invites",
  "/api/agent",
  "/api/admin/bootstrap",
  // Email links, an applicant's own status, and confirming an application.
  "/api/comms",
  "/api/application-status",
  "/api/governance/applications",
  "/api/open-proposals/confirm",
  // The camp: every read past its door asks for a guest's own pass, or a power (server/routes/camp.ts).
  "/api/camp",
  // The builders' desk: a builder carries the desk's own token and no session or entry cookie, and every desk route
  // answers 404 or 401 to anybody without it (server/routes/fixDeskOrders.ts).
  "/api/fix-desk",
  // What link previews and the hub read.
  "/api/og",
  "/api/public",
];

/**
 * Exactly these paths stay open, and nothing under them. `/api/modules` says which modules are on; the catalog
 * under it is gated. `/api/share-card.jpg` is the picture every page's link preview names (og:image,
 * server/lib/shareCard.ts): a public, cache-shareable card made from the village's own share picture, read by
 * LinkedIn, WhatsApp and iMessage, which never carry an entry. Behind the entrance it answered them 401, and every
 * shared link drew a grey placeholder (1 Dec 2026). `/api/admin/backup/uploads-archive` is read by the village's
 * backup job and checks that job's own token itself (`BACKUP_EXPORT_TOKEN`).
 */
const OPEN_EXACT: readonly string[] = ["/api/modules", "/api/share-card.jpg", "/api/admin/backup/uploads-archive"];

/**
 * A member's own calendar feeds, each with the query parameter that carries its key. A calendar app reads them with no
 * cookie, and each route checks its key itself, so the feed is open with a key and behind the entrance without one.
 */
const KEYED_FEEDS: Readonly<Record<string, string>> = { "/api/events/calendar.ics": "token", "/api/calendar/circles.ics": "key" };

/**
 * Paths that stay open by shape. The join link in a gathering's emails (`/api/events/<id>/join`)
 * redirects an invited person into the room; it reads nothing.
 */
const EXEMPT_SHAPES: readonly RegExp[] = [/^\/api\/events\/[^/]+\/join$/];

/** The header our own automation (release smoke, QA probes) carries to pass the entrance. */
export const ENTRANCE_PASS_HEADER = "x-entrance-pass";

/** A gathering's invite link carries this query parameter: a signed pass to that one gathering. */
export const EVENT_PASS_PARAM = "pass";
export const EVENT_PASS_COOKIE = "vos_event";
export const EVENT_PASS_DAYS = 120;

/**
 * A gated read the entrance's taste also needs, answered to a visitor who has not entered with only
 * the keys listed: the founding team's open roles by name, and nothing else (no pay, no holders, no
 * sections).
 */
export const ENTRANCE_BROCHURE_KEYS: Readonly<Record<string, readonly string[]>> = {
  "/api/org/founding-team": ["on", "roleIds", "names"],
};

function under(path: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => path === p || path.startsWith(p + "/") || path.startsWith(p + "."));
}

/**
 * THE PATH AS THE GATE READS IT. The router matches a route's words without regard to letter case, so the gate reads
 * the leading `/api` the same way: it is folded to lower case here, once, and every check on an API path reads the
 * folded text. Both sides of the gate use this one function (server/lib/entrance.ts and the checks below), so they
 * cannot come to read a path differently.
 *
 * ONLY THAT FIRST SEGMENT IS FOLDED. Everything after it stays as it was sent. The open lists are compared in exact
 * case, so a path that spells a later segment in another case is on no list and stays behind the entrance, which is
 * the safe direction, and an id or a token in a path may be case sensitive. shared/entrance.test.ts pins both halves.
 */
export function entrancePath(path: string): string {
  const p = String(path ?? "");
  return /^\/api(?=\/|$)/i.test(p) ? `/api${p.slice(4)}` : p;
}

/** Whether a path is under the API, in any letter case. A bare `/api` counts: it is no page. */
export function isApiPath(path: string): boolean {
  const p = entrancePath(path);
  return p === "/api" || p.startsWith("/api/");
}

/** Whether a page path is behind the entrance. Query and hash are ignored. */
export function pageBehindEntrance(path: string): boolean {
  const bare = path.split(/[?#]/)[0] || "/";
  return !under(bare, OPEN_PAGES);
}

/**
 * Whether an API request path is behind the entrance. The leading `/api` is read in any letter case (`entrancePath`),
 * and a bare `/api` is behind it too. `query` matters for a member's own calendar feeds alone (`KEYED_FEEDS`).
 */
export function apiBehindEntrance(path: string, query: Record<string, unknown> = {}): boolean {
  if (!isApiPath(path)) return false;
  const p = entrancePath(path);
  if (Object.prototype.hasOwnProperty.call(ENTRANCE_BROCHURE_KEYS, p)) return true;
  if (OPEN_EXACT.includes(p)) return false;
  if (under(p, OPEN_APIS)) return false;
  if (EXEMPT_SHAPES.some((re) => re.test(p))) return false;
  const key = Object.prototype.hasOwnProperty.call(KEYED_FEEDS, p) ? query[KEYED_FEEDS[p]] : "";
  return !(typeof key === "string" && key !== "");
}

/** The keys a visitor who has not entered may read from this path, or null when the path is refused whole. */
export function brochureKeysFor(path: string): readonly string[] | null {
  const p = entrancePath(path);
  return Object.prototype.hasOwnProperty.call(ENTRANCE_BROCHURE_KEYS, p) ? ENTRANCE_BROCHURE_KEYS[p] : null;
}

/**
 * A page to send the visitor on to: a same-site path, never another site. Refuses an absolute URL,
 * a protocol-relative `//host`, a backslash trick and control characters; the caller falls back to
 * `/` (shared/entrance.test.ts holds `/roles` landing on `/roles`).
 */
export function safeNext(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s.startsWith("/") || s.startsWith("//") || s.startsWith("/\\") || s.length > LINK_MAX) return null;
  if (/[\u0000-\u001f]/.test(s)) return null;
  return s;
}

// ── What the visitor sends, and what the server reads back ─────────────────

/**
 * "What draws you here?" (ops, 24 Nov 2026: "so that we can build our CRM"). One optional answer,
 * so the village can follow up with a founding seeder differently from a future neighbour. Nobody
 * is ranked, scored or sorted by it; it is a label a person chose for themselves.
 */
export const INTERESTS = ["seeder", "home", "visit", "role", "curious"] as const;
export type Interest = (typeof INTERESTS)[number];

export function isInterest(v: unknown): v is Interest {
  return typeof v === "string" && (INTERESTS as readonly string[]).includes(v);
}

/** The keep-in-touch step's answer: its own step, two buttons, stored either way. Only `yes` reaches a list. */
export const UPDATES_ANSWERS = ["yes", "no"] as const;
export type UpdatesAnswer = (typeof UPDATES_ANSWERS)[number];

export function isUpdatesAnswer(v: unknown): v is UpdatesAnswer {
  return v === "yes" || v === "no";
}

export interface EntranceForm {
  name: string;
  email: string;
  interest?: Interest;
  whatsapp?: string;
  link?: string;
  next?: string;
  locale?: string;
  /** The Turnstile answer, when the village has the check set up. */
  turnstileToken?: string;
  /** The fallback check: a field no person sees, and when the form was drawn. */
  website?: string;
  shownAt?: number;
  /** The words of the privacy line the visitor saw, as they saw them. */
  consentWords?: string;
}

export interface EntranceStatus {
  /** Whether this village keeps an entrance at all. */
  required: boolean;
  /** Whether this device has passed it (or is signed in). */
  entered: boolean;
  /** The Turnstile site key, when the village has set the check up; null means the fallback check. */
  siteKey: string | null;
  /** The one gathering an invite's pass opens on this device, or null. */
  eventPass?: string | null;
  /** True when this device passed by its entry alone (not a member, an agent or our automation): its page views are kept. */
  visitor?: boolean;
  /** Who the privacy line names for seeing or deleting what is kept (dial `entrance.privacy_contact`); "" means the village's contact address. */
  privacyContact?: string;
  /** The video behind the entrance card (dials `entrance.background_*`); null when the village set none. */
  backdrop?: EntranceBackdrop | null;
  /** Whether entering sends a code (the village can send email), so the privacy line says so. */
  codes?: boolean;
  /** This device is a visitor whose address is verified: they have a visitor profile at `/visitor` (shared/visitorProfile.ts). */
  verifiedVisitor?: boolean;
  /** The short look and its code, while this device's entry has one; null otherwise. */
  look?: LookStatus | null;
}

export interface PortalEntry {
  id: string;
  name: string;
  email: string;
  whatsapp: string | null;
  link: string | null;
  /** The keep-in-touch answer: yes, no, or null while unanswered. */
  updates: UpdatesAnswer | null;
  /** The page the entrance caught them on, the one they first asked for. */
  nextPath: string | null;
  locale: string | null;
  human: string;
  at: string;
  interest: Interest | null;
  /** When the entry reached the village's email list, or null while it has not (or was never meant to). */
  syncedAt: string | null;
  syncError: string | null;
  /** What this person has done since, matched by their address (Admin only). */
  journey?: VisitorJourney;
  /** When the visitor proved they read the address (the code or Google), or null. */
  verifiedAt?: string | null;
  /** Whether an admin has made an invitation for this visitor ("Invite to join"). */
  invited?: boolean;
  /** Whether the entry asked for a code at all (made while the village could send email). */
  codeRequired?: boolean;
  /** The pages they opened after entering, newest first (Admin only). */
  views?: PortalView[];
}

/** One page an entered visitor opened. */
export interface PortalView {
  path: string;
  roleSlug: string | null;
  at: string;
}

/** The role a page shows, when it is a role's own page (`/roles/<slug>`), else null. */
export function roleSlugOf(path: string): string | null {
  const m = /^\/roles\/([^/?#]+)$/.exec(path.split(/[?#]/)[0]);
  if (!m || m[1] === "select" || m[1] === "draft") return null;
  return m[1].slice(0, 200);
}

/** A visitor's later steps, matched by email: what they applied for, whether they hold an account, what they sent. */
export interface VisitorJourney {
  applications: Array<{ status: string; at: string }>;
  /** The account at this address, and whether it holds membership (Make member shows only when it does not). */
  account: { id: string; joined: string; member: boolean; verified?: boolean } | null;
  forms: Array<{ type: string; at: string }>;
}

export type EntranceProblem = "name" | "email" | "whatsapp" | "link";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A WhatsApp number as a person types one: digits, spaces, dashes, dots, brackets, a leading plus. */
export function cleanWhatsapp(v: unknown): string | null | false {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  if (s.length > WHATSAPP_MAX || !/^\+?[0-9 ().-]+$/.test(s)) return false;
  const digits = s.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 15 ? s : false;
}

/** A website or social link: http(s), or a bare domain or @handle that we keep as typed. */
export function cleanLink(v: unknown): string | null | false {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  if (s.length > LINK_MAX || /\s/.test(s)) return false;
  if (/^https?:\/\//i.test(s)) {
    try {
      new URL(s);
      return s;
    } catch {
      return false;
    }
  }
  if (/^(javascript|data|vbscript|file):/i.test(s)) return false;
  return /^@?[\w.-]+(\/[\w./%?=&#@+-]*)?$/.test(s) ? s : false;
}

/** The form, checked. Answers the clean fields or the first field that is wrong. */
export function parseEntrance(body: unknown): { ok: true; value: { name: string; email: string; whatsapp: string | null; link: string | null; interest: Interest | null } } | { ok: false; problem: EntranceProblem } {
  const b = (body ?? {}) as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
  if (!name || name.length > NAME_MAX) return { ok: false, problem: "name" };
  const email = typeof b.email === "string" ? b.email.trim() : "";
  if (!email || email.length > EMAIL_MAX || !EMAIL_RE.test(email)) return { ok: false, problem: "email" };
  const whatsapp = cleanWhatsapp(b.whatsapp);
  if (whatsapp === false) return { ok: false, problem: "whatsapp" };
  const link = cleanLink(b.link);
  if (link === false) return { ok: false, problem: "link" };
  // An answer the form does not offer is no answer, never a refusal: the question is optional.
  return { ok: true, value: { name, email, whatsapp, link, interest: isInterest(b.interest) ? b.interest : null } };
}

// ── The entrance's background ────────────────────────────────────────────────

/** A video behind the entrance card, with a phone-sized copy and a still image. Each is a safe address or "". */
export interface EntranceBackdrop {
  video: string;
  mobile: string;
  poster: string;
}

/** An https address or a page of this site, else "". The same rule the dials hold at the door. */
export function safeMediaUrl(v: unknown): string {
  if (typeof v !== "string") return "";
  const s = v.trim();
  if (!s || s.length > 255 || /\s/.test(s)) return "";
  if (s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\")) return s;
  return /^https:\/\/[^\s]+$/i.test(s) ? s : "";
}

/**
 * THE ENTRANCE STARTS WITH THE PAGE (page speed, 18 Dec 2026).
 *
 * A first-time visitor's page is the entrance, and the browser used to learn that late: the shell ran, asked
 * `/api/entrance`, fetched the entrance's own script, drew it, and only then met the still image behind it, which is
 * the largest thing on the screen. The server knows most of it while it writes the page: the village keeps an
 * entrance, the path is behind it, and the request carries no entry. So it says so on `<html>`
 * (never in script, so the shell's CSP hashes hold): `ENTRANCE_HINT_ATTR="outside"`. A small script in
 * client/index.html reads it, and for a device with no stored sign-in it asks for the status, into
 * `ENTRANCE_EARLY_READ`, and for the still image, at once.
 *
 * A PICTURE'S LINK IS WRITTEN BY THE SERVER AND ONLY WOKEN BY THE SCRIPT. The still image's link stands at the top of
 * the head asleep: its `rel` is `ENTRANCE_POSTER_REL`, which no browser acts on. The script turns that into "preload"
 * for the visit that will show it. No address ever passes through the script.
 *
 * A hint, like the cookie above: a member who never filled the form carries no entry either, and only the browser
 * knows they are signed in, which is why the script and not the server decides. The gate itself is unchanged.
 *
 * NOT `data-entrance`: that is the mark on the entrance's own section, and our tools read `[data-entrance] form` as
 * "the entrance is on the screen" (scripts/browser-smoke.mjs, scripts/applicant-journey.mjs). On `<html>` it would
 * make any form on any page look like the entrance, for as long as a member's visit lasts.
 */
export const ENTRANCE_HINT_ATTR = "data-entrance-hint";
export const ENTRANCE_HINT_OUTSIDE = "outside";
export const ENTRANCE_POSTER_REL = "entrance-poster";
/**
 * THE PAGE BEHIND KEEPS ITS PICTURE FOR WHOEVER WILL SEE IT. The server names a page's own large picture in an image
 * preload (the landing page's photograph, server/lib/pageMeta.ts). A visitor who stands outside is shown the
 * entrance, so that download is spent on a picture they are not shown, at the entrance's own picture's expense.
 * For a request that stands outside, the server puts that link to sleep too, beside the still image's, and the shell's
 * script wakes it for a signed-in member, whose sign-in the server cannot see and who is shown the page.
 */
export const ENTRANCE_HELD_REL = "entrance-held";
/** The window property the shell's script leaves the status read in: a promise of the status, or of null. */
export const ENTRANCE_EARLY_READ = "__villageEntrance";
/**
 * Where the browser keeps a member's sign-in, as the shell's script and the route preload read it. Neither can import
 * the client, so the name is repeated here; client/src/lib/entranceStatus.test.ts holds it to `TOKEN_KEY`.
 */
export const SIGN_IN_STORE_KEY = "village-auth-token";

/**
 * The tag in which a role's own address names the role (server/routes/roleShare.ts), `data-at` the address it is served
 * for. The entrance stands in front of that page too, and a stranger who opened a role's link should read, before
 * anything is asked of them, that the role is there. The page's title says it in a sentence; this says it as a name.
 */
export const OPENED_ROLE_META = "village-role";

/** The backdrop from the three dials, or null when there is no video to play. */
export function backdropOf(video: unknown, mobile: unknown, poster: unknown): EntranceBackdrop | null {
  const v = safeMediaUrl(video);
  if (!v) return null;
  return { video: v, mobile: safeMediaUrl(mobile), poster: safeMediaUrl(poster) };
}
