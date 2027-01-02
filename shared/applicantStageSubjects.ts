/**
 * THE SUBJECTS OF THE STAGE LETTERS, apart from the letters (shared/applicantStageLetters.ts, which takes each letter's
 * subject from here, so it is written once). The Gate names a letter's subject before the press that sends it, and shows
 * nothing else of it: reading the subject through the letter put every word of every letter, in both languages, on the
 * Gate's page.
 *
 * PURE: words only.
 */
import type { StageLetterKind } from "./applicantStageLetters";
import type { ApplicantLanguage } from "./applicantWords";

/** The circle as a letter says it when the village names none. */
export const PLAIN_CIRCLE: Record<ApplicantLanguage, string> = { en: "the circle", es: "el círculo" };

/** The anchor circle as a sentence says it: "the Anchor Circle" / "el Anchor Circle", one form everywhere (QA round 5). */
export function theCircle(anchor: string | null | undefined, lang: ApplicantLanguage): string {
  const plain = PLAIN_CIRCLE[lang];
  return !anchor ? plain : /^(the|el|la)\s/i.test(anchor) ? anchor : `${plain.split(" ")[0]} ${anchor}`;
}

const SUBJECTS: Record<ApplicantLanguage, Record<StageLetterKind, (role: string | null, circle: string) => string>> = {
  en: {
    references: () => "Next up: your references and your proposal",
    final_interview: (role) => (role ? `Next up: your final conversation with ${role}` : "Next up: your final conversation"),
    agreement: (_role, circle) => `Your proposal is with ${circle}`,
    refined: () => "Got it: your updated proposal",
  },
  es: {
    references: () => "Lo que sigue: sus referencias y su propuesta",
    final_interview: (role) => (role ? `Lo que sigue: su conversación final con ${role}` : "Lo que sigue: su conversación final"),
    agreement: (_role, circle) => `Su propuesta está con ${circle}`,
    refined: () => "Recibido: su propuesta actualizada",
  },
};

/** One stage letter's subject. `finalRole`: the role that holds the final conversation, named in that letter alone. */
export function stageSubject(kind: StageLetterKind, i: { finalRole: string | null; anchorCircle?: string | null; lang?: ApplicantLanguage | null }): string {
  const lang: ApplicantLanguage = i.lang === "es" ? "es" : "en";
  return SUBJECTS[lang][kind](kind === "final_interview" ? i.finalRole : null, theCircle(i.anchorCircle, lang));
}
