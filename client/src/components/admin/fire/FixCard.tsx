/**
 * ONE REPORT, OPEN ON THE FIRE'S BOARD (docs/FIX_DESK_SPEC.md section 7), at its own address (`&id=<report>`).
 *
 * What it says: the title, the kind, the lane as a word and a mark with the judge's note (never colour alone), how many
 * people reported it, the page as a link, the picture on a press (FeedbackShot), "What came with it" (the page's state
 * read out in words, never raw JSON), the person's words, the guide's questions and their answers, the notes between the
 * reporter and the desk, the work order in a growing box with voice, what the form promised about the picture, who sent
 * it and when, and the relay's line. Being built says how far; Live says the reporter's verdict; a report that came back
 * says how many times.
 *
 * What it does, each one press once its words are in: Accept (a red report only for a founder, who is the only one the
 * server lets: Rye, 4 Dec 2026, "yes to your suggestions"), Decline with the sentence the reporter reads, Ask a question,
 * Same as... (link it to another open report), the lane as three choices (a non-founder cannot lower red, and is told
 * so), and the five statuses as the old tab had them.
 *
 * EVERY SENTENCE AFTER A PRESS IS READ OFF THE ANSWER (scripts/check-save-honesty.mjs): who was told comes from the
 * route's `told` or `notified`, and a refusal says the server's reason. Nothing is said before the answer arrives.
 */
import { useId, useState, type ReactNode } from "react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import FeedbackShot from "@/components/admin/FeedbackShot";
import GrowingTextField from "@/components/form/GrowingTextField";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, HINT } from "@/components/journey/look";
import { NOTE_MAX, WORK_BRIEF_MAX, type FeedbackStatus, type JudgeLane, type NoteAuthor } from "@shared/fixDesk";
import { acceptOpen, laneChoice, pageLink, peopleOn, sameAsChoices, type AcceptAnswerReason, type FixRow } from "./fixesModel";
import { KindWord, LaneMark, WorkLine, type Said } from "./FixBits";

interface Answer {
  ok: boolean;
  status: number;
  json: Record<string, unknown>;
}

const STATUSES: readonly FeedbackStatus[] = ["new", "seen", "planned", "done", "declined"];
const LANES: readonly JudgeLane[] = ["green", "yellow", "red"];

export interface FixCardProps {
  row: FixRow;
  /** The reports that repeat this one, drawn inside it. */
  repeats: readonly FixRow[];
  /** The report this one repeats, when it is on the board. */
  root: FixRow | null;
  /** Every report on the board, for "Same as...". */
  rows: readonly FixRow[];
  token: string;
  founder: boolean;
  deskOn: boolean;
  relayOn: boolean;
  said: Said | null;
  onSaid: (s: Said) => void;
  reload: () => Promise<void>;
  onClose: () => void;
  onOpenOther: (id: string) => void;
}

