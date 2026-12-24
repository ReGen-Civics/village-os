/**
 * A MEMBER'S LADDERS IN THEIR LANGUAGE, said on the server: the profile draws the words it is served, so its Spanish costs
 * the page nothing (server/lib/platformSpeech.ts does the same for the player card).
 *
 * The English is shared/pathLadders.ts itself. Each line is looked up in the catalogs by its words and one of the contexts
 * below; client/src/components/profile/pathLadderMessages.ts holds the same lines for the extractor. A line the catalog
 * lacks stays in English, and so does everything where the language has no catalog.
 */
import type { PathLadder } from "../../shared/pathLadders";
import { messageSay, speakerFor } from "./catalogSpeech";

export const LADDER_CONTEXT = {
  name: "path ladder: a rung",
  meaning: "path ladder: what has to be true for a rung",
  mechanic: "path ladder: nothing on it yet, and what puts something there",
  door: "path ladder: the door beside an empty one",
} as const;

export function sayLadders(ladders: PathLadder[], locale: string | null, dirs?: string[]): PathLadder[] {
  const i18n = locale ? speakerFor(locale, dirs) : null;
  if (!i18n) return ladders;
  const say = messageSay(i18n);
  const line = (message: string, context: string): string => {
    if (!message) return message;
    try {
      return say({ message, context });
    } catch {
      return message;
    }
  };
  return ladders.map((l) => ({
    ...l,
    rungs: l.rungs.map((r) => ({ ...r, name: line(r.name, LADDER_CONTEXT.name), meaning: line(r.meaning, LADDER_CONTEXT.meaning) })),
    empty: l.empty && { ...l.empty, mechanic: line(l.empty.mechanic, LADDER_CONTEXT.mechanic), doorLabel: line(l.empty.doorLabel, LADDER_CONTEXT.door) },
  }));
}
