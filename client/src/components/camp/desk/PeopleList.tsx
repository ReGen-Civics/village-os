/** The list: a row a person, in rounds, with the controls the chosen step needs. */
import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { isCore, owedKindly, type CampPerson, type DeskStep } from "@shared/camp";
import { CARD, H2, HINT, LABEL } from "@/components/journey/look";
import { About, Mark, heldBack, usePart, type Desk, type Part } from "./deskParts";
import { GROUP_ORDER, GROUP_WORDS, say } from "./deskWords";

/** What each step needs beside a name. `aside` is somebody who is not being invited this time. */
function partsOf(step: DeskStep, core: boolean, aside: boolean): Part[] {
  const at = (...s: DeskStep[]) => step === "all" || s.includes(step);
  const list: [Part, boolean][] = [["vote", at("vote", "decide")], ["decision", !core && at("decide", "kind")], ["proposal", at("invite", "decide")], ["lead", !aside && at("invite")], ["days", !aside && at("reply")]];
  return list.filter(([, on]) => on).map(([p]) => p);
}

function Row({ p, step, desk, onOpen }: { p: CampPerson; step: DeskStep; desk: Desk; onOpen(): void }) {
  const part = usePart(desk, step === "decide");
  const aside = heldBack(p);
  const at = (s: DeskStep) => step === "all" || step === s;
  return (
    <li className="grid gap-4 border-t border-border py-4 first:border-t-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <About p={p} view={desk.view}>
        <button type="button" className="min-h-11 break-words text-left font-display text-xl leading-snug text-foreground underline decoration-border underline-offset-4 hover:text-notice" onClick={onOpen}>{p.name}</button>
      </About>
      <div className="grid content-start gap-3 sm:grid-cols-2">
        {partsOf(step, isCore(p), aside).map((k) => {
          const { label, control } = part(p, k);
          return <div key={k} className={k === "days" ? "sm:col-span-2" : ""}><p className={`${LABEL} mb-1`}>{label}</p>{control}</div>;
        })}
        {!aside && at("invite") ? <><Mark p={p} desk={desk} what="invited" /><Mark p={p} desk={desk} what="emailed" /></> : null}
        {owedKindly(p) && at("kind") ? <Mark p={p} desk={desk} what="kind" /> : null}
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
          <section key={g} className={CARD} aria-labelledby={`round-${g}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`round-${g}`} className={H2}>{say(GROUP_WORDS[g].name)}</h2>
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
