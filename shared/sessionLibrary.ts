/**
 * Live Sessions, before the call: what members bring for a circle's next
 * session, and how a session takes it up.
 *
 * ONE FILE IS THE CONTRACT for the agenda library, the way shared/sessions.ts
 * is for the room and shared/sessionTasks.ts is for the tasks. The store
 * (server/repos/sessionLibrary.ts), the logic (server/lib/sessionLibrary.ts),
 * the list on /sessions, the start card and the room's agenda stage read their
 * shapes, rules and words from here. The schema is
 * drizzle/0264_a_circle_keeps_an_agenda_library.sql.
 *
 * WHERE IT COMES FROM. The founder, on /sessions: a place for members to add
 * agenda items for an upcoming session, and a library of them to choose from
 * when a session starts. The code calls it the library. A member never reads
 * that word, because the village already has a Library (the shared material
 * library) and a Module Library: on the page it is "Agenda items", and every
 * word around it is the plain one the founder asked for (Rye, 2026-10-22: add
 * agenda items for future sessions, add anything, each session decides).
 *
 * THE LIFE OF AN ITEM. A member brings it, for one circle or for no circle in
 * particular, and it waits. The person opening a session ticks the ones it will
 * take up, and anyone in an open room can bring one more onto the agenda from
 * the agenda stage. Either way it becomes an ordinary agenda item, with the
 * note as its first note, and it is on that session's agenda. When the session
 * closes, an item the room finished is taken up, and one it did not reach comes
 * back to wait for next time, on its own: both closes (the facilitator's and a
 * quiet room's) run the same code, a quiet room has nobody to ask, and a thing
 * somebody brought stays with the circle until the circle has taken it up.
 *
 * TWO DECISIONS LIVE IN PURE FUNCTIONS, so a ruling changes one line:
 *   `canSeeBrought`  who may read an item at all.
 *   `broughtRights`  who may change its words, its circle, withdraw it, or
 *                    bring it again.
 * `mayTakeInto` adds the one rule of the room: an item fits a session of its
 * own circle, and an item for no circle fits any session.
 *
 * THE STANDING RULE is the task layer's, measured by one function for both
 * (`standingIn`, server/lib/circleStanding.ts): a member has standing in a
 * circle when they were in its last meeting, a closed session at least two
 * people were in, or sit in one of its seats now. A session somebody opened
 * and closed alone neither gives them a circle's waiting items nor takes them
 * from the people of its last real meeting. The server measures it; the
 * functions here read the set.
 *
 * THE PRIVACY LINE. A circle's waiting items are read by the people with
 * standing in it, by whoever brought each one, and by admins. An item for no
 * circle in particular is read by every member. A card carries names, never a
 * member's id, number or email. The title of a closed session reaches only the
 * people the record opens to (the people who were in it, and admins). ONCE A
 * SESSION TAKES AN ITEM UP, anyone who looks into that open room reads it and
 * its note, the way they read the rest of the agenda, and the form says so: the
 * circle line is a filter for the waiting list, and the room's own line takes
 * over from there.
 *
 * COPY RULES. Platform code carries no village's name. No em-dashes, and every
 * string a member reads lives in this file so the voice gate reads it.
 */
import {
  ITEM_AIMS,
  ROOM_COPY,
  SESSION_COPY,
  SESSION_LIMITS,
  SESSION_REFUSALS,
  SESSIONS_API,
  cleanLine,
  cleanText,
  isItemAim,
  type ItemAim,
} from "./sessions";
import { mayResolveOrDismissRoomItem, roomRights } from "./capabilities";
import { circleWords } from "./sessionTasks";
import { readRhythmKey } from "./sessionRhythm";

// ── Doors ────────────────────────────────────────────────────────────────────

/**
 * Every door, so the pages and the routes agree. A refusal is `{ error: <a
 * sentence> }` with a 4xx status.
 *
 *   GET    /api/sessions                      gains `library: LibraryPayload`
 *   POST   /api/sessions                      gains `libraryIds?: number[]`, in agenda order
 *   POST   /api/sessions/library              LibraryInput -> { item: LibraryCard }
 *   PATCH  /api/sessions/library/:itemId      Partial<LibraryInput> -> { item: LibraryCard }
 *   DELETE /api/sessions/library/:itemId      { ok }, withdraw it
 *   POST   /api/sessions/library/:itemId/again  {} -> { item: LibraryCard }, bring a taken-up item again
 *   GET    /api/sessions/:id/library          { items: LibraryCard[] }, what this viewer may bring into this open room
 *   POST   /api/sessions/:id/library          { ids: number[] } -> { ids: number[] }, onto this room's agenda
 *
 *   POST   /api/sessions/library/from-tension     { sessionId, entryId, circleId } -> { item }, a room's tension sent on
 *
 * EVERY TENSION BECOMES AN AGENDA ITEM (feature 2, Rye 2026-10-22). A tension
 * raised with a role and brought to its circle by one of the role's holders
 * (server/lib/roleTensions.ts) becomes an item waiting for that circle, which
 * works for a circle that has never met. A tension named in a room is sent to
 * a circle's agenda items from the room's backlog, or from "From last time".
 * Each item remembers where it came from (`source`, 0279), the same tension is
 * never sent twice, and a closed session's record is never written to.
 *
 * The list is not a door of its own: `GET /api/sessions/library` would be
 * read as the room numbered "library" by `GET /api/sessions/:id`, and the
 * page asks for the list every half minute anyway.
 */
export const LIBRARY_API = `${SESSIONS_API}/library`;

export function libraryItemUrl(id: number): string {
  return `${LIBRARY_API}/${id}`;
}

export function libraryAgainUrl(id: number): string {
  return `${LIBRARY_API}/${id}/again`;
}

