/** The list: a row a person, in rounds, with the controls the chosen step needs. */
import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { isCore, type CampPerson, type DeskStep } from "@shared/camp";
import { CARD, H2, HINT, LABEL } from "@/components/journey/look";
import { DaysPick, DecisionPick, Labelled, LeadPick, Mark, NextLine, ProposalPick, Votes, type Desk } from "./deskParts";
import { GROUP_ORDER, GROUP_WORDS, say } from "./deskWords";

function Row({ p, step, desk, onOpen }: { p: CampPerson; step: DeskStep; desk: Desk; onOpen(): void }) {
  const { t } = useLingui();
  const aside = !isCore(p) && (p.decision === "no" || p.decision === "wait");
  const show = (s: DeskStep) => step === "all" || step === s;
  return (
    <li className="grid gap-4 border-t border-border py-4 first:border-t-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div className="min-w-0">
        <button type="button" className="min-h-11 break-words text-left font-display text-xl leading-snug text-foreground underline decoration-notice/50 underline-offset-4 hover:decoration-notice" onClick={onOpen}>{p.name}</button>
        {p.seats > 1 ? <span className={HINT}> <Trans context="camp desk, how many come with one name">({p.seats} people)</Trans></span> : null}
        <p className="text-foreground">{p.role || <Trans context="camp desk">Role to confirm</Trans>}</p>
        {p.note ? <p className={`${HINT} mt-1 whitespace-pre-line break-words`}>{p.note}</p> : null}
        <NextLine p={p} view={desk.view} />
      </div>
      <div className="grid content-start gap-3 sm:grid-cols-2">
        {step === "all" || step === "vote" || step === "decide" ? <Labelled label={t({ message: "Going to the camp?", context: "camp desk" })}><Votes p={p} desk={desk} named={step === "decide"} /></Labelled> : null}
        {!isCore(p) && (step === "all" || step === "decide" || step === "kind") ? <Labelled label={t({ message: "Decision", context: "camp desk" })}><DecisionPick p={p} desk={desk} /></Labelled> : null}
        {show("invite") || step === "decide" ? <Labelled label={t({ message: "Role proposal", context: "camp desk" })}><ProposalPick p={p} desk={desk} /></Labelled> : null}
        {!aside && show("invite") ? <Labelled label={t({ message: "Who reaches out", context: "camp desk" })}><LeadPick p={p} desk={desk} /></Labelled> : null}
        {!aside && show("invite") ? <div className="sm:col-span-2 sm:grid sm:grid-cols-2 sm:gap-3"><Mark p={p} desk={desk} what="invited" /><Mark p={p} desk={desk} what="emailed" /></div> : null}
        {!aside && show("reply") ? <div className="sm:col-span-2"><Labelled label={t({ message: "Days they can come", context: "camp desk" })}><DaysPick p={p} desk={desk} /></Labelled></div> : null}
        {aside && show("kind") ? <Mark p={p} desk={desk} what="kind" /> : null}
      </div>
    </li>
  );
}

export default function PeopleList({ people, step, desk, onOpen }: { people: readonly CampPerson[]; step: DeskStep; desk: Desk; onOpen(id: string): void }) {
  const { t } = useLingui();
  return (
    <div className="grid gap-6">
      {GROUP_ORDER.map((g) => {
        const mine = people.filter((p) => p.group === g);
        if (!mine.length) return null;
        const n = mine.reduce((a, p) => a + p.seats, 0);
        return (
          <section key={g} className={CARD} aria-labelledby={`camp-group-${g}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`camp-group-${g}`} className={H2}>{say(GROUP_WORDS[g].name)}</h2>
              <span className={LABEL}>{t({ message: plural(n, { one: "# person", other: "# people" }), context: "camp desk" })}</span>
            </div>
            <p className={HINT}>{say(GROUP_WORDS[g].note)}</p>
            <ul className="mt-3">{mine.map((p) => <Row key={p.id} p={p} step={step} desk={desk} onOpen={() => onOpen(p.id)} />)}</ul>
          </section>
        );
      })}
    </div>
  );
}
