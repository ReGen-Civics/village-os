/**
 * THE FORM, CHANGING A SENT APPLICATION (the lead, 8 Dec 2026: "Can we change it that they can edit EVERYTHING and this
 * is accessible in their profile - and that any edits are noted"; fireflyPath/applyEdit.ts). The few pieces the form
 * shows only then: what it is doing, the files and voice note already sent (kept or taken off), and what a save did.
 * Loaded only on `?edit=` (fireflyPath/editMode.tsx), so it takes nothing from the form page's own chunk.
 */
import { useEffect, useRef } from "react";
import { useLingui } from "@lingui/react/macro";
import { ArrowLeft } from "lucide-react";
import { HINT, LABEL, TILE } from "@/components/journey/look";

const BTN = "jw-btn inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm text-foreground hover:border-notice focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** The form's end screens' look (fireflyPath/Thresholds.tsx, Notice), drawn here so this file stays off the page's chunk. */
export function EndScreen({ title, children }: { title: string; children: React.ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section aria-live="polite" className="rounded-2xl border border-border bg-card p-8 shadow-sm">
      <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold text-card-foreground outline-none">
        {title}
      </h1>
      <div className="mt-3 text-muted-foreground">{children}</div>
    </section>
  );
}

/** The form's title while a sent application is changed. */
export function EditTitle({ name }: { name: string }) {
  const { t } = useLingui();
  return <>{t({ message: `Change your proposal: ${name}`, context: "application edit: title" })}</>;
}

/** Under the email field: the address stays. */
export function AddressHint() {
  const { t } = useLingui();
  return <>{t({ message: "Your email address stays as it is. We'll only write to you about this proposal.", context: "application edit: the address" })}</>;
}

/** The last step's button: Save my changes, or Saving... while it goes. */
export function SaveWord({ busy = false }: { busy?: boolean }) {
  const { t } = useLingui();
  return <>{busy ? t({ message: "Saving...", context: "application edit: save" }) : t({ message: "Save my changes", context: "application edit: save" })}</>;
}

/** The way back above the form's title while a sent application is changed. */
export function EditBackLink({ href }: { href: string }) {
  const { t } = useLingui();
  return (
    <a href={href} className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring" data-door-back="">
      <ArrowLeft className="size-4" aria-hidden="true" />
      {t({ message: "Back to your application", context: "application edit: back" })}
    </a>
  );
}

/** Said once at the top: what changing it does, and until when. */
export function EditingNote({ termsFixed, conversation = false }: { termsFixed: boolean; conversation?: boolean }) {
  const { t } = useLingui();
  return (
    <div className={`mt-4 ${TILE} grid gap-1 text-sm text-foreground`} data-editing-note="">
      <p>{t({ message: "You are changing the application you sent. Every change you save is noted, and the people reviewing it see what changed.", context: "application edit: the note at the top" })}</p>
      <p className="text-muted-foreground">{t({ message: "You can change it until it goes to the anchor circle, the roles you applied for too. Your email address stays as it is.", context: "application edit: the note at the top" })}</p>
      {conversation && (
        <p className="text-muted-foreground" data-conversation-to-full="">
          {t({ message: "You started with a short conversation. Saving here makes it a full proposal, so every step needs its answers.", context: "application edit: a conversation becomes a full proposal" })}
        </p>
      )}
      {termsFixed && (
        <p className="text-muted-foreground" data-terms-fixed="">
          {t({ message: "We have made you a counter-offer, so your pay and terms now change through it, on your status page.", context: "application edit: the terms are in a counter-offer" })}
        </p>
      )}
    </div>
  );
}

/** The files already sent: each kept, or taken off when saved. New ones are added below as on the first send. */
export function KeptFiles({ files, keep, onKeep }: { files: ReadonlyArray<{ id: string; name: string }>; keep: readonly string[]; onKeep: (next: string[]) => void }) {
  const { t } = useLingui();
  if (!files.length) return null;
  return (
    <div className="grid gap-2" data-kept-files="">
      <p className={LABEL}>{t({ message: "Files you sent", context: "application edit: files already sent" })}</p>
      <p className={HINT}>{t({ message: "A file you take off is deleted once you save.", context: "application edit: files already sent" })}</p>
      <ul className="grid gap-2">
        {files.map((f) => {
          const kept = keep.includes(f.id);
          return (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2" data-kept-file={f.id} data-kept={kept ? "yes" : "no"}>
              <span className={`min-w-0 break-words ${kept ? "text-foreground" : "text-muted-foreground line-through"}`}>{f.name}</span>
              <button type="button" className={BTN} onClick={() => onKeep(kept ? keep.filter((k) => k !== f.id) : [...keep, f.id])}>
                {kept ? t({ message: `Take off ${f.name}`, context: "application edit: take a sent file off" }) : t({ message: `Keep ${f.name}`, context: "application edit: keep a sent file after all" })}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The voice note already sent: kept, taken off, or replaced by recording again. */
export function KeptVoice({ voice, keep, onKeep, recordingAgain }: { voice: { recordings: number } | null; keep: boolean; onKeep: (next: boolean) => void; recordingAgain: boolean }) {
  const { t } = useLingui();
  if (!voice) return null;
  return (
    <div className={`${TILE} grid gap-2`} data-kept-voice={recordingAgain ? "replaced" : keep ? "kept" : "taken-off"}>
      <p className={LABEL}>{t({ message: "Your voice note", context: "application edit: the voice note already sent" })}</p>
      <p className="text-sm text-foreground">
        {recordingAgain
          ? t({ message: "What you record now replaces the voice note you sent, once you save.", context: "application edit: the voice note already sent" })
          : keep
            ? t({ message: "Your voice note stays with your application. Record again below to replace it.", context: "application edit: the voice note already sent" })
            : t({ message: "Your voice note will be deleted when you save.", context: "application edit: the voice note already sent" })}
      </p>
      {!recordingAgain && (
        <button type="button" className={`${BTN} justify-self-start`} onClick={() => onKeep(!keep)} data-voice-keep-toggle="">
          {keep ? t({ message: "Take off my voice note", context: "application edit: take the voice note off" }) : t({ message: "Keep my voice note", context: "application edit: keep the voice note after all" })}
        </button>
      )}
    </div>
  );
}

/** The form cannot open this application for changes: closed, not found, or its role no longer offered. */
export function EditCannotOpen({ why, back }: { why: "closed" | "missing" | "role"; back: string }) {
  const { t } = useLingui();
  const words = {
    closed: t({ message: "Your application can no longer be changed here: it has been decided, or it has gone to the anchor circle for review.", context: "application edit: cannot open" }),
    missing: t({ message: "We could not open this application for changes. Open it again from your profile or from the link in your email.", context: "application edit: cannot open" }),
    role: t({ message: "The role you applied for is not open on this form right now, so your application cannot be changed here. It is still with us, and you can still withdraw it.", context: "application edit: cannot open" }),
  } as const;
  return (
    <EndScreen title={t({ message: "Change your application", context: "application edit: cannot open" })}>
      <div className="grid gap-3" data-edit-cannot-open={why}>
        <p>{words[why]}</p>
        <a className={`${BTN} justify-self-start`} href={back}>
          {t({ message: "Back to your application", context: "application edit: cannot open" })}
        </a>
      </div>
    </EndScreen>
  );
}
