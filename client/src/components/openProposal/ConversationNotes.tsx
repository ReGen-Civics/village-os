/**
 * EACH CONVERSATION'S NOTES on the team's walkthrough (shared/conversationNotes.ts; the lead, 27 Nov 2026: "this
 * section is where the conversation notes are held ... where we can have whatever notes we want, or upload the whole
 * transcript and more for the conversation").
 *
 * ONE PLACE FOR NOTES (QA round 1): the conversation guide's questions, drawn ONCE above the list (QA round 2: one
 * copy per conversation repeated its boxes, and a stale copy could overwrite a note), then each conversation the
 * reader may read with its notes and files and, behind one "Add a note or file" button, the box to write a note and
 * the picker for a transcript, a recording or a document. Quiet rows, never a box inside a box. Never shown to the
 * applicant: the walkthrough door answers them 404, so this panel never draws. Nothing here is scored or ranked, and the
 * village's guide reads the written words only when one of these readers asks her (server/lib/guideComments.ts).
 *
 * A file opens through its own door, which asks who the reader is again, so the bytes are fetched with the reader's
 * sign-in and handed over as a download. No address that works without signing in ever reaches the page.
 *
 * A NOTE HOLDS A WHOLE CALL (the lead, 23 Dec 2026). The box, its limit and how a long note is read back are
 * WholeCall.tsx. What is written and not saved stays in this tab for each conversation: after a reload the form opens on
 * it by itself, and while the form is closed one line says that it is there.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { authToken, gameFetch } from "@/lib/gameApi";
import { BTN_NOTICE, BTN_SECONDARY, EYEBROW, FIELD, H2, HINT, LABEL } from "@/components/journey/look";
import type { ConversationNoteKind, ConversationNotesView, ServedNote } from "@shared/conversationNotes";
import type { GuideView } from "@shared/conversationGuide";
import BookedIt, { bookedLine } from "@/components/openProposal/BookedIt";
import { GuideLine, useGuideQuestion } from "@/components/openProposal/ConversationGuide";
import PrivacyNote from "@/components/openProposal/PrivacyNote";
import PrivateFile from "@/components/openProposal/PrivateFile";
import { useDayWords } from "@/components/openProposal/dayWords";
import { WholeCallView, WholeCallWriter, useHeldWords, useNotSaved, useTalk, type WholeCallClasses, type SaveAnswer } from "@/components/openProposal/WholeCall";

export { useDayWords };

type FileKind = Exclude<ConversationNoteKind, "text">;
const FILE_KINDS: readonly FileKind[] = ["transcript", "recording", "file"];

/** The shared pieces in this panel's look. */
const LONG: WholeCallClasses = {
  stack: "grid grid-cols-[minmax(0,1fr)] gap-2",
  text: "whitespace-pre-wrap break-words text-foreground",
  line: HINT,
  over: "border-l-4 border-destructive pl-3 font-semibold text-foreground",
  alert: "text-sm text-destructive",
  row: "flex flex-wrap items-center gap-2",
  button: BTN_SECONDARY,
  gold: BTN_NOTICE,
};

/** The anchor the interviewers' bell notice lands on (server/lib/applicantOnboarding.ts `notesHref`). */
export const CONVERSATION_NOTES_ID = "conversation-notes";

