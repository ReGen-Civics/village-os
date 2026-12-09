/**
 * THE NEUTRAL AI NOTE ON A GATE CARD (the lead, 8 Dec 2026; shared/applicantNote.ts). A box closed until a person opens
 * it, drawn only where the desk says the note is on for this reader. It shows what the note says, in this order: the
 * disclaimer, once; the role card's requirements, each stated, not stated or unclear in the applicant's words; what is
 * missing; questions for the conversation; then the same facts for everyone proposing for the role, in the order they
 * arrived, nothing sorted and nothing marked out. Its source line names the application version it was written from.
 *
 * It never shows a vote, a score or a rank, because the note has none: one whose words judge is never kept.
 */
import "./gate.css";
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { gameFetch } from "@/lib/gameApi";
import { NOTE_FACTS, type NoteFact, type NoteFactLine, type NoteStatus } from "@shared/applicantNote";

interface Served {
  disclaimer: string;
  notRead: string;
  role: { id: string; name: string };
  note: { note: { facts: NoteFactLine[]; missing: string[]; questions: string[] }; version: string; at: string } | null;
  table: Array<{ ref: string; name: string; arrivedAt: string | null; facts: NoteFactLine[] | null }>;
}

export default function CardNote({ cardRef, roleId, first }: { cardRef: string; roleId: string; first: string }) {
  const { t, i18n } = useLingui();
  const [state, setState] = useState<{ phase: "closed" | "loading" | "failed" } | { phase: "ready"; served: Served }>({ phase: "closed" });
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

  const open = async () => {
    if (state.phase !== "closed" && state.phase !== "failed") return;
    setState({ phase: "loading" });
    try {
      const res = await gameFetch(`/api/admin/open-proposals/${encodeURIComponent(cardRef)}/ai-note?role=${encodeURIComponent(roleId)}`, { cache: "no-store" });
      if (!res.ok) return setState({ phase: "failed" });
      setState({ phase: "ready", served: (await res.json()) as Served });
    } catch {
      setState({ phase: "failed" });
    }
  };

  const served = state.phase === "ready" ? state.served : null;
  const roleName = served?.role.name ?? "";
  const version = served?.note?.version ?? "";
  const writtenOn = served?.note ? day(served.note.at) : "";
  const notRead = served?.notRead ?? "";
  return (
    <details className="gate-comments" data-gate-note={cardRef} onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && void open()}>
      <summary className="gate-open" aria-label={t({ message: `The factual note on ${first}'s proposal`, context: "admin gate card, opens the neutral AI note" })} data-gate-note-open="">
        <Trans context="admin gate card, opens the neutral AI note, short">Factual note</Trans>
      </summary>
      <div className="gate-comments-body gate-note-body">
        {state.phase === "loading" ? <p className="gate-card-line"><Trans context="admin gate card, AI note loading">Reading the note…</Trans></p> : null}
        {state.phase === "failed" ? <p className="gate-card-line" role="alert"><Trans context="admin gate card, AI note could not be read">The note could not be read. Close and open it to try again.</Trans></p> : null}
        {state.phase === "ready" ? (
          <>
            <p className="gate-card-line" data-gate-note-disclaimer="">{state.served.disclaimer}</p>
            {state.served.note ? (
              <>
                <h5 className="gate-note-head"><Trans context="admin gate card, AI note section">Against the role card</Trans></h5>
                <ul className="gate-note-facts" data-gate-note-facts="">
                  {NOTE_FACTS.map((fact) => {
                    const line = state.served.note!.note.facts.find((f) => f.fact === fact);
                    if (!line) return null;
                    return (
                      <li key={fact} data-gate-note-fact={fact} data-status={line.status}>
                        <span className="gate-note-fact">{factWords[fact]}</span> <span className="gate-chip gate-chip-quiet">{statusWords[line.status]}</span>
                        {line.words ? <span className="gate-note-words">{line.words}</span> : null}
                      </li>
                    );
                  })}
                </ul>
                <h5 className="gate-note-head"><Trans context="admin gate card, AI note section">What is missing</Trans></h5>
                {state.served.note.note.missing.length ? <ul className="gate-note-list" data-gate-note-missing="">{state.served.note.note.missing.map((m, i) => <li key={i}>{m}</li>)}</ul> : <p className="gate-card-line"><Trans context="admin gate card, AI note: nothing listed as missing">Nothing listed.</Trans></p>}
                <h5 className="gate-note-head"><Trans context="admin gate card, AI note section">To check in the conversation</Trans></h5>
                {state.served.note.note.questions.length ? <ul className="gate-note-list" data-gate-note-questions="">{state.served.note.note.questions.map((q, i) => <li key={i}>{q}</li>)}</ul> : <p className="gate-card-line"><Trans context="admin gate card, AI note: no questions listed">Nothing listed.</Trans></p>}
              </>
            ) : (
              <p className="gate-card-line" data-gate-note-none=""><Trans context="admin gate card, AI note: none kept for this application">No note is kept for this proposal now.</Trans></p>
            )}
            <h5 className="gate-note-head">{t({ message: `Everyone proposing for ${roleName}, in the order they arrived`, context: "admin gate card, AI note: the side-by-side table's heading" })}</h5>
            <div className="gate-note-table-wrap">
              <table className="gate-note-table" data-gate-note-table="">
                <thead>
                  <tr>
                    <th scope="col"><Trans context="admin gate card, AI note table: the applicant column">Proposing</Trans></th>
                    {NOTE_FACTS.map((f) => <th key={f} scope="col">{factWords[f]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {state.served.table.map((row) => (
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
            <p className="gate-card-line" data-gate-note-source="">
              {state.served.note
                ? t({ message: `Written from application version ${version} on ${writtenOn}. It reads only the proposal's own words; it is not given ${notRead}.`, context: "admin gate card, AI note: its source line" })
                : t({ message: `It reads only the proposal's own words; it is not given ${notRead}.`, context: "admin gate card, AI note: its source line with no note" })}
            </p>
          </>
        ) : null}
      </div>
    </details>
  );
}
