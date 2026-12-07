import { GARDEN_OUTSIDE_PAGES } from "@shared/gardenOutsidePages";

/**
 * The review views that are a page beside Admin, whole, as the outside pages' table names them. The Hall's AND the
 * Fire's: the decision pages (Approvals, Decisions) were filed under the Fire on 1 Dec 2026 while this read the Hall's
 * alone, so both rooms drew the Waiting list instead of their own page, at every width (mobile pass, 7 Dec 2026).
 */
export const PAGE_OF_VIEW: Readonly<Record<string, string>> = Object.fromEntries(
  GARDEN_OUTSIDE_PAGES.filter((m) => m.place === "hall" || m.place === "fire").flatMap((m) => m.pages.filter((p) => p.view).map((p) => [p.view!, p.path])),
);

