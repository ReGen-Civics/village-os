/**
 * WHO A LETTER GOES TO, AS ONE LINE AND A CHOOSER (design/TOWER.md 2.4, stone 2; the lead's pick C, 7 Dec 2026). The
 * desk keeps one line, who it goes to now, with Change. Change opens the choices beside the desk on a wide screen and
 * as a sheet from the bottom on a phone: a search, then the kinds as short sections, gatherings newest first, and the
 * applicant choices with their roles and people in place. Under the line sits the door for one person, which is a
 * direct message written as yourself on Messages (Q2), never a village letter.
 *
 * A number beside a choice is the size of its group (audienceOptions.ts). A letter still reaches only those who said
 * yes to letters, and Check who it reaches counts them before anything is sent: choosing here saves nothing.
 *
 * PEOPLE WHO PROPOSED FOR A ROLE (the lead, 2 Dec 2026). The section is drawn only when the letters read sent the
 * applicant choices, which it does only for a person who holds the applicant desk as well as the village's letters
 * (server/routes/commsLetters.ts). Roles, people and stages are chosen in the same panel the Letters room draws
 * (comms/ApplicantAudience.tsx), in people's arrival order, and nothing in it ranks or suggests anybody. A letter to
 * applicants opened by somebody without the desk is shown as theirs to read, and Change is closed to them: the routes
 * refuse it too.
 */
import { forwardRef, lazy, Suspense, useEffect, useState } from "react";
import { BTN_PRIMARY, BTN_SECONDARY, EYEBROW, FIELD, H2, HINT, LABEL, LINK, TICK } from "@/components/journey/look";
import MicInput from "@/components/form/MicInput";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { LettersAnswer } from "@/components/admin/comms/lettersApi";
import type { ApplicantPicked } from "@shared/comms/letters";
import { applicantPickOf, type AudienceValue } from "./deskAudience";
import { audienceSections, audienceSummary, filterSections } from "./audienceOptions";
import type { TowerWords } from "./towerWords";

// Drawn only for a person who may write to applicants, so its code loads only for them.
const ApplicantAudience = lazy(() => import("@/components/admin/comms/ApplicantAudience"));

/** Wide enough for the chooser to stand beside the desk; narrower, it rises from the bottom. */
const BESIDE_QUERY = "(min-width: 768px)";

function useBeside(): boolean {
  const read = () => {
    try {
      return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(BESIDE_QUERY).matches;
    } catch {
      return false;
    }
  };
  const [beside, setBeside] = useState(read);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(BESIDE_QUERY);
    const on = () => setBeside(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return beside;
}

export interface AudienceChoiceProps {
  value: AudienceValue;
  onChange: (v: AudienceValue) => void;
  choices: LettersAnswer["choices"];
  words: TowerWords;
  /** The roles, people and stages chosen for an applicant audience. */
  picked: ApplicantPicked;
  onPicked: (next: ApplicantPicked) => void;
}

const AudienceChoice = forwardRef<HTMLButtonElement, AudienceChoiceProps>(function AudienceChoice({ value, onChange, choices, words, picked, onPicked }, ref) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const beside = useBeside();
  const pick = applicantPickOf(value);
  const applicants = choices.applicants ?? null;
  // A letter to applicants opened by a person the read sent no applicant choices: theirs to read, not to change.
  const locked = !!pick && !applicants;
  const summary = audienceSummary(value, choices, picked, words);
  const sections = filterSections(audienceSections(choices, words, { lockedApplicants: locked }), search);
  const close = () => {
    setOpen(false);
    setSearch("");
  };
  return (
    <div className="grid gap-1">
      <p id="tower-desk-audience-label" className={LABEL}>{words.who}</p>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted px-4 py-3" data-tower-audience-now="">
        <p className="min-w-0 break-words font-semibold text-foreground">{summary}</p>
        <button
          ref={ref}
          type="button"
          disabled={locked}
          onClick={() => setOpen(true)}
          className={BTN_SECONDARY}
          aria-label={words.whoChangeLabel(summary)}
          aria-describedby="tower-desk-audience-hint"
          data-tower-audience-change=""
        >
          {words.whoChange}
        </button>
      </div>
      {locked && <p className="text-sm text-foreground" data-tower-applicants-locked="">{words.applicantsLocked}</p>}
      <p id="tower-desk-audience-hint" className={HINT}>{words.whoHint}</p>
      <p className={HINT}><a href="/messages" className={LINK}>{words.onePerson}</a></p>
      <Sheet open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <SheetContent
          side={beside ? "right" : "bottom"}
          className={`sheet-night border-border bg-card text-card-foreground ${beside ? "w-full sm:max-w-md" : "h-[85vh] rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]"}`}
          data-tower-audience-chooser=""
        >
          <SheetHeader className="px-5 pt-6">
            <SheetTitle className={H2}>{words.who}</SheetTitle>
            <SheetDescription className={HINT}>{words.whoSizes}</SheetDescription>
          </SheetHeader>
          <div className="grid gap-1 px-5">
            <label htmlFor="tower-audience-search" className={LABEL}>{words.whoSearch}</label>
            <MicInput id="tower-audience-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} className={FIELD} autoComplete="off" />
          </div>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5">
            {sections.length === 0 && <p className={HINT} data-tower-audience-nomatch="">{words.whoNoMatch}</p>}
            {sections.map((s) => (
              <fieldset key={s.key} className="space-y-2" data-tower-audience-section={s.key}>
                <legend className={`${EYEBROW} mb-2`}>{s.title}</legend>
                {s.options.map((o) => (
                  <label key={o.value} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border bg-muted px-4 py-3 ${value === o.value ? "border-notice" : "border-border"}`}>
                    <input type="radio" name="tower-audience" value={o.value} checked={value === o.value} disabled={locked} onChange={() => onChange(o.value)} className={TICK} />
                    <span className="min-w-0 flex-1 break-words text-foreground">{o.label}</span>
                    {o.size && <span className={`${HINT} shrink-0`}>{o.size}</span>}
                  </label>
                ))}
                {s.key === "applicants" && applicants && pick && (
                  <Suspense fallback={null}>
                    <ApplicantAudience pick={pick} choices={applicants} value={picked} onChange={onPicked} />
                  </Suspense>
                )}
              </fieldset>
            ))}
          </div>
          <SheetFooter className="px-5">
            <button type="button" onClick={close} className={BTN_PRIMARY}>{words.whoDone}</button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
});

export default AudienceChoice;
