/**
 * THE ONE GROUPED CHOICE of who a letter goes to (design/TOWER.md 2.4, stone 2), and under it the door for one
 * person, which is a direct message written as yourself on Messages (Q2), never a village letter.
 *
 * The groups are the audiences the letter routes know. A circle and a role's holders wait for the founder's yes (Q1)
 * and are not drawn. The waiting lists of a role are a later slice.
 *
 * PEOPLE WHO PROPOSED FOR A ROLE (the lead, 2 Dec 2026: "the ability to email all applicants and email applicants by
 * role type (or select ones)"). The group is drawn only when the letters read sent the applicant choices, which it
 * does only for a person who holds the applicant desk as well as the village's letters (server/routes/commsLetters.ts).
 * Its roles, people and stages are chosen in the same panel the Letters room draws (comms/ApplicantAudience.tsx), so
 * there is one picker, in people's arrival order, and nothing in it ranks or suggests anybody. A letter to applicants
 * opened by somebody without the desk is shown as theirs to read, never to change: the routes refuse it too.
 */
import { forwardRef, lazy, Suspense } from "react";
import { FIELD, HINT, LABEL, LINK } from "@/components/journey/look";
import type { LettersAnswer } from "@/components/admin/comms/lettersApi";
import type { ApplicantPicked } from "@shared/comms/letters";
import { applicantPickOf, type AudienceValue } from "./deskAudience";
import type { TowerWords } from "./towerWords";

// Drawn only for a person who may write to applicants, so its code loads only for them.
const ApplicantAudience = lazy(() => import("@/components/admin/comms/ApplicantAudience"));

export interface AudienceChoiceProps {
  value: AudienceValue;
  onChange: (v: AudienceValue) => void;
  choices: LettersAnswer["choices"];
  words: TowerWords;
  /** The roles, people and stages chosen for an applicant audience. */
  picked: ApplicantPicked;
  onPicked: (next: ApplicantPicked) => void;
}

const AudienceChoice = forwardRef<HTMLSelectElement, AudienceChoiceProps>(function AudienceChoice({ value, onChange, choices, words, picked, onPicked }, ref) {
  const pick = applicantPickOf(value);
  const applicants = choices.applicants ?? null;
  // A letter to applicants opened by a person the read sent no applicant choices: theirs to read, not to change.
  const locked = !!pick && !applicants;
  return (
    <div className="grid gap-1">
      <label htmlFor="tower-desk-audience" className={LABEL}>{words.who}</label>
      <select ref={ref} id="tower-desk-audience" aria-describedby="tower-desk-audience-hint" value={value} disabled={locked} onChange={(e) => onChange(e.target.value)} className={FIELD}>
        <optgroup label={words.whoYes}>
          <option value="members">{words.whoMembers}</option>
          <option value="everyone">{words.whoEveryone}</option>
        </optgroup>
        {choices.paths.length > 0 && (
          <optgroup label={words.whoPath}>
            {choices.paths.map((p) => <option key={p.id} value={`path:${p.id}`}>{p.label}</option>)}
          </optgroup>
        )}
        {choices.gatherings.length > 0 && (
          <optgroup label={words.whoGathering}>
            {choices.gatherings.map((g) => <option key={g.id} value={`gathering:${g.id}`}>{words.gatheringOn(g.title, g.startsAt.slice(0, 10))}</option>)}
          </optgroup>
        )}
        {(applicants || locked) && (
          <optgroup label={words.whoApplicants}>
            <option value="applicants:all">{words.whoApplicantsAll}</option>
            <option value="applicants:roles">{words.whoApplicantsRoles}</option>
            <option value="applicants:people">{words.whoApplicantsPeople}</option>
          </optgroup>
        )}
      </select>
      {applicants && pick && (
        <Suspense fallback={null}>
          <ApplicantAudience pick={pick} choices={applicants} value={picked} onChange={onPicked} />
        </Suspense>
      )}
      {locked && <p className="text-sm text-foreground" data-tower-applicants-locked="">{words.applicantsLocked}</p>}
      <p id="tower-desk-audience-hint" className={HINT}>{words.whoHint}</p>
      <p className={HINT}><a href="/messages" className={LINK}>{words.onePerson}</a></p>
    </div>
  );
});

export default AudienceChoice;
