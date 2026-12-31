/** What the desk's pieces share: the running of an act, and one person's controls. */
import type { ComponentProps, ReactNode } from "react";
import type { MessageDescriptor } from "@lingui/core";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { CORE_DAYS, DECISIONS, PROPOSALS, isCore, nextStep, type CampPerson, type CampVote, type DeskView } from "@shared/camp";
import { FIELD, HINT } from "@/components/journey/look";
import { confirmLeave, useSaveSurface } from "@/lib/unsavedChanges";
import { useLocaleRerender } from "@/lib/useLocaleRerender";
import { dayList, longDay, shortWeekday } from "../campDates";
import { Choice, Form, ROW, Tick } from "../parts";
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

/**
 * A desk form that tells the page's save bar (components/SaveBar.tsx) what it holds, so Save is in view from the first
 * change however long the form is, and asks before its words are thrown away.
 */
export function DeskForm({ changed, reset, what, ...p }: ComponentProps<typeof Form> & { changed: number; reset(): void; what: string }) {
  const save = async () => {
    if (p.off || !(await p.act(p.go, p.said))) return { ok: false as const };
    p.onDone();
    return { ok: true as const };
  };
  useSaveSurface({ count: changed, save, discard: reset, what });
  return <Form {...p} onCancel={p.onCancel ? () => { if (confirmLeave()) p.onCancel!(); } : undefined} />;
}

/** The ids of who marked or voted, as names. The reader is "you". */
export function useNames(view: DeskView): (ids: readonly string[]) => string {
  const { t } = useLingui();
  return (ids) => ids.map((id) => (id === view.me ? t({ message: "you", context: "camp desk, among the names of who voted" }) : view.names[id] || t({ message: "somebody", context: "camp desk, among the names of who voted" }))).join(", ");
}

/** Somebody who is not being invited this time, and is owed a kind reply. The core team hold their place whatever is marked. */
export const heldBack = (p: CampPerson): boolean => !isCore(p) && (p.decision === "no" || p.decision === "wait");

const TONE = { good: "text-open", warn: "text-destructive", "": "text-muted-foreground" };

export function NextLine({ p, view }: { p: CampPerson; view: DeskView }) {
  const { t } = useLingui();
  useLocaleRerender();
  const step = nextStep(p);
  let tone: keyof typeof TONE = "good";
  let words: ReactNode;
  if (step === "coming_days") {
    const from = view.coreFrom ? view.days.indexOf(view.coreFrom) : -1;
    const core = from < 0 ? [] : view.days.slice(from, from + CORE_DAYS);
    const n = core.filter((d) => p.days.includes(d)).length;
    const total = core.length;
    if (!total) words = p.days.length === view.days.length ? t({ message: "Can come any day", context: "camp desk" }) : t({ message: `Can come ${dayList(p.days)}`, context: "camp desk" });
    else words = n === total ? t({ message: "Can come for all the core days", context: "camp desk" }) : n ? t({ message: `Can come for ${n} of the ${total} core days`, context: "camp desk" }) : t({ message: "Coming, on other days than the core", context: "camp desk" });
  } else if (p.emailUnsure) {
    tone = "warn";
    words = t({ message: "An email was started and never confirmed. Ask them, then tick Email sent or send it again.", context: "camp desk" });
  } else {
    tone = NEXT_WORDS[step].tone;
    words = say(NEXT_WORDS[step].text);
  }
  return <p className={`mt-1 text-sm font-semibold ${TONE[tone]}`}>{words}</p>;
}

export function Votes({ p, desk, named = false }: { p: CampPerson; desk: Desk; named?: boolean }) {
  const { t } = useLingui();
  const { view } = desk;
  const names = useNames(view);
  if (isCore(p)) return <p className={`${HINT} flex min-h-11 items-center`}>{t({ message: "Core team, place held", context: "camp desk" })}</p>;
  const cast = view.votes[p.id] ?? {};
  const by = (v: CampVote) => Object.keys(cast).filter((id) => cast[id] === v);
  const [up, down, out] = [by("up"), by("down"), by("out")];
  const name = p.name;
  const button = (v: CampVote, n: number, label: string, body: ReactNode) => (
    <Choice aria-pressed={cast[view.me] === v} aria-label={label} onClick={() => void desk.vote(p, v)}>{body}<span className="tabular-nums">{n}</span></Choice>
  );
  return (
    <div>
      <div className={ROW} role="group" aria-label={t({ message: `Your vote on ${name}`, context: "camp desk" })}>
        {button("up", up.length, t({ message: `Thumbs up for ${name}, ${up.length} so far`, context: "camp desk" }), <ThumbsUp aria-hidden="true" className="size-5" />)}
        {button("down", down.length, t({ message: `Thumbs down for ${name}, ${down.length} so far`, context: "camp desk" }), <ThumbsDown aria-hidden="true" className="size-5" />)}
        {button("out", out.length, t({ message: `Sit out the vote on ${name}, ${out.length} so far`, context: "camp desk" }), t({ message: "Sit out", context: "camp desk, a vote" }))}
      </div>
      {named ? (
        <p className={`${HINT} mt-2 flex flex-wrap gap-x-3`}>
          {Object.keys(cast).length ? null : t({ message: "No votes yet.", context: "camp desk" })}
          {up.length ? <span>{t({ message: `Up: ${names(up)}.`, context: "camp desk, who voted" })}</span> : null}
          {down.length ? <span>{t({ message: `Down: ${names(down)}.`, context: "camp desk, who voted" })}</span> : null}
          {out.length ? <span>{t({ message: `Sitting out: ${names(out)}.`, context: "camp desk, who voted" })}</span> : null}
        </p>
      ) : null}
    </div>
  );
}

