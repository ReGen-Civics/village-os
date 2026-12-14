/**
 * CHANGING THE APP'S OWN WORDS, ON THE SERVER (docs/EDIT_WORDS_SPEC.md sections 3 to 7; the rules themselves are
 * shared/uiWords.ts, the rows are server/repos/uiWords.ts).
 *
 * THE LIST. The build writes `dist/i18n/en.words.json`: every message of the built client, with its compiled words,
 * its context and every file that uses it (client/src/i18n/wordsList.ts). This reads it once. A village running an
 * image without the file treats the whole feature as off and says so; it never crashes. A message that is not in the
 * list cannot be changed, and a message that leaves it after an update is one the village's words have lost.
 *
 * WHO. Every write here is a person's. The routes refuse an agent's account and the connector before anything is
 * read (server/routes/uiWords.ts); this file never asks who a caller is, only what they may do to a message.
 *
 * THE DAILY PUBLISH. A change a person saves is WAITING. It goes LIVE for everyone at the village's publish hour, in
 * one transaction, and the person who made it is told once. A change made after today's hour waits for tomorrow's, so
 * a village that was down at the hour catches up on its next run without publishing what was saved this afternoon.
 * A drafted row (a model wrote it and no person said yes) is never published. A message on a binding screen is never
 * touched (shared/uiWordsProtected.ts).
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool } from "mysql2/promise";
import { civilParts, zonedTimeToUtc } from "../../shared/lunar";
import { cleanContextPath } from "../../shared/fixDeskContext";
import type { NoticeWordsRef } from "../../shared/noticeKeys";
import { editable, plainText, sameShape, sameWords, WORDS_MAX, type Compiled, type WordsProblem } from "../../shared/uiWords";
import { isProtectedMessage, protectingScreen } from "../../shared/uiWordsProtected";
import { recordEvent } from "./events";
import { isTombstone } from "./oauthAccounts";
import * as repo from "../repos/uiWords";
import type { ChangeRow, ChangeState } from "../repos/uiWords";

// ── The list the build wrote ───────────────────────────────────────────────

export interface WordsEntry {
  m: Compiled;
  c: string;
  o: string[];
  /** Binding screens that draw this message through a component only they import (client/src/i18n/wordsList.ts). */
  v?: string[];
}

/** Every file whose being on the binding list closes this message: its own files, and the screens that alone draw it. */
export const bindingFilesOf = (e: WordsEntry): string[] => (e.v && e.v.length > 0 ? [...e.o, ...e.v] : e.o);
export interface WordsList {
  version: string;
  messages: Record<string, WordsEntry>;
}

/**
 * Where the build's list is: beside the bundle in production, under dist/ from the source tree. The bundle is an ES module,
 * where `__dirname` does not exist (only server/index.ts makes its own), so the folder comes from `import.meta.url`: the
 * browser-driven rehearsal (scripts/qa/edit-words-e2e.mjs) found a built server answering 500 to every visitor's first
 * request because this read `__dirname` while every unit test, which has one, passed.
 */
function listDirs(): string[] {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [path.join(here, "i18n"), path.resolve(here, "..", "..", "dist", "i18n"), path.resolve(process.cwd(), "dist", "i18n")];
}

let held: WordsList | null | undefined;

/** The list, read once. Null when this image has none (the feature is off) or the file cannot be read. */
export function wordsList(dirs: string[] = listDirs()): WordsList | null {
  if (held !== undefined) return held;
  held = null;
  for (const dir of dirs) {
    try {
      const body = JSON.parse(fs.readFileSync(path.join(dir, "en.words.json"), "utf8")) as Partial<WordsList>;
      if (body && typeof body.version === "string" && body.messages && typeof body.messages === "object") {
        held = body as WordsList;
        break;
      }
    } catch {
      // Not here; the next place, or no list.
    }
  }
  return held;
}

/** Swap the list a process holds (a test, or an update that arrives without a restart), or forget it with `undefined`. */
export function replaceWordsList(list: WordsList | null | undefined): void {
  held = list;
  forgetLiveWords();
}

