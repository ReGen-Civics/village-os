/**
 * A WHOLE CONVERSATION, WRITTEN DOWN AND READ BACK (the lead, 23 Dec 2026). The rules are shared/wholeCall.ts. Two hosts
 * draw these pieces, each in its own classes: a conversation's notes (ConversationNotes.tsx) and a card's comments
 * (TeamNotes.tsx).
 *
 * `WholeCallWriter`, THE BOX AND ITS SAVE. It carries no `maxLength`: a browser cuts a paste there and says nothing, and
 * half a call was once saved as a whole one. A long text says its length in a quiet line; past the limit every word
 * stays, the line says how far over it is and what to do, and the save is off. The words are kept in this tab as they
 * are written (`draftKey`), and leave the box and the tab only when the server has said yes.
 *
 * `WholeCallView`, THE WORDS READ BACK. A short text is drawn whole. A long one is its opening until a press fetches the
 * rest through a door that asks who the reader is again; then every word is in the page, so a search in the page finds
 * it and a copy takes it, and it folds again from its head or its foot.
 */
import { memo, useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import GrowingTextField from "@/components/form/GrowingTextField";
import { draftKeyFor, readDraft, writeDraft } from "@/components/chat/chatDraft";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { gameFetch } from "@/lib/gameApi";
import { aboutWords, FOLDED_FROM, readWholeCall, speakersIn, talkLength, type RestOfText } from "@shared/wholeCall";

/** The classes each host dresses the pieces in. */
export interface WholeCallClasses {
  /** The opened words with their buttons, one under another. */
  stack: string;
  /** The words, read back. */
  text: string;
  /** A quiet line. */
  line: string;
  /** Why the save is off. */
  over: string;
  /** What did not go through. */
  alert: string;
  /** A row of buttons, one button, and the one that is the way out past the limit. */
  row: string;
  button: string;
  gold: string;
}

/** What became of a save, in the reader's words. */
export interface SaveAnswer {
  ok: boolean;
  words: string;
}

/** About how much talk so many characters hold: "45 minutes", "1½ hours". */
export function useTalk(): (chars: number) => string {
  const { t } = useLingui();
  return (chars) => {
    const { unit, n } = talkLength(chars);
    const count = Number.isInteger(n) ? String(n) : `${Math.floor(n)}½`;
    return unit === "minutes"
      ? t({ message: `${count} minutes`, context: "how long a written conversation is, inside a sentence: about 45 minutes of talk" })
      : t({ message: `${count} hours`, context: "how long a written conversation is, inside a sentence: about 3 hours of talk" });
  };
}

/** Where one box's words are kept in this tab, as GrowingTextField's own keeper names it. Null for nobody signed in. */
function useDraftSlot(draftKey: string): string | null {
  return draftKeyFor(useOptionalAuth()?.user?.id, `field:${draftKey}`);
}

/**
 * What a host keeps for one box: the words, while the box itself is folded away; whether any wait there unsaved; and
 * whether some already did when the page was drawn (a reload), so a folded place can say so and open on them.
 *
 * The copy lives in this tab, and a closed tab takes it. So while a long text waits, the browser asks before the tab goes.
 */
export function useHeldWords(draftKey: string): { held: RefObject<string>; waiting: boolean; setWaiting: (waiting: boolean) => void; unsaved: boolean } {
  const slot = useDraftSlot(draftKey);
  const held = useRef("");
  const words = useCallback(() => held.current || (slot ? readDraft(slot) : ""), [slot]);
  const unsaved = useMemo(() => !!words(), [words]);
  const [waiting, setWaiting] = useState(unsaved);
  useEffect(() => {
    if (unsaved) setWaiting(true);
  }, [unsaved]);
  useEffect(() => {
    if (!waiting) return;
    const ask = (e: BeforeUnloadEvent) => {
      if (words().length <= FOLDED_FROM) return;
      e.preventDefault();
      // Older engines ask only when this is set.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [waiting, words]);
  // Asked again as it is drawn: one card can stand twice on a board, and the words may have been saved from the other.
  return { held, waiting: waiting && !!words(), setWaiting, unsaved };
}

/** Why a save did not go through, by the server's code, and always where the words are now. */
export function useNotSaved(): (status: number, code: unknown) => string {
  const { t } = useLingui();
  return (status, code) => {
    if (status === 401) return t({ message: "You are signed out, so this did not save. Copy your words first, then sign in again and paste them.", context: "a long note or comment: the save was refused because the sign-in ran out" });
    if (code === "decided") return t({ message: "This application has been decided, so it takes no new notes. Your words are still in the box, to copy.", context: "a long note or comment: the save was refused" });
    if (code === "not_open") return t({ message: "This conversation has not opened yet, so it takes no notes. Your words are still in the box.", context: "a long note or comment: the save was refused" });
    if (status === 429) return t({ message: "That is a lot in a short while, so this did not save. Your words are still in the box. Try again in a few minutes.", context: "a long note or comment: the save was refused" });
    return t({ message: "This did not save. Every word is still in the box. Try again.", context: "a long note or comment: the save failed" });
  };
}

export interface WholeCallWriterProps {
  /** The words, held by the host while this box is folded away, so closing it never drops them. */
  held: RefObject<string>;
  draftKey: string;
  label: ReactNode;
  labelClass: string;
  /** Around the label, the box and its save. */
  fieldClass: string;
  boxClass?: string;
  /** The marks tests and scripts find the box and its save by. */
  boxMark: Record<`data-${string}`, string>;
  saveMark?: Record<`data-${string}`, string>;
  saveLabel: string;
  onSave: (words: string) => Promise<SaveAnswer>;
  /** Past the limit: what to do with the rest, in words. */
  wayOut: string;
  /** Past the limit, where the place takes files: the whole of it in one press. */
  asFile?: { label: string; send: (words: string) => Promise<SaveAnswer> };
  /** Told when the box starts or stops holding words that are not saved. */
  onWaiting?: (waiting: boolean) => void;
  busy?: boolean;
  cls: WholeCallClasses;
}

export function WholeCallWriter({ held, draftKey, label, labelClass, fieldClass, boxClass, boxMark, saveMark, saveLabel, onSave, wayOut, asFile, onWaiting, busy = false, cls }: WholeCallWriterProps) {
  const { t, i18n } = useLingui();
  const talk = useTalk();
  const id = useId();
  const slot = useDraftSlot(draftKey);
  // Words kept from before a reload or a lost connection: the box opens on them and says they are not saved.
  const [before] = useState(() => (held.current || !slot ? "" : readDraft(slot)));
  const [text, setText] = useState(held.current || before);
  const [kept, setKept] = useState(true);
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<SaveAnswer | null>(null);
  const saveRow = useRef<HTMLDivElement>(null);
  const saidRef = useRef<HTMLParagraphElement>(null);
  const sayIt = useRef(false);
  // The button just pressed goes off, and focus with it: it goes to the answer, never back into the box, which would
  // raise a phone's keyboard over what was said.
  useLayoutEffect(() => {
    if (said && sayIt.current) saidRef.current?.focus();
    sayIt.current = false;
  }, [said]);

  const read = readWholeCall(text);
  const over = !read.ok && read.error === "too_long" ? read.over : 0;
  // Counted a moment behind the typing, so a key never waits on 200,000 characters.
  const settled = useDeferredValue(text);
  const long = settled.length > FOLDED_FROM;
  const words = useMemo(() => (long ? i18n.number(aboutWords(settled)) : ""), [long, settled, i18n]);
  const length = talk(settled.length);

  const waiting = !!text.trim();
  useEffect(() => onWaiting?.(waiting), [waiting, onWaiting]);

  const change = (next: string) => {
    held.current = next;
    setText(next);
    if (said?.ok) setSaid(null);
  };

  const send = async (how: (words: string) => Promise<SaveAnswer>) => {
    const sent = text;
    setSending(true);
    setSaid(null);
    const answer = await how(sent);
    setSending(false);
    sayIt.current = document.activeElement?.id !== id;
    setSaid(answer);
    if (!answer.ok) return;
    // What was written while it saved is not saved: it stays. The box may be folded away by now, so the tab's copy and
    // the host are told here as well.
    const now = held.current;
    const left = now.startsWith(sent) ? now.slice(sent.length).trimStart() : now;
    held.current = left;
    setText(left);
    if (slot) writeDraft(slot, left);
    onWaiting?.(!!left);
  };

  return (
    <div className={fieldClass} data-long-writer={over ? "over" : long ? "long" : "short"}>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <GrowingTextField id={id} className={boxClass} value={text} onChange={(e) => change(e.target.value)} draftKey={draftKey} onDraftKept={setKept} saveRow={saveRow} aria-describedby={over ? `${id}-over` : undefined} {...boxMark} />
      {before && text === before ? (
        <p className={cls.line} data-long-before="">
          {t({ message: "These are your words from before. They are not saved yet.", context: "a long note or comment: the box opened on what was written before a reload" })}
        </p>
      ) : null}
      {over ? (
        <p id={`${id}-over`} className={cls.over} data-long-over={over}>
          {t({ message: `Too long to save, by ${plural(over, { one: "# character", other: "# characters" })}. Every word is still here.`, context: "a long note or comment past its limit: nothing was cut" })} {wayOut}
        </p>
      ) : long ? (
        <p className={cls.line} data-long-length="">
          {t({ message: `About ${words} words, some ${length} of talk.`, context: "under a long note or comment while it is written" })}
        </p>
      ) : null}
      {long && !kept ? (
        <p className={cls.line} data-long-unkept="">
          {t({ message: "This browser cannot keep a copy while you write. Save before you close or reload this page.", context: "a long note or comment: the browser's storage is full or closed" })}
        </p>
      ) : null}
      {/* Said once when it goes over, for a screen reader: the line above changes with every key. */}
      <span className="sr-only" role="status">
        {over ? t({ message: "Too long to save. Nothing was cut.", context: "a long note or comment past its limit, read aloud once" }) : ""}
      </span>
      <div ref={saveRow} className={cls.row}>
        {over && asFile ? (
          <button type="button" className={cls.gold} disabled={busy || sending} onClick={() => void send(asFile.send)} data-long-as-file="">
            {asFile.label}
          </button>
        ) : null}
        <button type="button" className={cls.button} disabled={busy || sending || !read.ok} aria-describedby={over ? `${id}-over` : undefined} onClick={() => void send(onSave)} {...saveMark}>
          {sending ? t({ message: "Saving…", context: "a long note or comment: while it saves" }) : saveLabel}
        </button>
      </div>
      {said?.words ? (
        <p ref={saidRef} tabIndex={-1} role={said.ok ? "status" : "alert"} className={said.ok ? cls.line : cls.alert} data-long-said={said.ok ? "saved" : "failed"}>
          {said.words}
        </p>
      ) : null}
    </div>
  );
}

/** The whole text, each speaker's name a little stronger so the eye finds who is talking. Not one character changes. */
const Spoken = memo(function Spoken({ text }: { text: string }) {
  const parts = useMemo(() => speakersIn(text), [text]);
  return <>{parts.map((p, i) => (p.name ? <b key={i} className="font-semibold">{p.text}</b> : p.text))}</>;
});

/** `name` says whose words these are, for a screen reader that lists the page's buttons. */
export const WholeCallView = memo(function WholeCallView({ body, rest, name, cls }: { body: string; rest?: RestOfText; name: string; cls: WholeCallClasses }) {
  const { t } = useLingui();
  const [whole, setWhole] = useState<string | null>(null);
  const [state, setState] = useState<"folded" | "opening" | "failed" | "open">("folded");
  const [copied, setCopied] = useState<boolean | null>(null);
  const wordsRef = useRef<HTMLParagraphElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const go = useRef<"words" | "opener" | null>(null);
  // Focus goes where the eye goes: to the words when they open, and back to the button they opened from, which also
  // brings the note into sight after a fold from its foot, screens below.
  useLayoutEffect(() => {
    if (go.current === "words") wordsRef.current?.focus({ preventScroll: true });
    if (go.current === "opener") openerRef.current?.focus();
    go.current = null;
  }, [state]);

  if (!rest) return <p className={cls.text}>{body}</p>;

  const open = async () => {
    if (state === "opening") return;
    if (whole === null) {
      setState("opening");
      const got = await gameFetch(rest.href, { method: "GET", cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (typeof got?.body !== "string") return setState("failed");
      setWhole(got.body);
    }
    go.current = "words";
    setState("open");
  };
  const fold = () => {
    go.current = "opener";
    setCopied(null);
    setState("folded");
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(whole ?? "");
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const foldWords = t({ message: "Show less", context: "a long note or comment, open: back to its first lines" });
  const readWords = t({ message: "Read the rest", context: "a long note or comment: opens the whole of it in place" });
  if (state !== "open" || whole === null) {
    return (
      <div className={cls.stack} data-long-text={state}>
        <p className={cls.text}>{body}</p>
        <div className={cls.row}>
          <button ref={openerRef} type="button" className={cls.button} aria-busy={state === "opening"} aria-expanded={false} aria-label={`${readWords}: ${name}`} onClick={() => void open()} data-long-open="">
            {state === "opening" ? t({ message: "Opening…", context: "a long note or comment: while the whole of it is fetched" }) : readWords}
          </button>
        </div>
        {state === "failed" ? (
          <p role="alert" className={cls.alert}>
            {t({ message: "The rest did not open. Try again.", context: "a long note or comment: the whole of it did not arrive" })}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div className={cls.stack} data-long-text="open">
      <div className={cls.row}>
        <button type="button" className={cls.button} onClick={fold} data-long-fold="head">
          {foldWords}
        </button>
        <button type="button" className={cls.button} onClick={() => void copy()} data-long-copy="">
          {t({ message: "Copy it all", context: "a long note or comment, open: every word to the clipboard" })}
        </button>
        <span role="status" className={cls.line}>
          {copied === null
            ? ""
            : copied
              ? t({ message: "Copied.", context: "a long note or comment: every word is on the clipboard" })
              : t({ message: "Your browser did not copy it. Select the words and copy them by hand.", context: "a long note or comment: the clipboard refused" })}
        </span>
      </div>
      <p ref={wordsRef} tabIndex={-1} className={cls.text} data-long-words="">
        <Spoken text={whole} />
      </p>
      <div className={cls.row}>
        <button type="button" className={cls.button} onClick={fold} data-long-fold="foot">
          {foldWords}
        </button>
      </div>
    </div>
  );
});