export default function ConversationNotes({
  base,
  conversations,
  guide = null,
  onSaved,
}: {
  base: string;
  conversations: ConversationNotesView[];
  /** The conversation guide's questions, drawn once above the conversations. */
  guide?: GuideView | null;
  onSaved: () => void;
}) {
  const { t } = useLingui();
  const question = useGuideQuestion();
  if (!conversations.length) return null;
  return (
    <section id={CONVERSATION_NOTES_ID} aria-labelledby="conversation-notes-heading" className="mt-6 min-w-0 scroll-mt-24" data-walk-conversation-notes="">
      <p className={EYEBROW}>{t({ message: "Private to the team", context: "conversation notes: the kicker" })}</p>
      <h3 id="conversation-notes-heading" className={`mt-1 ${H2}`}>
        {t({ message: "Conversation notes", context: "conversation notes: the heading" })}
      </h3>
      <PrivacyNote
        line={t({ message: "Never shown to the applicant.", context: "conversation notes: the one line under the heading" })}
        label={t({ message: "Who reads these", context: "conversation notes: opens who reads them" })}
        more={t({
          message: "Private to the people who hold each conversation, the role that makes the final call, and the people who place roles. Never shown to the applicant. The village's guide reads what is written or pasted here only for one of these people, when they ask her, and never a file or a recording.",
          context: "conversation notes: who reads them",
        })}
      />
      {guide && guide.items.length > 0 && (
        <details className="mt-3 min-w-0" data-conversation-guide="">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium text-foreground">
            {t({ message: "Questions to talk through", context: "conversation notes: the guide's questions, folded in" })}
          </summary>
          <ul className="grid grid-cols-[minmax(0,1fr)] divide-y divide-border/60">
            {guide.items.map((i) => (
              <GuideLine key={i.key} item={i} q={question(i)} base={base} notes={guide.notes.filter((x) => x.key === i.key)} onSaved={onSaved} quiet />
            ))}
          </ul>
        </details>
      )}
      <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] divide-y divide-border">
        {conversations.map((c) => (
          <Conversation key={c.interviewId} base={base} c={c} onSaved={onSaved} />
        ))}
      </ul>
    </section>
  );
}

