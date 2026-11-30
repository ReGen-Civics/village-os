/**
 * THE ONE GROUPED CHOICE of who a letter goes to (design/TOWER.md 2.4, stone 2), and under it the door for one
 * person, which is a direct message written as yourself on Messages (Q2), never a village letter.
 *
 * The groups are the four audiences the letter routes know today. A circle and a role's holders wait for the
 * founder's yes (Q1) and are not drawn. The waiting lists of a role are a later slice.
 */
import { forwardRef } from "react";
import { FIELD, HINT, LABEL, LINK } from "@/components/journey/look";
import type { LettersAnswer } from "@/components/admin/comms/lettersApi";
import type { AudienceValue } from "./deskAudience";
import type { TowerWords } from "./towerWords";

export interface AudienceChoiceProps {
  value: AudienceValue;
  onChange: (v: AudienceValue) => void;
  choices: LettersAnswer["choices"];
  words: TowerWords;
}

const AudienceChoice = forwardRef<HTMLSelectElement, AudienceChoiceProps>(function AudienceChoice({ value, onChange, choices, words }, ref) {
  return (
    <div className="grid gap-1">
      <label htmlFor="tower-desk-audience" className={LABEL}>{words.who}</label>
      <select ref={ref} id="tower-desk-audience" aria-describedby="tower-desk-audience-hint" value={value} onChange={(e) => onChange(e.target.value)} className={FIELD}>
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
      </select>
      <p id="tower-desk-audience-hint" className={HINT}>{words.whoHint}</p>
      <p className={HINT}><a href="/messages" className={LINK}>{words.onePerson}</a></p>
    </div>
  );
});

export default AudienceChoice;
