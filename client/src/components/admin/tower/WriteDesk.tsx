/**
 * THE DESK: one place to write to the village from (design/TOWER.md 2.4). The Tower's door opens on it, already
 * open, fields empty, the cursor in the subject. Three stones: the words, who and when, your press.
 *
 * Over the existing letter routes only (comms/lettersApi.ts, unchanged): a draft is the same letter row the Letters
 * room writes, and the Letters room keeps its own composer exactly as it is.
 *
 * NOTHING SAVES BY ITSELF. The words and the choice are local fields until a person presses Save the draft, Send me a
 * test, or Check who it reaches, so a guide that fills them has saved nothing and sent nothing.
 *
 * THE CHECK IS THE ASK. "Check who it reaches" calls the preview route, which saves the letter, counts and names who
 * it reaches, and answers a confirmation bound to the words, the audience and the count for 15 minutes. The press is
 * drawn only when that confirmation exists, with the Ledger block above it. Changing a word or the choice throws the
 * check away. One send key per check, so a press made twice sends once.
 */
import { useRef, useState } from "react";
import { LETTER_LIMITS } from "@shared/comms/letters";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD_FEATURED, EYEBROW, FIELD, H2, HINT, LABEL, LEDE, TICK } from "@/components/journey/look";
import Trail from "@/components/journey/Trail";
import {
  createLetter,
  localToIso,
  previewLetter,
  saveLetter,
  sendLetter,
  testLetter,
  type LetterInput,
  type LettersAnswer,
  type PreviewAnswer,
} from "@/components/admin/comms/lettersApi";
import AudienceChoice from "./AudienceChoice";
import ReachBlock from "./ReachBlock";
import DeskBlocked from "./DeskBlocked";
import { blockOfPress, type DeskBlock } from "./deskBlock";
import { DEFAULT_AUDIENCE, audienceFrom, type AudienceValue } from "./deskAudience";
import type { TowerWords } from "./towerWords";

export interface DeskFields {
  subject: string;
  preheader: string;
  bodyMd: string;
}

export const EMPTY_FIELDS: DeskFields = { subject: "", preheader: "", bodyMd: "" };