function Conversation({ base, c, onSaved }: { base: string; c: ConversationNotesView; onSaved: () => void }) {
  const { t, i18n } = useLingui();
  const day = useDayWords();
  const draftKey = `conversation-note:${c.interviewId}`;
  const { held, waiting, setWaiting, unsaved } = useHeldWords(draftKey);
  // Words from before a reload that were never saved: the form opens on them by itself, whatever the conversation's state.
  const [adding, setAdding] = useState(unsaved);
  useEffect(() => {
    if (unsaved) setAdding(true);
  }, [unsaved]);
  const notSaved = useNotSaved();
  const [kind, setKind] = useState<FileKind>("transcript");
  const [chosen, setChosen] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const kindWords: Record<ConversationNoteKind, string> = {
    text: t({ message: "Note", context: "conversation notes: a written note" }),
    transcript: t({ message: "Transcript", context: "conversation notes: a file kind" }),
    recording: t({ message: "Recording", context: "conversation notes: a file kind" }),
    file: t({ message: "File", context: "conversation notes: a file kind" }),
  };
  const failed = t({ message: "That did not go through. Try again.", context: "conversation notes: a save failed" });
  const saved = t({ message: "Saved. The other interviewers have a notice.", context: "conversation notes: a note or a file was saved" });
  const fileId = `conv-file-${c.interviewId}`;
  const door = `${base}/interviews/${c.interviewId}/notes`;

  const saveText = async (words: string): Promise<SaveAnswer> => {
    const res = await gameFetch(door, { method: "POST", body: JSON.stringify({ body: words }) }).catch(() => null);
    if (!res?.ok) return { ok: false, words: notSaved(res?.status ?? 0, (await res?.json().catch(() => null))?.error) };
    onSaved();
    return { ok: true, words: saved };
  };

  /** One file to the conversation's door: what the picker chose, or a note too long to be one. */
  const postFile = async (as: FileKind, file: File): Promise<{ ok: boolean; status: number; data: any }> => {
    const fd = new FormData();
    fd.append("kind", as);
    fd.append("file", file);
    const token = authToken();
    const res = await fetch(door, { method: "POST", body: fd, headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
    if (res?.ok) onSaved();
    return { ok: !!res?.ok, status: res?.status ?? 0, data: res ? await res.json().catch(() => null) : null };
  };

  const sendFile = async () => {
    const f = fileRef.current?.files?.[0];
    if (!f) return;
    setBusy(true);
    setSaid(null);
    const out = await postFile(kind, f);
    setBusy(false);
    setSaid({ ok: out.ok, text: out.ok ? saved : String(out.data?.message ?? failed) });
    if (out.ok) {
      if (fileRef.current) fileRef.current.value = "";
      setChosen("");
    }
  };

  /** The way out past the limit: every word of it, kept as a transcript file. The name stays plain letters, as the door's download does. */
  const saveAsFile = async (words: string): Promise<SaveAnswer> => {
    const name = `${t({ message: "transcript", context: "conversation notes: the file name of a note too long to be one, plain letters without accents" })}-${new Date().toISOString().slice(0, 10)}.txt`;
    const out = await postFile("transcript", new File([words], name, { type: "text/plain" }));
    return out.ok ? { ok: true, words: t({ message: "Kept whole, as a transcript file. The other interviewers have a notice.", context: "conversation notes: a text too long for a note was saved as a file" }) } : { ok: false, words: notSaved(out.status, out.data?.error) };
  };

  const remove = async (n: ServedNote): Promise<boolean> => {
    setBusy(true);
    const res = await gameFetch(`${base}/conversation-notes/${n.id}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (res?.ok) onSaved();
    else setSaid({ ok: false, text: failed });
    return !!res?.ok;
  };

  return (
    <li className="min-w-0 py-4" data-conversation={c.interviewId}>
      {/* QA pass 2: the walkthrough ran 6,432 to 9,240 px. A conversation written up folds to its one line. */}
      <details open={c.state === "open" || unsaved} data-conversation-fold={c.state}>
      <summary className="flex min-h-11 cursor-pointer items-center font-display text-lg font-semibold text-foreground">{c.label}</summary>
      {/* The call's date when somebody said it ("I've booked it"); the team may set or correct it while it is open. */}
      {c.mayBook ? (
        <BookedIt booked={c.bookedAt ?? null} zone={c.zone ?? ""} lang={i18n.locale === "es" ? "es" : "en"} url={`${base}/interviews/${c.interviewId}/booked`} onSaved={() => onSaved()} />
      ) : c.bookedAt ? (
        <p className="text-sm text-foreground" data-booked-line="">{bookedLine(c.bookedAt, c.zone ?? "", i18n.locale === "es" ? "es" : "en")}</p>
      ) : null}
      {c.notes.length === 0 ? (
        <p className={`mt-1 ${HINT}`}>{t({ message: "No notes yet.", context: "conversation notes: empty" })}</p>
      ) : (
        <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] divide-y divide-border/60">
          {c.notes.map((n) => (
            <NoteRow key={n.id} n={n} kind={kindWords[n.kind]} on={day(n.on)} busy={busy} onRemove={remove} />
          ))}
        </ul>
      )}

      {!adding ? (
        <>
          {waiting ? <p className={`mt-3 ${HINT}`} data-note-waiting="">{t({ message: "Your note here is not saved yet.", context: "conversation notes: the form was closed with words in it" })}</p> : null}
          <button type="button" className={`mt-3 ${BTN_NOTICE}`} onClick={() => setAdding(true)} data-conversation-add="">
            {t({ message: "Add a note or file", context: "conversation notes: opens the note box and the file picker" })}
          </button>
        </>
      ) : (
        <div className="mt-3 grid min-w-0 gap-3" data-conversation-form="">
          <WholeCallWriter
            held={held}
            draftKey={draftKey}
            label={t({ message: "Write a note", context: "conversation notes: the note box" })}
            labelClass={LABEL}
            fieldClass="grid min-w-0 gap-2"
            boxClass={`min-h-24 w-full min-w-0 ${FIELD}`}
            boxMark={{ "data-note-field": "" }}
            saveLabel={t({ message: "Save the note", context: "conversation notes: save a written note" })}
            onSave={saveText}
            wayOut={t({ message: "Keep it whole as a transcript file, or put the rest in a second note.", context: "conversation notes: what to do with a text past the limit" })}
            asFile={{ label: t({ message: "Keep it as a transcript file", context: "conversation notes: one press saves a text past the limit as a file" }), send: saveAsFile }}
            onWaiting={setWaiting}
            busy={busy}
            cls={LONG}
          />

          <fieldset className="grid min-w-0 gap-2">
            <legend className={LABEL}>{t({ message: "Add a file", context: "conversation notes: the file picker" })}</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1" role="radiogroup">
              {FILE_KINDS.map((k) => (
                <label key={k} className="flex min-h-11 items-center gap-2 text-sm text-foreground">
                  <input type="radio" name={`conv-kind-${c.interviewId}`} value={k} checked={kind === k} onChange={() => setKind(k)} />
                  {kindWords[k]}
                </label>
              ))}
            </div>
            {/* The picker drawn as a button; the input itself is visually hidden but kept for keyboards and screen readers.
                The input comes first so its label can show the keyboard's focus ring (QA round 2: peer-focus-visible). */}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <input id={fileId} ref={fileRef} type="file" className="peer sr-only w-full min-w-0" onChange={(e) => setChosen(e.target.files?.[0]?.name ?? "")} />
              <label htmlFor={fileId} className={`${BTN_SECONDARY} cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-notice peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background`} data-file-choose="">
                {t({ message: "Choose the file", context: "conversation notes: the file input" })}
              </label>
              {chosen ? <span className="min-w-0 break-all text-sm text-foreground">{chosen}</span> : null}
            </div>
            <button type="button" className={`justify-self-start ${BTN_SECONDARY}`} disabled={busy || !chosen} onClick={() => void sendFile()}>
              {t({ message: "Add the file", context: "conversation notes: send the chosen file" })}
            </button>
          </fieldset>
          <button type="button" className={`justify-self-start ${BTN_SECONDARY}`} onClick={() => setAdding(false)}>
            {t({ message: "Done", context: "conversation notes: closes the note box" })}
          </button>
        </div>
      )}
      {said?.text && <p role={said.ok ? "status" : "alert"} className={`mt-2 text-sm ${said.ok ? "text-foreground" : "text-destructive"}`}>{said.text}</p>}
      </details>
    </li>
  );
}

/** One note or file as a quiet row, with "Take it off" asking once before it goes. */
function NoteRow({ n, kind, on, busy, onRemove }: { n: ServedNote; kind: string; on: string; busy: boolean; onRemove: (n: ServedNote) => Promise<boolean> }) {
  const { t } = useLingui();
  const talk = useTalk();
  const [asking, setAsking] = useState(false);
  const length = n.rest ? talk(n.rest.chars) : "";
  return (
    <li className="min-w-0 py-3" data-conversation-note={n.kind}>
      <p className={LABEL}>
        {kind} · {n.author} · {on}
        {length ? <> · {t({ message: `about ${length} of talk`, context: "how long a long note or comment is, after its writer and day" })}</> : null}
      </p>
      {n.body !== null ? (
        <div className="mt-1 min-w-0">
          <WholeCallView body={n.body} rest={n.rest} name={`${kind}, ${n.author}, ${on}`} cls={LONG} />
        </div>
      ) : null}
      {n.fileHref ? <p className="mt-1 min-w-0"><PrivateFile href={n.fileHref} name={n.fileName ?? kind} /></p> : null}
      {n.mine ? (
        asking ? (
          <div className="mt-2 flex flex-wrap items-center gap-2" role="group" data-note-confirm="">
            <span className="text-sm text-foreground">{t({ message: "Take this off for good?", context: "conversation notes: confirm before deleting" })}</span>
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void onRemove(n).then(() => setAsking(false))}>
              {t({ message: "Yes, take it off", context: "conversation notes: confirm the delete" })}
            </button>
            <button type="button" className={BTN_SECONDARY} onClick={() => setAsking(false)}>
              {t({ message: "Keep it", context: "conversation notes: cancel the delete" })}
            </button>
          </div>
        ) : (
          <button type="button" className={`mt-2 ${BTN_SECONDARY}`} disabled={busy} onClick={() => setAsking(true)}>
            {t({ message: "Take it off", context: "conversation notes: the author removes their note" })}
          </button>
        )
      ) : null}
    </li>
  );
}
