/**
 * TAKING BACK THE LAST CHANGE to the village's own words (docs/EDIT_WORDS_SPEC.md section 13, rule 2). What is needed to do it
 * is kept for this visit, so the bar still offers Undo when the save had to read the page again. It is what the record held
 * before, and what it held after the save (its route may have trimmed what was typed), never what was in the box.
 */
import { keepVillageChange } from "./wordsApi";
import { keepPlace, placeById, saveVillageText, type VillageSaved } from "./villageText";

export interface UndoRecord {
  placeId: string;
  path: string;
  locale: string;
  before: string;
  after: string;
  /** For the history: what the page said before (the platform's words over a blank), where, and in which language. */
  shown: string;
  where: string;
  noteLocale: string;
}
export interface VillageUndo {
  record: UndoRecord;
  /** Puts the earlier words back on the page as it stands. False or missing: the page is read again. */
  back?: () => boolean;
}

const KEY = "village:edit-words-undo";

function stored(path: string, locale: string): UndoRecord | null {
  try {
    const r = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as UndoRecord | null;
    return r && r.path === path && r.locale === locale ? r : null;
  } catch {
    return null; // nothing readable is kept
  }
}

/** Before a page's records are read: say which piece Undo is held for, so it is read though it may be blank now. */
export const expectUndo = (path: string, locale: string): void => keepPlace(stored(path, locale)?.placeId ?? null);

export function rememberUndo(record: UndoRecord | null): void {
  keepPlace(record?.placeId ?? null);
  try {
    if (record) window.sessionStorage.setItem(KEY, JSON.stringify(record));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* a blocked store: Undo is offered until the page is read again */
  }
}

/** The change kept for this page, if its words still say what it left them saying. Anything else is forgotten. */
export function recallUndo(path: string, locale: string): VillageUndo | null {
  const r = stored(path, locale);
  if (r && placeById(r.placeId)?.raw === r.after) return { record: r };
  rememberUndo(null);
  return null;
}

/** Back to exactly what the record held, blank included: a blank there means the platform's words. */
export async function takeItBack({ record }: VillageUndo): Promise<VillageSaved> {
  const place = placeById(record.placeId);
  if (!place) return { ok: false, why: "unread" };
  const told = await saveVillageText({ ...place, raw: record.after, kept: undefined, optional: true }, record.before);
  if (told.ok) await keepVillageChange({ placeId: record.placeId, where: record.where, locale: record.noteLocale, before: record.after, after: record.shown, reason: "", pagePath: record.path });
  return told;
}
