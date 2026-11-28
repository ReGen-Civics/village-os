/**
 * THE GATE'S DECLARATION (Release 2, 28 Nov 2026): read at once by the shell, so no React and no data here.
 *
 * The Gate is the road from a person applying to that person seated, and who holds what. Its own pages are views, never
 * rows of the old rail and never keys in shared/adminTabs.ts. Step 1 of design/GATE.md 5.3 is its first page, "Coming in":
 * every application by role and by stage, in the order they arrived, with no count of applicants anywhere.
 *
 * The lantern is the shell's: the kinds that light it come from shared/gardenInboxPlaces.ts (intake, application,
 * invite, hand and erasure waiting on a person), so this file declares none of its own (`lights` is left out).
 */
// A VALUE import of the runtime, used below: the build compiles the English of a file that imports it and skips a file
// that only uses `msg` (client/src/i18n/precompileEnglish.ts), and an uncompiled message in the bundle fails the build
// ("English message(s) reached the bundle uncompiled", found on the Gate's first build, 28 Nov 2026).
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

/** The language the plaque's words are drawn in (the shell translates the descriptors below through the same runtime). */
export const gateLocale = (): string => i18n.locale;

export const PLACE: PlaceMeta = {
  views: [{ key: "coming-in", label: msg({ message: "Coming in", context: "admin gate, the first page" }) }],
  first: "coming-in",
  subtitle: msg({ message: "People applying for a role, and who holds what", context: "admin gate, the plaque's line" }),
};