/** A fresh key for one check's confirmation. */
function newSendKey(): string {
  const c = globalThis.crypto;
  return `send:${c && "randomUUID" in c ? c.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}

/** A `datetime-local` value as a person reads it: "Fri 5 Dec, 18:00". */
export function whenWords(local: string): string {
  const d = new Date(local);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Which stone a person stands on: the press once a check answered one, who and when once the words are there. */
export function stoneOf(fields: DeskFields, preview: PreviewAnswer | null): number {
  if (preview?.confirmToken) return 2;
  if (preview || (fields.subject.trim() && fields.bodyMd.trim())) return 1;
  return 0;
}

export interface WriteDeskProps {
  password: string;
  words: TowerWords;
  /** The letters read (choices of path and gathering). Null while it loads or when it failed. */
  letters: LettersAnswer | null;
  /** Called after a send or a schedule, so whatever reads the letters reads again. */
  onSent?: () => void;
  /** Why the desk cannot write at all (the letters read was refused, or comms is off), or null. */
  readBlock?: DeskBlock | null;
  /** What the mail settings read says around the press: rehearsing to whom, paused, and who runs comms. */
  mail?: { rehearsingTo: string | null; paused: boolean; holders: readonly string[] } | null;
  onOpenTab?: (tab: string) => void;
  /** Opens the Tower's Connection. Left out, the Mail settings room. */
  onOpenConnection?: () => void;
}

export default function WriteDesk({ password, words, letters, onSent, readBlock = null, mail = null, onOpenTab = () => {}, onOpenConnection }: WriteDeskProps) {
  const [fields, setFields] = useState<DeskFields>(EMPTY_FIELDS);
  const [choice, setChoice] = useState<AudienceValue>(DEFAULT_AUDIENCE);
  const [when, setWhen] = useState<"now" | "at">("now");
  const [at, setAt] = useState("");
  const [id, setId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewAnswer | null>(null);
  const [sendKey, setSendKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const subjectRef = useRef<HTMLInputElement>(null);
  const audienceRef = useRef<HTMLSelectElement>(null);
  const pressRef = useRef<HTMLDivElement>(null);
  const atRef = useRef<HTMLInputElement>(null);
  /** Held across one press, so a second press before the screen redraws does nothing. */
  const working = useRef(false);

  /** Any change to the words or the choice throws the check and its confirmation away. */
  const set = (k: keyof DeskFields) => (v: string) => {
    setFields((f) => ({ ...f, [k]: v }));
    setPreview(null);
  };
  const choose = (v: AudienceValue) => {
    setChoice(v);
    setPreview(null);
  };

  /** Save what is on screen, and answer the letter's id. */
  async function save(): Promise<string | null> {
    const audience = audienceFrom(choice);
    if (!audience) return null;
    const input: LetterInput = { ...fields, layout: "plain", audience };
    const answer = id ? await saveLetter(password, id, input) : await createLetter(password, input);
    if (!answer.ok) {
      setProblems(answer.problems ?? [answer.error]);
      return null;
    }
    setProblems([]);
    setId(answer.body.letter.id);
    return answer.body.letter.id;
  }

  const run = async (what: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setNote("");
    try {
      await what();
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const onSave = () => run(async () => { if (await save()) setNote(words.saved); });
  const onTest = () =>
    run(async () => {
      const saved = await save();
      if (!saved) return;
      const answer = await testLetter(password, saved);
      if (!answer.ok) return setNote(answer.error);
      setNote(answer.body.status === "sent" ? words.testSent(answer.body.sentTo) : words.testNotSent);
    });
  const onCheck = () =>
    run(async () => {
      const saved = await save();
      if (!saved) return;
      const answer = await previewLetter(password, saved);
      if (!answer.ok) return setNote(answer.error);
      setPreview(answer.body);
      setSendKey(newSendKey());
      requestAnimationFrame(() => pressRef.current?.scrollIntoView?.({ block: "nearest" }));
    });

  const scheduledFor = when === "at" ? localToIso(at) : null;
  const onSend = () =>
    run(async () => {
      if (!id || !preview?.confirmToken) return;
      if (when === "at" && !scheduledFor) return setNote(words.whenPick);
      const answer = await sendLetter(password, id, { confirmToken: preview.confirmToken, idempotencyKey: sendKey, scheduledFor });
      if (!answer.ok) return setNote(answer.error);
      const b = answer.body;
      const line = b.duplicate ? words.alreadyWent : b.state === "scheduled" ? words.scheduledLine(whenWords(at)) : words.sentLine(b.counts?.posted ?? 0, b.counts?.skipped ?? 0);
      // What is now true, and the desk is clear for the next letter.
      setFields(EMPTY_FIELDS);
      setChoice(DEFAULT_AUDIENCE);
      setWhen("now");
      setAt("");
      setId(null);
      setPreview(null);
      setNote(line);
      onSent?.();
    });

  const block = preview ? blockOfPress(letters, preview, when === "now") : null;
  const blocked = (b: DeskBlock) => (
    <DeskBlocked
      block={b}
      words={words}
      holders={mail?.holders ?? []}
      onOpenTab={onOpenTab}
      onOpenConnection={onOpenConnection ?? (() => onOpenTab("comms-settings"))}
      onChooseAgain={() => audienceRef.current?.focus()}
      onScheduleInstead={() => {
        setWhen("at");
        requestAnimationFrame(() => atRef.current?.focus());
      }}
    />
  );
  // The letters routes refused this person, or comms is off: the desk says so, and draws no field it cannot save.
  if (readBlock) {
    return (
      <section aria-labelledby="tower-desk" className={`${CARD_FEATURED} space-y-5`} data-tower-desk="">
        <div className="space-y-1">
          <h2 id="tower-desk" className={H2}>{words.heading}</h2>
        </div>
        {blocked(readBlock)}
      </section>
    );
  }
  const stone = block ? 1 : stoneOf(fields, preview);
  const goTo = (i: number) => {
    if (i === 0) subjectRef.current?.focus();
    else if (i === 1) audienceRef.current?.focus();
    else pressRef.current?.scrollIntoView?.({ block: "center" });
  };

  return (
    <section aria-labelledby="tower-desk" className={`${CARD_FEATURED} space-y-5`} data-tower-desk="">
      <div className="space-y-1">
        <p className={EYEBROW}>{words.trail[stone]}</p>
        <h2 id="tower-desk" className={H2}>{words.heading}</h2>
        <p className={LEDE}>{words.lede}</p>
      </div>
      <Trail labels={words.trail} step={stone} reached={preview?.confirmToken && !block ? 2 : 1} onGo={goTo} barLabel={words.trailLabel} />

      <div className="grid gap-4" data-tower-stone="words">
        <div className="grid gap-1">
          <label htmlFor="tower-desk-subject" className={LABEL}>{words.subject}</label>
          {/* PASS-2: becomes the shared growing text box with voice */}
          <input ref={subjectRef} id="tower-desk-subject" autoFocus value={fields.subject} maxLength={LETTER_LIMITS.subject} onChange={(e) => set("subject")(e.target.value)} className={FIELD} />
        </div>
        <div className="grid gap-1">
          <label htmlFor="tower-desk-preheader" className={LABEL}>{words.preheader}</label>
          {/* PASS-2: becomes the shared growing text box with voice */}
          <input id="tower-desk-preheader" aria-describedby="tower-desk-preheader-hint" value={fields.preheader} maxLength={LETTER_LIMITS.preheader} onChange={(e) => set("preheader")(e.target.value)} className={FIELD} />
          <p id="tower-desk-preheader-hint" className={HINT}>{words.preheaderHint}</p>
        </div>
        <div className="grid gap-1">
          <label htmlFor="tower-desk-body" className={LABEL}>{words.body}</label>
          {/* PASS-2: becomes the shared growing text box with voice */}
          <textarea id="tower-desk-body" aria-describedby="tower-desk-body-hint" value={fields.bodyMd} rows={10} onChange={(e) => set("bodyMd")(e.target.value)} className={`${FIELD} font-mono`} />
          <p id="tower-desk-body-hint" className={HINT}>{words.bodyHint}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={onSave} className={BTN_SECONDARY}>{words.saveDraft}</button>
          <button type="button" disabled={busy} onClick={onTest} className={BTN_SECONDARY}>{words.sendTest}</button>
        </div>
      </div>

      <div className="grid gap-4 border-t border-border pt-5" data-tower-stone="who">
        <AudienceChoice ref={audienceRef} value={choice} onChange={choose} choices={letters?.choices ?? { paths: [], gatherings: [] }} words={words} />
        <fieldset className="grid gap-2">
          <legend className={LABEL}>{words.whenLabel}</legend>
          <div className="flex flex-wrap gap-4">
            <label className="inline-flex min-h-11 items-center gap-2 text-foreground">
              <input type="radio" name="tower-desk-when" className={TICK} checked={when === "now"} onChange={() => setWhen("now")} />
              {words.whenNow}
            </label>
            <label className="inline-flex min-h-11 items-center gap-2 text-foreground">
              <input type="radio" name="tower-desk-when" className={TICK} checked={when === "at"} onChange={() => setWhen("at")} />
              {words.whenAt}
            </label>
          </div>
          {when === "at" && (
            <div className="grid gap-1">
              <label htmlFor="tower-desk-at" className={LABEL}>{words.whenField}</label>
              <input ref={atRef} id="tower-desk-at" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={`${FIELD} sm:w-auto`} />
            </div>
          )}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy} onClick={onCheck} className={BTN_NOTICE}>{words.check}</button>
          <span className={HINT}>{words.checkHint}</span>
        </div>
      </div>

      {preview && (
        <div ref={pressRef} className="grid gap-4 border-t border-border pt-5" data-tower-stone="send">
          {block ? (
            <>
              {block.kind !== "nobody" && <ReachBlock preview={preview} words={words} />}
              {blocked(block)}
            </>
          ) : (
            <>
              <ReachBlock preview={preview} words={words} />
              {mail?.rehearsingTo && <p className="text-sm text-foreground">{words.rehearsing(mail.rehearsingTo)}</p>}
              {mail?.paused && <p className="text-sm text-foreground">{words.pausedWaits}</p>}
              {when === "at" && !scheduledFor ? (
                <p className="text-sm text-foreground">{words.whenPick}</p>
              ) : (
                <div>
                  <button type="button" disabled={busy} onClick={onSend} className={BTN_PRIMARY} data-tower-press="">
                    {when === "at" ? words.scheduleFor(whenWords(at)) : words.sendNow(preview.count)}
                  </button>
                </div>
              )}
            </>
          )}
          {preview.voice.length > 0 && (
            <ul className="rounded-lg border border-notice bg-notice/10 px-3 py-2 text-sm text-foreground">
              {preview.voice.map((v, i) => <li key={`${v.rule}-${i}`}>{v.where}: "{v.match}". {v.hint}</li>)}
            </ul>
          )}
          <details className="rounded-lg border border-border">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-foreground">{words.seeIt}</summary>
            <div className="space-y-2 p-3">
              <p className={HINT}>{words.sampleFor(preview.sampleFor)}</p>
              <iframe title={words.frameTitle} sandbox="" srcDoc={preview.html} className="h-96 w-full rounded-lg border border-border bg-card" />
            </div>
          </details>
        </div>
      )}

      {problems.length > 0 && (
        <ul role="alert" className="rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      <p role="status" aria-live="polite" className="text-sm text-foreground">{note}</p>
    </section>
  );
}
