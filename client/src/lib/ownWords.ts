/**
 * WORDS A PAGE KEEPS IN THIS BROWSER, FOR WHOEVER WROTE THEM: an offer on Work With Us, the Ikigai answers.
 *
 * Somebody we know (components/fireflyPath/useReader.ts) keeps theirs under their own name, and nobody else is offered them.
 * Words written signed out bear no name. The next reader may be offered those, always with the way out beside them
 * (components/form/NotYours.tsx). A role's form weighs its own words the same way (fireflyPath/unfinished.ts).
 */
import { byReader } from "@/components/fireflyPath/draftKeyStart";
import { readStoredJson, removeStored, writeStoredJson } from "@/lib/safeStorage";

export interface OwnWords {
  key: string;
  words: Record<string, unknown>;
  /** They bear this reader's name. Otherwise somebody signed out wrote them. */
  own: boolean;
}

const keyOf = (base: string, reader: string) => (reader ? `${base}:${byReader(reader)}` : base);

/** This reader's words, else the ones that bear no name, when `theirs` says this reader may be offered them. */
export function ownWords(base: string, reader: string, theirs: (words: Record<string, unknown>) => boolean = () => true): OwnWords | null {
  for (const key of reader ? [keyOf(base, reader), base] : [base]) {
    const read = readStoredJson("local", key);
    if (read.status !== "value" || !read.value || typeof read.value !== "object") continue;
    const words = read.value as Record<string, unknown>;
    if (key !== base || theirs(words)) return { key, words, own: key !== base };
  }
  return null;
}

/** Keep these for this reader. False when this browser did not take them. */
export const keepWords = (base: string, reader: string, words: object): boolean => writeStoredJson("local", keyOf(base, reader), words).status === "saved";

/** This reader's words go, and with them the ones they were offered. */
export function dropWords(base: string, reader: string, offered?: OwnWords | null): void {
  removeStored("local", keyOf(base, reader));
  if (offered) removeStored("local", offered.key);
}
