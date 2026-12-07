/**
 * A WORD TABLE THAT IS DRAWN WHEN A SCREEN READS IT (i18n lane m08, 7 Dec 2026).
 *
 * A table such as `SEASON_WORDS` holds `msg()` descriptors (and functions that return one), so the English
 * reaches the catalog, Spanish and Edit words. `live` hands the screens the same table they always read, as
 * plain strings: each read draws the entry through the runtime in the reader's language, at that moment, so a
 * language switch (which re-renders everything under the provider) redraws it. A function entry returns the
 * drawn string; one that already returns a plain string (a name, a figure) is passed through as it is. A table
 * may nest (`{ consent: { show: msg(...) } }`).
 *
 * `values` are drawn into every descriptor that names them. A line that says `{name}` for the village's guide
 * passes `{ name: "{name}" }`: the drawn sentence keeps the literal `{name}` wherever the language puts it, and
 * `fillGuideName` (shared/guideName.ts) fills it in, with its capital where the name opens a sentence.
 */
import type { I18n, MessageDescriptor } from "@lingui/core";

type Line = MessageDescriptor | string;
type Entry = Line | ((...args: never[]) => Line) | { readonly [key: string]: Entry };

/** What a screen reads: every descriptor a string, every function the same function returning a string. */
export type Live<T> = {
  readonly [K in keyof T]: T[K] extends (...args: infer A) => unknown ? (...args: A) => string : T[K] extends MessageDescriptor ? string : T[K] extends string ? string : Live<T[K]>;
};

function isDescriptor(v: unknown): v is MessageDescriptor {
  return typeof v === "object" && v !== null && typeof (v as MessageDescriptor).id === "string";
}

export function live<T extends { readonly [key: string]: Entry }>(table: T, i18n: I18n, values?: Record<string, unknown>): Live<T> {
  const draw = (v: Line): string => (typeof v === "string" ? v : i18n._(values ? { ...v, values: { ...values, ...v.values } } : v));
  const build = (node: { readonly [key: string]: Entry }): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(node)) {
      const entry = node[key];
      if (typeof entry === "function") {
        out[key] = (...args: unknown[]) => draw((entry as (...a: unknown[]) => Line)(...args));
      } else if (typeof entry === "string" || isDescriptor(entry)) {
        Object.defineProperty(out, key, { enumerable: true, get: () => draw(entry) });
      } else {
        out[key] = build(entry);
      }
    }
    return out;
  };
  return build(table) as Live<T>;
}
