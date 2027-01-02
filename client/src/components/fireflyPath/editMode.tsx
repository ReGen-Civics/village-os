/**
 * CHANGING A SENT APPLICATION: EVERYTHING THE FORM NEEDS FOR IT, IN ONE PIECE LOADED ONLY ON `?edit=` (the lead, 8 Dec
 * 2026; fireflyPath/useEditSent.ts loads it). /propose-a-role's first view has a budget (scripts/route-first-view.json)
 * and a visitor making a new application never needs any of this. Nothing here may come from the form page's own
 * chunk: a piece loaded later that imports from it costs the page its own chunk, and the budget check then cannot find it.
 */
import { draftFromSent } from "@/components/fireflyPath/applyEdit";
import { editDoors, editFetch, ownAnswersOf, type OwnAnswers } from "@/components/fireflyPath/editDoors";
import type { DraftOpened } from "@shared/applicationDrafts";
import type { EditKey } from "@shared/proposalEdits";
import type { ServerExtras } from "@/components/fireflyPath/applySaveLater";
import type { sendApplication } from "@/components/openProposal/sendParts";
import type { VoiceState } from "@/components/voice/VoiceInvite";
import { createElement, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { EditBackLink as BackBit, EditCannotOpen, EditingNote as NoteBit, KeptFiles as KeptFilesBit, KeptVoice as KeptVoiceBit } from "@/components/fireflyPath/EditBits";
import type { Edit } from "@/components/fireflyPath/useEditSent";
import { EditSaved } from "@/components/fireflyPath/EditSaved";

export { AddressHint, EditCannotOpen, EditTitle, SaveWord } from "@/components/fireflyPath/EditBits";
export { EditSaved } from "@/components/fireflyPath/EditSaved";
import { editBackHref } from "@/components/fireflyPath/editDoors";

export type Resumed = { opened: DraftOpened; files: File[]; extras: ServerExtras };

/**
 * This page's one edit: the application as sent, the way back, and what of its files and voice note stays. Set afresh
 * each time it opens (`openSent`, EditHost), so the pieces below read it and the form hands them nothing.
 */
const sent = { own: null as OwnAnswers | null, back: "", files: [] as string[], voice: true };

/** The files already sent, each kept or taken off; the choice is what `saveEdit` sends. */
export function KeptFiles() {
  const [now, setNow] = useState(() => sent.files);
  if (!sent.own) return null;
  return <KeptFilesBit files={sent.own.files} keep={now} onKeep={(next) => { sent.files = next; setNow(next); }} />;
}

/** The voice note already sent: kept, taken off, or replaced by recording again. */
export function KeptVoice({ recordingAgain }: { recordingAgain: boolean }) {
  const [now, setNow] = useState(() => sent.voice);
  if (!sent.own) return null;
  return <KeptVoiceBit voice={sent.own.voice} keep={now} onKeep={(next) => { sent.voice = next; setNow(next); }} recordingAgain={recordingAgain} />;
}

/** Said once at the top: what changing it does, and until when. */
export function EditingNote() {
  return sent.own ? <NoteBit termsFixed={sent.own.termsFixed} conversation={sent.own.answers.kind === "conversation"} /> : null;
}

/** The way back above the form's title. */
export function EditBackLink() {
  return <BackBit href={sent.back} />;
}

/** The role applied for is not open on this form now. */
export function RoleGone() {
  return <EditCannotOpen why="role" back={sent.back} />;
}

/** The sent application's own answers, read back into the form's draft: by its emailed link, signed in, or this device's visit. */
export async function openSent(ref: string, token: string | null, signedIn: boolean, lastStep: number): Promise<{ own: OwnAnswers; resumed: Resumed } | null> {
  const r = await editFetch(editDoors(ref, token, signedIn).answers, { cache: "no-store" });
  const own = ownAnswersOf(r.ok ? await r.json() : null);
  if (!own) return null;
  sent.own = own;
  sent.files = own.files.map((f) => f.id);
  sent.voice = true;
  const { opened, extras } = draftFromSent(own, lastStep, new Date());
  return { own, resumed: { opened, files: [], extras } };
}

/** What the form says when a save is refused: the field it names, in the server's own words when it has them. */
export type EditRefusal = { field: string | null; message: string | null };

/**
 * Sends the changed answers to the application's edit door, with the files and voice note kept by id. The membership,
 * the letters tick and the link were settled when it was sent, so they are not sent again. The page hands in its own
 * sender (components/openProposal/sendParts.ts), which lives in its chunk.
 */
async function saveEdit(
  send: typeof sendApplication,
  at: { ref: string; token: string | null; signedIn: boolean },
  proposal: Record<string, unknown>,
  files: File[],
  voice: VoiceState,
  signal: AbortSignal,
  photo: File | null = null,
): Promise<{ changed: EditKey[] } | { refused: EditRefusal }> {
  const { membership: _m, lettersYes: _l, link: _k, locale: _c, hp: _h, ...answers } = proposal;
  const recordedAgain = voice.takes.length + voice.clips.length > 0;
  const res = await send(answers, files, voice, { signal, fetchImpl: editFetch, photo, edit: { path: editDoors(at.ref, at.token, at.signedIn).save, keep: { keepFiles: sent.files, keepVoice: sent.voice && !recordedAgain } } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // The form's own checks name a field and say it in their words; a lock or the freeze says it in its own.
    const message = typeof data?.message === "string" ? data.message : typeof data?.error === "string" && /\s/.test(data.error) ? data.error : null;
    return { refused: { field: typeof data?.field === "string" ? data.field : null, message } };
  }
  return { changed: Array.isArray(data?.changed) ? (data.changed as EditKey[]) : [] };
}

/** The page in place of the form: the application cannot open for changes, or has just been saved. Null: the form. */
function editScreen(p: { missing: boolean; own: OwnAnswers | null; saved: EditKey[] | null; back: string }): ReactNode {
  if (p.missing) return createElement(EditCannotOpen, { why: "missing", back: p.back });
  if (p.own && !p.own.open) return createElement(EditCannotOpen, { why: "closed", back: p.back });
  // Once saved, "Change something else" opens it afresh, so the files just sent are among the kept ones.
  if (p.saved) return createElement(EditSaved, { changed: p.saved, back: p.back, onMore: () => window.location.reload() });
  return null;
}

type State = { kind: "loading" | "missing" } | { kind: "ready"; own: OwnAnswers; resumed: Resumed; saved?: EditKey[] };

/**
 * THE EDIT IN PROGRESS: reads the sent application, then draws the form with it (fireflyPath/useEditSent.ts, EditGate).
 * EditGate hands in this module itself and the page's sender (components/openProposal/sendParts.ts), which lives in the
 * page's chunk, where nothing here may import from.
 */
export function EditHost({ bits, editing, signedIn, lastStep, form, send }: { bits: Edit["bits"]; editing: { ref: string; token: string | null }; signedIn: boolean; lastStep: number; form: ComponentType<{ edit: Edit }>; send: typeof sendApplication }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  useEffect(() => {
    let live = true;
    sent.back = editBackHref(editing.ref, editing.token, signedIn);
    openSent(editing.ref, editing.token, signedIn, lastStep)
      .catch(() => null)
      .then((got) => live && setState(got ? { kind: "ready", ...got } : { kind: "missing" }));
    return () => {
      live = false;
    };
    // Read once per address; the sign-in only picks the door.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  const own = state.kind === "ready" ? state.own : null;
  const edit: Edit = {
    editing,
    bits,
    own,
    resumed: state.kind === "ready" ? state.resumed : null,
    loading: state.kind === "loading",
    failed: false,
    screen: editScreen({ missing: state.kind === "missing", own, saved: state.kind === "ready" ? (state.saved ?? null) : null, back: sent.back }),
    save: async (proposal, files, voice, signal, photo) => {
      const r = await saveEdit(send, { ...editing, signedIn }, proposal, files, voice, signal, photo ?? null);
      if ("refused" in r) return r.refused;
      setState((s) => (s.kind === "ready" ? { ...s, saved: r.changed } : s));
      window.scrollTo?.({ top: 0 });
      return null;
    },
  };
  return createElement(form, { edit });
}
