/**
 * CHANGING A SENT APPLICATION, THE PAGE'S SIDE (the lead, 8 Dec 2026: "Can we change it that they can edit EVERYTHING
 * and this is accessible in their profile - and that any edits are noted"; fireflyPath/applyEdit.ts).
 *
 * `?edit=<ref>` opens the form on the application's own answers, read like a resumed draft, and Save goes to its edit
 * door with the files and voice note kept by id. The membership, the letters tick and the link were settled when it
 * was sent, so they are not sent again. Nothing is kept on this device while a sent one is being changed.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { DraftOpened } from "@shared/applicationDrafts";
import type { EditKey } from "@shared/proposalEdits";
import { draftFromSent, editDoors, editFetch, editingOf, ownAnswersOf, type OwnAnswers } from "@/components/fireflyPath/applyEdit";
import type { ServerExtras } from "@/components/fireflyPath/applySaveLater";
import { EditCannotOpen, EditSaved, editBackHref } from "@/components/fireflyPath/EditBits";
import { sendApplication } from "@/components/openProposal/sendParts";
import type { VoiceState } from "@/components/voice/VoiceInvite";

type Resumed = { opened: DraftOpened; files: File[]; extras: ServerExtras };
type EditOwn = { kind: "none" | "loading" | "missing" } | { kind: "ready"; own: OwnAnswers; resumed: Resumed };

/** What the form says when a save is refused: the field it names, in the server's own words when it has them. */
export type EditRefusal = { field: string | null; message: string | null };

export function useEditSent(signedIn: boolean, lastStep: number) {
  const editing = useMemo(() => (typeof window === "undefined" ? null : editingOf(window.location.search)), []);
  const [state, setState] = useState<EditOwn>(() => ({ kind: editing ? "loading" : "none" }));
  const [keepFiles, setKeepFiles] = useState<string[]>([]);
  const [keepVoice, setKeepVoice] = useState(true);
  const [saved, setSaved] = useState<EditKey[] | null>(null);

  // The sent application's own answers: by its emailed link, signed in, or this device's visit.
  useEffect(() => {
    if (!editing) return;
    let live = true;
    editFetch(editDoors(editing.ref, editing.token, signedIn).answers, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!live) return;
        const got = ownAnswersOf(d);
        if (!got) return setState({ kind: "missing" });
        setKeepFiles(got.files.map((f) => f.id));
        setKeepVoice(true);
        const { opened, extras } = draftFromSent(got, lastStep, new Date());
        setState({ kind: "ready", own: got, resumed: { opened, files: [], extras } });
      })
      .catch(() => live && setState({ kind: "missing" }));
    return () => {
      live = false;
    };
    // Read once per address; the sign-in only picks the door.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const back = editing ? editBackHref(editing.ref, editing.token, signedIn) : "";
  const own = state.kind === "ready" ? state.own : null;

  /** Sends the changed answers. Null once saved; otherwise what to show at the field it names. */
  async function save(proposal: Record<string, unknown>, files: File[], voice: VoiceState, signal: AbortSignal): Promise<EditRefusal | null> {
    if (!editing) return null;
    const { membership: _m, lettersYes: _l, link: _k, locale: _c, hp: _h, ...answers } = proposal;
    const recordedAgain = voice.takes.length + voice.clips.length > 0;
    const res = await sendApplication(answers, files, voice, { signal, fetchImpl: editFetch, edit: { path: editDoors(editing.ref, editing.token, signedIn).save, keep: { keepFiles, keepVoice: keepVoice && !recordedAgain } } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      // The form's own checks name a field and say it in their words; a lock or the freeze says it in its own.
      const message = typeof data?.message === "string" ? data.message : typeof data?.error === "string" && /\s/.test(data.error) ? data.error : null;
      return { field: typeof data?.field === "string" ? data.field : null, message };
    }
    setSaved(Array.isArray(data?.changed) ? (data.changed as EditKey[]) : []);
    window.scrollTo?.({ top: 0 });
    return null;
  }

  /** The page in place of the form: the application cannot open for changes, or has just been saved. */
  const screen: ReactNode =
    editing && state.kind === "missing" ? <EditCannotOpen why="missing" back={back} />
    : own && !own.open ? <EditCannotOpen why="closed" back={back} />
    // Once saved, "Change something else" opens it afresh, so the files just sent are among the kept ones.
    : saved ? <EditSaved changed={saved} back={back} onMore={() => window.location.reload()} />
    : null;

  return { editing, loading: state.kind === "loading", own, resumed: state.kind === "ready" ? state.resumed : null, keepFiles, setKeepFiles, keepVoice, setKeepVoice, back, save, screen };
}
