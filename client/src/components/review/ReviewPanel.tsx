/**
 * THE REVIEW PANEL on an application's page (role journey L5): the ordered
 * conversations, the viewer's own scorecard form, the scorecards the rule lets
 * them read, one-click recusal, and the two doors for a decider who is stuck
 * (the moon ended; nobody can adopt at the door).
 *
 * The rules are shared/applicationReview.ts and the doors are
 * server/routes/applicationReview.ts. A scorecard is named by the interviewing
 * ROLE, never the person. The applicant never reaches this panel: the door
 * answers 404 and the panel renders nothing.
 */
import { meetQuestion, useRenewalAsk, type RenewalAsked } from "@/lib/renewalWords";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import { GUT_ANSWERS, GUT_NOTE_MAX, SCORE_LEVELS, EVIDENCE_MAX, type Criterion, type GutAnswer, type ScoreLevel } from "@shared/applicationReview";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/journey/look";
import MicInput from "@/components/form/MicInput";
import { usePanelWords } from "./panelWords";
import { useScoreWords } from "./scoreWords";
import DidNotLoad from "@/components/openProposal/DidNotLoad";
import { useKept } from "@/components/form/useKept";
import { noteLetterAnswer } from "@/lib/letterAnswers";

interface Card {
  criteria: Criterion[];
  mayRead: boolean;
  mayScore: { interviewId: number; position: number; minutes: number } | null;
  interviews: Array<{
    position: number;
    roleName: string;
    minutes: number;
    final: boolean;
    state: string;
    entries: Array<{ criterionId: string; level: string; evidence: string }> | null;
    /** Read by the same rule as the entries. */
    gut?: { answer: GutAnswer; note: string } | null;
  }>;
}

// The page's own buttons: the scorecard's were a fixed dark teal, which at night all but vanished on the panel (23 Dec 2026).
const SECONDARY = BTN_SECONDARY;
const PRIMARY = BTN_PRIMARY;

