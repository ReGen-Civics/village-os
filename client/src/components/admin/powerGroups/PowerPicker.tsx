/**
 * GIVE A POWER: search what it lets someone do, tick it (the lead, 1 Dec 2026).
 *
 * Every power is listed in its own words and grouped by what it is for (./powerChoices.ts). A power that cannot go on
 * a group from here stays in the list, under "Can't go on a group from here", with the reason in a sentence: nothing
 * is hidden silently. Ticking changes nothing yet; the page asks first.
 */
import MicInput from "@/components/form/MicInput";
import { useId, useMemo, useState } from "react";
import { FIELD, HINT, LABEL, QUIET, TICK } from "@/components/journey/look";
import { groupedChoices, matches, saysMore, type PowerChoice } from "./powerChoices";
import { ChevronDown } from "lucide-react";
import { usePhoneWidth } from "@/components/calendar/CalendarNotes";
import type { PowerGroupsWords } from "./powerGroupsWords";

export interface PowerPickerProps {
  choices: readonly PowerChoice[];
  /** Powers the group carries already: left out of the list to give. */
  carried: ReadonlySet<string>;
  chosen: ReadonlySet<string>;
  onToggle: (capability: string) => void;
  words: PowerGroupsWords;
}

export default function PowerPicker({ choices, carried, chosen, onToggle, words }: PowerPickerProps) {
  const [query, setQuery] = useState("");
  // On a phone each family starts folded, so the list is a row of titles; a search opens them all to show its finds.
  const phone = usePhoneWidth();
  const unfold = !phone || query.trim() !== "";
  const id = useId();
  const w = words.powers;
  const offered = useMemo(() => choices.filter((c) => !carried.has(c.capability)), [choices, carried]);
  const open = useMemo(() => groupedChoices(offered.filter((c) => c.state === "open"), query), [offered, query]);
  const closed = useMemo(() => offered.filter((c) => c.state !== "open" && matches(c, query)), [offered, query]);

  return (
    <div className="pg-picker" data-pg-picker="">
      <label htmlFor={id} className={LABEL}>{w.give}</label>
      <MicInput id={id} type="search" className={FIELD} value={query} placeholder={w.giveHint} onChange={(e) => setQuery(e.target.value)} />
      {open.length === 0 && closed.length === 0 ? <p className={HINT}>{w.noMatch}</p> : null}
      {open.map((g) => (
        <details key={`${g.family}:${unfold ? "open" : "shut"}`} className="pg-family" aria-label={g.title} open={unfold} data-pg-family={g.family}>
          <summary className="pg-family-summary">
            <h4 className="pg-family-title">{g.title}</h4>
            <ChevronDown className="pg-family-chevron size-4" aria-hidden="true" />
          </summary>
          <ul className="pg-list">
            {g.choices.map((c) => (
              <li key={c.capability}>
                <label className={`pg-choice ${QUIET}`} data-pg-choice={c.capability}>
                  <input type="checkbox" className={TICK} checked={chosen.has(c.capability)} onChange={() => onToggle(c.capability)} />
                  <span className="pg-choice-words">
                    <span className="pg-choice-name">{c.label}</span>
                    {saysMore(c) ? <span className={HINT}>{c.does}</span> : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {closed.length > 0 ? (
        <section className="pg-family" aria-label={w.cantGo} data-pg-closed="">
          <h4 className="pg-family-title">{w.cantGo}</h4>
          <ul className="pg-list">
            {closed.map((c) => (
              <li key={c.capability} className={`pg-choice pg-choice-closed ${QUIET}`} data-pg-closed-choice={c.capability} data-pg-why={c.state}>
                <span className="pg-choice-words">
                  <span className="pg-choice-name">{c.label}</span>
                  <span className={HINT}>{c.state === "seat-only" ? w.seatOnly : w.notYours}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
