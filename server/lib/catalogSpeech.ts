/**
 * THE COMPILED CATALOGS, READ ON THE SERVER (the lead, 26 Nov 2026: the whole site in Spanish; the coordinator the
 * same day: server-side copy, because the client bundle is at its ceiling).
 *
 * The Spanish lives where every page's Spanish lives: the PO fragments under client/src/locales, compiled by
 * scripts/build-i18n-catalogs.mjs to dist/i18n/<locale>.json, outside dist/public. The server already serves those
 * files to the client (server/routes/i18n.ts). Here it reads them itself, by the same hashed id the client macro
 * gives a message, so a sentence said on the server and the same sentence said in a page are one translation.
 *
 * This file imports no model, so anything may read it: the notice emails (server/lib/notify.ts) reach it from every
 * value-moving module, which must never reach the seat settings model (shared/seatSettings.boundary.test.ts). The
 * player card's own speaker lives in server/lib/platformSpeech.ts.
 *
 * A message the catalog lacks throws, and the caller keeps that one sentence in English. A language with no catalog
 * (a build without one, a test with no dist) has no speaker at all, and everything stays English.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setupI18n, type I18n } from "@lingui/core";
import type { NoticeSay } from "../../shared/noticeKeyMessages";
import { NOTIFICATION_KIND_WORDS } from "../../shared/notificationKindWords";
import { PLAIN_WORDS } from "../../shared/notificationKinds";

/**
 * The id Lingui gives a message: the first six characters of the base64url SHA-256 of the message, a unit
 * separator and the context (@lingui/message-utils generateMessageId, a dev dependency, so the production image
 * does not carry it). server/platformSpeech.test.ts holds this to the library's answer.
 */
export function messageId(message: string, context = ""): string {
  return createHash("sha256").update(`${message}\u001F${context}`).digest("base64url").slice(0, 6);
}

/**
 * Where the compiled catalogs are: beside the bundle in production, under dist/ from the source tree. The bundle is an
 * ES module with no `__dirname` (server/index.ts makes its own, which esbuild renames), so this read threw a
 * ReferenceError in the built server while every unit test, which has one, passed. The folder comes from
 * `import.meta.url`, as in server/lib/uiWords.ts. server/lib/noDirnameInBundledModules.test.ts holds the rule.
 */
function catalogDirs(): string[] {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [path.join(here, "i18n"), path.resolve(here, "..", "..", "dist", "i18n"), path.resolve(process.cwd(), "dist", "i18n")];
}

const speakers = new Map<string, I18n | null>();

/** The catalog's speaker for a language, read once. Null when there is no catalog. */
export function speakerFor(locale: string, dirs: string[] = catalogDirs()): I18n | null {
  if (speakers.has(locale)) return speakers.get(locale) ?? null;
  let i18n: I18n | null = null;
  for (const dir of dirs) {
    try {
      const catalog = JSON.parse(fs.readFileSync(path.join(dir, `${locale}.json`), "utf8")) as { messages?: Record<string, unknown> };
      if (catalog && catalog.messages && typeof catalog.messages === "object") {
        i18n = setupI18n({ locale, messages: { [locale]: catalog.messages as never } });
        break;
      }
    } catch {
      // Not here; the next place, or no speaker.
    }
  }
  speakers.set(locale, i18n);
  return i18n;
}

/** Forget what was read, for a test that writes its own catalog. */
export function forgetSpeakers(): void {
  speakers.clear();
}

/** One of the given messages in a language, by its id. Throws when the catalog lacks it. */
export function sayerFor<K extends string>(i18n: I18n, table: Readonly<Record<K, { message: string; context: string }>>) {
  const ids = new Map<K, string>();
  return (key: K, values?: Record<string, unknown>): string => {
    let id = ids.get(key);
    if (!id) {
      const d = table[key];
      id = messageId(d.message, d.context);
      ids.set(key, id);
    }
    if (!(id in i18n.messages)) throw new Error(`no words for ${key}`);
    return i18n._(id, values);
  };
}

/**
 * A notice's words in a language (shared/noticeKeyMessages.ts), or null when the language has no catalog. A message
 * the catalog lacks throws, and `sayNotice` keeps that part as stored.
 */
export function noticeSayFor(locale: string, dirs?: string[]): NoticeSay | null {
  const i18n = speakerFor(locale, dirs);
  if (!i18n) return null;
  return (m, values) => {
    const id = messageId(m.message, m.context);
    if (!(id in i18n.messages)) throw new Error(`no words for "${m.context}"`);
    return i18n._(id, values);
  };
}

/** One message, given as its English and context, in a catalog's language. Throws when the catalog lacks it. */
export function messageSay(i18n: I18n) {
  return (m: { message: string; context: string }, values?: Record<string, unknown>): string => {
    const id = messageId(m.message, m.context);
    if (!(id in i18n.messages)) throw new Error(`no words for "${m.context}"`);
    return i18n._(id, values);
  };
}

/**
 * The bell's batched line for `n` notices of one kind ("4 canvas answers are worth another look."), in a language:
 * the same message the bell says (client/src/lib/noticeKindWordsI18n.ts), found by the English in
 * shared/notificationKindWords.ts and the bell's context for it. Null when the language has no catalog or no words
 * for the line, and the caller keeps the English.
 */
export function manyLineIn(locale: string, type: string, n: number, dirs?: string[]): string | null {
  const i18n = speakerFor(locale, dirs);
  if (!i18n) return null;
  const known = Object.prototype.hasOwnProperty.call(NOTIFICATION_KIND_WORDS, type) ? NOTIFICATION_KIND_WORDS[type] : null;
  const id = known
    ? messageId(known.many, `the bell: several notices of one kind batched into a line, kind ${type}`)
    : messageId(PLAIN_WORDS.many, "the bell: several notices of an unknown kind batched into a line");
  return id in i18n.messages ? i18n._(id, { n }) : null;
}
