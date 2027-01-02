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
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { LETTER_LIMITS, NO_PICK, type ApplicantPicked } from "@shared/comms/letters";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD_FEATURED, EYEBROW, FIELD, H2, HINT, LABEL, LEDE, TICK } from "@/components/journey/look";
import Trail from "@/components/journey/Trail";
import { KitAct } from "@/components/kit/KitAct";
import { useKitDock, useWide } from "@/components/kit/KitPage";
import { KitTextBox } from "@/components/kit/textBox";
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
import DeskBlocked from "./DeskBlocked";
import { blockOfPress, type DeskBlock } from "./deskBlock";
import { DEFAULT_AUDIENCE, applicantPickOf, audienceFrom, type AudienceValue } from "./deskAudience";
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
  /** Opens the Tower's Connection. Left out, the Mail settings room. Null: no door (a viewer who may not open it). */
  onOpenConnection?: (() => void) | null;
  /** A letter taken off the schedule to change it (This week, Change it): it opens on the desk with its words. */
  initial?: { id: string; fields: DeskFields; audience: AudienceValue; note: string; picked?: ApplicantPicked } | null;
}

export default function WriteDesk({ password, words, letters, onSent, readBlock = null, mail = null, onOpenTab = () => {}, onOpenConnection, initial = null }: WriteDeskProps) {
  const [fields, setFields] = useState<DeskFields>(initial?.fields ?? EMPTY_FIELDS);
  const [choice, setChoice] = useState<AudienceValue>(initial?.audience ?? DEFAULT_AUDIENCE);
  // An applicant audience's roles, people and stages (the lead, 2 Dec 2026), chosen beside the choice.
  const [picked, setPicked] = useState<ApplicantPicked>(initial?.picked ?? NO_PICK);
  const [when, setWhen] = useState<"now" | "at">("now");
  const [at, setAt] = useState("");
  const [id, setId] = useState<string | null>(initial?.id ?? null);
  const [preview, setPreview] = useState<PreviewAnswer | null>(null);
  const [sendKey, setSendKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(initial?.note ?? "");
  const [problems, setProblems] = useState<string[]>([]);
  const subjectRef = useRef<HTMLTextAreaElement>(null);
  // READY TO TYPE INTO, WHERE THAT MOVES NOTHING. `autoFocus` rolled the page down to this field, so the Tower opened with
  // its own name out of sight. Not on a touch screen, where it would raise the keyboard over the room.
  useEffect(() => {
    if (!window.matchMedia?.("(hover: none)").matches) subjectRef.current?.focus({ preventScroll: true });
  }, []);
  // On a phone inside the kit's page, the desk's one main act sits in the thumb dock.
  const dock = useKitDock();
  const wide = useWide();
  const toDock = (node: ReactNode) => (dock && !wide ? createPortal(node, dock) : node);
  const audienceRef = useRef<HTMLButtonElement>(null);
  const pressRef = useRef<HTMLDivElement>(null);
  const atRef = useRef<HTMLInputElement>(null);
  /** Held across one press, so a second press before the screen redraws does nothing. */
  const working = useRef(false);

  /** Any change to the words or the choice throws the check and its confirmation away. */
  const set = (k: keyof DeskFields) => (raw: string) => {
    // A subject and a preview line are one line: a line break typed or spoken into them becomes a space.
    const v = k === "bodyMd" ? raw : raw.replace(/[\r\n]+/g, " ");
    setFields((f) => ({ ...f, [k]: v }));
    setPreview(null);
  };
  const choose = (v: AudienceValue) => {
    setChoice(v);
    setPreview(null);
  };
  const pickApplicants = (next: ApplicantPicked) => {
    setPicked(next);
    setPreview(null);
  };

  /** Save what is on screen, and answer the letter's id. */
  async function save(): Promise<string | null> {
    const audience = audienceFrom(choice, picked);
    if (!audience) {
      // An applicant audience that still needs a role or a person says so; nothing is saved.
      const pick = applicantPickOf(choice);
      if (pick) setProblems([pick === "roles" ? words.needRole : words.needPerson]);
      return null;
    }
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
      setPicked(NO_PICK);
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
      onOpenConnection={onOpenConnection === undefined ? () => onOpenTab("comms-settings") : onOpenConnection}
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
  // Who it reaches, as the preview route answered it.
  const reachLines = preview ? (
    <>
      <span className="block font-semibold text-foreground">{words.reach(preview.count, preview.names)}</span>
      {preview.leftOut > 0 && <span className="block">{words.leftOut(preview.leftOut)}</span>}
      {(preview.stopped ?? 0) > 0 && <span className="block" data-tower-stopped="">{words.stopped(preview.stopped ?? 0)}</span>}
      {preview.note && <span className="block">{preview.note}</span>}
    </>
  ) : null;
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
          <KitTextBox ref={subjectRef} className={FIELD} id="tower-desk-subject" rows={1} value={fields.subject} maxLength={LETTER_LIMITS.subject} onChange={(e) => set("subject")(e.target.value)} />
        </div>
        <div className="grid gap-1">
          <label htmlFor="tower-desk-preheader" className={LABEL}>{words.preheader}</label>
          <KitTextBox className={FIELD} id="tower-desk-preheader" aria-describedby="tower-desk-preheader-hint" rows={1} value={fields.preheader} maxLength={LETTER_LIMITS.preheader} onChange={(e) => set("preheader")(e.target.value)} />
          <p id="tower-desk-preheader-hint" className={HINT}>{words.preheaderHint}</p>
        </div>
        <div className="grid gap-1">
          <label htmlFor="tower-desk-body" className={LABEL}>{words.body}</label>
          <KitTextBox className={FIELD} id="tower-desk-body" aria-describedby="tower-desk-body-hint" value={fields.bodyMd} rows={10} onChange={(e) => set("bodyMd")(e.target.value)} />
          <p id="tower-desk-body-hint" className={HINT}>{words.bodyHint}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <KitAct kind="everyday" does={words.saveDoes} told={words.saveTold} line={words.saveLine}>
            <button type="button" disabled={busy} onClick={onSave} className={BTN_SECONDARY}>{words.saveDraft}</button>
          </KitAct>
          <KitAct kind="everyday" does={words.testDoes} told={words.testTold} line={words.testLine}>
            <button type="button" disabled={busy} onClick={onTest} className={BTN_SECONDARY}>{words.sendTest}</button>
          </KitAct>
        </div>
      </div>

      <div className="grid gap-4 border-t border-border pt-5" data-tower-stone="who">
        <AudienceChoice ref={audienceRef} value={choice} onChange={choose} choices={letters?.choices ?? { paths: [], gatherings: [] }} words={words} picked={picked} onPicked={pickApplicants} />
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
        {preview ? (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy} onClick={onCheck} className={BTN_SECONDARY}>{words.checkAgain}</button>
            <span className={HINT}>{words.checkHint}</span>
          </div>
        ) : (
          toDock(
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" disabled={busy} onClick={onCheck} className={BTN_NOTICE}>{words.check}</button>
              <span className={HINT}>{words.checkHint}</span>
            </div>,
          )
        )}
      </div>

      {preview && (
        <div ref={pressRef} className="grid gap-4 border-t border-border pt-5" data-tower-stone="send">
          {block ? (
            <>
              {block.kind !== "nobody" && <div className="space-y-1 text-sm text-foreground" data-tower-reach="">{reachLines}</div>}
              {blocked(block)}
            </>
          ) : when === "at" && !scheduledFor ? (
            <p className="text-sm text-foreground">{words.whenPick}</p>
          ) : (
            // The full consequence panel above the press, as a send to many keeps it: what this does, and who is told.
            // Every number in it is the preview route's own.
            <KitAct
              kind="sends"
              does={
                <span className="block space-y-1">
                  <span className="block">{when === "at" ? words.doesSchedule(whenWords(at)) : words.doesSend(preview.count)}</span>
                  {mail?.rehearsingTo && <span className="block">{words.rehearsing(mail.rehearsingTo)}</span>}
                  {mail?.paused && <span className="block">{words.pausedWaits}</span>}
                  <span className="block">{words.cannotUndo}</span>
                  <span className="block">{words.holds}</span>
                </span>
              }
              told={<span className="block space-y-1" data-tower-reach="">{reachLines}</span>}
            >
              {toDock(
                <button type="button" disabled={busy} onClick={onSend} className={BTN_PRIMARY} data-tower-press="">
                  {when === "at" ? words.scheduleFor(whenWords(at)) : words.sendNow(preview.count)}
                </button>,
              )}
            </KitAct>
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
