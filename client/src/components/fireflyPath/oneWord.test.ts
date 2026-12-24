/**
 * ONE WORD FOR IT: A PROPOSAL, never an application (the lead, 30 Nov 2026), on every page the person who sends one
 * reads, in English and in Spanish. "Change your application" stood under the heading "Your proposal" for weeks.
 *
 * It reads the messages out of the sources, so a new line is held as it is written, and the Spanish from the catalog with
 * the fragments folded in, as the build does. The words the server and the pages share are walked as they are.
 */
import fs from "node:fs";
import path from "node:path";
import { formatter } from "@lingui/format-po";
import { describe, expect, it } from "vitest";
import { APPLICANT_LANGUAGES, wordsIn } from "@shared/applicantWords";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../../scripts/lib/poFragments.mjs";

const SRC = path.resolve(__dirname, "../..");
/** What somebody reads who is about to send a proposal, has sent one, or was just accepted. */
const THEIRS = [
  ...fs.readdirSync(__dirname).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => `components/fireflyPath/${f}`),
  ...["AboutYou", "ApplicantFaces", "BookedIt", "FacesAsk", "LinkAgain", "OfferTrail", "OwnChanges", "ProposalEdits", "ReferenceForm", "SendToCircle", "WithdrawApplication"].map((f) => `components/openProposal/${f}.tsx`),
  "components/profile/ApplicationNextCard.tsx",
  ...["ApplicationStatus", "ProposeARole", "Register", "RoleDraft", "VisitorProfile"].map((f) => `pages/${f}.tsx`),
];
/** What the roles page says of the way in waits on the lead's own words. Take a line off here when it is theirs. */
const WAITS_ON_THE_LEAD = ["What happens after you apply", "After you apply", "You align with the Love Letter, the village's membership agreement, when you apply."];

const EN = /\bappl(y|ies|ied|ying|ications?)\b/i;
/** An invitation is asked for, so "solicitud de invitación" is its own word (pages/VisitorProfile.tsx). */
const ES = /solicitud(?! de invitación)|postul/i;

type Said = { at: string; context: string; message: string };
const CALL = /message:\s*("(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)(?:,\s*context:\s*("(?:[^"\\]|\\.)*"))?|\bt(`(?:[^`\\]|\\.)*`)/g;

/** A message as the catalog keys it: `${name}` is `{name}`, any other expression is counted from zero. */
function keyed(literal: string): string {
  if (literal.startsWith('"')) return JSON.parse(literal) as string;
  let n = 0;
  return literal.slice(1, -1).replace(/\$\{([^}]*)\}/g, (_, e: string) => (/^[A-Za-z_$][\w$]*$/.test(e.trim()) ? `{${e.trim()}}` : `{${n++}}`));
}

const said: Said[] = THEIRS.flatMap((file) =>
  Array.from(fs.readFileSync(path.join(SRC, file), "utf8").matchAll(CALL), (m) => ({ at: file, context: m[2] ? (JSON.parse(m[2]) as string) : "", message: keyed(m[1] ?? m[3]) })),
).filter((s) => !WAITS_ON_THE_LEAD.includes(s.message));

/** Every line in a table of words, a function's by the text it is written with. */
function lines(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (typeof v === "function") return Array.from(String(v).matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/gs), (m) => m[2]);
  return v && typeof v === "object" ? Object.values(v).flatMap(lines) : [];
}

describe("a proposal is called a proposal, everywhere its sender reads", () => {
  it("in English", () => {
    // An empty scan would pass: there are hundreds of lines here.
    expect(said.length).toBeGreaterThan(400);
    expect(said.filter((s) => EN.test(s.message)).map((s) => `${s.at}: ${s.message}`)).toEqual([]);
  });

  it("in Spanish", async () => {
    const dir = path.join(SRC, "locales");
    const es = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    const spanish = new Map(Object.values(es).map((e) => [`${e.context ?? ""}\u0004${e.message ?? ""}`, e.translation ?? ""]));
    const theirs = said.map((s) => ({ ...s, es: spanish.get(`${s.context}\u0004${s.message}`) ?? "" }));
    // The lookup finds them, so "no such word" is about the Spanish and not about an empty map.
    expect(theirs.filter((s) => s.es).length).toBeGreaterThan(400);
    expect(theirs.filter((s) => ES.test(s.es)).map((s) => `${s.at}: ${s.es}`)).toEqual([]);
  });

  it("in the words the pages and the letters share", () => {
    for (const lang of APPLICANT_LANGUAGES) {
      const all = lines(wordsIn(lang));
      expect(all.length).toBeGreaterThan(200);
      expect(all.filter((l) => (lang === "es" ? ES : EN).test(l))).toEqual([]);
    }
  });
});
