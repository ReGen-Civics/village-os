/**
 * /roles AND A ROLE'S OWN PAGE SAY "USTED" (23 Dec 2026; docs/I18N.md, "Writing Spanish"). Lines from different days said
 * "tú" beside lines that said "usted". Read from the catalog the build reads, the fragments folded in: every line these
 * two pages draw from their own files, so a new one that says "tú" fails here.
 */
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatter } from "@lingui/format-po";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";

const dir = path.resolve(__dirname, "../../locales");
/** The files whose words these two pages draw. */
const PAGES = /client\/src\/(pages\/(Roles|RoleShare)\.tsx|components\/(roleCard|roles|roleTension|roots)\/|components\/(ContributorRoutes|ComingSoon|NeedChips)\.tsx|components\/roleDraft\/(ArchetypeStep|SeasonGoals)\.tsx|components\/power\/(cardViewWords|roleSheetMirror|Seat\w+)\.tsx?)/;
/** Words only "tú" takes, and the commands these pages use. "Ofrece un trabajo puntual" is the application page's own. */
const TU = /(?<!\p{L})(tú|tus?|te|ti|contigo|eres|estés|puedes|quieres|tienes|creces|construyes|diriges|ganas con|recibes|unirte|suscribirte|hazte|propón|elige la|explora|recarga|quita una|toma (una|todo)|construye (con|un)|ocupa un rol en)(?!\p{L})/iu;

describe("the Spanish of /roles and a role's own page", () => {
  it("speaks to the reader as usted, in every line", async () => {
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const drawn = Object.values(catalog).filter((m) => !m.obsolete && m.origin?.some(([file]) => PAGES.test(file)));
    expect(drawn.length).toBeGreaterThan(300);
    expect(drawn.map((m) => m.translation ?? "").filter((s) => TU.test(s))).toEqual([]);
  });
});
