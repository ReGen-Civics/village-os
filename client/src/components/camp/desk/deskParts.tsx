/** What the desk's pieces share: the running of an act, and one person's controls. */
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { DECISIONS, PROPOSALS, daysOf, isCore, nextStep, type CampDecision, type CampPerson, type CampProposal, type CampVote, type DeskView } from "@shared/camp";
import { FIELD, HINT, LABEL, TICK } from "@/components/journey/look";
import { useLocaleRerender } from "@/lib/useLocaleRerender";
import { dayList, longDay, shortWeekday } from "../campDates";
import { CHOICE } from "../parts";
import { DECISION_WORDS, NEXT_WORDS, PROPOSAL_WORDS, say } from "./deskWords";

export type Patch = Partial<Pick<CampPerson, "name" | "greet" | "role" | "note" | "group" | "seats" | "decision" | "proposal" | "lead" | "invited" | "emailed" | "kind" | "reply" | "days" | "invitedDays">> & { email?: string };

export interface Desk {
  view: DeskView;
  /** Change one person. Drawn at once, put back if the village refuses, with Undo on what was said. */
  change(p: CampPerson, patch: Patch, said?: string): Promise<boolean>;
  vote(p: CampPerson, v: CampVote): Promise<void>;
  /** Anything else the desk does: run it, say it, read the desk again. */
  act(run: () => Promise<unknown>, said?: string): Promise<boolean>;
}

export function NextLine({ p, view }: { p: CampPerson; view: DeskView }) {
  useLocaleRerender();
  const step = nextStep(p);
  if (step === "coming_days") {
    const core = view.coreFrom ? view.days.filter((d, i) => i >= view.days.indexOf(view.coreFrom!) && i < view.days.indexOf(view.coreFrom!) + 3) : [];
    const n = core.filter((d) => p.days.includes(d)).length;
    const total = core.length;
    return (
      <p className="mt-1 text-sm font-semibold text-open">
        {total ? (
          n === total ? <Trans context="camp desk">Can come for all the core days</Trans> : n ? <Trans context="camp desk">Can come for {n} of the {total} core days</Trans> : <Trans context="camp desk">Coming, on other days than the core</Trans>
        ) : p.days.length === view.days.length ? (
          <Trans context="camp desk">Can come any day</Trans>
        ) : (
          <Trans context="camp desk">Can come {dayList(p.days)}</Trans>
        )}
      </p>
    );
  }
  const w = NEXT_WORDS[step];
  if (p.emailUnsure) return <p className="mt-1 text-sm font-semibold text-destructive"><Trans context="camp desk">An email was started and never confirmed. Ask them, then tick Email sent or send it again.</Trans></p>;
  return <p className={`mt-1 text-sm font-semibold ${w.tone === "warn" ? "text-destructive" : w.tone === "good" ? "text-open" : "text-muted-foreground"}`}>{say(w.text)}</p>;
}

const tally = (view: DeskView, id: string) => {
  const out: Record<CampVote, string[]> = { up: [], down: [], out: [] };
  for (const [who, v] of Object.entries(view.votes[id] ?? {})) out[v].push(who);
  return out;
};

export function Votes({ p, desk, named = false }: { p: CampPerson; desk: Desk; named?: boolean }) {
  const { t } = useLingui();
  const { view } = desk;
  if (isCore(p)) return <p className={`${HINT} flex min-h-11 items-center`}><Trans context="camp desk">Core team, place held</Trans></p>;
  const all = tally(view, p.id);
  const mine = view.votes[p.id]?.[view.me];
  const name = p.name;
  const who = (ids: string[]) => ids.map((id) => (id === view.me ? t({ message: "you", context: "camp desk, among the names of who voted" }) : view.names[id] || t({ message: "somebody", context: "camp desk, among the names of who voted" }))).join(", ");
  const button = (v: CampVote, label: string, body: React.ReactNode) => (
    <button type="button" className={CHOICE} aria-pressed={mine === v} aria-label={label} onClick={() => void desk.vote(p, v)}>{body}</button>
  );
  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t({ message: `Your vote on ${name}`, context: "camp desk" })}>
        {button("up", t({ message: `Thumbs up for ${name}, ${all.up.length} so far`, context: "camp desk" }), <><ThumbsUp aria-hidden="true" className="size-5" /><span className="tabular-nums">{all.up.length}</span></>)}
        {button("down", t({ message: `Thumbs down for ${name}, ${all.down.length} so far`, context: "camp desk" }), <><ThumbsDown aria-hidden="true" className="size-5" /><span className="tabular-nums">{all.down.length}</span></>)}
        {button("out", t({ message: `Sit out the vote on ${name}, ${all.out.length} so far`, context: "camp desk" }), <><Trans context="camp desk, a vote">Sit out</Trans>{all.out.length ? <span className="tabular-nums">{all.out.length}</span> : null}</>)}
      </div>
      {named ? (
        <p className={`${HINT} mt-2`}>
          {all.up.length + all.down.length + all.out.length === 0 ? <Trans context="camp desk">No votes yet.</Trans> : null}
          {all.up.length ? <span className="mr-3"><Trans context="camp desk, who voted">Up: {who(all.up)}.</Trans></span> : null}
          {all.down.length ? <span className="mr-3"><Trans context="camp desk, who voted">Down: {who(all.down)}.</Trans></span> : null}
          {all.out.length ? <span><Trans context="camp desk, who voted">Sitting out: {who(all.out)}.</Trans></span> : null}
        </p>
      ) : null}
    </div>
  );
}

