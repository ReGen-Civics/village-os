/**
 * "YOUR REPORTS" AND A REPORT'S CARD (the fix desk, spec 2.3; Rye, 4 Dec 2026: "can give an update in their
 * notifications that connects to the page").
 *
 * A signed-in person reads only their own reports (`GET /api/feedback/mine`): what each is called, where it stands,
 * and the sentences between them and the team. On a card:
 *   - a question from the team gets a box with voice to answer in (`POST /api/feedback/:id/notes`);
 *   - a report that is live asks "Is it fixed?", Yes or Not yet, with an optional box (`POST /api/feedback/:id/verdict`).
 *     Not yet sends it back to the team.
 * When others reported the same thing the card says how many, and never anyone's words or name.
 *
 * A report that is not this person's (the list does not hold it, or a route answers 404) gets a calm line, never an
 * error. A visitor is asked to sign in.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { ArrowLeft } from "lucide-react";
import { Link } from "wouter";
import VoiceArea from "@/components/voice/VoiceArea";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { gameFetch } from "@/lib/gameApi";
import { failureWords } from "@/lib/failureWords";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, EYEBROW, FIELD, HINT, LABEL, LINK, NOTE, TICK, TILE } from "@/components/journey/look";
import { FEEDBACK_DETAIL_MAX, isFeedbackKind, type FeedbackKind } from "@shared/feedbackItems";
import { SHOW_NAME_CHANGED } from "@shared/fixDeskChanges";
import { WORK_STATES, isFeedbackStatus, type FeedbackStatus, type MyReportItem, type MyReportNote, type WorkState } from "@shared/fixDesk";

/** One report as `GET /api/feedback/mine` sends it (shared/fixDesk.ts). */
export type MyReport = MyReportItem;
type ReportStatus = FeedbackStatus;

/**
 * `showName`: the person's one choice, "Show my name beside fixes I reported" (spec 7d), as the server holds it.
 * `nameCanShow`: whether the page of fixes may show their name yet (only an admitted member's can). A server that does
 * not say reads as yes, which is what the ordinary line under the switch already promised.
 */
export type MineState = { state: "loading" } | { state: "ok"; items: MyReport[]; showName: boolean; nameCanShow: boolean } | { state: "out" } | { state: "failed" };

/** The list as the route sends it, every row checked against the server's own shape; a row of the wrong shape is left out. Pure. */
export function readMine(d: unknown): MyReport[] | null {
  const items = (d as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return null;
  return items.flatMap((r): MyReport[] => {
    if (!r || typeof r !== "object") return [];
    const o = r as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.title !== "string" || !isFeedbackStatus(o.status)) return [];
    const notes = Array.isArray(o.notes)
      ? o.notes.flatMap((n): MyReportNote[] => {
          const x = n as Record<string, unknown> | null;
          if (!x || typeof x.body !== "string") return [];
          return [{ id: String(x.id ?? ""), authorKind: x.authorKind === "reporter" ? "reporter" : "desk", body: x.body, createdAt: String(x.createdAt ?? "") }];
        })
      : [];
    return [
      {
        id: o.id,
        kind: typeof o.kind === "string" ? o.kind : "bug",
        title: o.title,
        words: typeof o.words === "string" ? o.words : "",
        understood: typeof o.understood === "string" && o.understood.trim() ? o.understood : null,
        status: o.status,
        workState: (WORK_STATES as readonly unknown[]).includes(o.workState) ? (o.workState as WorkState) : null,
        pagePath: typeof o.pagePath === "string" ? o.pagePath : null,
        createdAt: String(o.createdAt ?? ""),
        verdict: o.verdict === "fixed" || o.verdict === "not_fixed" ? o.verdict : null,
        others: typeof o.others === "number" && o.others > 0 ? Math.floor(o.others) : 0,
        notes,
        thanked: readThanked(o.thanked),
      },
    ];
  });
}

/** What they were thanked on this report (thanks for fixes): an amount and a token's name, or nothing. */
function readThanked(v: unknown): MyReport["thanked"] {
  const x = v as { amount?: unknown; tokenName?: unknown } | null;
  return x && typeof x.amount === "number" && x.amount > 0 && typeof x.tokenName === "string" ? { amount: x.amount, tokenName: x.tokenName } : null;
}

