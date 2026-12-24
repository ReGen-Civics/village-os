/**
 * Fetch a compiled catalog from the server (internal spec i18n, plan §1.1).
 *
 * Non-English catalogs are never part of dist/public: the server compiles the
 * reviewed PO files at build time and serves them here, so a new language adds
 * no bytes to the bundle budget. A public, unauthenticated read.
 */
import { ENTRANCE_EARLY_WORDS } from "@shared/entrance";

export type CatalogResponse = {
  locale?: string;
  /** message id -> compiled message. */
  messages: Record<string, unknown>;
  /** Ids no person has reviewed yet; they carry the "Translated automatically" label (V.12). */
  unreviewed?: string[];
};

/**
 * The door's own words, which the page's own script asked for before the app ran (shared/entrance.ts,
 * ENTRANCE_EARLY_WORDS): the few hundred sentences a visitor outside the portal entrance reads, out of the whole
 * language. Undefined when the page asked for none: a member, a visitor who is in, English. Forgotten once the whole
 * language is here, so nothing draws the few over the many.
 */
const EARLY = globalThis as unknown as Record<string, Promise<CatalogResponse | null> | undefined>;
export const doorWords = (): Promise<CatalogResponse | null> | undefined => EARLY[ENTRANCE_EARLY_WORDS];
export function forgetDoorWords(): void {
  EARLY[ENTRANCE_EARLY_WORDS] = undefined;
}

export async function fetchCatalog(locale: string): Promise<CatalogResponse> {
  const res = await fetch(`/api/i18n/catalog/${encodeURIComponent(locale)}`, { credentials: "omit" });
  if (!res.ok) throw new Error(`catalog ${locale}: ${res.status}`);
  return (await res.json()) as CatalogResponse;
}