/** Four segments, so it is never read as an item's own door (`/library/:id` takes no POST). */
export const LIBRARY_TENSION_API = `${LIBRARY_API}/from-tension`;

// ── Where an item came from ──────────────────────────────────────────────────

export const LIBRARY_SOURCE_KINDS = ["role_tension", "room_tension", "decision_review", "sera_agent", "circle_consent", "unclaimed_task"] as const;
export type LibrarySourceKind = (typeof LIBRARY_SOURCE_KINDS)[number];

/** Where an item came from: a tension raised with a role (its name), one named in a room (its circle's name, or ""), or a decision's review (its circle's name, shared/sessionDecisions.ts). */
export interface LibrarySource {
  kind: LibrarySourceKind;
  label: string;
}

/**
 * A tension's words as an agenda item: the whole of it as the title when it
 * fits, and otherwise the start of it as the title, with every word in the
 * note, so nothing the tension said is lost.
 */
export function tensionAsItem(text: string, lead = ""): { title: string; note: string | null } {
  // A lead ("Review: ") opens the title only, so the note keeps the words themselves whole.
  const line = `${lead}${text.replace(/\s+/g, " ").trim()}`;
  if (line.length <= LIBRARY_LIMITS.title) return { title: line, note: null };
  const cut = line.slice(0, LIBRARY_LIMITS.title - 3);
  const atWord = cut.lastIndexOf(" ") > LIBRARY_LIMITS.title / 2 ? cut.slice(0, cut.lastIndexOf(" ")) : cut;
  return { title: `${atWord.trimEnd()}...`, note: text.trim().slice(0, LIBRARY_LIMITS.note) };
}

/** What sending a room's tension asks for, from a body. `circleId` null is no circle in particular. */
export function cleanTensionSend(raw: unknown, liveCircleIds: ReadonlySet<string>): { ok: true; value: { sessionId: number; entryId: number; circleId: string | null } } | { ok: false; error: string } {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const sessionId = Number(b.sessionId);
  const entryId = Number(b.entryId);
  if (!Number.isInteger(sessionId) || sessionId <= 0 || !Number.isInteger(entryId) || entryId <= 0) return { ok: false, error: LIBRARY_REFUSALS.tensionNotFound };
  const circleId = b.circleId == null || b.circleId === "" ? null : String(b.circleId);
  if (circleId != null && !liveCircleIds.has(circleId)) return { ok: false, error: LIBRARY_REFUSALS.circleGone };
  return { ok: true, value: { sessionId, entryId, circleId } };
}

/**
 * May this person send a room's tension on. In an open room: whoever named it,
 * the session's facilitator or secretary, and admins. From a closed session:
 * anybody who was in it, since "From last time" offers it to them, and admins.
 */
export function maySendTension(
  entry: { authorNo: number },
  session: { open: boolean; facilitatorNo: number; secretaryNo: number | null },
  viewer: { no: number | null; admin: boolean; wasThere: boolean },
): boolean {
  if (viewer.admin) return true;
  const no = viewer.no != null && viewer.no > 0 ? viewer.no : null;
  if (no == null) return false;
  if (!session.open) return viewer.wasThere;
  const rights = roomRights(session, viewer);
  return entry.authorNo === no || rights.facilitates || rights.secretary;
}

/** One open room's own list, and the door that brings items onto its agenda. */
export function roomLibraryUrl(sessionId: number): string {
  return `${SESSIONS_API}/${sessionId}/library`;
}

/** One card's anchor on /sessions is `brought-<id>`. */
export const BROUGHT_ANCHOR_PREFIX = "brought-";

export function broughtAnchor(id: number): string {
  return `${BROUGHT_ANCHOR_PREFIX}${id}`;
}

/**
 * The link every notice about an item carries: its own card on /sessions.
 * Never the session itself, because a closed record refuses anybody who was
 * not in it, and a notice never sends somebody to a page that would refuse them.
 */
export function broughtLink(id: number): string {
  return `/sessions#${broughtAnchor(id)}`;
}

/** The item a location hash names ("#brought-12" or "brought-12"), or null. */
export function broughtIdFromHash(hash: string | null | undefined): number | null {
  const m = /^#?brought-([1-9]\d{0,9})$/.exec(typeof hash === "string" ? hash.trim() : "");
  const id = m ? Number(m[1]) : Number.NaN;
  return Number.isSafeInteger(id) ? id : null;
}

// ── Statuses and limits ──────────────────────────────────────────────────────

/** waiting: brought, not on any agenda. on_agenda: on an open session's agenda. taken_up: a session finished it. */
export const LIBRARY_STATUSES = ["waiting", "on_agenda", "taken_up"] as const;
export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

export function isLibraryStatus(v: unknown): v is LibraryStatus {
  return typeof v === "string" && (LIBRARY_STATUSES as readonly string[]).includes(v);
}

/** How a take left its session: the room finished it, or it came back to wait. */
export const TAKE_OUTCOMES = ["taken_up", "back"] as const;
export type TakeOutcome = (typeof TAKE_OUTCOMES)[number];

export const LIBRARY_LIMITS = {
  title: SESSION_LIMITS.agendaTitle,
  note: SESSION_LIMITS.text,
  /** Items one member may have waiting at once. */
  waitingPerMember: 50,
  /** Items one member may bring in an hour. */
  addsPerHour: 60,
  /** Changes, withdrawals and items brought again by one member in an hour. */
  changesPerHour: 120,
  /** A taken-up item shows under "Taken up lately" for three moons. */
  takenUpDays: 89,
  /** And at most this many of them. */
  takenUpShown: 30,
  /** "What would settle it?", one line (0460). */
  outcomeWanted: 300,
  /** A room's short answer when it resolves an item on the spot (0460). */
  resolution: 300,
  /** The circles one item may be suggested for, its own first (0460). */
  circles: 6,
} as const;