/** The kind as the form knows it; a kind this client does not know reads as a fault. */
const kindOf = (k: string): FeedbackKind => (isFeedbackKind(k) ? k : "bug");

/** Read this person's reports. A visitor (401) is "out"; any other failure is "failed". */
export function useMine(): { mine: MineState; reload: () => void } {
  const [mine, setMine] = useState<MineState>({ state: "loading" });
  const reload = useCallback(() => {
    gameFetch("/api/feedback/mine")
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) return setMine({ state: "out" });
        const d = r.ok ? await r.json().catch(() => null) : null;
        const items = readMine(d);
        const said = d as { showName?: unknown; nameCanShow?: unknown };
        setMine(items ? { state: "ok", items, showName: said.showName === true, nameCanShow: said.nameCanShow !== false } : { state: "failed" });
      })
      .catch(() => setMine({ state: "failed" }));
  }, []);
  useEffect(reload, [reload]);
  return { mine, reload };
}

/** Whether the team is waiting on an answer from the reporter: its latest sentence is a question still open. Pure. */
export function questionOpen(r: MyReport): boolean {
  if (r.status === "done" || r.status === "declined") return false;
  const last = r.notes[r.notes.length - 1];
  return !!last && last.authorKind === "desk";
}

/**
 * The words for where a report stands and what kind it is. A hook, so every `t` below is the macro's own and each
 * sentence reaches the catalog: a `t` handed in as an argument is invisible to extraction.
 */
function useReportWords(): { statusWords: (r: MyReport) => string; kindWords: (k: FeedbackKind) => string } {
  const { t } = useLingui();
  const statusWords = (r: MyReport): string => {
  const words: Record<ReportStatus, string> = {
    new: t({ message: "Waiting for the team to read it", context: "fix desk, your reports: where a report stands" }),
    seen: t({ message: "The team has read it", context: "fix desk, your reports: where a report stands" }),
    planned:
      r.workState === "reopened"
        ? t({ message: "Open again, after you said it is not fixed yet", context: "fix desk, your reports: where a report stands" })
        : r.workState === "in_review"
          ? t({ message: "Accepted, and a fix is being checked", context: "fix desk, your reports: where a report stands" })
          : t({ message: "Accepted, and planned", context: "fix desk, your reports: where a report stands" }),
    done: t({ message: "Live on this village", context: "fix desk, your reports: where a report stands" }),
    declined: t({ message: "Declined", context: "fix desk, your reports: where a report stands" }),
  };
  return words[r.status];
  };
  const kindWords = (k: FeedbackKind): string => {
    const words: Record<FeedbackKind, string> = {
      bug: t({ message: "Something broke", context: "feedback page: the kind" }),
      idea: t({ message: "An idea", context: "feedback page: the kind" }),
      feedback: t({ message: "How it felt", context: "guide feedback: the kind, how something felt" }),
    };
    return words[k];
  };
  return { statusWords, kindWords };
}

const day = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString();
};

function SignInLine() {
  const { t } = useLingui();
  return (
    <div className={TILE} data-reports-out="">
      <p className={NOTE}>{t({ message: "Sign in to see the reports you sent.", context: "fix desk, your reports: for a visitor" })}</p>
      <Link href="/login" className={`${BTN_PRIMARY} mt-3`}>
        {t({ message: "Sign in", context: "fix desk, your reports: the sign-in button" })}
      </Link>
    </div>
  );
}

function FailedLine({ onRetry }: { onRetry: () => void }) {
  const { t } = useLingui();
  return (
    <div className={TILE}>
      <p className={NOTE}>{t({ message: "Your reports could not be read just now.", context: "fix desk, your reports: when the list does not load" })}</p>
      <button type="button" onClick={onRetry} className={`${BTN_SECONDARY} mt-3`}>
        {t({ message: "Try again", context: "fix desk, your reports: reload the list" })}
      </button>
    </div>
  );
}

/**
 * "SHOW MY NAME BESIDE FIXES I REPORTED" (spec 7d): one switch, off unless the person turns it on. It sets the choice on
 * every report they sent (`POST /api/feedback/mine/show-name`), and a report they send later takes it from the server.
 * The box shows what the server holds; a press that fails puts it back and says so. For a person not yet admitted the line
 * under it says their name shows once they are a member (the live test of 1.4.48: it stayed on and showed nothing).
 */
