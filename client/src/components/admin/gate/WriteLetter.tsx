/**
 * "WRITE TO <NAME>" FROM THE GATE CARD (the lead, 30 Nov 2026). The team writes in its own words; the village's post
 * office sends it, in the village's frame, with the person's page linked (server/lib/applicantLetter.ts). The story
 * then says who wrote and what became of the letter, never its words.
 *
 * One nonce per letter, chosen when the box opens and kept until the letter goes: a second press of the same letter,
 * or a retry after a lost answer, sends nothing twice. Sending says what the post office answered, in plain words.
 */
import "./gate.css";
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { gameFetch } from "@/lib/gameApi";
import { APPLICANT_LETTER_LIMITS } from "@shared/applicantLetter";
import type { LetterState } from "@shared/letterAnswer";

const freshNonce = (): string => {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

export default function WriteLetter({ cardRef, first, onSent }: { cardRef: string; first: string; onSent?: () => void }) {
  const { t } = useLingui();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [nonce, setNonce] = useState(freshNonce);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");

  const STATE: Record<LetterState, string> = {
    sent: t({ message: `Sent to ${first}. It is in their timeline.`, context: "admin gate card, a person's own letter, what became of it" }),
    queued: t({ message: `Waiting to go to ${first}. It is in their timeline.`, context: "admin gate card, a person's own letter, what became of it" }),
    not_sent: t({ message: "It did not go. The timeline says why; try again later.", context: "admin gate card, a person's own letter, what became of it" }),
    none: t({ message: "Nothing was sent.", context: "admin gate card, a person's own letter, what became of it" }),
  };

  const send = async () => {
    setBusy(true);
    setSaid("");
    try {
      const res = await gameFetch(`/api/governance/applications/${encodeURIComponent(cardRef)}/write`, { method: "POST", cache: "no-store", body: JSON.stringify({ subject, body, nonce }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setSaid(String(data?.message ?? t({ message: "Your letter did not go. Try again.", context: "admin gate card, a person's own letter that failed" })));
        return;
      }
      const state = (data?.letter?.state ?? "none") as LetterState;
      setSaid(STATE[state] ?? STATE.none);
      if (state !== "not_sent") {
        setSubject("");
        setBody("");
        setNonce(freshNonce());
      }
      onSent?.();
    } catch {
      setSaid(t({ message: "Your letter did not go. Try again.", context: "admin gate card, a person's own letter that failed" }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="gate-comments" data-gate-write={cardRef}>
      <summary className="gate-open" data-gate-write-open="">
        <Trans context="admin gate card, open the box to write to the person proposing">Write to {first}</Trans>
      </summary>
      <div className="gate-comments-body">
        {/* ASKING FOR LINKS, THEN A HEADSHOT (the lead, 8 Dec 2026): two starting letters a person can change and sends
            with Send. Nothing goes by itself; their page asks the same, the links first. Outside applications only. */}
        {cardRef.startsWith("op-") ? (
          <div className="gate-write-starts" role="group" aria-label={t({ message: "Start from a letter", context: "admin gate card, the starting letters for asking for social links or a headshot" })} data-gate-write-starts="">
            <button type="button" className="gate-open" onClick={() => { setSubject(t({ message: "Would you like to add your social media?", context: "admin gate card, starting letter asking for social links: subject" })); setBody(t({ message: `Hello ${first},\n\nIf you have social media you are happy for the people reviewing your proposal to see, you can add the links on your proposal's page. It is up to you, and saying no never counts against you.`, context: "admin gate card, starting letter asking for social links: words" })); }} data-gate-write-start="socials">
              <Trans context="admin gate card, start from the letter asking for social links">Ask for social links</Trans>
            </button>
            <button type="button" className="gate-open" onClick={() => { setSubject(t({ message: "Would you like to add a photo?", context: "admin gate card, starting letter asking for a headshot: subject" })); setBody(t({ message: `Hello ${first},\n\nA clear photo of your face helps the people reviewing your proposal remember you after a call. You can add one on your proposal's page. Only they see it, and no AI looks at it. It is up to you, and saying no never counts against you.`, context: "admin gate card, starting letter asking for a headshot: words" })); }} data-gate-write-start="photo">
              <Trans context="admin gate card, start from the letter asking for a headshot">Ask for a headshot</Trans>
            </button>
          </div>
        ) : null}
        <label className="gate-comment-field">
          <span className="gate-card-line"><Trans context="admin gate card, a person's own letter, its subject">Subject</Trans></span>
          <MicInput className="gate-letter-subject" value={subject} maxLength={APPLICANT_LETTER_LIMITS.subject} onChange={(e) => setSubject(e.target.value)} data-gate-write-subject="" />
        </label>
        <label className="gate-comment-field">
          <span className="gate-card-line"><Trans context="admin gate card, a person's own letter, its words: what the applicant reads">Your letter. {first} reads it, with a link to their page. It goes in the village's frame and is signed with your first name.</Trans></span>
          <GrowingTextField value={body} maxLength={APPLICANT_LETTER_LIMITS.body} onChange={(e) => setBody(e.target.value)} data-gate-write-body="" />
        </label>
        <button type="button" className="gate-retry" disabled={busy || !subject.trim() || !body.trim()} onClick={() => void send()} data-gate-write-send="">
          <Trans context="admin gate card, send a person's own letter">Send</Trans>
        </button>
        <p className="gate-live" role="status" aria-live="polite" data-gate-write-said="">{said}</p>
      </div>
    </details>
  );
}