export function DecisionPick({ p, desk }: { p: CampPerson; desk: Desk }) {
  const { t } = useLingui();
  const name = p.name;
  return (
    <select aria-label={t({ message: `Decision for ${name}`, context: "camp desk" })} className={FIELD} disabled={!desk.view.host} value={p.decision} onChange={(e) => { const decision = e.target.value as CampDecision; const word = say(DECISION_WORDS[decision]); void desk.change(p, { decision }, t({ message: `${name}: ${word}.`, context: "camp desk, a change that was saved" })); }}>
      {DECISIONS.map((d) => <option key={d} value={d}>{say(DECISION_WORDS[d])}</option>)}
    </select>
  );
}

export function ProposalPick({ p, desk }: { p: CampPerson; desk: Desk }) {
  const { t } = useLingui();
  const name = p.name;
  return (
    <select aria-label={t({ message: `Role proposal from ${name}`, context: "camp desk" })} className={FIELD} value={p.proposal} onChange={(e) => { const proposal = e.target.value as CampProposal; const word = say(PROPOSAL_WORDS[proposal]); void desk.change(p, { proposal }, t({ message: `${name}: ${word}.`, context: "camp desk, a change that was saved" })); }}>
      {PROPOSALS.map((d) => <option key={d} value={d}>{say(PROPOSAL_WORDS[d])}</option>)}
    </select>
  );
}

export function LeadPick({ p, desk }: { p: CampPerson; desk: Desk }) {
  const { t } = useLingui();
  const name = p.name;
  const leads = Array.from(new Set([...desk.view.desk.leads, p.lead].filter(Boolean)));
  return (
    <select aria-label={t({ message: `Who reaches out to ${name}`, context: "camp desk" })} className={FIELD} value={p.lead} onChange={(e) => { const lead = e.target.value; void desk.change(p, { lead }, lead ? t({ message: `${lead} reaches out to ${name}.`, context: "camp desk" }) : t({ message: `Nobody is set to reach out to ${name}.`, context: "camp desk" })); }}>
      <option value="">{t({ message: "Not set", context: "camp desk, nobody reaches out yet" })}</option>
      {leads.map((l) => <option key={l} value={l}>{l}</option>)}
    </select>
  );
}

export function Mark({ p, desk, what }: { p: CampPerson; desk: Desk; what: "invited" | "emailed" | "kind" }) {
  const { t } = useLingui();
  const name = p.name;
  const label = { invited: t({ message: "Personal invite sent", context: "camp desk" }), emailed: t({ message: "Email sent", context: "camp desk" }), kind: t({ message: "Kind reply sent", context: "camp desk" }) }[what];
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-foreground">
      <input type="checkbox" className={TICK} checked={p[what]} aria-label={`${label}: ${name}`} onChange={(e) => void desk.change(p, { [what]: e.target.checked }, `${name}: ${e.target.checked ? label : t({ message: "unmarked", context: "camp desk, a tick was taken away" })}.`)} />
      {label}
    </label>
  );
}

export function DaysPick({ p, desk }: { p: CampPerson; desk: Desk }) {
  const { t } = useLingui();
  const { view } = desk;
  const all = daysOf(view.startsOn, view.endsOn);
  const name = p.name;
  const said = t({ message: `${name}: days saved.`, context: "camp desk" });
  const set = (days: string[]) => void desk.change(p, { days, reply: days.length ? "coming" : "" }, said);
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t({ message: `Days ${name} can come`, context: "camp desk" })}>
      {all.map((d) => <button key={d} type="button" className={CHOICE} aria-pressed={p.days.includes(d)} aria-label={longDay(d)} onClick={() => set(all.filter((x) => (x === d ? !p.days.includes(x) : p.days.includes(x))))}>{shortWeekday(d)}</button>)}
      {p.days.length < all.length ? <button type="button" className={CHOICE} aria-pressed={false} onClick={() => set(all)}><Trans context="camp desk">All</Trans></button> : null}
      <button type="button" className={CHOICE} aria-pressed={p.reply === "cant"} onClick={() => void desk.change(p, p.reply === "cant" ? { reply: "", days: [] } : { reply: "cant", days: [] }, said)}><Trans context="camp desk">Can't come</Trans></button>
    </div>
  );
}

export function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><p className={`${LABEL} mb-1`}>{label}</p>{children}</div>;
}
