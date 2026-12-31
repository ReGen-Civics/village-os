/**
 * EDIT WORDS: THE ONE FILE THE SCREENS LEAN ON (docs/EDIT_WORDS_SPEC.md, sections 4, 5.2, 8.1 and 8.2).
 *
 * Everything the screens in components/words/* need from the other lanes comes through here, and nothing else in this
 * folder imports from them: the shared rules (shared/uiWords.ts), the browser layer (client/src/i18n/*), and the server's
 * routes, each wrapped once with the house's authenticated fetch (`gameFetch`). Every shape below is the one the server
 * really sends (server/routes/uiWords.ts, server/lib/uiWords.ts).
 */
import { gameFetch } from "@/lib/gameApi";
import { failureWords } from "@/lib/failureWords";
import type { Compiled } from "@shared/uiWords";

export {
  bracketTags,
  unbracketTags,
  edgesOf,
  editable,
  fixedInBoxes,
  unwrapArgs,
  wrapArgs,
  fromFields,
  plainText,
  sameShape,
  sameWords,
  toFields,
  WORDS_MAX,
} from "@shared/uiWords";
export type {
  Compiled,
  WordsField,
  WordsProblem,
  WordsShape,
} from "@shared/uiWords";
export {
  findWords,
  startWordsIndex,
  stopWordsIndex,
} from "@/i18n/wordsIndex";
export type { WordsMatch } from "@/i18n/wordsIndex";
export { previewWords } from "@/i18n/villageWords";

export type CompiledCatalog = Record<string, Compiled>;

/** One change in the desk's lists (5.2). Never an email or an id of a person. Times are ISO strings. */
export interface WordsRow {
  id: string;
  msgId: string;
  locale: string;
  state: string;
  wordsText: string | null;
  sourceText: string;
  pagePath: string;
  drafted: boolean;
  madeBy: { name: string } | null;
  madeAt: string;
  liveAt: string | null;
}

/** `GET /api/words-desk` (5.2): `why` is there when `on` is false, and `mine` leaves out drafted rows. */
export interface WordsDesk {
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
  mine: Record<string, CompiledCatalog>;
}

/** `GET /api/words-desk/message/:id` (5.2): what the editor needs. `waiting[locale]` is null for a put-back. */
export interface WordsMessage {
  id: string;
  source: Compiled;
  sourceText: string;
  context: string;
  screens: number;
  protected: boolean;
  why?: string;
  live: Record<string, Compiled | undefined>;
  waiting: Record<string, Compiled | null | undefined>;
  liveRows: Record<string, WordsRow | undefined>;
  waitingRows: Record<string, WordsRow | undefined>;
}

export type Told<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: string; status: number };

/* ------------------------------------------------------------------------------------------------------------------ *
 * The server's routes (5.2)
 * ------------------------------------------------------------------------------------------------------------------ */

/** One request as the signed-in person, with its answer or a plain sentence. The village's own words are read and saved through it too (villageText.ts). */
export async function call<T>(
  path: string,
  init?: {
    method: "POST" | "PUT" | "PATCH";
    body: unknown;
    headers?: Record<string, string>;
  }
): Promise<Told<T>> {
  try {
    const res = await gameFetch(
      path,
      init
        ? {
            method: init.method,
            body: JSON.stringify(init.body),
            ...(init.headers ? { headers: init.headers } : {}),
          }
        : {}
    );
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (res.ok) return { ok: true, data: body as T };
    const b = (body ?? {}) as {
      error?: unknown;
      code?: unknown;
      message?: unknown;
    };
    // Some routes answer a stable code in `error` ("bad_translation") and the sentence in `message`.
    const said = [b.message, b.error].find(
      (x): x is string => typeof x === "string" && /\s/.test(x.trim())
    );
    return {
      ok: false,
      status: res.status,
      code: typeof b.code === "string" ? b.code : "refused",
      error: said ?? failureWords(new Error("")),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: "no_answer",
      error: failureWords(err),
    };
  }
}

/** Ask the server whether this person may edit words, and for the desk. A 401 or 403 is a plain "no". */
export const getDesk = () => call<WordsDesk>("/api/words-desk");
export const getMessage = (id: string) =>
  call<WordsMessage>(`/api/words-desk/message/${encodeURIComponent(id)}`);
export const saveWords = (body: {
  id: string;
  locale: string;
  words: Compiled | null;
  pagePath: string;
}) => call<{ row: WordsRow }>("/api/words-desk/save", { method: "POST", body });
export const undoChange = (changeId: string) =>
  call<unknown>("/api/words-desk/undo", { method: "POST", body: { changeId } });
export const yesChange = (changeId: string) =>
  call<unknown>("/api/words-desk/yes", { method: "POST", body: { changeId } });
export const dismissChange = (changeId: string) =>
  call<unknown>("/api/words-desk/dismiss", {
    method: "POST",
    body: { changeId },
  });
export const publishNow = () =>
  call<{ published: number }>("/api/words-desk/publish", {
    method: "POST",
    body: {},
  });

/* ------------------------------------------------------------------------------------------------------------------ *
 * The history of the village's own words (docs/EDIT_WORDS_SPEC.md section 14)
 * ------------------------------------------------------------------------------------------------------------------ */

export interface VillageChange {
  id: string;
  placeId: string;
  where: string;
  locale: string;
  before: string;
  after: string;
  reason: string;
  pagePath: string;
  keptPrivate: boolean;
  madeBy: { name: string } | null;
  madeAt: string;
}
export const getVillageChanges = () =>
  call<{ changes: VillageChange[] }>("/api/words-desk/village-changes");
/** Noted after the record's own route has saved the words. A note that does not go through never undoes the save. */
export const keepVillageChange = (
  c: Pick<VillageChange, "placeId" | "where" | "locale" | "before" | "after" | "reason" | "pagePath">
) =>
  call<{ id: string }>("/api/words-desk/village-changes", {
    method: "POST",
    body: c,
  });
