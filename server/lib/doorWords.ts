/**
 * THE VILLAGE'S OWN SENTENCES AT THE DOOR (the lead's ruling, 24 Dec 2026).
 *
 * A village may change any sentence of the app (docs/EDIT_WORDS_SPEC.md), and GET /api/words/:locale serves every changed
 * one, those of the pages inside included. That read stays behind the portal entrance. A visitor outside is given, with
 * the entrance's status, the changed sentences that stand at the entrance and nothing else: the ones named by the files
 * the entrance is made of, as the build wrote them down (scripts/lib/doorWords.mjs, `door/ids.json`).
 *
 * No list, no words: a build without the file, or a read that fails, leaves the door the app's own sentences.
 */
import fs from "node:fs";

export type DoorWords = Record<string, Record<string, unknown>>;

export function doorWordsReader(idsFile: string, live: (locale: string) => Promise<{ messages: Record<string, unknown> }>, locales: () => readonly string[]) {
  let ids: ReadonlySet<string> | null = null;
  const own = (): ReadonlySet<string> => {
    if (!ids) {
      try {
        ids = new Set(JSON.parse(fs.readFileSync(idsFile, "utf8")) as string[]);
      } catch {
        ids = new Set();
      }
    }
    return ids;
  };
  return async (): Promise<DoorWords | undefined> => {
    if (!own().size) return undefined;
    const out: DoorWords = {};
    for (const locale of locales()) {
      const { messages } = await live(locale);
      const mine = Object.entries(messages).filter(([id]) => own().has(id));
      if (mine.length) out[locale] = Object.fromEntries(mine);
    }
    return Object.keys(out).length ? out : undefined;
  };
}