function ShowMyName({ initial, canShow }: { initial: boolean; canShow: boolean }) {
  const { t } = useLingui();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setOn(initial), [initial]);
  const press = async (next: boolean) => {
    setBusy(true);
    setError("");
    setOn(next);
    try {
      const r = await gameFetch("/api/feedback/mine/show-name", { method: "POST", body: JSON.stringify({ on: next }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message ?? d.error ?? t({ message: "That did not save. Try again.", context: "fix desk, your reports: the name switch did not save" }));
      // An open /fixes under the panel reads its list again, so the name appears or goes at once.
      window.dispatchEvent(new Event(SHOW_NAME_CHANGED));
    } catch (e) {
      setOn(!next);
      setError(failureWords(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`${TILE} space-y-1`} data-show-my-name="">
      <label className="flex items-start gap-3">
        <input type="checkbox" role="switch" checked={on} disabled={busy} onChange={(e) => void press(e.target.checked)} className={`${TICK} mt-0.5`} aria-describedby="fix-desk-show-name-hint" />
        <span className={LABEL}>{t({ message: "Show my name beside fixes I reported", context: "fix desk, your reports: the switch that shows the reporter's first name on the page of fixes" })}</span>
      </label>
      <p id="fix-desk-show-name-hint" className={`${HINT} pl-9`}>
        {canShow
          ? t({ message: "Off unless you turn it on. Only your first name shows, and only to people signed in to the village.", context: "fix desk, your reports: under the name switch" })
          : t({ message: "Your first name will show on the page of fixes once you are a member of the village. Until then, your choice is kept for later.", context: "fix desk, your reports: under the name switch, for a signed-in person not yet admitted as a member, whose name cannot show yet" })}
      </p>
      {error ? (
        <p role="alert" className="pl-9 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The door to the page of fixes, from Your reports. `onLeave` closes the panel the list is in. */
function ChangesDoor({ onLeave }: { onLeave?: () => void }) {
  const { t } = useLingui();
  return (
    <p className={HINT}>
      <Link href="/fixes" onClick={onLeave} className={LINK} data-changes-door="">
        {t({ message: "See what people's reports changed", context: "fix desk, your reports: the link to the page of every fix that went live" })}
      </Link>
    </p>
  );
}

/**
 * The list of this person's reports. `onBack`, when given, draws "Back to the form" first, and it takes focus when the
 * list opens from inside the panel (the live test of 1.4.47: the list had no way back).
 */
export function YourReportsList({ mine, reload, onOpen, onLeave, onBack }: { mine: MineState; reload: () => void; onOpen: (id: string) => void; onLeave?: () => void; onBack?: () => void }) {
  const { t } = useLingui();
  const { statusWords } = useReportWords();
  const count = mine.state === "ok" ? mine.items.length : 0;
  const backBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    backBtn.current?.focus();
  }, []);
  return (
    <div className="space-y-4" data-your-reports="">
      {onBack ? (
        <button ref={backBtn} type="button" onClick={onBack} data-reports-back="" className="jw-btn inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-muted">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t({ message: "Back to the form", context: "fix desk, your reports: back to the form, with what was entered still there" })}
        </button>
      ) : null}
      <div>
        <p className={EYEBROW}>{t({ message: "Fixes & features", context: "fix desk: the eyebrow over its panels" })}</p>
        <h2 className="font-display text-2xl leading-tight text-foreground">
          {mine.state === "ok" ? t({ message: `Your reports (${count})`, context: "fix desk, your reports: the heading with how many" }) : t({ message: "Your reports", context: "fix desk, your reports: the heading" })}
        </h2>
      </div>
      {mine.state === "loading" ? <BreathingLoader /> : null}
      {mine.state === "out" ? <SignInLine /> : null}
      {mine.state === "failed" ? <FailedLine onRetry={reload} /> : null}
      {mine.state === "ok" ? <ChangesDoor onLeave={onLeave} /> : null}
      {mine.state === "ok" ? <ShowMyName initial={mine.showName} canShow={mine.nameCanShow} /> : null}
      {mine.state === "ok" && count === 0 ? <p className={NOTE}>{t({ message: "Nothing sent yet. What you send shows here, with where it stands.", context: "fix desk, your reports: an empty list" })}</p> : null}
      {mine.state === "ok" && count > 0 ? (
        <ul className="grid list-none gap-2 p-0">
          {mine.items.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onOpen(r.id)}
                data-report-row={r.id}
                className="jw-btn flex min-h-12 w-full flex-col items-start gap-0.5 rounded-xl border border-border bg-card px-4 py-2.5 text-left text-card-foreground hover:bg-muted"
              >
                <span className="text-sm font-semibold">{r.title}</span>
                <span className="text-xs text-muted-foreground">
                  {statusWords(r)}
                  {questionOpen(r) ? ` · ${t({ message: "The team asked you something", context: "fix desk, your reports: a row with a question waiting" })}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** One report's card. `report` is null when the list holds no report by this id: the calm line. */
export function ReportCard({ report, mine, onBack, onChanged }: { report: MyReport | null; mine: MineState; onBack: () => void; onChanged: () => void }) {
  const { t } = useLingui();
  const { statusWords, kindWords } = useReportWords();
  const [answer, setAnswer] = useState("");
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<null | "answered" | "fixed" | "not_fixed" | "gone">(null);

  const back = (
    <button type="button" onClick={onBack} className="jw-btn inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-muted">
      <ArrowLeft className="size-4" aria-hidden="true" />
      {t({ message: "Your reports", context: "fix desk, a report's card: back to the list" })}
    </button>
  );

  if (mine.state === "loading") return <BreathingLoader />;
  if (mine.state === "out") return <SignInLine />;
  if (mine.state === "failed") return <FailedLine onRetry={onChanged} />;
  if (!report || done === "gone") {
    return (
      <div className="space-y-4" data-report-missing="">
        {back}
        <p className={NOTE}>{t({ message: "This report is not one of yours, or it is no longer here.", context: "fix desk, a report's card: an id that is not this person's" })}</p>
      </div>
    );
  }

  const post = async (path: string, body: unknown, after: "answered" | "fixed" | "not_fixed") => {
    setBusy(true);
    setError("");
    try {
      const r = await gameFetch(path, { method: "POST", body: JSON.stringify(body) });
      if (r.status === 404) return setDone("gone");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message ?? d.error ?? t({ message: "Could not send that", context: "feedback page: when it fails" }));
      setDone(after);
      setAnswer("");
      setWords("");
      onChanged();
    } catch (e) {
      setError(failureWords(e));
    } finally {
      setBusy(false);
    }
  };

  const others = report.others;
  const asking = questionOpen(report) && done !== "answered";
  const askVerdict = report.status === "done" && !report.verdict && done !== "fixed" && done !== "not_fixed";
  const created = day(report.createdAt);
  const page = report.pagePath ?? "";

  return (
    <div className="space-y-4" data-report-card={report.id}>
      {back}
      <div>
        <p className={EYEBROW}>{kindWords(kindOf(report.kind))}</p>
        <h2 className="font-display text-2xl leading-tight text-foreground">{report.title}</h2>
        <p className={`${HINT} mt-1`}>
          {page ? t({ message: `Sent on ${created}, from ${page}`, context: "fix desk, a report's card: when and from which page" }) : t({ message: `Sent on ${created}`, context: "fix desk, a report's card: when" })}
        </p>
      </div>
      <p className={CHIP_SOFT} data-report-status={report.status}>
        {statusWords(report)}
      </p>
      {report.thanked ? (
        <p className={HINT} data-report-thanked="">
          {t({ message: `You were thanked ${report.thanked.amount} ${report.thanked.tokenName} for this.`, context: "fix desk, a report's card: the thanks they were sent for it" })}
        </p>
      ) : null}
      {others > 0 ? (
        <p className={HINT}>
          {others === 1
            ? t({ message: "One other person reported this too.", context: "fix desk, a report's card: a count of the same report" })
            : t({ message: `${others} others reported this too.`, context: "fix desk, a report's card: a count of the same report" })}
        </p>
      ) : null}

      {/* Their own words on this report, and the read-back they confirmed (never anyone else's). */}
      {report.words ? (
        <div className="rounded-xl border border-border bg-card p-3" data-report-words="">
          <p className="text-xs font-semibold text-muted-foreground">{t({ message: "What you said", context: "fix desk, a report's card: the reporter's own words" })}</p>
          <p className="whitespace-pre-wrap text-sm text-card-foreground">{report.words}</p>
        </div>
      ) : null}
      {report.understood ? (
        <div className="rounded-xl border border-border bg-card p-3" data-report-understood="">
          <p className="text-xs font-semibold text-muted-foreground">{t({ message: "What you confirmed", context: "fix desk, a report's card: the read-back the reporter confirmed before sending" })}</p>
          <p className="whitespace-pre-wrap text-sm text-card-foreground">{report.understood}</p>
        </div>
      ) : null}

      {report.notes.length ? (
        <ul className="list-none space-y-2 p-0" data-report-notes="">
          {report.notes.map((n) => (
            <li key={n.id || n.createdAt} className={n.authorKind === "reporter" ? "rounded-xl border border-border bg-card p-3" : `${TILE} p-3`}>
              <p className="text-xs font-semibold text-muted-foreground">
                {n.authorKind === "reporter" ? t({ message: "You", context: "fix desk, a report's card: a sentence the reporter wrote" }) : t({ message: "The team", context: "fix desk, a report's card: a sentence from the village's team" })}
              </p>
              <p className="whitespace-pre-wrap text-sm text-card-foreground">{n.body}</p>
            </li>
          ))}
        </ul>
      ) : null}

      {done === "answered" ? <p className={NOTE} role="status">{t({ message: "Sent. The team reads it with your report.", context: "fix desk, a report's card: after answering the team" })}</p> : null}
      {done === "fixed" ? <p className={NOTE} role="status">{t({ message: "Thank you. Glad it works now.", context: "fix desk, a report's card: after saying it is fixed" })}</p> : null}
      {done === "not_fixed" ? <p className={NOTE} role="status">{t({ message: "Thank you. It goes back to the team.", context: "fix desk, a report's card: after saying it is not fixed yet" })}</p> : null}

      {asking ? (
        <div className="space-y-2">
          <label htmlFor="fix-desk-answer" className={`${LABEL} block`}>
            {t({ message: "Your answer", context: "fix desk, a report's card: the box to answer the team's question" })}
          </label>
          <VoiceArea value={answer} onValue={setAnswer}>
            <textarea id="fix-desk-answer" value={answer} onChange={(e) => setAnswer(e.target.value)} rows={3} maxLength={FEEDBACK_DETAIL_MAX} className={`${FIELD} text-base`} />
          </VoiceArea>
          <button type="button" disabled={busy || !answer.trim()} onClick={() => post(`/api/feedback/${encodeURIComponent(report.id)}/notes`, { body: answer.trim() }, "answered")} className={BTN_PRIMARY}>
            {busy ? <BreathingLoader decorative size={16} /> : null} {t({ message: "Send my answer", context: "fix desk, a report's card: sends the answer to the team" })}
          </button>
        </div>
      ) : null}

      {askVerdict ? (
        <div className={`${TILE} space-y-3`} data-report-verdict="">
          <p className="font-display text-xl text-card-foreground">{t({ message: "Is it fixed?", context: "fix desk, a report's card: asked once a fix is live" })}</p>
          <label htmlFor="fix-desk-verdict-words" className={`${LABEL} block`}>
            {t({ message: "Anything to add, if you like", context: "fix desk, a report's card: the optional box beside the verdict" })}
          </label>
          <VoiceArea value={words} onValue={setWords}>
            <textarea id="fix-desk-verdict-words" value={words} onChange={(e) => setWords(e.target.value)} rows={2} maxLength={FEEDBACK_DETAIL_MAX} className={`${FIELD} text-base`} />
          </VoiceArea>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => post(`/api/feedback/${encodeURIComponent(report.id)}/verdict`, { fixed: true, ...(words.trim() ? { words: words.trim() } : {}) }, "fixed")} className={BTN_PRIMARY}>
              {t({ message: "Yes", context: "fix desk, a report's card: it is fixed" })}
            </button>
            <button type="button" disabled={busy} onClick={() => post(`/api/feedback/${encodeURIComponent(report.id)}/verdict`, { fixed: false, ...(words.trim() ? { words: words.trim() } : {}) }, "not_fixed")} className={BTN_SECONDARY}>
              {t({ message: "Not yet", context: "fix desk, a report's card: it is not fixed yet" })}
            </button>
          </div>
        </div>
      ) : null}
      {report.verdict && !done ? (
        <p className={HINT}>
          {report.verdict === "fixed"
            ? t({ message: "You said it is fixed.", context: "fix desk, a report's card: the verdict already given" })
            : t({ message: "You said it is not fixed yet.", context: "fix desk, a report's card: the verdict already given" })}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-xl border border-destructive bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
