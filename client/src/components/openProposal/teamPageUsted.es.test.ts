/**
 * THE TEAM'S PAGE FOR ONE PROPOSAL SPEAKS ONE SPANISH, usted (23 Dec 2026; docs/I18N.md, "Writing Spanish"). Read from the
 * catalog the build reads, the fragments folded in: every line the page, its scorecards and the Gate's panel above it draw
 * from their own files. The applicant's own form shares some of these files and is read by somebody else, so its lines are
 * named and left out.
 */
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatter } from "@lingui/format-po";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";

const dir = path.resolve(__dirname, "../../locales");
const PAGE =
  /client\/src\/(pages\/OpenProposal\.tsx|components\/(review\/(ReviewPanel\.tsx|(panelWords|scoreWords)\.ts)|roleProposal\/(CircleConsent\.tsx|consentWords\.ts)|admin\/gate\/(NextAct|ApplicationPath|ProposalSteps|CardTimeline|MoveOn)\.tsx|admin\/gate\/gateActs\.ts|openProposal\/(Walkthrough|YourNextSteps|OurReview|ConversationOrder|ConversationGuide|ConversationNotes|TeamNotes|FactualNote|TermsWeOffer|SettleFirst|BuddyPicker|DidNotLoad|ProposalEdits|WayInNote|GoodbyeLanguage)\.tsx|openProposal\/(myStepWords|decideWords|decideHold|onboardingWords|trackStageWords|standsWords|whenWords)\.ts))$/;
/** Words only "tú" takes. */
const TU = /(?<!\p{L})(tú|tus?|te|ti|contigo|eres|estés|puedes|quieres|tienes|tomaste|preselecciónal[ea]|pásal[ea]|invítal[ea])(?!\p{L})/iu;
/** The commands these pages use, said to "tú". Only where a command stands: "su sí envía la propuesta" is a yes that sends it. */
const COMMAND = /(?:^|[.:;,]\s+|(?<!\p{L})[oy]\s+)(lee la|escribe tus|envía la (primera|propuesta)|redacta|pide referencias|acepta o|da seguimiento)(?!\p{L})/iu;

describe("the Spanish of the team's page for one proposal", () => {
  it("speaks to the reader as usted, in every line", async () => {
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const drawn = Object.values(catalog).filter((m) => !m.obsolete && m.origin?.some(([file]) => PAGE.test(file)));
    expect(drawn.length).toBeGreaterThan(400);
    expect(drawn.map((m) => m.translation ?? "").filter((s) => TU.test(s) || COMMAND.test(s))).toEqual([]);
    // The two are told apart by where they stand.
    expect(["Envía la propuesta al círculo", "Decide: acepta o declina", "Lee la solicitud"].every((s) => COMMAND.test(s))).toBe(true);
    expect(COMMAND.test("Este rol no nombra conversaciones, así que su sí envía la propuesta directo al círculo.")).toBe(false);
  });
});