const entryOf = (id: string): WordsEntry | null => {
  const list = wordsList();
  return list && Object.prototype.hasOwnProperty.call(list.messages, id) ? list.messages[id]! : null;
};

// ── What the village's dials and clock say ─────────────────────────────────

export interface UiWordsDeps {
  pool: Pool;
  notify?: (input: { userId: string; type: string; title: string; body?: string | null; link?: string | null; dedupeKey: string; words?: NoticeWordsRef | null }) => Promise<unknown>;
  now?: () => Date;
  timezone: () => string;
  /** The dial `words.publish_hour`. */
  publishHour: () => number;
  /** The dial `words.edit_in_place`. */
  editOn: () => boolean;
  /** The languages this village offers, the source language first. */
  locales: () => string[];
}

const nowOf = (deps: UiWordsDeps) => (deps.now ? deps.now() : new Date());
const hourOf = (deps: UiWordsDeps) => {
  const h = Math.floor(Number(deps.publishHour()));
  return Number.isFinite(h) && h >= 0 && h <= 23 ? h : 4;
};

/** Is the feature on, and if not, a plain sentence saying why. */
export function wordsStatus(deps: UiWordsDeps): { on: true } | { on: false; why: string; code: "no_list" | "switched_off" } {
  if (!wordsList()) {
    return { on: false, code: "no_list", why: "This copy of the app was built without the list of its words, so the words cannot be changed here yet. Update the app, then try again." };
  }
  if (!deps.editOn()) {
    return { on: false, code: "switched_off", why: "Changing the app's words is switched off for this village. A founder can switch it on in the game's settings." };
  }
  return { on: true };
}

// ── Plain sentences for every refusal ──────────────────────────────────────

export interface Refusal {
  ok: false;
  status: number;
  code: string;
  error: string;
}
const refuse = (status: number, code: string, error: string): Refusal => ({ ok: false, status, code, error });