export default function FixCard({ row, repeats, root, rows, token, founder, deskOn, relayOn, said, onSaid, reload, onClose, onOpenOther }: FixCardProps) {
  const { t } = useLingui();
  const ids = useId();
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<null | "decline" | "ask">(null);
  const [reply, setReply] = useState("");
  const [question, setQuestion] = useState("");
  const [brief, setBrief] = useState(row.workBrief ?? "");
  const [sameAs, setSameAs] = useState("");

  const statusWord: Record<FeedbackStatus, string> = {
    new: t({ message: "Unread", context: "the Fire, fixes board: the status new" }),
    seen: t({ message: "Read", context: "the Fire, fixes board: the status seen" }),
    planned: t({ message: "Accepted", context: "the Fire, fixes board: the status planned" }),
    done: t({ message: "Live", context: "the Fire, fixes board: the status done" }),
    declined: t({ message: "Declined", context: "the Fire, fixes board: the status declined" }),
  };
  const laneWord: Record<JudgeLane, string> = {
    green: t({ message: "Green", context: "the Fire, fixes board: a lane choice" }),
    yellow: t({ message: "Yellow", context: "the Fire, fixes board: a lane choice" }),
    red: t({ message: "Red", context: "the Fire, fixes board: a lane choice" }),
  };
  const refused: Record<AcceptAnswerReason, string> = {
    not_found: t({ message: "No report has that id. It may have been removed.", context: "the Fire, fixes board: accept refused, not found" }),
    is_repeat: t({ message: "This report repeats another one. Accept the first report instead.", context: "the Fire, fixes board: accept refused, a repeat" }),
    not_waiting: t({ message: "This report is no longer waiting. Somebody has already moved it.", context: "the Fire, fixes board: accept refused, moved" }),
    not_founder: t({ message: "Only a founder's own report is accepted this way.", context: "the Fire, fixes board: accept refused, not a founder's report" }),
    red_needs_founder: t({ message: "A red report is accepted only by a founder.", context: "the Fire, fixes board: accept refused, red" }),
    not_green: t({ message: "Only a report the judge called green is accepted this way.", context: "the Fire, fixes board: accept refused, not green" }),
    day_cap: t({ message: "Today's work orders are used up. Try again later, or raise Work orders a day in the Greenhouse.", context: "the Fire, fixes board: accept refused, the day's cap" }),
    agent_account: t({ message: "A person presses this at the desk. An agent's account cannot.", context: "the Fire, fixes board: refused to an agent's account" }),
    rate: t({ message: "That is a lot of presses for one hour. Try again soon.", context: "the Fire, fixes board: refused, too many presses" }),
  };
  const failedWords = (a: Answer): string =>
    a.status === 0
      ? t({ message: "That did not reach the server. Nothing changed. Try again.", context: "the Fire, fixes board: a press that never arrived" })
      : a.status === 401 || a.status === 403
        ? typeof a.json.error === "string" && a.json.error !== "auth_required"
          ? a.json.error
          : t({ message: "Closed to you. Nothing changed.", context: "the Fire, fixes board: a press refused to this reader" })
        : typeof a.json.error === "string"
          ? a.json.error
          : t({ message: "That did not save. Nothing changed. Try again.", context: "the Fire, fixes board: a press that failed" });

  async function send(path: string, method: "POST" | "PUT", body: unknown): Promise<Answer> {
    try {
      const res = await fetch(`${API_BASE}${path}`, { method, headers: authHeaders(token, { "Content-Type": "application/json" }), body: JSON.stringify(body ?? {}) });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { ok: res.ok, status: res.status, json: json && typeof json === "object" ? json : {} };
    } catch {
      return { ok: false, status: 0, json: {} };
    }
  }

  /** One press: send, read the answer, say what it says, and reload the board on a change. */
  async function press(path: string, method: "POST" | "PUT", body: unknown, ok: (a: Answer) => string, no: (a: Answer) => string = failedWords): Promise<boolean> {
    setBusy(true);
    const a = await send(path, method, body);
    setBusy(false);
    if (!a.ok) {
      onSaid({ ok: false, text: no(a) });
      return false;
    }
    onSaid({ ok: true, text: ok(a) });
    await reload();
    return true;
  }

  const id = encodeURIComponent(row.id);
  const told = (n: unknown): string => {
    const count = Number(n) || 0;
    return count > 0
      ? t({ message: `Reporters told in their notifications: ${count}.`, context: "the Fire, fixes board: how many reporters a press told" })
      : t({ message: "Nobody signed it, so nobody was told.", context: "the Fire, fixes board: a press that told nobody" });
  };

  const accept = () =>
    press(`/admin/feedback/${id}/accept`, "POST", {}, (a) =>
      `${a.json.queued === true ? t({ message: "Accepted. It is a work order now.", context: "the Fire, fixes board: accepted and queued" }) : t({ message: "Accepted.", context: "the Fire, fixes board: accepted, the desk is off" })} ${told(a.json.told)}`,
      (a) => {
        const reason = typeof a.json.reason === "string" ? (a.json.reason as AcceptAnswerReason) : null;
        return reason && reason in refused ? refused[reason] : failedWords(a);
      },
    );

  const decline = async () => {
    const words = reply.trim();
    const done = await press(`/admin/feedback/${id}`, "PUT", words ? { status: "declined", reply: words } : { status: "declined" }, (a) => {
      if (words && a.json.noted !== true) return t({ message: "It was already declined, so nothing was sent.", context: "the Fire, fixes board: decline on a declined report" });
      if (a.json.notified !== true) return t({ message: "Declined. Nobody signed it, so nobody was told.", context: "the Fire, fixes board: declined, nobody told" });
      return words
        ? t({ message: "Declined. The reporter was told, in your words.", context: "the Fire, fixes board: declined with the desk's sentence" })
        : t({ message: "Declined. The reporter was told with the usual line.", context: "the Fire, fixes board: declined with the stock line" });
    });
    if (done) {
      setPanel(null);
      setReply("");
    }
  };

  const ask = async () => {
    const done = await press(`/admin/feedback/${id}/ask`, "POST", { body: question.trim() }, (a) => `${t({ message: "Asked.", context: "the Fire, fixes board: the question was sent" })} ${told(a.json.told)}`);
    if (done) {
      setPanel(null);
      setQuestion("");
    }
  };

  const link = (to: string | null, of: FixRow = row) => {
    const target = to ? rows.find((r) => r.id === to) : null;
    return press(`/admin/feedback/${encodeURIComponent(of.id)}`, "PUT", { duplicateOf: to }, () =>
      target
        ? t({ message: `Linked. It now counts as the same as "${target.title}".`, context: "the Fire, fixes board: linked as a repeat" })
        : t({ message: "Unlinked. It stands on its own again.", context: "the Fire, fixes board: a repeat unlinked" }),
    );
  };

  const setLane = (lane: JudgeLane) =>
    press(`/admin/feedback/${id}`, "PUT", { judgeLane: lane }, () => t({ message: `Lane set to ${laneWord[lane]}.`, context: "the Fire, fixes board: the lane was corrected" }));

  const setStatus = (s: FeedbackStatus) =>
    press(`/admin/feedback/${id}`, "PUT", { status: s }, (a) =>
      a.json.notified === true
        ? t({ message: `Moved to ${statusWord[s]}. The member who reported it has been told.`, context: "the Fire, fixes board: a status set, reporter told" })
        : t({ message: `Moved to ${statusWord[s]}.`, context: "the Fire, fixes board: a status set" }),
    );

  const saveBrief = () =>
    press(`/admin/feedback/${id}`, "PUT", { workBrief: brief.trim() || null }, () => t({ message: "Work order saved.", context: "the Fire, fixes board: the work order was saved" }));

  const acceptGate = acceptOpen(row, founder);
  const page = pageLink(row);
  const choices = sameAsChoices(rows, row);
  const people = peopleOn(row);
  const deskNotes = row.notes;
  // A question goes to the root and every repeat (askReporter): it can reach somebody when anyone of them signed.
  const reachable = row.signed || repeats.some((r) => r.signed) || (root?.signed ?? false);

  return (
    <article className="fx-open" aria-labelledby={`${ids}-title`} data-fixes-open={row.id} data-fixes-lane={row.lane ?? "none"}>
      <div className="fx-open-top">
        <span className="fx-face-top">
          <KindWord kind={row.kind} />
          <LaneMark lane={row.lane} />
          <span className="fx-status" data-fixes-status={row.status}>{statusWord[row.status]}</span>
        </span>
        <button type="button" className={BTN_SECONDARY} onClick={onClose} data-fixes-close="">
          <Trans context="the Fire, fixes board: close the open card">Back to the board</Trans>
        </button>
      </div>
      <h3 id={`${ids}-title`} className="fx-open-title">
        {row.title}
      </h3>
      {row.judgeNote ? (
        <p className="fx-judge" data-fixes-judge-note="">
          <span className="fx-label"><Trans context="the Fire, fixes board: the judge's note, its label">The judge's note:</Trans></span> {row.judgeNote}
        </p>
      ) : null}
      <p className="fx-meta">
        {people > 1 ? <Plural context="the Fire, fixes board: how many people reported the same thing" value={people} one="# person reported this" other="# people reported this" /> : t({ message: "One report", context: "the Fire, fixes board card face: one person reported it" })}
        {" · "}
        {when(row.createdAt)}
        {" · "}
        {row.submitterName ? t({ message: `from ${row.submitterName}`, context: "the Fire, fixes board: who sent the report" }) : t({ message: "from someone not signed in", context: "the Fire, fixes board: an anonymous report" })}
        {" · "}
        {row.relayedAt
          ? t({ message: "relayed to the platform", context: "the Fire, fixes board: the relay's line on a report" })
          : relayOn
            ? t({ message: "queued for relay", context: "the Fire, fixes board: the relay's line on a report" })
            : t({ message: "local only", context: "the Fire, fixes board: the relay's line on a report" })}
      </p>
      {row.pageUrl || page ? (
        <p className="fx-meta" data-fixes-page="">
          <span className="fx-label"><Trans context="the Fire, fixes board: the page a report came from, its label">The page:</Trans></span>{" "}
          {page ? (
            <a className="fx-link" href={page} target="_blank" rel="noreferrer">
              {page}
            </a>
          ) : (
            <span>{row.pageUrl}</span>
          )}
        </p>
      ) : null}
      {row.reopenCount > 0 ? (
        <p className="fx-meta fx-face-back">
          <Plural context="the Fire, fixes board: how many times a live fix came back as not fixed" value={row.reopenCount} one="Came back once" other="Came back # times" />
        </p>
      ) : null}
      {row.status === "planned" ? (
        <p className="fx-meta" data-fixes-work={row.workState ?? "none"}>
          {row.workState ? <WorkLine row={row} /> : <Trans context="the Fire, fixes board: accepted while the fix desk was off">Accepted. It is not a work order: the fix desk was off when it was accepted.</Trans>}
        </p>
      ) : null}
      {row.status === "done" ? (
        <p className="fx-meta" data-fixes-verdict={row.verdict ?? "none"}>
          {row.verdict === "fixed" ? (
            <Trans context="the Fire, fixes board: the reporter's verdict, fixed">The reporter says it is fixed.</Trans>
          ) : row.verdict === "not_fixed" ? (
            <Trans context="the Fire, fixes board: the reporter's verdict, not fixed">The reporter says it is not fixed yet.</Trans>
          ) : (
            <Trans context="the Fire, fixes board: no verdict yet">The reporter has not said yet whether it is fixed.</Trans>
          )}
        </p>
      ) : null}
      {root ? (
        <p className="fx-meta" data-fixes-repeats-of={root.id}>
          <Trans context="the Fire, fixes board: this report repeats another">This repeats "{root.title}".</Trans>{" "}
          <button type="button" className="fx-link" onClick={() => onOpenOther(root.id)}>
            <Trans context="the Fire, fixes board: open the report this one repeats">Open it</Trans>
          </button>
        </p>
      ) : null}

      {said ? (
        <p className={said.ok ? "fx-said" : "fx-said fx-said-no"} role={said.ok ? "status" : "alert"} data-fixes-said={said.ok ? "ok" : "no"}>
          {said.text}
        </p>
      ) : null}

      <Section title={t({ message: "The acts", context: "the Fire, fixes board: the card's acts, a heading" })}>
        <div className="fx-acts">
          {acceptGate === "ok" ? (
            <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void accept()} data-fixes-act="accept">
              <Trans context="the Fire, fixes board: accept a report">Accept</Trans>
            </button>
          ) : null}
          {row.status !== "declined" ? (
            <button type="button" className={BTN_SECONDARY} aria-expanded={panel === "decline"} disabled={busy} onClick={() => setPanel(panel === "decline" ? null : "decline")} data-fixes-act="decline">
              <Trans context="the Fire, fixes board: open the decline box">Decline...</Trans>
            </button>
          ) : null}
          <button type="button" className={BTN_SECONDARY} aria-expanded={panel === "ask"} disabled={busy || !reachable} onClick={() => setPanel(panel === "ask" ? null : "ask")} data-fixes-act="ask">
            <Trans context="the Fire, fixes board: open the question box">Ask...</Trans>
          </button>
        </div>
        {acceptGate === "founder-only" ? (
          <p className={HINT} data-fixes-accept-why="red">
            <Trans context="the Fire, fixes board: why Accept is not shown on a red report">A red report is accepted only by a founder. You can ask, decline, or correct its lane.</Trans>
          </p>
        ) : acceptGate === "repeat" ? (
          <p className={HINT} data-fixes-accept-why="repeat">
            <Trans context="the Fire, fixes board: why Accept is not shown on a repeat">This repeats another report, so the first report is the one to accept.</Trans>
          </p>
        ) : null}
        <p className={HINT}>
          {reachable ? (
            <Trans context="the Fire, fixes board: who each act tells">Accept, Decline and Ask each tell the reporter, and everyone who reported the same thing, in their notifications.</Trans>
          ) : (
            <Trans context="the Fire, fixes board: an anonymous report cannot be told">Nobody signed this report, so nobody can be told or asked.</Trans>
          )}
        </p>
        {panel === "decline" ? (
          <div className="fx-box" data-fixes-box="decline">
            <label htmlFor={`${ids}-reply`} className="fx-label">
              <Trans context="the Fire, fixes board: the decline box's label">The sentence the reporter will read</Trans>
            </label>
            <GrowingTextField id={`${ids}-reply`} className={FIELD} rows={2} maxLength={NOTE_MAX} value={reply} onChange={(e) => setReply(e.target.value)} data-fixes-reply="" />
            <p className={HINT}>
              <Trans context="the Fire, fixes board: the decline box's hint">Leave it empty and they read the usual line: a steward read it and decided against taking it forward for now.</Trans>
            </p>
            <div className="fx-acts">
              <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void decline()} data-fixes-send="decline">
                {reply.trim() ? <Trans context="the Fire, fixes board: decline and send the sentence">Decline and send this</Trans> : <Trans context="the Fire, fixes board: decline with the usual line">Decline with the usual line</Trans>}
              </button>
              <button type="button" className={BTN_SECONDARY} onClick={() => setPanel(null)}>
                <Trans context="the Fire, fixes board: close a box without sending">Not now</Trans>
              </button>
            </div>
          </div>
        ) : null}
        {panel === "ask" ? (
          <div className="fx-box" data-fixes-box="ask">
            <label htmlFor={`${ids}-ask`} className="fx-label">
              <Trans context="the Fire, fixes board: the question box's label">Your question to the reporter</Trans>
            </label>
            <GrowingTextField id={`${ids}-ask`} className={FIELD} rows={2} maxLength={NOTE_MAX} value={question} onChange={(e) => setQuestion(e.target.value)} data-fixes-question="" />
            <p className={HINT}>
              <Trans context="the Fire, fixes board: the question box's hint">They read it in their notifications and answer on the page they reported from.</Trans>
            </p>
            <div className="fx-acts">
              <button type="button" className={BTN_PRIMARY} disabled={busy || !question.trim()} onClick={() => void ask()} data-fixes-send="ask">
                <Trans context="the Fire, fixes board: send the question">Send the question</Trans>
              </button>
              <button type="button" className={BTN_SECONDARY} onClick={() => setPanel(null)}>
                <Trans context="the Fire, fixes board: close a box without sending">Not now</Trans>
              </button>
            </div>
          </div>
        ) : null}
      </Section>

      <Section title={t({ message: "What they said", context: "the Fire, fixes board: the reporter's words, a heading" })}>
        <p className="fx-words" data-fixes-detail="">{row.detail}</p>
        {row.understood ? (
          <p className="fx-meta">
            <span className="fx-label"><Trans context="the Fire, fixes board: the read-back the reporter confirmed, its label">The guide read it back as:</Trans></span> {row.understood}
          </p>
        ) : null}
        {row.answers.length ? (
          <dl className="fx-qa" data-fixes-answers="">
            {row.answers.map((a, i) => (
              <div key={i}>
                <dt>{a.q}</dt>
                <dd>{a.a}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {row.hasPicture ? <FeedbackShot id={row.id} password={token} /> : null}
        {row.hasPicture ? (
          <p className={HINT} data-fixes-picture-promise={row.pictureToBuilders ? "builders" : "village"}>
            {row.pictureToBuilders ? (
              <Trans context="the Fire, fixes board: what the form promised about the picture, builders may see it">The form told them the village's builders may see this picture.</Trans>
            ) : (
              <Trans context="the Fire, fixes board: what the form promised about the picture, it stays">The form told them this picture stays in the village.</Trans>
            )}
          </p>
        ) : null}
      </Section>

      {deskNotes.length ? (
        <Section title={t({ message: "Between the reporter and the desk", context: "the Fire, fixes board: the notes, a heading" })}>
          <ol className="fx-notes" data-fixes-notes="">
            {deskNotes.map((n) => (
              <li key={n.id} className="fx-note" data-author={n.authorKind}>
                <span className="fx-label">
                  <AuthorWord kind={n.authorKind} /> · {when(n.createdAt)}
                </span>
                <span className="fx-words">{n.body}</span>
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      <Section title={t({ message: "The work order", context: "the Fire, fixes board: the work order, a heading" })}>
        <label htmlFor={`${ids}-brief`} className="sr-only">
          <Trans context="the Fire, fixes board: the work order box's name for a screen reader">The work order a builder reads</Trans>
        </label>
        <GrowingTextField id={`${ids}-brief`} className={FIELD} rows={3} maxLength={WORK_BRIEF_MAX} value={brief} onChange={(e) => setBrief(e.target.value)} data-fixes-brief="" />
        <p className={HINT}>
          {deskOn ? (
            <Trans context="the Fire, fixes board: the work order's hint">A builder reads this, never the reporter's words or name. Addresses and phone numbers are taken out when it is saved.</Trans>
          ) : (
            <Trans context="the Fire, fixes board: the work order's hint, desk off">A builder reads this once the fix desk is on. Addresses and phone numbers are taken out when it is saved.</Trans>
          )}
        </p>
        <div className="fx-acts">
          <button type="button" className={BTN_SECONDARY} disabled={busy || brief.trim() === (row.workBrief ?? "").trim()} onClick={() => void saveBrief()} data-fixes-act="brief">
            <Trans context="the Fire, fixes board: save the work order">Save the work order</Trans>
          </button>
        </div>
      </Section>

      <Section title={t({ message: "The lane", context: "the Fire, fixes board: the lane choices, a heading" })}>
        <div className="fx-acts" role="group" aria-label={t({ message: "The lane", context: "the Fire, fixes board: the lane choices, a heading" })}>
          {LANES.map((l) => {
            const gate = laneChoice(row.lane, l, founder);
            return (
              <button key={l} type="button" className={`${BTN_SECONDARY} fx-lane-choice`} data-lane={l} aria-pressed={row.lane === l} disabled={busy || row.lane === l || gate !== "ok"} onClick={() => void setLane(l)} data-fixes-lane-choice={l}>
                <span className="fx-lane-mark" aria-hidden="true" />
                {laneWord[l]}
              </button>
            );
          })}
        </div>
        {row.lane === "red" && !founder ? (
          <p className={HINT} data-fixes-lane-why="red">
            <Trans context="the Fire, fixes board: why a non-founder cannot lower red">Only a founder may move a report out of the red lane. You may keep it red.</Trans>
          </p>
        ) : null}
      </Section>

      <Section title={t({ message: "Same as another report", context: "the Fire, fixes board: link as a repeat, a heading" })}>
        {row.duplicateOf ? (
          <div className="fx-acts">
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void link(null)} data-fixes-act="unlink">
              <Trans context="the Fire, fixes board: unlink a repeat">Not the same: let it stand alone</Trans>
            </button>
          </div>
        ) : choices.length ? (
          <div className="fx-acts">
            <label htmlFor={`${ids}-same`} className="sr-only">
              <Trans context="the Fire, fixes board: the same-as list's name for a screen reader">The report this one repeats</Trans>
            </label>
            <select id={`${ids}-same`} className="fx-select" value={sameAs} onChange={(e) => setSameAs(e.target.value)} data-fixes-same-as="">
              <option value="">{t({ message: "Choose an open report", context: "the Fire, fixes board: the same-as list's empty choice" })}</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <button type="button" className={BTN_SECONDARY} disabled={busy || !sameAs} onClick={() => void link(sameAs)} data-fixes-act="link">
              <Trans context="the Fire, fixes board: link as the same report">Same as this one</Trans>
            </button>
          </div>
        ) : (
          <p className={HINT}>
            <Trans context="the Fire, fixes board: no open report to link to">No other open report to link it to.</Trans>
          </p>
        )}
        {repeats.length ? (
          <ul className="fx-repeats" data-fixes-repeats="">
            {repeats.map((r) => (
              <li key={r.id} className="fx-note">
                <span className="fx-label">
                  {r.title} · {when(r.createdAt)} · {r.submitterName ? t({ message: `from ${r.submitterName}`, context: "the Fire, fixes board: who sent the report" }) : t({ message: "from someone not signed in", context: "the Fire, fixes board: an anonymous report" })}
                </span>
                <span className="fx-words">{r.detail}</span>
                {r.hasPicture ? <FeedbackShot id={r.id} password={token} /> : null}
                <span className="fx-acts">
                  <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void link(null, r)}>
                    <Trans context="the Fire, fixes board: unlink one repeat from inside its root">Not the same</Trans>
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>

      <Section title={t({ message: "Where it stands", context: "the Fire, fixes board: the five statuses, a heading" })}>
        <div className="fx-acts">
          {STATUSES.filter((s) => s !== row.status).map((s) => {
            const redHeld = s === "planned" && row.lane === "red" && !founder;
            return (
              <button key={s} type="button" className={BTN_SECONDARY} disabled={busy || redHeld} onClick={() => void setStatus(s)} data-fixes-status-to={s}>
                <Trans context="the Fire, fixes board: move a report to a status">Move to {statusWord[s]}</Trans>
              </button>
            );
          })}
        </div>
        {row.lane === "red" && !founder && row.status !== "planned" ? (
          <p className={HINT}>
            <Trans context="the Fire, fixes board: why Accepted is held on a red report">Accepted waits for a founder on a red report.</Trans>
          </p>
        ) : null}
      </Section>

      <Section title={t({ message: "What came with it", context: "the Fire, fixes board: the page's state, a heading" })} folded>
        <ContextWords row={row} />
      </Section>
    </article>
  );
}

function Section({ title, children, folded }: { title: string; children: ReactNode; folded?: boolean }) {
  if (folded) {
    return (
      <details className="fx-section" data-fixes-section={title}>
        <summary className="fx-section-head">{title}</summary>
        {children}
      </details>
    );
  }
  return (
    <section className="fx-section">
      <h4 className="fx-section-head">{title}</h4>
      {children}
    </section>
  );
}

function AuthorWord({ kind }: { kind: NoteAuthor }) {
  switch (kind) {
    case "reporter":
      return <Trans context="the Fire, fixes board: a note's author, the reporter">The reporter</Trans>;
    case "desk":
      return <Trans context="the Fire, fixes board: a note's author, the desk">The desk</Trans>;
    case "judge":
      return <Trans context="the Fire, fixes board: a note's author, the judge">The judge</Trans>;
    default:
      return <Trans context="the Fire, fixes board: a note's author, a builder">A builder</Trans>;
  }
}

const when = (iso: string): string => {
  const at = Date.parse(iso);
  return Number.isFinite(at) ? new Date(at).toLocaleString() : "";
};

/** The page's state at the press, read out in plain words (docs/FIX_DESK_SPEC.md 4.2). Never raw JSON. */
function ContextWords({ row }: { row: FixRow }) {
  const { t } = useLingui();
  const c = row.context;
  if (!c) {
    return (
      <p className={HINT} data-fixes-context="none">
        <Trans context="the Fire, fixes board: no page state came with a report">Nothing came with it: it was sent before the page's state was kept, or the state did not pass the checks.</Trans>
      </p>
    );
  }
  const view = c.view ? [c.view.place, c.view.view, c.view.tab].filter(Boolean).join(" / ") : "";
  const rows: [string, string][] = [
    [t({ message: "Page", context: "the Fire, fixes board context: the path" }), view ? `${c.path} (${view})` : c.path],
    [t({ message: "Screen", context: "the Fire, fixes board context: the viewport" }), t({ message: `${c.viewport.w} by ${c.viewport.h}, density ${c.viewport.dpr}`, context: "the Fire, fixes board context: the viewport's size" })],
    [t({ message: "Pointer", context: "the Fire, fixes board context: touch or mouse" }), c.touch ? t({ message: "A touch screen", context: "the Fire, fixes board context: touch" }) : t({ message: "A mouse or trackpad", context: "the Fire, fixes board context: no touch" })],
    [t({ message: "Look", context: "the Fire, fixes board context: the theme" }), c.theme === "dark" ? t({ message: "Night", context: "the Fire, fixes board context: the dark theme" }) : t({ message: "Day", context: "the Fire, fixes board context: the light theme" })],
    [t({ message: "Language", context: "the Fire, fixes board context: the locale" }), c.locale],
    [t({ message: "Browser", context: "the Fire, fixes board context: the browser" }), c.browser],
    [t({ message: "Scrolled", context: "the Fire, fixes board context: how far down the page" }), t({ message: `${c.scrollY} pixels down`, context: "the Fire, fixes board context: the scroll position" })],
    [t({ message: "Pages before", context: "the Fire, fixes board context: the trail" }), c.trail.length ? c.trail.join(", then ") : t({ message: "None kept", context: "the Fire, fixes board context: an empty list" })],
    [t({ message: "Errors on the page", context: "the Fire, fixes board context: the last errors" }), c.errors.length ? c.errors.map((e) => e.message).join(" | ") : t({ message: "None", context: "the Fire, fixes board context: no errors" })],
    [t({ message: "Calls that failed", context: "the Fire, fixes board context: the failed requests" }), c.failed.length ? c.failed.map((f) => `${f.method} ${f.path}: ${f.status}`).join(" | ") : t({ message: "None", context: "the Fire, fixes board context: no failed calls" })],
    [t({ message: "The page's build", context: "the Fire, fixes board context: the client bundle" }), c.bundle],
    [t({ message: "The server", context: "the Fire, fixes board context: the server's version and build" }), c.server ? `${c.server.version}, ${c.server.build}` : ""],
    [t({ message: "Taken", context: "the Fire, fixes board context: when the state was captured" }), when(c.capturedAt)],
  ];
  return (
    <dl className="fx-context" data-fixes-context="">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}
