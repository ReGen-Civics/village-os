/**
 * THEIR VOICE, ON THE GATE'S CARD (the coordinator's audit, 2 Dec 2026: playing a proposal's recordings and writing one
 * down were reachable only through Fire, More rooms, All forms; OpenProposalsPanel.tsx). A box on the card, beside its
 * story, holds every recording the desk serves this reader: the main recordings, then each clip beside an answer.
 *
 * The desk's own parts and doors: PlayVoice through the admin door with this reader's sign-in
 * (`GET /api/admin/open-proposals/:id/voice/:noteId`), and StoredWordsSlot for "Write down the words", one recording
 * (`POST .../voice/:noteId/transcribe`). The server decides who hears a recording (it serves none to anyone else) and
 * who may write one down (`transcribeOn`, an admin's alone), and the same reader may ask for a written-down recording
 * "In English" (`POST .../voice/:noteId/english`, the lead, 11 Dec 2026; StoredWords.tsx). "Transcribe all waiting" is the desk's one run
 * (`POST /api/admin/open-proposals/voice/transcribe-waiting`), offered on the Roles tab while any recording waits.
 */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { STORED_TRANSCRIBE_WORDS } from "@shared/voiceTranscribe";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { PlayVoice, StoredWordsSlot } from "@/components/voice/VoiceHeard";
import { recordingsOf, type DeskVoice } from "./deskTools";

export function CardVoice({ id, first, voice, transcribeOn, token }: { id: string; first: string; voice: DeskVoice; transcribeOn: boolean; token: string }) {
  const { t } = useLingui();
  const hear = (href: string) => fetch(href, { headers: authHeaders(token) });
  const writeDown = (noteId: string) => fetch(`${API_BASE}/admin/open-proposals/${encodeURIComponent(id)}/voice/${encodeURIComponent(noteId)}/transcribe`, { method: "POST", headers: authHeaders(token) });
  const inEnglish = (noteId: string) => fetch(`${API_BASE}/admin/open-proposals/${encodeURIComponent(id)}/voice/${encodeURIComponent(noteId)}/english`, { method: "POST", headers: authHeaders(token) });
  const recordings = recordingsOf(voice.voice);
  let n = 0;
  return (
    <details className="gate-move gate-voice" data-gate-voice={id}>
      <summary className="gate-open" aria-label={t({ message: `Hear ${first}'s voice`, context: "admin gate card, the box of a proposal's recordings" })}>
        <Trans context="admin gate card, the box of a proposal's recordings, short">Voice</Trans> <span className="gate-col-count">{recordings.length}</span>
      </summary>
      <div className="gate-decide-body">
        <p className="gate-small" data-gate-voice-note="">
          {t({ message: "Only the people who decide this proposal and the village's admins hear it. It is deleted with the proposal, and at the latest 90 days after the decision.", context: "admin open proposals" })}{" "}
          {t({ message: "Recording is optional, and many people type. Weigh typed answers the same as a recording.", context: "their voice, for deciders" })}
        </p>
        {recordings.map((r) => {
          const label = r.clip ? r.clip.label : t({ message: `Recording ${++n}`, context: "admin open proposals" });
          return (
            <div key={r.id} className="gate-voice-one" data-gate-voice-recording={r.id}>
              <span className="gate-small">{label}</span>
              <PlayVoice href={r.href} seconds={r.seconds} label={label} fetcher={hear} />
              {r.clip?.words ? <span className="gate-small gate-voice-words">{r.clip.words}</span> : null}
              <StoredWordsSlot href={r.href} written={voice.voice.written?.[r.id]} on={transcribeOn} poster={() => writeDown(r.id)} englishPoster={transcribeOn ? () => inEnglish(r.id) : undefined} />
            </div>
          );
        })}
      </div>
    </details>
  );
}

/** "Transcribe all waiting": one run on the server, one recording after another; the board reads again as each lands. */
export function TranscribeWaiting({ waiting, token, onChanged }: { waiting: number; token: string; onChanged: () => void }) {
  const { t } = useLingui();
  const [running, setRunning] = useState(false);
  const [said, setSaid] = useState("");
  const run = async () => {
    setRunning(true);
    setSaid("");
    try {
      const res = await fetch(`${API_BASE}/admin/open-proposals/voice/transcribe-waiting`, { method: "POST", headers: authHeaders(token) });
      const d = (await res.json().catch(() => ({}))) as { started?: unknown; error?: unknown };
      if (!res.ok && res.status !== 409) throw new Error(typeof d.error === "string" ? d.error : STORED_TRANSCRIBE_WORDS.unavailable);
      const started = Number(d.started) || 0;
      setSaid(res.status === 409 ? (typeof d.error === "string" ? d.error : STORED_TRANSCRIBE_WORDS.running) : t({ message: `Writing down ${started} recordings. Each appears here as it finishes.`, context: "admin open proposals" }));
      for (let i = 0; i < 60; i += 1) {
        await new Promise((r) => setTimeout(r, 6000));
        onChanged();
        if (i * 6 >= (started || 1) * 120) break;
      }
    } catch (e) {
      setSaid(e instanceof Error ? e.message : STORED_TRANSCRIBE_WORDS.unavailable);
    } finally {
      setRunning(false);
    }
  };
  return (
    <p className="gate-small" data-gate-transcribe-waiting={waiting}>
      <button type="button" className="gate-open" disabled={running} onClick={() => void run()} data-gate-transcribe-waiting-button="">
        {t({ message: "Transcribe all waiting", context: "admin open proposals" })}
      </button>{" "}
      {t({ message: `${waiting} recordings have no words yet. Each is written down by an AI service and kept with its proposal, marked as an AI transcript.`, context: "admin open proposals" })}
      {said ? <span className="gate-live" role="status"> {said}</span> : null}
    </p>
  );
}
