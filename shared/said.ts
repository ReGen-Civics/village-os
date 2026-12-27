/**
 * WHAT A PRESS ANSWERED, BY THE NAMES OF ITS SENTENCES (23 Dec 2026). An act answers `message` in English, as it always has, and
 * beside it `said`: each sentence by its place in a word table ("review.invitedEmailed"), with the one thing it takes. A page that
 * mirrors that table says the answer in its reader's language; every other reader goes on reading `message`.
 */

/** The sentences of a table that can be said by name, each with what it takes: a wrong name, or the wrong thing, does not compile. */
export type SaidOf<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string
    ? { says: `${P}${K}` }
    : T[K] extends (day: string) => string
      ? { says: `${P}${K}`; day: string }
      : T[K] extends (days: number) => string
        ? { says: `${P}${K}`; days: number }
        : T[K] extends (why: infer W extends string) => string
          ? { says: `${P}${K}`; why: W }
          : T[K] extends object
            ? SaidOf<T[K], `${P}${K}.`>
            : never;
}[keyof T & string];

/** One sentence as it travels. `day` is a civil day (`2037-01-05`), put in words by whoever says it. */
export interface Said {
  says: string;
  day?: string;
  days?: number;
  why?: string;
}

/** The answer from `table`. Null when it lacks a sentence, as on a page a version older than the server, which then shows `message`. */
export function sayFrom(table: unknown, said: readonly Said[] | null | undefined, day: (civil: string) => string): string | null {
  const lines = (said ?? []).map((s) => {
    const words = s.says.split(".").reduce<any>((at, key) => at?.[key], table);
    return typeof words === "function" ? words(s.day === undefined ? (s.days ?? s.why) : day(s.day)) : words;
  });
  return lines.length && lines.every((l) => typeof l === "string") ? lines.join(" ") : null;
}

/** An act's answer both ways, for the server: `message` from the English `table`, and `said` by name. */
export const answersFrom =
  <T>(table: T, day: (civil: string) => string = (civil) => civil) =>
  (...said: SaidOf<T>[]): { message: string; said: Said[] } => {
    const named = said as unknown as Said[];
    return { message: sayFrom(table, named, day) ?? "", said: named };
  };
