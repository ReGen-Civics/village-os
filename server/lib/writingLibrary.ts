/**
 * THE HISTORY OF THE VILLAGE'S OWN WORDS, AND THE LIBRARY OF ITS WRITING CHOICES (docs/EDIT_WORDS_SPEC.md section 14). The
 * rules of what is in the library are shared/writingLibrary.ts; the routes are server/routes/uiWords.ts, which has asked who
 * is there before anything here runs.
 *
 * A change is recorded by the browser after the record's own route has saved it (client/src/components/words/villageText.ts),
 * so a row here changes nothing and proves nothing about the record. It is a note of what a person who may write the village's
 * words says they changed, and it is read as that.
 */
import type { Pool } from "mysql2/promise";
import { cleanContextPath } from "../../shared/fixDeskContext";
import { CHOICE_LIMITS, isKeptPrivate, libraryFile, type WritingChoice } from "../../shared/writingLibrary";
import * as appWords from "../repos/uiWords";
import * as repo from "../repos/villageWordChanges";
import { isTombstone } from "./oauthAccounts";
import { wordsList } from "./uiWords";

export interface VillageChangeRow {
  id: string;
  placeId: string;
  where: string;
  locale: string;
  before: string;
  after: string;
  reason: string;
  pagePath: string;
  /** Stays out of the library's file. */
  keptPrivate: boolean;
  madeBy: { name: string } | null;
  madeAt: string;
}

const PLACE = /^[a-z][a-z-]*:[^\s]{1,180}$/i;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const text = (v: unknown): string | null => (typeof v === "string" ? v.replace(CONTROL, "") : null);
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

export type Kept = { ok: true; id: string } | { ok: false; status: number; error: string; code: string };
const refuse = (error: string): Kept => ({ ok: false, status: 400, error, code: "bad_request" });

export async function keepVillageChange(pool: Pool, userId: string, locales: readonly string[], input: Record<string, unknown>): Promise<Kept> {
  const placeId = text(input.placeId)?.trim() ?? "";
  const before = text(input.before);
  const after = text(input.after);
  const locale = text(input.locale) ?? "";
  if (!PLACE.test(placeId) || placeId.length > CHOICE_LIMITS.place) return refuse("Say which words were changed.");
  if (before === null || after === null) return refuse("Send what the words said before and what they say now.");
  if (before.length > CHOICE_LIMITS.words || after.length > CHOICE_LIMITS.words) return refuse("Those words are too long to keep in the history.");
  if (before === after) return refuse("Nothing changed, so there is nothing to keep.");
  if (!locales.includes(locale)) return refuse("This village does not offer that language.");
  const id = await repo.insertVillageChange(pool, {
    placeId,
    placeName: (text(input.where) ?? "").replace(/\s+/g, " ").trim().slice(0, CHOICE_LIMITS.name),
    locale,
    before,
    after,
    reason: (text(input.reason) ?? "").replace(/\s+/g, " ").trim().slice(0, CHOICE_LIMITS.reason),
    pagePath: ((typeof input.pagePath === "string" ? cleanContextPath(input.pagePath) : null) ?? "").slice(0, 200),
    madeBy: userId,
  });
  return { ok: true, id };
}

/** The newest changes, as the history shows them. Never an email or the id of a person; a person who has left shows as nobody. */
export async function villageHistory(pool: Pool, limit = 100): Promise<VillageChangeRow[]> {
  const rows = await repo.villageChanges(pool, limit);
  const people = await appWords.peopleNamed(pool, rows.map((r) => r.madeBy).filter((v): v is string => !!v));
  return rows.map((r) => {
    const who = r.madeBy ? people.get(r.madeBy) : undefined;
    const known = who && !isTombstone({ email: who.email }) && who.name.trim() !== "";
    return { id: r.id, placeId: r.placeId, where: r.placeName, locale: r.locale, before: r.before, after: r.after, reason: r.reason, pagePath: r.pagePath, keptPrivate: isKeptPrivate(r.placeId), madeBy: known ? { name: who.name } : null, madeAt: iso(r.madeAt) };
  });
}

/** The app's own sentences a person changed: each one against the words that stood before it, the platform's or the village's. */
async function appChoices(pool: Pool): Promise<WritingChoice[]> {
  const rows = (await appWords.rowsInStates(pool, ["waiting", "live", "replaced"])).filter((r) => !r.drafted && r.madeBy !== null);
  const standing = new Map<string, string>();
  const messages = wordsList()?.messages ?? {};
  const out: WritingChoice[] = [];
  for (const r of rows) {
    const key = `${r.msgId} ${r.locale}`;
    // Another language's first change has nothing of its own to stand against here: the English is not what it replaced.
    const before = standing.get(key) ?? (r.locale === "en" ? r.sourceText : null);
    const after = r.wordsText ?? r.sourceText;
    if (before !== null) out.push({ kind: "app", ref: r.msgId, where: messages[r.msgId]?.c ?? "", locale: r.locale, before, after, reason: "", at: iso(r.madeAt) });
    standing.set(key, after);
  }
  return out;
}

/** The most village changes one file reads: far more than a village makes in years, and a bound all the same. */
const FILE_ROWS = 20_000;

export async function writingLibraryFile(pool: Pool): Promise<string> {
  const [app, village] = await Promise.all([appChoices(pool), repo.villageChanges(pool, FILE_ROWS)]);
  // Oldest first: two changes in one second stay in the order they were made.
  return libraryFile([...app, ...village.reverse().map((r): WritingChoice => ({ kind: "village", ref: r.placeId, where: r.placeName, locale: r.locale, before: r.before, after: r.after, reason: r.reason, at: iso(r.madeAt) }))]);
}
