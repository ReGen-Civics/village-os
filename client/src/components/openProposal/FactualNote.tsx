/**
 * THE NEUTRAL AI NOTE, INSIDE THE COMMENTS (the lead, 9 Dec 2026; shared/applicantNote.ts). Pressing Comment opens the
 * note and the reviewers' notes in one place, with the comment box below them, so people read it and discuss it there.
 * It is drawn inside TeamNotes on the Gate's card (admin/gate/CardComments.tsx) and on the one-proposal page, each
 * with its own classes, which is why it lives here: the page is a member route and never imports the Gate.
 *
 * It reads the note when it is drawn, which is when the comments are opened. It shows, in this order: the heading,
 * marked as written by AI; the disclaimer, once; the role card's requirements, each stated, not stated or unclear in
 * the applicant's words; what is missing; questions for the conversation; then the same facts for everyone proposing for
 * the role, in the order they arrived, nothing sorted and nothing marked out. Its source line names the application
 * version it was written from. Where the setting is off, or the reader may not see it, the route answers 404 and
 * nothing is drawn.
 *
 * It never shows a vote, a score or a rank, because the note has none: one whose words judge is never kept.
 */
import { useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import { NOTE_FACTS, type NoteFact, type NoteFactLine, type NoteStatus } from "@shared/applicantNote";

interface Served {
  disclaimer: string;
  notRead: string;
  role: { id: string; name: string };
  note: { note: { facts: NoteFactLine[]; missing: string[]; questions: string[] }; version: string; at: string } | null;
  table: Array<{ ref: string; name: string; arrivedAt: string | null; facts: NoteFactLine[] | null }>;
  /** False when the village has no AI key of its own (the lead, note 106): nothing is written, and the card says so. */
  available?: boolean;
}

/** The class each part wears: the Gate's own (gate.css) on the card, the member look's on the page. */
export interface FactualNoteClasses {
  box: string;
  head: string;
  ai: string;
  line: string;
  section: string;
  facts: string;
  fact: string;
  status: string;
  words: string;
  list: string;
  tableWrap: string;
  table: string;
  alert: string;
}

export default function FactualNote({ cardRef, roleId, cls }: { cardRef: string; roleId: string; cls: FactualNoteClasses }) {
  const { t, i18n } = useLingui();
  const [state, setState] = useState<{ phase: "loading" | "failed" | "off" } | { phase: "ready"; served: Served }>({ phase: "loading" });
  const factWords: Record<NoteFact, string> = {
    experience: t({ message: "Experience", context: "admin gate card, AI note: a role card requirement" }),
    location: t({ message: "Location, or living near", context: "admin gate card, AI note: a role card requirement" }),
    languages: t({ message: "Languages", context: "admin gate card, AI note: a role card requirement" }),
    qualifications: t({ message: "Qualifications", context: "admin gate card, AI note: a role card requirement" }),
    availability: t({ message: "Availability", context: "admin gate card, AI note: a role card requirement" }),
    startDate: t({ message: "Start date", context: "admin gate card, AI note: a role card requirement" }),
  };
  const statusWords: Record<NoteStatus, string> = {
    stated: t({ message: "stated", context: "admin gate card, AI note: the applicant's words state it" }),
    not_stated: t({ message: "not stated", context: "admin gate card, AI note: the applicant's words do not mention it" }),
    unclear: t({ message: "unclear", context: "admin gate card, AI note: mentioned without saying it clearly" }),
  };
  const day = (iso: string) => new Date(iso).toLocaleDateString(i18n.locale, { day: "numeric", month: "short", year: "numeric" });

  useEffect(() => {
    let live = true;
    setState({ phase: "loading" });
    (async () => {
      try {
        const res = await gameFetch(`/api/admin/open-proposals/${encodeURIComponent(cardRef)}/ai-note?role=${encodeURIComponent(roleId)}`, { cache: "no-store" });
        if (!live) return;
        if (res.status === 401 || res.status === 403 || res.status === 404) return setState({ phase: "off" });
        if (!res.ok) return setState({ phase: "failed" });
        const served = (await res.json().catch(() => null)) as (Served & { off?: boolean }) | null;
        if (!live) return;
        // The village keeps the note off: said with a 200 (rehearsal finding 10), drawn as nothing.
        if (served?.off === true) return setState({ phase: "off" });
        const whole = !!served && typeof served.disclaimer === "string" && !!served.role && Array.isArray(served.table);
        setState(whole ? { phase: "ready", served: served! } : { phase: "failed" });
      } catch {
        if (live) setState({ phase: "failed" });
      }
    })();
    return () => {
      live = false;
    };
  }, [cardRef, roleId]);

  // Off, or not for this reader: the comments stand alone, exactly as they did before the note.
  if (state.phase === "off") return null;
  const served = state.phase === "ready" ? state.served : null;
  const roleName = served?.role.name ?? "";
  const version = served?.note?.version ?? "";
  const writtenOn = served?.note ? day(served.note.at) : "";
  const notRead = served?.notRead ?? "";
  return (
    <section className={cls.box} data-gate-note={cardRef} data-gate-note-role={roleId} aria-label={t({ message: "Factual note, written by AI", context: "admin gate card, AI note: the box's name for a screen reader" })}>
      <p className={cls.head}>
        {roleName
          ? t({ message: `Factual note on ${roleName}`, context: "admin gate card, AI note heading inside the comments, naming the role it reads against" })
          : t({ message: "Factual note", context: "admin gate card, AI note heading inside the comments" })}{" "}
        <span className={cls.ai} data-gate-note-ai=""><Trans context="admin gate card, AI note: the mark that says a machine wrote it">Written by AI</Trans></span>
      </p>
      {state.phase === "loading" ? <p className={cls.line}><Trans context="admin gate card, AI note loading">Reading the note…</Trans></p> : null}
      {state.phase === "failed" ? <p className={cls.alert} role="alert"><Trans context="admin gate card, AI note could not be read, inside the comments">The note could not be read. Close the comments and open them to try again.</Trans></p> : null}
      {served ? (
        <>
          <p className={cls.line} data-gate-note-disclaimer="">{served.disclaimer}</p>
          {served.note ? (
            <>
              <h5 className={cls.section}><Trans context="admin gate card, AI note section">Against the role card</Trans></h5>
              <ul className={cls.facts} data-gate-note-facts="">
                {NOTE_FACTS.map((fact) => {
                  const line = served.note!.note.facts.find((f) => f.fact === fact);
                  if (!line) return null;
                  return (
                    <li key={fact} data-gate-note-fact={fact} data-status={line.status}>
                      <span className={cls.fact}>{factWords[fact]}</span> <span className={cls.status}>{statusWords[line.status]}</span>
                      {line.words ? <span className={cls.words}>{line.words}</span> : null}
                    </li>
                  );
                })}
              </ul>
              <h5 className={cls.section}><Trans context="admin gate card, AI note section">What is missing</Trans></h5>
              {served.note.note.missing.length ? <ul className={cls.list} data-gate-note-missing="">{served.note.note.missing.map((m, i) => <li key={i}>{m}</li>)}</ul> : <p className={cls.line}><Trans context="admin gate card, AI note: nothing listed as missing">Nothing listed.</Trans></p>}
              <h5 className={cls.section}><Trans context="admin gate card, AI note section">To check in the conversation</Trans></h5>
              {served.note.note.questions.length ? <ul className={cls.list} data-gate-note-questions="">{served.note.note.questions.map((q, i) => <li key={i}>{q}</li>)}</ul> : <p className={cls.line}><Trans context="admin gate card, AI note: no questions listed">Nothing listed.</Trans></p>}
            </>
          ) : (
            served.available === false ? (
              <p className={cls.line} data-gate-note-unavailable=""><Trans context="admin gate card, AI note: the village has no AI key of its own, so no note is written">The factual note is not available: it uses only the village's own AI key, and none is set.</Trans></p>
            ) : (
              <p className={cls.line} data-gate-note-none=""><Trans context="admin gate card, AI note: none kept for this application">No note is kept for this proposal now.</Trans></p>
            )
          )}
          <h5 className={cls.section}>{t({ message: `Everyone proposing for ${roleName}, in the order they arrived`, context: "admin gate card, AI note: the side-by-side table's heading" })}</h5>
          <div className={cls.tableWrap}>
            <table className={cls.table} data-gate-note-table="">
              <thead>
                <tr>
                  <th scope="col"><Trans context="admin gate card, AI note table: the applicant column">Proposing</Trans></th>
                  {NOTE_FACTS.map((f) => <th key={f} scope="col">{factWords[f]}</th>)}
                </tr>
              </thead>
              <tbody>
                {served.table.map((row) => (
                  <tr key={row.ref} data-gate-note-row={row.ref}>
                    <th scope="row">{row.name}</th>
                    {NOTE_FACTS.map((f) => {
                      const line = row.facts?.find((x) => x.fact === f);
                      return <td key={f}>{line ? statusWords[line.status] : <Trans context="admin gate card, AI note table: no note written yet for this applicant">not written yet</Trans>}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={cls.line} data-gate-note-source="">
            {served.note
              ? t({ message: `Written from application version ${version} on ${writtenOn}. It reads only the proposal's own words; it is not given ${notRead}.`, context: "admin gate card, AI note: its source line" })
              : t({ message: `It reads only the proposal's own words; it is not given ${notRead}.`, context: "admin gate card, AI note: its source line with no note" })}
          </p>
        </>
      ) : null}
    </section>
  );
}