async function call(path: string, method: "GET" | "POST", body?: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const res = await gameFetch(path, { method, cache: "no-store", ...(method === "POST" ? { body: JSON.stringify(body ?? {}) } : {}) });
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export interface ReviewPanelProps {
  applicationRef: string;
  /** Raised by the page each time it has read the application again: an invitation opens the first conversation, so this asks again too. */
  version?: number;
  /** The page reloads its own data after an act here. */
  onChanged?: () => void;
  /** The moon the proposal was for has ended and the viewer may adopt: offers the moon running now. */
  moonEnded?: boolean;
  mayAdopt?: boolean;
  /** Nobody can adopt at the door and the viewer is a member: offers the village's vote. */
  nobodyAtTheDoor?: boolean;
}

export default function ReviewPanel({ applicationRef, version, onChanged, moonEnded, mayAdopt, nobodyAtTheDoor }: ReviewPanelProps) {
  const { t } = useLingui();
  const PW = usePanelWords();
  const SW = useScoreWords();
  const [card, setCard] = useState<Card | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [broke, setBroke] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // Half filled in, a scorecard waits for this application alone, and is dropped once it is in (useKept).
  const [entries, setEntries] = useKept<Record<string, { level: ScoreLevel | ""; evidence: string }>>(`scorecard:${applicationRef}`, {});
  const [gut, setGut] = useKept<{ answer: GutAnswer | ""; note: string }>(`scorecard-gut:${applicationRef}`, { answer: "", note: "" });
  const [stepping, setStepping] = useState(false);
  const [reason, setReason] = useKept(`step-out:${applicationRef}`, "");

  const base = `/api/governance/applications/${encodeURIComponent(applicationRef)}`;

  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    const a = await call(`${base}/scorecards`, "GET");
    // Only the last question's answer counts, in whatever order they come back.
    if (mine !== asked.current) return;
    // Refused, this is not the reader's, and nothing is drawn. A read that broke is said, and keeps what is there: a scorecard may
    // be half written in it, and the server checks it again when it is sent.
    const refused = [401, 403, 404].includes(a.status);
    setBroke(!a.ok && !refused);
    if (a.ok) {
      setCard(a.data.scorecards as Card);
      setHidden(a.data.words ?? null);
    } else if (refused) setCard(null);
  }, [base]);

  useEffect(() => {
    void load();
  }, [load, version]);

  /** After an act here: a page that raises `version` reads everything again, this panel with it. */
  const again = async () => {
    if (version !== undefined && onChanged) return onChanged();
    await load();
    onChanged?.();
  };

  if (broke && !card) {
    return (
      <section id="scorecards" className="scroll-mt-24 rounded-xl border border-border bg-card p-5" data-review-panel="failed">
        <DidNotLoad onRetry={() => void load()} />
      </section>
    );
  }
  // No review (an older application), or the viewer is the applicant: nothing is shown, and nothing says why.
  if (!card || card.interviews.length === 0) {
    return moonEnded && mayAdopt ? <MoonDoor applicationRef={applicationRef} onChanged={onChanged} /> : null;
  }

  const submit = async () => {
    if (!card.mayScore) return;
    setBusy(true);
    setSaid(null);
    const body = {
      entries: card.criteria.map((c) => ({ criterionId: c.id, level: entries[c.id]?.level ?? "", evidence: entries[c.id]?.evidence ?? "" })),
      gut: { answer: gut.answer, note: gut.note },
    };
    const a = await call(`${base}/interviews/${card.mayScore.interviewId}/score`, "POST", body);
    setBusy(false);
    setSaid({ ok: a.ok, text: a.ok ? PW.submitted : String(a.data?.error ?? t({ message: "That did not save.", context: "review, application scorecard: the score did not save" })) });
    if (a.ok) {
      setEntries({});
      setGut({ answer: "", note: "" });
      await again();
    }
  };

  const stepOut = async () => {
    setBusy(true);
    const a = await call(`${base}/recuse`, "POST", { reason: reason || undefined });
    setBusy(false);
    setStepping(false);
    if (a.ok) setReason("");
    setSaid({ ok: a.ok, text: a.ok ? String(a.data?.message ?? "") : String(a.data?.error ?? t({ message: "That did not save.", context: "review, application scorecard: stepping out did not save" })) });
    await again();
  };

  const [first, ...others] = card.interviews.map((iv) => iv.roleName);
  const then = others.map((role) => t({ message: `then ${role}`, context: "review panel: one more conversation in the order, after the first, inside a sentence" })).join(", ");
  const talksWith = then
    ? t({ message: `They talk with ${first} first, ${then}.`, context: "review panel: the order of the conversations, said to the people who hold them" })
    : t({ message: `They talk with ${first}.`, context: "review panel: the one conversation, said to the people who hold it" });

  const criterionText = (id: string) => card.criteria.find((c) => c.id === id)?.text ?? id;

  return (
    <section id="scorecards" aria-labelledby="rv-heading" className="scroll-mt-24 rounded-xl border border-border bg-card p-5" data-review-panel="">
      <h2 id="rv-heading" className="text-lg font-bold text-foreground">
        {PW.heading}
      </h2>
      <p className="mt-1 text-sm text-foreground">{PW.intro}</p>
      {broke && <div className="mt-3"><DidNotLoad onRetry={() => void load()} old /></div>}
      {/* The order, said to whoever reads this: the sentence served with the card is the applicant's own ("you book each conversation"). */}
      <p className="mt-1 text-sm text-foreground" data-talk-order="">{talksWith}</p>

      <ol className="mt-4 space-y-3">
        {card.interviews.map((iv) => (
          <li key={iv.position} className="rounded-lg border border-border p-3" data-interview-state={iv.state}>
            <p className="font-semibold text-foreground">
              {iv.position}. {iv.roleName} <span className="font-normal text-muted-foreground">· {PW.minutes(iv.minutes)}</span>
              {iv.final && <span className="ml-2 rounded bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">{PW.final}</span>}
            </p>
            <p className="text-sm text-muted-foreground">{iv.state === "open" ? SW.state.open : iv.state === "scored" ? SW.state.scored : iv.state === "skipped" ? SW.state.skipped : SW.state.waiting}</p>
            {iv.entries && (
              <dl className="mt-2 space-y-1">
                {iv.entries.map((e) => (
                  <div key={e.criterionId}>
                    <dt className="text-sm font-semibold text-foreground">{criterionText(e.criterionId)}</dt>
                    <dd className="text-foreground">
                      <span className="font-semibold">{SW.level[e.level as ScoreLevel] ?? e.level}</span>
                      {": "}
                      {e.evidence}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {iv.gut && (
              <p className="mt-2 text-foreground" data-gut-check="">
                <span className="text-sm font-semibold">{SW.gutRead}</span>
                {": "}
                <span className="font-semibold">{SW.gut[iv.gut.answer] ?? iv.gut.answer}</span>
                {iv.gut.note ? `. ${iv.gut.note}` : ""}
              </p>
            )}
          </li>
        ))}
      </ol>
      {!card.mayRead && hidden && <p className="mt-3 text-sm text-muted-foreground">{hidden}</p>}

      {card.mayScore && (
        <form
          className="mt-5 space-y-4"
          aria-label={PW.submit}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <p className="font-semibold text-foreground">{PW.yourTurn(card.mayScore.minutes)}</p>
          {card.criteria.map((c) => (
            <fieldset key={c.id} className="space-y-2">
              <legend className="font-medium text-foreground">{c.text}</legend>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`${PW.levelLabel}: ${c.text}`}>
                {SCORE_LEVELS.map((l) => (
                  <label key={l} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm">
                    <input
                      type="radio"
                      name={`lv-${c.id}`}
                      value={l}
                      checked={entries[c.id]?.level === l}
                      onChange={() => setEntries((m) => ({ ...m, [c.id]: { level: l, evidence: m[c.id]?.evidence ?? "" } }))}
                    />
                    {SW.level[l]}
                  </label>
                ))}
              </div>
              <label className="block text-sm text-foreground">
                {PW.evidenceLabel}
                <MicInput
                  type="text"
                  maxLength={EVIDENCE_MAX}
                  className="mt-1 block min-h-[44px] w-full rounded-lg border border-border px-3"
                  value={entries[c.id]?.evidence ?? ""}
                  onChange={(e) => setEntries((m) => ({ ...m, [c.id]: { level: m[c.id]?.level ?? "", evidence: e.target.value } }))}
                />
              </label>
            </fieldset>
          ))}
          <fieldset className="space-y-2" data-gut-form="">
            <legend className="font-medium text-foreground">{PW.gutLabel}</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={PW.gutLabel}>
              {GUT_ANSWERS.map((g) => (
                <label key={g} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm">
                  <input type="radio" name="gut" required value={g} checked={gut.answer === g} onChange={() => setGut((v) => ({ ...v, answer: g }))} />
                  {SW.gut[g]}
                </label>
              ))}
            </div>
            <label className="block text-sm text-foreground">
              {PW.gutNoteLabel}
              <MicInput
                type="text"
                maxLength={GUT_NOTE_MAX}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-border px-3"
                value={gut.note}
                onChange={(e) => setGut((v) => ({ ...v, note: e.target.value }))}
              />
            </label>
          </fieldset>
          <button type="submit" disabled={busy || !gut.answer} className={PRIMARY}>
            {PW.submit}
          </button>
        </form>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {!stepping ? (
          <button type="button" className={SECONDARY} onClick={() => setStepping(true)}>
            {PW.recuse}
          </button>
        ) : (
          <div role="group" aria-label={PW.recuse} className="w-full rounded-lg border border-border p-3">
            <p className="text-foreground">{PW.recuseAsk}</p>
            <label className="mt-2 block text-sm text-foreground">
              {PW.reasonLabel}
              <MicInput type="text" maxLength={300} className="mt-1 block min-h-[44px] w-full rounded-lg border border-border px-3" value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy} className={PRIMARY} onClick={() => void stepOut()}>
                {PW.recuseYes}
              </button>
              <button type="button" className={SECONDARY} onClick={() => setStepping(false)}>
                {PW.recuseNo}
              </button>
            </div>
          </div>
        )}
        {moonEnded && mayAdopt && <MoonDoor applicationRef={applicationRef} onChanged={onChanged} />}
        {nobodyAtTheDoor && <VillageDoor applicationRef={applicationRef} onChanged={onChanged} />}
      </div>
      {said && (
        <p role={said.ok ? "status" : "alert"} className={`mt-3 text-sm font-medium ${said.ok ? "text-open" : "text-destructive"}`}>
          {said.text}
        </p>
      )}
    </section>
  );
}

/** Before somebody who holds the role now is accepted for it again (shared/renewalPay.ts): on this page, and at its other door below. */
export function RenewalQuestion({ asked }: { asked: RenewalAsked }) {
  return (
    <div ref={meetQuestion} tabIndex={-1} role="group" aria-labelledby="op-renewal" className="mt-4 rounded-xl border-2 border-notice/60 bg-card p-4 focus:outline-none" data-renewal-ask="">
      <p id="op-renewal" className="text-foreground">{asked.text}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={PRIMARY} onClick={() => asked.answer(false)} data-renewal-wait="">{asked.wait}</button>
        <button type="button" className={SECONDARY} onClick={() => asked.answer(true)} data-renewal-anyway="">{asked.anyway}</button>
      </div>
    </div>
  );
}

function MoonDoor({ applicationRef, onChanged }: { applicationRef: string; onChanged?: () => void }) {
  const PW = usePanelWords();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const renewal = useRenewalAsk();
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        className={SECONDARY}
        onClick={async () => {
          setBusy(true);
          const url = `/api/governance/open-proposals/${encodeURIComponent(applicationRef)}/adopt`;
          let a = await call(url, "POST", { forCurrentMoon: true });
          // Somebody who holds the role now: the server asks first (shared/renewalPay.ts).
          if (!a.ok && a.data?.renewal) {
            if (!(await renewal.ask(a.data.renewal))) return setBusy(false);
            a = await call(url, "POST", { forCurrentMoon: true, confirmRenewal: true });
          }
          // What really became of the letter, for the Gate's Next act (QA P4-3).
          if (a.ok) noteLetterAnswer(applicationRef, a.data);
          setBusy(false);
          setText(String(a.data?.message ?? a.data?.error ?? ""));
          if (a.ok) onChanged?.();
        }}
      >
        {PW.adoptThisMoon}
      </button>
      {renewal.asked && <RenewalQuestion asked={renewal.asked} />}
      {text && <p className="mt-2 text-sm text-foreground">{text}</p>}
    </div>
  );
}

function VillageDoor({ applicationRef, onChanged }: { applicationRef: string; onChanged?: () => void }) {
  const PW = usePanelWords();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);
  return (
    <div>
      <p className="mb-2 text-sm text-foreground">{PW.toTheVillageLine}</p>
      <button
        type="button"
        disabled={busy}
        className={SECONDARY}
        onClick={async () => {
          setBusy(true);
          const a = await call(`/api/governance/open-proposals/${encodeURIComponent(applicationRef)}/to-the-village`, "POST");
          setBusy(false);
          setText(a.ok ? String(a.data?.next ?? "") : String(a.data?.message ?? a.data?.error ?? ""));
          if (a.ok) onChanged?.();
        }}
      >
        {PW.toTheVillage}
      </button>
      {text && <p className="mt-2 text-sm text-foreground">{text}</p>}
    </div>
  );
}
