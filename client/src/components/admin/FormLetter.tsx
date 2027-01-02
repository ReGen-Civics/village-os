/**
 * WRITING BACK TO SOMEBODY WHO SENT A FORM, on the form's own card (the lead, 24 Dec 2026; shared/formLetter.ts). One
 * component on the forms desk (SubmissionHandling.tsx) and on the Gate's cards (InboundBoard.tsx).
 *
 * The same letter as to an application (gate/WriteLetter.tsx): a person writes and presses Send, the village's post
 * office sends it in the village's frame, and the card then says who replied and when. One nonce per letter, kept until
 * it goes, so a second press or a retry sends nothing twice. The box never shows the address: it is in the form.
 */
import { useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { APPLICANT_LETTER_LIMITS } from "@shared/applicantLetter";
import type { FormReply } from "@shared/formLetter";
import type { LetterState } from "@shared/letterAnswer";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import { formLetterSent, useFormLetters } from "./useFormLetters";

const freshNonce = (): string => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

/** The classes of the two places it stands in. */
const LOOK = {
  desk: { box: "mt-3 grid gap-2", line: "text-sm text-muted-foreground", open: "inline-flex min-h-[44px] cursor-pointer list-none items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground", field: "grid gap-1 text-sm text-foreground", send: "inline-flex min-h-[44px] items-center justify-center justify-self-start rounded-lg bg-teal-deep px-3 text-sm font-medium text-white disabled:opacity-40" },
  gate: { box: "gate-comments-body", line: "gate-card-line", open: "gate-open", field: "gate-comment-field", send: "gate-retry" },
} as const;

/** "We replied", with who and when, or that the letter waits or did not go. */
export function FormRepliedLine({ reply, className }: { reply: FormReply; className: string }) {
  const { t, i18n } = useLingui();
  if (reply.letter === "none") return null;
  const day = new Intl.DateTimeFormat(i18n.locale || undefined, { day: "numeric", month: "short" }).format(new Date(reply.at));
  const by = reply.by;
  const words: Record<LetterState, string> = {
    sent: by ? t({ message: `We replied on ${day}. ${by} wrote.`, context: "a form's card: somebody here wrote back" }) : t({ message: `We replied on ${day}.`, context: "a form's card: somebody here wrote back" }),
    queued: t({ message: `Our reply of ${day} is waiting to go.`, context: "a form's card: a letter written back is still in the post office" }),
    not_sent: t({ message: `Our reply of ${day} did not go. Try again.`, context: "a form's card: a letter written back did not go" }),
    none: "",
  };
  return <p className={className} data-form-replied={reply.letter}>{words[reply.letter]}</p>;
}

export default function FormLetter({ id, first, token, look = "desk", onSent }: {
  id: string;
  first: string;
  token: string;
  /** On the Gate the card itself says "We replied", from the board's own read, for every reader of the card. */
  look?: keyof typeof LOOK;
  onSent?: () => void;
}) {
  const { t } = useLingui();
  const letters = useFormLetters(token);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [nonce, setNonce] = useState(freshNonce);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const c = LOOK[look];
  const reply = look === "desk" ? letters.replies[id] : undefined;
  const failed = t({ message: "Your letter did not go. Try again.", context: "admin gate card, a person's own letter that failed" });

  const STATE: Record<LetterState, string> = {
    sent: t({ message: `Sent to ${first}.`, context: "a form's card, a letter written back, what became of it" }),
    queued: t({ message: `Waiting to go to ${first}.`, context: "a form's card, a letter written back, what became of it" }),
    not_sent: t({ message: "It did not go. Your words are still here, so you can try again.", context: "a form's card, a letter written back, what became of it" }),
    none: failed,
  };

  const send = async () => {
    setBusy(true);
    setSaid("");
    try {
      const res = await fetch(`${API_BASE}/admin/submissions/${encodeURIComponent(id)}/write`, { method: "POST", cache: "no-store", headers: authHeaders(token, { "Content-Type": "application/json" }), body: JSON.stringify({ subject, body, nonce }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) return setSaid(refusal(data, failed));
      const state = (data?.letter?.state ?? "none") as LetterState;
      setSaid(STATE[state] ?? failed);
      // A letter that did not go keeps its words, and a new nonce, so trying again is a new letter the post office takes.
      setNonce(freshNonce());
      if (state === "sent" || state === "queued") {
        setSubject("");
        setBody("");
      }
      formLetterSent();
      onSent?.();
    } catch {
      setSaid(failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {reply ? <FormRepliedLine reply={reply} className={`mt-2 ${c.line}`} /> : null}
      {letters.mayWrite.includes(id) ? (
        <details className={look === "desk" ? "mt-2" : "gate-comments"} data-form-write={id}>
          <summary className={c.open} data-form-write-open="">
            <Trans context="admin gate card, open the box to write to the person proposing">Write to {first}</Trans>
          </summary>
          <div className={c.box}>
            <label className={c.field}>
              <span className={c.line}><Trans context="admin gate card, a person's own letter, its subject">Subject</Trans></span>
              <MicInput className={look === "gate" ? "gate-letter-subject" : "min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-base text-foreground"} value={subject} maxLength={APPLICANT_LETTER_LIMITS.subject} onChange={(e) => setSubject(e.target.value)} data-form-write-subject="" />
            </label>
            <label className={c.field}>
              <span className={c.line}><Trans context="a form's card, a letter written back, its words: what the person reads">Your letter. {first} reads it at the address on this form. It goes in the village's frame and is signed with your first name.</Trans></span>
              <GrowingTextField className={look === "gate" ? undefined : "min-h-24 w-full rounded-lg border border-border bg-card px-3 py-2 text-base text-foreground"} value={body} maxLength={APPLICANT_LETTER_LIMITS.body} onChange={(e) => setBody(e.target.value)} data-form-write-body="" />
            </label>
            <button type="button" className={c.send} disabled={busy || !subject.trim() || !body.trim()} onClick={() => void send()} data-form-write-send="">
              <Trans context="admin gate card, send a person's own letter">Send</Trans>
            </button>
            <p className={c.line} role="status" aria-live="polite" data-form-write-said="">{said}</p>
          </div>
        </details>
      ) : null}
    </>
  );
}