/** One sentence for a problem with words, saying what happened and what to do. */
export function problemSentence(why: WordsProblem, detail?: string): string {
  const part = detail && /^[{<]/.test(detail) ? detail : null;
  switch (why) {
    case "missing_fixed":
      return part?.startsWith("<")
        ? `The part marked ${part} is missing. The app uses it to make a link or a bold word, so put it back where it fits and save again.`
        : part
          ? `The part ${part} is missing. The app fills it in when the sentence is shown, so put it back where it fits and save again.`
          : "A part of the sentence that the app fills in is missing. Put it back where it fits and save again.";
    case "extra_fixed":
      if (detail === "{" || detail === "}") return "A curly bracket needs the name of one of the sentence's own parts inside it, like {count}. Fix it or take it out, then save again.";
      return part
        ? `The sentence has no part called ${part}, so the app cannot fill it in. Take it out and save again.`
        : "These words use a part that this sentence does not have. Take it out and save again.";
    case "broken_tag":
      return "A marked part is opened or closed in the wrong place. Keep each opening mark before its closing mark, and save again.";
    case "too_long":
      return `These words are too long. Keep each box under ${WORDS_MAX} characters and save again.`;
    case "empty":
      return "A box is empty. Write the words that belong there, or press Cancel to leave them as they were.";
    case "unchanged":
      return "Nothing changed. Edit the words, then save.";
    case "not_plain":
      return "These words hold a character that cannot be used here, such as a hidden control mark or a line break the sentence does not have. Write plain words and save again.";
    case "wrong_branches":
      return "These words do not match the shape of the sentence, with its singular and plural parts. Close the editor, open the words again and try once more.";
  }
}

// ── The people ─────────────────────────────────────────────────────────────

export interface WordsRow {
  id: string;
  msgId: string;
  locale: string;
  state: ChangeState;
  wordsText: string | null;
  sourceText: string;
  pagePath: string;
  drafted: boolean;
  madeBy: { name: string } | null;
  madeAt: string;
  liveAt: string | null;
}

const iso = (seconds: number | null): string | null => (seconds === null ? null : new Date(seconds * 1000).toISOString());

/** Rows as the desk shows them. Never an email or the id of a person; a person who has left shows as nobody. */
export async function rowsForDesk(pool: Pool, rows: readonly ChangeRow[]): Promise<WordsRow[]> {
  const people = await repo.peopleNamed(pool, rows.map((r) => r.madeBy).filter((v): v is string => !!v));
  return rows.map((r) => {
    const who = r.madeBy ? people.get(r.madeBy) : undefined;
    const known = who && !isTombstone({ email: who.email }) && who.name.trim() !== "";
    return {
      id: r.id,
      msgId: r.msgId,
      locale: r.locale,
      state: r.state,
      wordsText: r.wordsText,
      sourceText: r.sourceText,
      pagePath: r.pagePath,
      drafted: r.drafted,
      madeBy: known ? { name: who.name } : null,
      madeAt: iso(r.madeAt)!,
      liveAt: iso(r.liveAt),
    };
  });
}

// ── What everyone reads ────────────────────────────────────────────────────

interface Live {
  at: number;
  version: string | null;
  messages: Record<string, Compiled>;
}
const liveCache = new Map<string, Live>();
const LIVE_TTL_MS = 30_000;
/** The boot answer never waits longer than this for the words; past it, it answers from what it has. */
const BOOT_WAIT_MS = 500;
const inFlight = new Map<string, Promise<Live>>();
/** Bumped by every forget, so a read that began before a publish cannot store the old words after it. */
let generation = 0;

/** Forget what was read, after a write in this process (another process picks it up within the minute). */
export function forgetLiveWords(): void {
  generation++;
  liveCache.clear();
  inFlight.clear();
}

/** Is this message open to the village's words right now: in the list, and not on a binding screen. */
function openToWords(id: string): boolean {
  const e = entryOf(id);
  return !!e && !isProtectedMessage(bindingFilesOf(e));
}

/** The village's live words for a language, and a version that changes whenever they do. Null version: none. */
export async function liveWords(deps: Pick<UiWordsDeps, "pool">, locale: string): Promise<{ version: string | null; messages: Record<string, Compiled> }> {
  const seen = liveCache.get(locale);
  if (seen && Date.now() - seen.at < LIVE_TTL_MS) return seen;
  return readLive(deps, locale);
}

/** One read per language at a time; every caller waiting on it shares the answer. */
function readLive(deps: Pick<UiWordsDeps, "pool">, locale: string): Promise<Live> {
  const running = inFlight.get(locale);
  if (running) return running;
  const gen = generation;
  const read = (async () => {
    const rows = await repo.liveWordsOf(deps.pool, locale);
    const messages: Record<string, Compiled> = {};
    for (const r of rows) if (openToWords(r.msgId)) messages[r.msgId] = r.words;
    const ids = Object.keys(messages).sort();
    const version = ids.length === 0 ? null : createHash("sha256").update(JSON.stringify(ids.map((id) => [id, messages[id]]))).digest("hex").slice(0, 12);
    const fresh: Live = { at: Date.now(), version, messages };
    if (gen === generation) liveCache.set(locale, fresh);
    return fresh;
  })();
  inFlight.set(locale, read);
  const done = () => {
    if (inFlight.get(locale) === read) inFlight.delete(locale);
  };
  read.then(done, done);
  return read;
}

/**
 * The version for the boot answer, which every visitor waits on. What it has is answered at once (a stale one starts
 * a fresh read behind it); with nothing yet it waits at most BOOT_WAIT_MS, then says null, and the read carries on to
 * fill the cache. A slow or saturated database therefore costs a visitor half a second, never the whole boot.
 */
async function bootVersion(deps: Pick<UiWordsDeps, "pool">, locale: string): Promise<string | null> {
  const seen = liveCache.get(locale);
  if (seen) {
    if (Date.now() - seen.at >= LIVE_TTL_MS) readLive(deps, locale).catch(() => undefined);
    return seen.version;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), BOOT_WAIT_MS);
  });
  try {
    const read = readLive(deps, locale).then((l) => l.version);
    read.catch(() => undefined);
    return await Promise.race([read, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** `{ en: "<v>" | null, es: ... }` for the boot answer: null for a language with no live change. Never throws. */
export async function wordsVersions(deps: UiWordsDeps): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = { en: null, es: null };
  if (!wordsList()) return out;
  const locales = Array.from(new Set(["en", "es", ...deps.locales()]));
  const versions = await Promise.all(locales.map((locale) => bootVersion(deps, locale).catch(() => null)));
  locales.forEach((locale, i) => {
    out[locale] = versions[i] ?? null;
  });
  return out;
}

// ── The desk ───────────────────────────────────────────────────────────────

/** The instant of the next publish: today's hour if it has not come, otherwise tomorrow's, in the village's own clock. */
export function nextPublishAt(now: Date, timezone: string, hour: number): Date {
  const local = civilParts(now, timezone);
  const today = zonedTimeToUtc(local.year, local.month, local.day, hour, 0, timezone);
  return today.getTime() > now.getTime() ? today : zonedTimeToUtc(local.year, local.month, local.day + 1, hour, 0, timezone);
}

export interface DeskView {
  on: boolean;
  why?: string;
  canPublishNow: boolean;
  publishHour: number;
  timezone: string;
  nextPublishAt: string;
  waiting: WordsRow[];
  live: WordsRow[];
  lost: WordsRow[];
  history: WordsRow[];
  mine: Record<string, Record<string, Compiled>>;
}

export async function deskView(deps: UiWordsDeps, input: { canPublishNow: boolean }): Promise<DeskView> {
  const status = wordsStatus(deps);
  const tz = deps.timezone();
  const hour = hourOf(deps);
  const [open, history] = await Promise.all([repo.rowsInStates(deps.pool, ["waiting", "live", "lost"]), repo.history(deps.pool, 100)]);
  const newestFirst = (rows: ChangeRow[]) => [...rows].sort((a, b) => b.madeAt - a.madeAt || (a.id < b.id ? 1 : -1));
  // What this person would see once their own waiting changes were in: live, then waiting laid over it.
  const mine: Record<string, Record<string, Compiled>> = {};
  const lay = (row: ChangeRow) => {
    if (!openToWords(row.msgId)) return;
    const into = (mine[row.locale] ??= {});
    if (row.wordsJson === null) delete into[row.msgId];
    else into[row.msgId] = row.wordsJson;
  };
  for (const r of open.filter((x) => x.state === "live")) lay(r);
  for (const r of open.filter((x) => x.state === "waiting" && !x.drafted)) lay(r);
  const [waiting, live, lost, past] = await Promise.all([
    rowsForDesk(deps.pool, newestFirst(open.filter((r) => r.state === "waiting"))),
    rowsForDesk(deps.pool, newestFirst(open.filter((r) => r.state === "live"))),
    rowsForDesk(deps.pool, newestFirst(open.filter((r) => r.state === "lost"))),
    rowsForDesk(deps.pool, history),
  ]);
  return {
    on: status.on,
    ...(status.on ? {} : { why: status.why }),
    canPublishNow: input.canPublishNow && status.on,
    publishHour: hour,
    timezone: tz,
    nextPublishAt: nextPublishAt(nowOf(deps), tz, hour).toISOString(),
    waiting,
    live,
    lost,
    history: past,
    mine,
  };
}

export interface MessageView {
  id: string;
  source: Compiled;
  sourceText: string;
  context: string;
  screens: number;
  protected: boolean;
  why?: string;
  live: Record<string, Compiled>;
  waiting: Record<string, Compiled | null>;
  liveRows: Record<string, WordsRow>;
  waitingRows: Record<string, WordsRow>;
}

export async function messageView(deps: UiWordsDeps, id: string): Promise<MessageView | null> {
  const entry = entryOf(id);
  if (!entry) return null;
  const screen = protectingScreen(bindingFilesOf(entry));
  const rows = await repo.rowsForMessage(deps.pool, id);
  const shown = await rowsForDesk(deps.pool, rows);
  const live: Record<string, Compiled> = {};
  const waiting: Record<string, Compiled | null> = {};
  const liveRows: Record<string, WordsRow> = {};
  const waitingRows: Record<string, WordsRow> = {};
  rows.forEach((r, i) => {
    if (r.state === "live" && r.wordsJson) {
      live[r.locale] = r.wordsJson;
      liveRows[r.locale] = shown[i]!;
    } else if (r.state === "waiting") {
      waiting[r.locale] = r.wordsJson;
      waitingRows[r.locale] = shown[i]!;
    }
  });
  return {
    id,
    source: entry.m,
    sourceText: plainText(entry.m),
    context: entry.c,
    screens: entry.o.length,
    protected: screen !== null,
    ...(screen !== null ? { why: `These words are part of a binding screen (${screen}) and are changed elsewhere.` } : {}),
    live,
    waiting,
    liveRows,
    waitingRows,
  };
}

// ── Saving, undoing, saying yes, dismissing ────────────────────────────────

export interface SaveInput {
  id: unknown;
  locale: unknown;
  words: unknown;
  pagePath: unknown;
}

/**
 * Keep a person's change as a waiting row. The checks run in this order, each with its own plain sentence: the feature
 * is on; the message is in the build's list; it is not a binding screen; the language is one the village offers; the
 * words keep every moving part of the sentence; they are not what is already live. `words: null` asks for the
 * platform's words to come back, and is refused when nothing is live.
 */
export async function saveWords(deps: UiWordsDeps, userId: string, input: SaveInput): Promise<{ ok: true; row: WordsRow; change: ChangeRow } | Refusal> {
  const status = wordsStatus(deps);
  if (!status.on) return refuse(409, status.code, status.why);
  const id = typeof input.id === "string" ? input.id.trim() : "";
  const entry = id ? entryOf(id) : null;
  if (!entry) return refuse(404, "unknown_message", "These words are not in this copy of the app's list, so they cannot be changed here. Reload the page and try again, or ask for a change in Fixes and features.");
  const screen = protectingScreen(bindingFilesOf(entry));
  if (screen !== null) return refuse(403, "protected", `These words are part of a binding screen (${screen}) and are changed elsewhere.`);
  const locale = typeof input.locale === "string" ? input.locale.trim() : "";
  if (!locale || !deps.locales().includes(locale)) return refuse(400, "locale", "This village does not offer that language. Pick one from the language list and try again.");
  if (!editable(entry.m).ok) return refuse(422, "not_editable", "These words cannot be changed here yet. Ask for a change in Fixes and features.");

  const rows = await repo.rowsForMessage(deps.pool, id);
  const live = rows.find((r) => r.locale === locale && r.state === "live") ?? null;
  const waiting = rows.find((r) => r.locale === locale && r.state === "waiting") ?? null;
  const words = input.words;

  if (words === null) {
    if (!live) return refuse(409, "nothing_live", "There is nothing of yours live for these words, so there is nothing to put back. If you have a change waiting, press Undo on it instead.");
    if (waiting && waiting.wordsJson === null) return refuse(409, "unchanged", "Putting the platform's words back is already waiting for the next publish.");
  } else {
    const shape = sameShape(words, entry.m, { locale });
    if (!shape.ok) return refuse(422, shape.why, problemSentence(shape.why, shape.detail));
    const baseline = live?.wordsJson ?? (locale === "en" ? entry.m : null);
    if (baseline && sameWords(words, baseline)) {
      return refuse(409, "unchanged", live ? "These words are already live. If you have a different change waiting, press Undo on it." : "Nothing changed. Edit the words, then save.");
    }
  }

  const compiled = words as Compiled | null;
  const path = typeof input.pagePath === "string" ? (cleanContextPath(input.pagePath) ?? "") : "";
  const change = await repo.insertWaiting(deps.pool, {
    msgId: id,
    locale,
    wordsJson: compiled,
    wordsText: compiled ? plainText(compiled, undefined, locale) : null,
    sourceJson: entry.m,
    sourceText: plainText(entry.m),
    sourceFiles: entry.o,
    pagePath: path.slice(0, 200),
    drafted: false,
    madeBy: userId,
  });
  const [row] = await rowsForDesk(deps.pool, [change]);
  return { ok: true, row: row!, change };
}

function changeId(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return s && s.length <= 40 ? s : null;
}

export async function undoChange(deps: UiWordsDeps, input: { changeId: unknown }): Promise<{ ok: true } | Refusal> {
  const status = wordsStatus(deps);
  if (!status.on) return refuse(409, status.code, status.why);
  const id = changeId(input.changeId);
  if (!id) return refuse(400, "bad_request", "Say which waiting change to undo. Press Undo beside it in the list.");
  const before = await repo.rowById(deps.pool, id);
  if (await repo.withdraw(deps.pool, id)) {
    // The drafts in other languages were made from this English; with it gone they have nothing to translate.
    if (before && before.locale === "en" && !before.drafted) await repo.withdrawDrafts(deps.pool, before.msgId, "en");
    return { ok: true };
  }
  return refuse(409, "not_waiting", "That change is not waiting any more, so there is nothing to undo. Reload the list to see where it stands.");
}

export async function yesToDraft(deps: UiWordsDeps, userId: string, input: { changeId: unknown }): Promise<{ ok: true } | Refusal> {
  const status = wordsStatus(deps);
  if (!status.on) return refuse(409, status.code, status.why);
  const id = changeId(input.changeId);
  if (!id) return refuse(400, "bad_request", "Say which drafted words to accept. Press Yes beside them in the list.");
  const row = await repo.rowById(deps.pool, id);
  if (row && row.state === "waiting" && row.drafted && openToWords(row.msgId) && row.wordsJson) {
    // The same check that guards a save, run again on what a model wrote, before a person's yes makes it theirs.
    const entry = entryOf(row.msgId)!;
    const shape = sameShape(row.wordsJson, entry.m, { locale: row.locale });
    if (!shape.ok) return refuse(422, shape.why, problemSentence(shape.why, shape.detail));
  }
  if (await repo.acceptDraft(deps.pool, id, userId)) return { ok: true };
  return refuse(409, "not_a_draft", "Those words are not waiting as a draft any more. Reload the list to see where they stand.");
}

export async function dismissLost(deps: UiWordsDeps, input: { changeId: unknown }): Promise<{ ok: true } | Refusal> {
  const status = wordsStatus(deps);
  if (!status.on) return refuse(409, status.code, status.why);
  const id = changeId(input.changeId);
  if (!id) return refuse(400, "bad_request", "Say which change to dismiss. Press Dismiss beside it in the list.");
  if (await repo.dismissLost(deps.pool, id)) return { ok: true };
  return refuse(409, "not_lost", "That change is not in the list of changes that need a look any more. Reload the list to see where it stands.");
}

// ── After an update ────────────────────────────────────────────────────────

/**
 * Section 7. A live or waiting row whose message is no longer in the build's list can no longer show: it becomes
 * `lost`. If the list now holds a message whose plain text equals the row's own words and shares a file with the
 * row's old message, the platform took the village's wording and the row is `dismissed` without a word. A row on a
 * message that is now a binding screen is `lost` too, and a waiting put-back for a sentence that is gone has nothing
 * left to put back, so it is dismissed. Runs at boot and before each publish.
 */
export async function reconcileWithList(pool: Pool): Promise<{ lost: number; dismissed: number }> {
  const list = wordsList();
  if (!list) return { lost: 0, dismissed: 0 };
  const rows = await repo.rowsInStates(pool, ["live", "waiting"]);
  const gone = rows.filter((r) => !entryOf(r.msgId) || isProtectedMessage(bindingFilesOf(entryOf(r.msgId)!)));
  if (gone.length === 0) return { lost: 0, dismissed: 0 };
  let byText: Map<string, string[]> | null = null;
  const index = () => {
    if (!byText) {
      byText = new Map();
      for (const [id, e] of Object.entries(list.messages)) {
        const text = plainText(e.m);
        const at = byText.get(text);
        if (at) at.push(id);
        else byText.set(text, [id]);
      }
    }
    return byText;
  };
  const lost: string[] = [];
  const dismissed: string[] = [];
  for (const r of gone) {
    if (entryOf(r.msgId)) {
      lost.push(r.id);
      continue;
    }
    if (r.wordsText === null) {
      dismissed.push(r.id);
      continue;
    }
    const files = new Set(r.sourceFiles ?? []);
    const took = (index().get(r.wordsText) ?? []).some((id) => !isProtectedMessage(bindingFilesOf(list.messages[id]!)) && list.messages[id]!.o.some((f) => files.has(f)));
    (took ? dismissed : lost).push(r.id);
  }
  const [a, b] = await Promise.all([repo.markLost(pool, lost), repo.markDismissed(pool, dismissed)]);
  if (a + b > 0) forgetLiveWords();
  return { lost: a, dismissed: b };
}

// ── Publishing ─────────────────────────────────────────────────────────────

export interface PublishResult {
  published: number;
  runId: string | null;
  lost: number;
}

async function publish(deps: UiWordsDeps, opts: { madeBeforeTs?: number; by: string }): Promise<PublishResult> {
  const reconciled = await reconcileWithList(deps.pool);
  const runId = `wp-${Date.now()}-${randomBytes(4).toString("hex")}`;
  const { went, lost } = await repo.publishWaiting(deps.pool, {
    runId,
    madeBeforeTs: opts.madeBeforeTs,
    classify: (id) => (entryOf(id) ? (isProtectedMessage(bindingFilesOf(entryOf(id)!)) ? "protected" : "ok") : "gone"),
  });
  const lostAll = lost.length + reconciled.lost;
  if (went.length === 0 && lostAll === 0) return { published: 0, runId: null, lost: 0 };
  forgetLiveWords();
  if (went.length > 0) {
    void recordEvent(deps.pool, { kind: "audit", text: `words:publish:${went.length}:${runId}`, actorUserId: opts.by === "job" ? null : opts.by, entityType: "ui_words", entityRef: runId, audience: "admin" });
    // One notice to each person whose changes went live, one key for each (run, person): a retried run tells nobody twice.
    const notify = deps.notify;
    const perPerson = new Map<string, number>();
    for (const w of went) if (w.madeBy) perPerson.set(w.madeBy, (perPerson.get(w.madeBy) ?? 0) + 1);
    for (const [userId, n] of Array.from(perPerson)) {
      try {
        if (notify) await notify({
          userId,
          type: "words_live",
          title: `Your words are live: ${n} ${n === 1 ? "change" : "changes"}`,
          body: null,
          link: "/?words=list",
          dedupeKey: `words-live:${runId}:${userId}`,
          words: n === 1 ? { key: "words.liveOne", params: { count: n } } : { key: "words.liveMany", params: { count: n } },
        });
      } catch (e) {
        console.error("[ui-words] could not tell", userId, e);
      }
    }
  }
  return { published: went.length, runId, lost: lostAll };
}

/** A founder's "Publish now": every waiting row that is not drafted goes live at once. */
export async function publishNow(deps: UiWordsDeps, founderId: string): Promise<{ ok: true; published: number } | Refusal> {
  const status = wordsStatus(deps);
  if (!status.on) return refuse(409, status.code, status.why);
  const out = await publish(deps, { by: founderId });
  return { ok: true, published: out.published };
}

/** The hour of today's publish, as the instant the village's clock reaches it. */
export function publishBoundary(now: Date, timezone: string, hour: number): Date {
  const local = civilParts(now, timezone);
  return zonedTimeToUtc(local.year, local.month, local.day, hour, 0, timezone);
}

/**
 * The hourly job's body (`words-publish`). At or past today's publish hour in the village's own time, every waiting
 * row that is not drafted and was made before that hour goes live in one transaction. A run with nothing waiting
 * writes nothing and tells nobody. Returns the line the scheduler records.
 */
export async function runDailyPublish(deps: UiWordsDeps): Promise<string> {
  const status = wordsStatus(deps);
  if (!status.on) return status.code === "no_list" ? "this image has no list of words" : "editing words is switched off";
  const now = nowOf(deps);
  const tz = deps.timezone();
  const hour = hourOf(deps);
  if (civilParts(now, tz).hour < hour) return "not the publish hour yet";
  const boundary = publishBoundary(now, tz, hour);
  const out = await publish(deps, { madeBeforeTs: Math.floor(boundary.getTime() / 1000), by: "job" });
  return out.published === 0 && out.lost === 0 ? "nothing waiting" : `published ${out.published}, ${out.lost} lost`;
}