/**
 * How a room settled an item without its agenda (0460, the lead, 7 Dec 2026): resolved on the spot with a short
 * answer, or dismissed from the library. A settled item keeps the status taken_up, so the previous release reads it
 * as taken up and "Add it again" undoes it; `settledAs` says which.
 */
export const SETTLED_AS = ["resolved", "dismissed"] as const;
export type SettledAs = (typeof SETTLED_AS)[number];

/** A day as YYYY-MM-DD that is a real date, or null. */
export function readDay(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return null;
  const d = new Date(`${v.trim()}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v.trim() ? null : v.trim();
}

/**
 * The room's suggestions in order (the lead, 7 Dec 2026): whatever is needed soonest first, then the newest, then the
 * higher id, so two items brought in the same second keep one order.
 */
export function suggestionOrder(a: Pick<LibraryCard, "neededBy" | "broughtAt" | "id">, b: Pick<LibraryCard, "neededBy" | "broughtAt" | "id">): number {
  const by = (c: Pick<LibraryCard, "neededBy">) => c.neededBy ?? "9999-12-31";
  return by(a).localeCompare(by(b)) || (Date.parse(b.broughtAt) || 0) - (Date.parse(a.broughtAt) || 0) || b.id - a.id;
}

/** The minutes an item gets on the agenda, by its aim. The room changes them as it likes. */
export const LIBRARY_MINUTES: Record<ItemAim, number> = { report: 5, explore: 10, decide: 15 };

/** The aim an item takes onto the agenda: its own, or explore when the member was not sure. */
export function agendaAimFor(aim: ItemAim | null): ItemAim {
  return aim ?? "explore";
}

// ── Wire shapes ──────────────────────────────────────────────────────────────

/** One item as any reader sees it. Names only: never a member's id, number or email. */
export interface LibraryCard {
  id: number;
  title: string;
  aim: ItemAim | null;
  note: string | null;
  circleId: string | null;
  circleName: string | null;
  /**
   * The meeting it waits for (0401): one of its circle's rhythms by key, or
   * null for the circle's next meeting, whichever rhythm. Absent from an older
   * server.
   */
  rhythmKey?: string | null;
  /** That rhythm's name, or null for none. */
  rhythmName?: string | null;
  /** The bringer's name, or SESSION_SOMEONE. */
  broughtBy: string;
  /** The viewer brought it. */
  mine: boolean;
  /** ISO instant. */
  broughtAt: string;
  status: LibraryStatus;
  /**
   * The session it is on, or was taken up in, only when the viewer may read
   * that session: an open room always, a closed record for the people who were
   * in it and admins. Null otherwise, and for a record that was deleted.
   */
  session: { id: number; title: string; open: boolean } | null;
  /** ISO instant it was taken up, or null. */
  settledAt: string | null;
  /** ISO instant it last came back to wait, or null. */
  backAt: string | null;
  /** Who last changed its words, when that was not the bringer. */
  changedBy: string | null;
  /** Change its title, aim and note (while it waits). */
  canEdit: boolean;
  /** Change which circle it is for (while it waits). The circle is the item's audience. */
  canMoveCircle: boolean;
  canWithdraw: boolean;
  canBringAgain: boolean;
  /** Where it came from, when it was a tension: a role's, or a room's. */
  source: LibrarySource | null;
  /** The other circles it is suggested for, beyond `circleId` (0460). Absent from an older server. */
  alsoCircles?: Array<{ id: string; name: string }>;
  /** "What would settle it?" in the bringer's words, or null (0460). */
  outcomeWanted?: string | null;
  /** YYYY-MM-DD it is needed by, or null (0460). */
  neededBy?: string | null;
  /** How a room settled it without its agenda, or null (0460). */
  settledAs?: SettledAs | null;
  /** The room's short answer when it was resolved, or null. */
  resolution?: string | null;
  /** Resolve or dismiss it here: only on an open room's own list (GET /api/sessions/:id/library). */
  canSettle?: boolean;
  /** Dismiss it here: as `canSettle`, except an item for no circle, which only whoever brought it dismisses (QA finding 39). */
  canDismiss?: boolean;
}

export interface LibraryPayload {
  items: LibraryCard[];
  /** The circles the viewer has standing in, so their own come first. Their own, never anybody else's. */
  myCircleIds: string[];
}

/** What a member sends to bring an item, or to change one. */
export interface LibraryInput {
  title: string;
  aim?: ItemAim | null;
  note?: string | null;
  /** A live circle's id, or null for no circle in particular. */
  circleId?: string | null;
  /** One of that circle's rhythms by key, or null for its next meeting, whichever rhythm. Needs a circle. */
  rhythmKey?: string | null;
  /** Every circle it is suggested for, its own first; when sent, the first is its circle (0460). */
  circleIds?: string[];
  outcomeWanted?: string | null;
  neededBy?: string | null;
}

/** What settling an item in a room sends (POST /api/sessions/:id/library/:itemId/settle). */
export interface SettleInput {
  as: SettledAs;
  /** Needed to resolve: how the room settled it, in one short line. */
  answer?: string;
}

export function roomSettleUrl(sessionId: number, itemId: number): string {
  return `${SESSIONS_API}/${sessionId}/library/${itemId}/settle`;
}

/**
 * Does an item for meeting `itemKey` wait for a meeting of rhythm
 * `meetingKey`? An item for no meeting in particular ("" or null) waits for
 * every one of its circle's meetings, as items did before a circle had
 * several rhythms; so does one whose rhythm the circle no longer keeps
 * (`circleKeys`), so nothing waits for a meeting that will never come. A
 * meeting from the circle's own calendar (`meetingKey` null) takes only the
 * items for any meeting.
 */
export function waitsForMeeting(itemKey: string | null | undefined, meetingKey: string | null, circleKeys: ReadonlySet<string>): boolean {
  if (!itemKey || !circleKeys.has(itemKey)) return true;
  return itemKey === meetingKey;
}

// ── The rules, as pure functions ─────────────────────────────────────────────

/** One row as the rules read it. People are numbers. */
export interface LibrarySubject {
  circleId: string | null;
  broughtByNo: number;
  status: LibraryStatus;
  /** The other circles it is suggested for (0460). Their people read it, and their rooms may take it. */
  alsoCircleIds?: readonly string[];
}

/** Every circle an item is for: its own, then the others. Empty for an item for no circle in particular. */
export function circlesOf(item: Pick<LibrarySubject, "circleId" | "alsoCircleIds">): string[] {
  return item.circleId == null ? [] : [item.circleId, ...(item.alsoCircleIds ?? []).filter((c) => c !== item.circleId)];
}

/**
 * Who is asking, as the server measured it.
 *
 *   standing  the circles they were in the last meeting of (two or more
 *             people in the room), or sit in a seat of now: the task layer's
 *             rule, from the same function.
 *   hostsIn   the circles where they facilitate or keep notes for an open
 *             session AND have standing. A session with no circle never puts
 *             anybody here: any member can open one with a title, so hosting
 *             it says nothing about the items that wait.
 */
export interface LibraryViewer {
  no: number | null;
  admin: boolean;
  standing: ReadonlySet<string>;
  hostsIn: ReadonlySet<string>;
}

function brought(item: Pick<LibrarySubject, "broughtByNo">, viewer: LibraryViewer): boolean {
  return viewer.no != null && viewer.no > 0 && item.broughtByNo === viewer.no;
}

/**
 * Who may read an item at all: whoever brought it, admins, every member for an
 * item for no circle in particular, and the people with standing in its circle.
 * A member may bring something to a circle they are not in, the way a tension
 * is raised with the circle that holds it, and they always see their own.
 */
export function canSeeBrought(item: Pick<LibrarySubject, "circleId" | "broughtByNo" | "alsoCircleIds">, viewer: LibraryViewer): boolean {
  return brought(item, viewer) || viewer.admin || item.circleId == null || circlesOf(item).some((c) => viewer.standing.has(c));
}

export interface LibraryRights {
  /** Its title, aim and note. */
  words: boolean;
  /** Which circle it is for. */
  circle: boolean;
  withdraw: boolean;
  bringAgain: boolean;
}

/**
 * Who may do what to one item. Every right needs `canSeeBrought` first; the
 * server answers 404 to anybody who may not see it.
 *
 *   words       whoever brought it, admins, and the facilitator or secretary of
 *               an open session of its circle who has standing there (the
 *               room's own edit rights, carried one step out). Never a host for
 *               an item for no circle: nobody has standing in "no circle".
 *   circle      whoever brought it, and admins. The circle decides who reads it.
 *   withdraw    whoever brought it, and admins, at any time. On an agenda, the
 *               room keeps its agenda item as it stands.
 *   bringAgain  whoever brought it, and admins.
 *
 * Each right says WHO, never WHEN: the words and the circle change only while
 * the item waits, and an item is brought again only once a session took it up.
 * The server checks the status after the right, with its own sentence, and a
 * card offers a control only when both hold.
 */
export function broughtRights(item: Pick<LibrarySubject, "circleId" | "broughtByNo">, viewer: LibraryViewer): LibraryRights {
  const own = brought(item, viewer) || viewer.admin;
  const hosts = item.circleId != null && viewer.hostsIn.has(item.circleId);
  return {
    words: own || hosts,
    circle: own,
    withdraw: own,
    bringAgain: own,
  };
}

/** May this viewer take this item into a session of `roomCircleId` (null: a session with no circle). */
export function mayTakeInto(item: LibrarySubject, viewer: LibraryViewer, roomCircleId: string | null): boolean {
  if (item.status !== "waiting" || !canSeeBrought(item, viewer)) return false;
  return item.circleId == null || (roomCircleId != null && circlesOf(item).includes(roomCircleId));
}

/**
 * May this person resolve or dismiss a waiting item from this open room (0460): only an item the room may take (it
 * waits, they may see it, it fits the room's circle), and then the gate's rule (`mayResolveOrDismissRoomItem`): for an
 * item for a circle, the room's facilitator or secretary, whoever brought it, and admins; for an item for no circle,
 * whoever brought it, or a host of a session with it on its agenda (QA findings 39 and 52). An item that waits is on no
 * agenda, so from a room that means whoever brought it. Everybody else in the room adds it to the agenda as before.
 */
export function maySettleIn(
  item: LibrarySubject,
  viewer: LibraryViewer,
  room: { circleId: string | null; facilitatorNo: number; secretaryNo: number | null },
): boolean {
  if (!mayTakeInto(item, viewer, room.circleId)) return false;
  return mayResolveOrDismissRoomItem(roomRights(room, viewer), { broughtIt: brought(item, viewer), hasCircle: item.circleId != null, onThisAgenda: item.status === "on_agenda" });
}

/** May this person dismiss it: the same rule as resolving it since QA finding 52, kept as its own name for the room's list. */
export function mayDismissIn(
  item: LibrarySubject,
  viewer: LibraryViewer,
  room: { circleId: string | null; facilitatorNo: number; secretaryNo: number | null },
): boolean {
  return maySettleIn(item, viewer, room);
}

/**
 * Which items a session may take, from the rows the server locked. All or
 * none: one id that is missing, hidden, for another circle or no longer
 * waiting refuses the whole batch with one sentence that names no id, so a
 * refusal never says an item exists. Ids already on this session's agenda
 * (`alreadyHere`) are a quiet yes and are left out. Keeps the order asked.
 */
export function planTakes<R extends LibrarySubject & { id: number }>(
  wanted: readonly number[],
  rows: readonly R[],
  viewer: LibraryViewer,
  roomCircleId: string | null,
  alreadyHere: ReadonlySet<number> = new Set(),
): { ok: true; take: R[] } | { ok: false } {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const take: R[] = [];
  for (const id of wanted) {
    if (alreadyHere.has(id)) continue;
    const row = byId.get(id);
    if (!row || !mayTakeInto(row, viewer, roomCircleId)) return { ok: false };
    take.push(row);
  }
  return { ok: true, take };
}

// ── Reading a body ───────────────────────────────────────────────────────────

type Clean<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

const bodyOf = (raw: unknown): Record<string, unknown> =>
  raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
const has = (b: Record<string, unknown>, k: string) => Object.prototype.hasOwnProperty.call(b, k) && b[k] !== undefined;

function readAim(v: unknown): Clean<ItemAim | null> {
  if (v == null || v === "") return { ok: true, value: null };
  return isItemAim(v) ? { ok: true, value: v } : { ok: false, status: 400, error: SESSION_REFUSALS.aimNeeded };
}

function readCircle(v: unknown, circleIds: ReadonlySet<string>): Clean<string | null> {
  if (v == null || v === "") return { ok: true, value: null };
  return typeof v === "string" && circleIds.has(v) ? { ok: true, value: v } : { ok: false, status: 400, error: SESSION_REFUSALS.circleUnknown };
}

/** A meeting's key from a body: null for none, refused when it does not read. Whether the circle keeps it is the server's to ask. */
function readMeeting(v: unknown): Clean<string | null> {
  if (v == null || v === "") return { ok: true, value: null };
  const key = readRhythmKey(v);
  return key ? { ok: true, value: key } : { ok: false, status: 400, error: LIBRARY_REFUSALS.meetingUnknown };
}

/**
 * Every circle an item is for, from `circleIds` (0460): each a live circle, each once, at most LIBRARY_LIMITS.circles.
 * The first is its circle. `circleId`, when sent too, must be among them and goes first. Null when not sent.
 */
function readCircles(b: Record<string, unknown>, circleIds: ReadonlySet<string>): Clean<string[] | null> {
  if (!has(b, "circleIds")) return { ok: true, value: null };
  const raw = b.circleIds;
  if (raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw) || raw.length > LIBRARY_LIMITS.circles) return { ok: false, status: 400, error: LIBRARY_REFUSALS.tooManyCircles };
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== "string" || !circleIds.has(v)) return { ok: false, status: 400, error: SESSION_REFUSALS.circleUnknown };
    if (!out.includes(v)) out.push(v);
  }
  if (has(b, "circleId") && b.circleId != null && b.circleId !== "") {
    const first = String(b.circleId);
    if (!out.includes(first)) return { ok: false, status: 400, error: SESSION_REFUSALS.circleUnknown };
    return { ok: true, value: [first, ...out.filter((c) => c !== first)] };
  }
  return { ok: true, value: out };
}

/** The two questions an item is asked when it is added (0460), each optional. */
function readAsked(b: Record<string, unknown>): Clean<{ outcomeWanted?: string | null; neededBy?: string | null }> {
  const out: { outcomeWanted?: string | null; neededBy?: string | null } = {};
  if (has(b, "outcomeWanted")) out.outcomeWanted = cleanLine(b.outcomeWanted, LIBRARY_LIMITS.outcomeWanted) || null;
  if (has(b, "neededBy")) {
    if (b.neededBy === null || b.neededBy === "") out.neededBy = null;
    else {
      const day = readDay(b.neededBy);
      if (!day) return { ok: false, status: 400, error: LIBRARY_REFUSALS.neededByBad };
      out.neededBy = day;
    }
  }
  return { ok: true, value: out };
}

/** A new item's fields, cleaned and clipped. The circle is checked against the village's live circles. */
export function cleanBrought(
  raw: unknown,
  circleIds: ReadonlySet<string>,
): Clean<{ title: string; aim: ItemAim | null; note: string | null; circleId: string | null; rhythmKey?: string; alsoCircleIds?: string[]; outcomeWanted?: string | null; neededBy?: string | null }> {
  const b = bodyOf(raw);
  const title = cleanLine(b.title, LIBRARY_LIMITS.title);
  if (!title) return { ok: false, status: 400, error: SESSION_REFUSALS.itemTitleNeeded };
  const aim = readAim(b.aim);
  if (!aim.ok) return aim;
  const many = readCircles(b, circleIds);
  if (!many.ok) return many;
  const circle = many.value ? ({ ok: true, value: many.value[0] ?? null } as const) : readCircle(b.circleId, circleIds);
  if (!circle.ok) return circle;
  const asked = readAsked(b);
  if (!asked.ok) return asked;
  const meeting = readMeeting(b.rhythmKey);
  if (!meeting.ok) return meeting;
  if (meeting.value && !circle.value) return { ok: false, status: 400, error: LIBRARY_REFUSALS.meetingUnknown };
  // A key only when one was named, so an item for the circle's next meeting reads as it always did.
  return {
    ok: true,
    value: {
      title,
      aim: aim.value,
      note: cleanText(b.note, LIBRARY_LIMITS.note),
      circleId: circle.value,
      ...(meeting.value ? { rhythmKey: meeting.value } : {}),
      // Only what was sent, so an item added the old way reads as it always did.
      ...(many.value && many.value.length > 1 ? { alsoCircleIds: many.value.slice(1) } : {}),
      ...asked.value,
    },
  };
}

/** The fields a change sends. A key left out is left alone; a note sent empty is cleared. */
export function cleanBroughtPatch(
  raw: unknown,
  circleIds: ReadonlySet<string>,
): Clean<{ title?: string; aim?: ItemAim | null; note?: string | null; circleId?: string | null; rhythmKey?: string | null; alsoCircleIds?: string[]; outcomeWanted?: string | null; neededBy?: string | null }> {
  const b = bodyOf(raw);
  const out: { title?: string; aim?: ItemAim | null; note?: string | null; circleId?: string | null; rhythmKey?: string | null; alsoCircleIds?: string[]; outcomeWanted?: string | null; neededBy?: string | null } = {};
  if (has(b, "title")) {
    const title = cleanLine(b.title, LIBRARY_LIMITS.title);
    if (!title) return { ok: false, status: 400, error: SESSION_REFUSALS.itemTitleNeeded };
    out.title = title;
  }
  if (has(b, "aim")) {
    const aim = readAim(b.aim);
    if (!aim.ok) return aim;
    out.aim = aim.value;
  }
  if (has(b, "note")) out.note = cleanText(b.note, LIBRARY_LIMITS.note);
  const many = readCircles(b, circleIds);
  if (!many.ok) return many;
  if (many.value) {
    out.circleId = many.value[0] ?? null;
    out.alsoCircleIds = many.value.slice(1);
  } else if (has(b, "circleId")) {
    const circle = readCircle(b.circleId, circleIds);
    if (!circle.ok) return circle;
    out.circleId = circle.value;
  }
  const asked = readAsked(b);
  if (!asked.ok) return asked;
  Object.assign(out, asked.value);
  if (has(b, "rhythmKey")) {
    const meeting = readMeeting(b.rhythmKey);
    if (!meeting.ok) return meeting;
    out.rhythmKey = meeting.value;
  }
  return { ok: true, value: out };
}

/** What settling an item sends (0460): resolved needs a short answer; dismissed takes none. */
export function cleanSettle(raw: unknown): Clean<{ as: SettledAs; answer: string | null }> {
  const b = bodyOf(raw);
  if (b.as !== "resolved" && b.as !== "dismissed") return { ok: false, status: 400, error: LIBRARY_REFUSALS.settleHow };
  if (b.as === "dismissed") return { ok: true, value: { as: "dismissed", answer: null } };
  const answer = cleanLine(b.answer, LIBRARY_LIMITS.resolution);
  if (!answer) return { ok: false, status: 400, error: LIBRARY_REFUSALS.answerNeeded };
  return { ok: true, value: { as: "resolved", answer } };
}

/**
 * A list of item ids, in the order sent, each once. Null when it is not a list
 * of whole numbers, or holds more than an agenda can.
 */
export function cleanIds(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length > SESSION_LIMITS.maxAgenda) return null;
  const out: number[] = [];
  for (const v of raw) {
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v >= 2 ** 31) return null;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

// ── Grouping, for the page ───────────────────────────────────────────────────

/** Newest first, then the higher id, so two items brought in the same second keep one order. */
function newestFirst(a: Pick<LibraryCard, "broughtAt" | "id">, b: Pick<LibraryCard, "broughtAt" | "id">): number {
  return (Date.parse(b.broughtAt) || 0) - (Date.parse(a.broughtAt) || 0) || b.id - a.id;
}

export interface LibraryGroup {
  /** A circle's id, or null for no circle in particular. */
  circleId: string | null;
  heading: string;
  items: LibraryCard[];
}

/**
 * The waiting list as a circle reads it: one group per circle, the viewer's own
 * circles first, then the others by name, then no circle in particular. Inside
 * a group, newest first (the lead, 7 Dec 2026: "whenever showing agenda items
 * show latest first"), so what came in last is read at the top.
 */
export function groupByCircle(items: readonly LibraryCard[], myCircleIds: readonly string[]): LibraryGroup[] {
  const groups = new Map<string, LibraryGroup>();
  for (const item of items) {
    const key = item.circleId ?? "";
    let g = groups.get(key);
    if (!g) {
      g = { circleId: item.circleId, heading: item.circleId ? circleWords(item.circleName ?? item.circleId) : SESSION_COPY.noCircle, items: [] };
      groups.set(key, g);
    }
    g.items.push(item);
  }
  const mine = new Set(myCircleIds);
  const rank = (g: LibraryGroup) => (g.circleId == null ? 2 : mine.has(g.circleId) ? 0 : 1);
  const out = Array.from(groups.values()).sort((a, b) => rank(a) - rank(b) || a.heading.localeCompare(b.heading));
  for (const g of out) g.items.sort(newestFirst);
  return out;
}

/** Is this card for this circle: its own, or one of the others it is suggested for (0460). */
export function isFor(card: Pick<LibraryCard, "circleId" | "alsoCircles">, circleId: string): boolean {
  return card.circleId === circleId || (card.circleId != null && (card.alsoCircles ?? []).some((c) => c.id === circleId));
}

/** The start card's two groups for the circle chosen there, each in the order asked for. */
function startCardItems(items: readonly LibraryCard[], circleId: string | null, order: (a: LibraryCard, b: LibraryCard) => number): LibraryCard[] {
  const waiting = items.filter((i) => i.status === "waiting");
  // Its own circle, or one of the others it is suggested for (0460).
  const own = circleId ? waiting.filter((i) => isFor(i, circleId)).sort(order) : [];
  return [...own, ...waiting.filter((i) => i.circleId == null).sort(order)];
}

/**
 * What the start card offers for the circle chosen there, in the order it is
 * shown: that circle's waiting items, then the ones for no circle in
 * particular, each newest first (the lead, 7 Dec 2026: "whenever showing agenda
 * items show latest first"). A session for no circle is offered only those for
 * no circle.
 */
export function offeredFor(items: readonly LibraryCard[], circleId: string | null): LibraryCard[] {
  return startCardItems(items, circleId, newestFirst);
}

/**
 * THE ORDER A NEW SESSION'S AGENDA TAKES WHAT THE START CARD OFFERS, which is
 * the order the meeting walks its items until the room moves them: the
 * circle's own, then the ones for no circle in particular, each oldest first,
 * so whatever has waited longest is taken up first. It is the order
 * `offeredFor` showed until the lists turned newest first, and it stays as it
 * was on purpose: the lead asked for the lists to read latest first, and
 * nobody asked for a meeting to start with what arrived last.
 */
export function agendaOrderFor(items: readonly LibraryCard[], circleId: string | null): LibraryCard[] {
  return startCardItems(items, circleId, (a, b) => Date.parse(a.broughtAt) - Date.parse(b.broughtAt) || a.id - b.id);
}

// ── Words ────────────────────────────────────────────────────────────────────

/** "Agenda items for the Garden circle", or "Agenda items for any circle" for a session with no circle. */
export function broughtFor(circleName: string | null): string {
  return circleName ? `Agenda items for the ${circleWords(circleName)}` : "Agenda items for any circle";
}

export const LIBRARY_COPY = {
  sectionTitle: "Agenda items",
  sectionLede: "Add agenda items for future sessions. You can add anything: each session decides which topics to explore.",
  bringButton: "Add an agenda item",
  formTitle: "Add an agenda item",
  titleLabel: ROOM_COPY.itemTitleLabel,
  titlePlaceholder: ROOM_COPY.itemTitlePlaceholder,
  aimLabel: SESSION_COPY.agendaAimLabel,
  aimNotSure: "Not sure yet",
  aimNotSureHint: "The room chooses the aim when it takes it up.",
  noteLabel: "Anything the circle should know first?",
  notePlaceholder: "Optional",
  circleLabel: "Which circle is it for?",
  circleChoose: "Choose a circle",
  circleNeeded: `Choose a circle, or ${SESSION_COPY.noCircle}.`,
  noCircle: SESSION_COPY.noCircle,
  seenHint: "Once a session takes it up, anyone who looks into that session can read it.",
  addButton: ROOM_COPY.addItemButton,
  adding: "Adding...",
  cancel: ROOM_COPY.cancel,
  edit: ROOM_COPY.edit,
  save: ROOM_COPY.save,
  saving: "Saving...",
  saved: (circleName: string | null): string =>
    circleName ? `Thanks. It's added for the ${circleWords(circleName)}.` : "Thanks. It's added for any circle.",
  /** The lede above already says what this is for, so the empty list says only that. */
  empty: "Nothing added yet.",
  broughtBy: (name: string, date: string): string => `Added by ${name} · ${date}`,
  /** On the room's agenda row, where whoever added it may not be in the room. */
  broughtByName: (name: string): string => `Added by ${name}`,
  broughtByYou: (date: string): string => `Added by you · ${date}`,
  changedBy: (name: string): string => `Words changed by ${name}`,
  takenUpLately: "Taken up lately",
  withdraw: "Remove it",
  withdrawConfirm: "Remove this item? The circle won't see it anymore.",
  withdrawOnAgenda: "Remove this item? It stays on the agenda it's on, and the circle won't see it here anymore.",
  keep: "Keep it",
  withdrawYes: "Remove",
  withdrawing: "Removing...",
  bringAgain: "Add it again",
  /** The start card. */
  startHint: "Choose what this session takes up. You can add more and reorder them in the room.",
  startWith: (n: number): string => (n === 1 ? "Open the room with 1 item" : `Open the room with ${n} items`),
  /** The room's card in the agenda stage. */
  roomNoCircle: SESSION_COPY.noCircle,
  addToAgenda: ROOM_COPY.addToAgenda,
  showAll: "Show all",
  showLess: "Show less",
  loadFailed: "The agenda items didn't load. Try again in a moment.",
  failed: "That did not go through. Try again in a moment.",
  /** The questions asked when an item is added (0460). */
  alsoCirclesLabel: "Suggest it for other circles too",
  alsoCirclesHint: "Their sessions will see it as well.",
  outcomeLabel: "What would settle it?",
  outcomePlaceholder: "Optional. A decision, an answer, a date...",
  neededByLabel: "Needed by",
  neededByHint: "Optional. Suggestions show what is needed soonest first.",
  /** On a card. */
  settleWith: (outcome: string): string => `Settled when: ${outcome}`,
  neededByOn: (date: string): string => `Needed by ${date}`,
  alsoFor: (names: string): string => `Also for ${names}`,
  /** The room's card (0460). */
  suggestedTitle: "Suggested for this meeting",
  resolve: "Resolve it now",
  resolveLabel: "How was it settled?",
  resolvePlaceholder: "One short line for the record",
  resolveYes: "Save the answer",
  dismiss: "Dismiss",
  dismissConfirm: "Dismiss it? It leaves the agenda items, and the person who added it can add it again.",
  dismissYes: "Dismiss it",
  settling: "Saving...",
} as const;

/** The line the room's record keeps for an item resolved on the spot (0460). Written by the server, kept as said. */
export const resolvedEntry = (title: string, answer: string): string => `Resolved from the agenda items: ${title}. ${answer}`;

/** The line a card says about where it came from, keyed by the source union. */
/**
 * Who an item says added it when nobody in particular did (`brought_by_no` 0):
 * a decision's review is the circle's own, and an unclaimed task's is the
 * village's. Null for anything else, which keeps
 * the name the library would give it.
 */
export function addedByCircle(kind: string, label: string): string | null {
  // An offered task nobody took up is put on the agenda by the village itself, never by a person.
  if (kind === "unclaimed_task") return "the village";
  return kind === "decision_review" && label.trim() ? `the ${circleWords(label)}` : null;
}

export const LIBRARY_SOURCE_LINE: Record<LibrarySourceKind, (label: string) => string> = {
  role_tension: (role) => `From a tension raised with ${role}`,
  room_tension: (circle) => (circle ? `From a tension named in a session of the ${circleWords(circle)}` : "From a tension named in a session"),
  decision_review: (circle) => (circle ? `A decision the ${circleWords(circle)} set a date to review` : "A decision set a date to review"),
  // A draft Sera's agent put in the library (addendum v6, B7). A person brings it to the room.
  sera_agent: () => "Drafted by Sera's agent",
  // A proposal sent for consent between meetings that did not settle in its window (shared/circleConsent.ts).
  circle_consent: (circle) => (circle ? `A proposal the ${circleWords(circle)} did not settle between meetings` : "A proposal not settled between meetings"),
  // A task offered to a member that nobody took up in time (server/lib/memberTaskOffers.ts). The label is its role's name.
  unclaimed_task: (role) => (role ? `A task for ${role} that nobody has taken up yet` : "A task nobody has taken up yet"),
};

/** Sending a room's tension on, from the room's backlog or from "From last time". */
export const TENSION_SEND_COPY = {
  send: "Send to a circle's agenda items",
  circleLabel: "Which circle's agenda items?",
  noCircle: SESSION_COPY.noCircle,
  warning: "Its words go to that circle's agenda items, where the circle's members can read them.",
  /** For "No circle in particular": an item for no circle is read by every member. */
  warningNoCircle: "Its words go to the agenda items for any circle, where every member of the village can read them.",
  sendYes: "Send it",
  sending: "Sending...",
  cancel: ROOM_COPY.cancel,
  sent: (circleName: string | null): string => (circleName ? `Sent to the ${circleWords(circleName)} agenda items.` : "Sent to the agenda items for any circle."),
} as const;

/**
 * The one line a card says about where it stands, keyed by the status union so
 * a status added there cannot leave a card with nothing to say. `date` is in
 * words already; `title` is the session's, only when the viewer may read it.
 */
export const LIBRARY_STATUS_LINE: Record<LibraryStatus, (s: { title: string | null; date: string | null }) => string | null> = {
  waiting: ({ date }) => (date ? `Back for next time, after a session on ${date}` : null),
  on_agenda: ({ title }) => (title ? `On the agenda of ${title}` : "On a session's agenda now"),
  taken_up: ({ title, date }) => (title && date ? `Taken up in ${title} on ${date}` : date ? `Taken up on ${date}` : "Taken up"),
};

/** The line for an item a room settled without its agenda (0460), keyed by the union. */
export const LIBRARY_SETTLED_LINE: Record<SettledAs, (s: { title: string | null; date: string | null; answer: string | null }) => string> = {
  resolved: ({ title, date, answer }) => `${title && date ? `Resolved in ${title} on ${date}` : date ? `Resolved on ${date}` : "Resolved"}${answer ? `: ${answer}` : ""}`,
  dismissed: ({ title, date }) => (title && date ? `Dismissed in ${title} on ${date}` : date ? `Dismissed on ${date}` : "Dismissed"),
};

/** The sentence each refusal carries in `{ error }`. */
export const LIBRARY_REFUSALS = {
  notFound: "That item isn't here.",
  /** Opening a room, or bringing items into one: one of them went elsewhere. Names no item. */
  moved: "One of those went onto another agenda or was removed a moment ago. Here is the list as it stands now.",
  notWaiting: "It is on an agenda now, or taken up. Change it in the room.",
  wordsNotYours: "Only the person who added it, an admin, or the facilitator or secretary of this circle's open session can change it.",
  circleNotYours: "Only the person who added it, or an admin, can change which circle it is for.",
  withdrawNotYours: "Only the person who added it, or an admin, can remove it.",
  againNotYours: "Only the person who added it, or an admin, can add it again.",
  notTakenUp: "Only an item a session took up can be added again.",
  tooManyWaiting: `You have ${LIBRARY_LIMITS.waitingPerMember} items waiting. Remove one, or let a circle take some up first.`,
  idsNeeded: `Choose up to ${SESSION_LIMITS.maxAgenda} items.`,
  slowDown: SESSION_REFUSALS.slowDown,
  tensionNotFound: "That tension isn't here.",
  tensionNotYours: "Only whoever named it, the session's facilitator or secretary, or an admin can send it on.",
  alreadySent: "That tension has been sent to agenda items already.",
  circleGone: "That circle isn't one of the village's circles now. Choose again.",
  meetingUnknown: "That meeting isn't one of this circle's. Choose again, or any meeting.",
  tooManyCircles: `Choose up to ${LIBRARY_LIMITS.circles} circles.`,
  neededByBad: "Give the date it's needed by as a day, or leave it empty.",
  settleHow: "Say whether it is resolved or dismissed.",
  answerNeeded: "Say in one short line how it was settled.",
  settleNotYours: "Only the room's facilitator or secretary, the person who added it, or an admin can resolve or dismiss it.",
} as const;

/** The words on the notices the person who added an item receives. In the bell only. */
export const LIBRARY_NOTICES = {
  /** A session took it onto its agenda. An open room's title is read by every member. */
  taken: (sessionTitle: string): string => `Your item is on the agenda of "${sessionTitle}"`,
  /** The session closed with it finished. Never names the closed session, whose title is its people's. */
  takenUp: "An agenda item you added was taken up",
  /** The session closed before reaching it, and it waits again. */
  back: "An agenda item you added is waiting for next time",
  /** A room resolved it on the spot (0460). An open room's title is read by every member. */
  resolved: (sessionTitle: string): string => `Your agenda item was resolved in "${sessionTitle}"`,
  /** A room dismissed it (0460). */
  dismissed: (sessionTitle: string): string => `Your agenda item was dismissed in "${sessionTitle}"`,
} as const;

/** The aims a member can choose, in the room's order, for the form's select. */
export const LIBRARY_AIMS: readonly ItemAim[] = ITEM_AIMS;
