/**
 * THE DESK: one place to write to the village from (design/TOWER.md 2.4). The Tower's door opens on it, already
 * open, fields empty, the cursor in the subject.
 *
 * Over the existing letter routes only (comms/lettersApi.ts, unchanged): a draft is the same letter row the Letters
 * room writes, and the Letters room keeps its own composer exactly as it is.
 *
 * Nothing here saves by itself. The words are local fields until a person presses Save the draft or Send me a test,
 * so a guide that fills them has saved nothing and sent nothing.
 */
import { useRef, useState } from "react";
import { LETTER_LIMITS, type LetterAudience } from "@shared/comms/letters";
import { BTN_SECONDARY, CARD_FEATURED, EYEBROW, FIELD, H2, HINT, LABEL, LEDE } from "@/components/journey/look";
import Trail from "@/components/journey/Trail";
import { createLetter, saveLetter, testLetter, type LetterInput } from "@/components/admin/comms/lettersApi";
import type { TowerWords } from "./towerWords";

export interface DeskFields {
  subject: string;
  preheader: string;
  bodyMd: string;
}

export const EMPTY_FIELDS: DeskFields = { subject: "", preheader: "", bodyMd: "" };

export default function WriteDesk({ password, words }: { password: string; words: TowerWords }) {
  const [fields, setFields] = useState<DeskFields>(EMPTY_FIELDS);
  const [id, setId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const subjectRef = useRef<HTMLInputElement>(null);
  const audience: LetterAudience = { kind: "members" };

  const set = (k: keyof DeskFields) => (v: string) => setFields((f) => ({ ...f, [k]: v }));

  /** Save what is on screen, and answer the letter's id. */
  async function save(): Promise<string | null> {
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
    setBusy(true);
    setNote("");
    try {
      await what();
    } finally {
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

  return (
    <section aria-labelledby="tower-desk" className={`${CARD_FEATURED} space-y-5`} data-tower-desk="">
      <div className="space-y-1">
        <p className={EYEBROW}>{words.trail[0]}</p>
        <h2 id="tower-desk" className={H2}>{words.heading}</h2>
        <p className={LEDE}>{words.lede}</p>
      </div>
      <Trail labels={words.trail} step={0} reached={0} onGo={() => subjectRef.current?.focus()} barLabel={words.trailLabel} />

      <div className="grid gap-4" data-tower-stone="words">
        <label className="grid gap-1">
          <span className={LABEL}>{words.subject}</span>
          <input ref={subjectRef} autoFocus value={fields.subject} maxLength={LETTER_LIMITS.subject} onChange={(e) => set("subject")(e.target.value)} className={FIELD} />
        </label>
        <div className="grid gap-1">
          <label htmlFor="tower-desk-preheader" className={LABEL}>{words.preheader}</label>
          <input id="tower-desk-preheader" aria-describedby="tower-desk-preheader-hint" value={fields.preheader} maxLength={LETTER_LIMITS.preheader} onChange={(e) => set("preheader")(e.target.value)} className={FIELD} />
          <p id="tower-desk-preheader-hint" className={HINT}>{words.preheaderHint}</p>
        </div>
        <div className="grid gap-1">
          <label htmlFor="tower-desk-body" className={LABEL}>{words.body}</label>
          <textarea id="tower-desk-body" aria-describedby="tower-desk-body-hint" value={fields.bodyMd} rows={10} onChange={(e) => set("bodyMd")(e.target.value)} className={`${FIELD} font-mono`} />
          <p id="tower-desk-body-hint" className={HINT}>{words.bodyHint}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={onSave} className={BTN_SECONDARY}>{words.saveDraft}</button>
          <button type="button" disabled={busy} onClick={onTest} className={BTN_SECONDARY}>{words.sendTest}</button>
        </div>
      </div>

      {problems.length > 0 && (
        <ul role="alert" className="rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      <p role="status" aria-live="polite" className="text-sm text-foreground">{note}</p>
    </section>
  );
}