const Select = ({ label, value, options, onText, disabled }: { label: string; value: string; options: readonly (readonly [string, string])[]; onText(v: string): void; disabled?: boolean }) => (
  <select aria-label={label} className={FIELD} disabled={disabled} value={value} onChange={(e) => onText(e.target.value)}>{options.map(([v, words]) => <option key={v} value={v}>{words}</option>)}</select>
);

/** Where one person stands: the decision, or their role proposal. */
export function StatePick({ p, desk, what }: { p: CampPerson; desk: Desk; what: "decision" | "proposal" }) {
  const { t } = useLingui();
  const name = p.name;
  const words: Record<string, MessageDescriptor> = what === "decision" ? DECISION_WORDS : PROPOSAL_WORDS;
  return (
    <Select
      label={what === "decision" ? t({ message: `Decision for ${name}`, context: "camp desk" }) : t({ message: `Role proposal from ${name}`, context: "camp desk" })}
      disabled={what === "decision" && !desk.view.host}
      value={p[what]}
      options={(what === "decision" ? DECISIONS : PROPOSALS).map((d) => [d, say(words[d])])}
      onText={(v) => { const word = say(words[v]); void desk.change(p, { [what]: v }, t({ message: `${name}: ${word}.`, context: "camp desk, a change that was saved" })); }}
    />
  );
}

export function LeadPick({ p, desk }: { p: CampPerson; desk: Desk }) {
  const { t } = useLingui();
  const name = p.name;
  return (
    <Select
      label={t({ message: `Who reaches out to ${name}`, context: "camp desk" })}
      value={p.lead}
      options={[["", t({ message: "Not set", context: "camp desk, nobody reaches out yet" })], ...Array.from(new Set([...desk.view.desk.leads, p.lead])).filter(Boolean).map((l) => [l, l] as const)]}
      onText={(lead) => void desk.change(p, { lead }, lead ? t({ message: `${lead} reaches out to ${name}.`, context: "camp desk" }) : t({ message: `Nobody is set to reach out to ${name}.`, context: "camp desk" }))}
    />
  );
}

export function Mark({ p, desk, what }: { p: CampPerson; desk: Desk; what: "invited" | "emailed" | "kind" }) {
  const { t } = useLingui();
  const label = { invited: t({ message: "Personal invite sent", context: "camp desk" }), emailed: t({ message: "Email sent", context: "camp desk" }), kind: t({ message: "Kind reply sent", context: "camp desk" }) }[what];
  return <Tick checked={p[what]} aria-label={`${label}: ${p.name}`} onTick={(on) => void desk.change(p, { [what]: on }, `${p.name}: ${on ? label : t({ message: "unmarked", context: "camp desk, a tick was taken away" })}.`)}>{label}</Tick>;
}

export function DaysPick({ p, desk }: { p: CampPerson; desk: Desk }) {
  const { t } = useLingui();
  const all = desk.view.days;
  const name = p.name;
  const set = (days: string[], reply: CampPerson["reply"] = days.length ? "coming" : "") => void desk.change(p, { days, reply }, t({ message: `${name}: days saved.`, context: "camp desk" }));
  return (
    <div className={ROW} role="group" aria-label={t({ message: `Days ${name} can come`, context: "camp desk" })}>
      {all.map((d) => <Choice key={d} aria-pressed={p.days.includes(d)} aria-label={longDay(d)} onClick={() => set(all.filter((x) => (x === d ? !p.days.includes(x) : p.days.includes(x))))}>{shortWeekday(d)}</Choice>)}
      {p.days.length < all.length ? <Choice aria-pressed={false} onClick={() => set([...all])}>{t({ message: "All", context: "camp desk" })}</Choice> : null}
      <Choice aria-pressed={p.reply === "cant"} onClick={() => set([], p.reply === "cant" ? "" : "cant")}>{t({ message: "Can't come", context: "camp desk" })}</Choice>
    </div>
  );
}

/** One person's controls, each under its own name: what the list draws a step at a time, and the walk all together. */
export type Part = "vote" | "decision" | "proposal" | "lead" | "days";
export function usePart(desk: Desk, named: boolean): (p: CampPerson, part: Part) => { label: string; control: ReactNode } {
  const { t } = useLingui();
  return (p, part) =>
    ({
      vote: () => ({ label: t({ message: "Going to the camp?", context: "camp desk" }), control: <Votes p={p} desk={desk} named={named} /> }),
      decision: () => ({ label: t({ message: "Decision", context: "camp desk" }), control: <StatePick p={p} desk={desk} what="decision" /> }),
      proposal: () => ({ label: t({ message: "Role proposal", context: "camp desk" }), control: <StatePick p={p} desk={desk} what="proposal" /> }),
      lead: () => ({ label: t({ message: "Who reaches out", context: "camp desk" }), control: <LeadPick p={p} desk={desk} /> }),
      days: () => ({ label: t({ message: "Days they can come", context: "camp desk" }), control: <DaysPick p={p} desk={desk} /> }),
    })[part]();
}

/** Who a row is about: the name (drawn by the caller), how many come with it, the role, the note and what is next. */
export function About({ p, view, children }: { p: CampPerson; view: DeskView; children: ReactNode }) {
  const { t } = useLingui();
  return (
    <div className="min-w-0">
      {children}
      {p.seats > 1 ? <span className={HINT}> {t({ message: `(${p.seats} people)`, context: "camp desk, how many come with one name" })}</span> : null}
      <p className="text-foreground">{p.role || t({ message: "Role to confirm", context: "camp desk" })}</p>
      {p.note ? <p className={`${HINT} mt-1 whitespace-pre-line break-words`}>{p.note}</p> : null}
      <NextLine p={p} view={view} />
    </div>
  );
}
