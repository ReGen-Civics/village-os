/**
 * A WHOLE CONVERSATION, WRITTEN DOWN AND READ BACK (the lead, 23 Dec 2026). The rules are shared/wholeCall.ts. Two hosts
 * draw these pieces: a conversation's notes (ConversationNotes.tsx) and a card's comments (TeamNotes.tsx).
 *
 * `WholeCallWriter`, THE BOX AND ITS SAVE. It carries no `maxLength`: a browser cuts a paste there and says nothing, and
 * half a call was once saved as a whole one. A long text says its length in a quiet line; past the limit every word
 * stays, the line says how far over it is and what to do, and the save is off. The words wait in this tab as they are
 * written (form/useKept.ts), and leave the box and the tab only when the server has said yes. A host that folds the box
 * away keeps it mounted, so its words stay in it even where the browser has no room for a copy.
 *
 * `WholeCallView`, THE WORDS READ BACK. A short text is drawn whole. A long one is its opening until a press fetches the
 * rest through a door that asks who the reader is again; then every word is in the page, so a search in the page finds
 * it and a copy takes it, and it folds again from its head or its foot.
 *
 * The members' pages have little room left, so the two hosts share these to the last button: one look, one way to ask
 * before something goes, one way to say how long a call was.
 */
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import GrowingTextField from "@/components/form/GrowingTextField";
import { useKept, useStored } from "@/components/form/useKept";
import { BTN_NOTICE, BTN_SECONDARY, FIELD, HINT, LABEL } from "@/components/journey/look";
import { gameFetch } from "@/lib/gameApi";
import { aboutWords, FOLDED_FROM, speakersIn, talkLength, WHOLE_CALL_MAX, type RestOfText } from "@shared/wholeCall";

/** The class each part wears: the member look. A host with classes of its own lays them over these. */
export const LOOK = {
  /** Around the label, the box and its save. */
  field: "grid min-w-0 gap-2",
  label: LABEL,
  box: `min-h-24 w-full min-w-0 ${FIELD}`,
  /** The words read back, with their buttons, one under another. */
  stack: "grid grid-cols-[minmax(0,1fr)] gap-2",
  text: "whitespace-pre-wrap break-words text-foreground",
  /** A quiet line. */
  line: HINT,
  /** Why the save is off. */
  over: "border-l-4 border-destructive pl-3 font-semibold text-foreground",
  /** What did not go through. */
  alert: "text-sm text-destructive",
  row: "flex flex-wrap items-center gap-2",
  button: BTN_SECONDARY,
  /** The way out past the limit. */
  gold: BTN_NOTICE,
};
export type WholeCallLook = Record<keyof typeof LOOK, string>;

/** What became of a save, in the reader's words. */
export interface SaveAnswer {
  ok: boolean;
  words: string;
}
type Save = (words: string) => Promise<SaveAnswer>;

/** About how much talk so many characters hold: "45 minutes", "1.5 hours". */
function useTalk(): (chars: number) => string {
  const { t } = useLingui();
  return (chars) => {
    const { minutes, hours } = talkLength(chars);
    return hours
      ? t({ message: `${hours} hours`, context: "how long a written conversation is, inside a sentence: about 3 hours of talk" })
      : t({ message: `${minutes} minutes`, context: "how long a written conversation is, inside a sentence: about 45 minutes of talk" });
  };
}

/** How long a folded call was, to say after its writer and its day; nothing after a short note, which is all there. */
export function useHowLong(): (rest?: RestOfText) => string {
  const { t } = useLingui();
  const talk = useTalk();
  return (rest) => {
    if (!rest) return "";
    const length = talk(rest.chars);
    return ` · ${t({ message: `about ${length} of talk`, context: "how long a long note or comment is, after its writer and day" })}`;
  };
}

/** Why a save did not go through, by the server's answer (null when none came), and always where the words are now. */
export function useNotSaved(): (res: Response | null) => Promise<SaveAnswer> {
  const { t } = useLingui();
  const why = (status: unknown, code: unknown): string => {
    if (status === 401) return t({ message: "You are signed out, so this did not save. Copy your words first, then sign in again and paste them.", context: "a long note or comment: the save was refused because the sign-in ran out" });
    if (code === "decided") return t({ message: "This application has been decided, so it takes no new notes. Your words are still in the box, to copy.", context: "a long note or comment: the save was refused" });
    if (code === "not_open") return t({ message: "This conversation has not opened yet, so it takes no notes. Your words are still in the box.", context: "a long note or comment: the save was refused" });
    if (status === 429) return t({ message: "That is a lot in a short while, so this did not save. Your words are still in the box. Try again in a few minutes.", context: "a long note or comment: the save was refused" });
    return t({ message: "This did not save. Every word is still in the box. Try again.", context: "a long note or comment: the save failed" });
  };
  return async (res) => ({ ok: false, words: why(res?.status, (await res?.json().catch(() => null))?.error) });
}

/**
 * The words that wait unsaved in a box, for the place that folds it away: what the box holds once it is drawn, and what
 * waits in this tab before that. One card can stand twice on a board, so the tab is asked each time and the box is drawn
 * only when it is opened: the words may have been saved from the other.
 *
 * A closed tab takes them with it, so while a long text waits the browser asks first.
 */
export function useWaiting(place: string, open: boolean): { box: RefObject<HTMLTextAreaElement | null>; waiting: boolean } {
  const box = useRef<HTMLTextAreaElement>(null);
  const stored = useStored(place);
  const waiting = !!(box.current ? box.current.value : stored);
  const watch = open || waiting;
  useEffect(() => {
    if (!watch) return;
    const ask = (e: BeforeUnloadEvent) => {
      if ((box.current?.value ?? stored).length <= FOLDED_FROM) return;
      e.preventDefault();
      // Older engines ask only when this is set.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [watch, stored]);
  return { box, waiting };
}

/** A button that goes off or away takes the focus with it, so it lands on what stands there now; never while somebody writes. */
const land = (el: HTMLElement | null) => {
  if (document.activeElement?.tagName !== "TEXTAREA") el?.focus();
};

export interface WholeCallWriterProps {
  /** Where its words wait while they are not saved, and the box itself: the host's `useWaiting`. */
  place: string;
  box: RefObject<HTMLTextAreaElement | null>;
  label: ReactNode;
  saveLabel: string;
  onSave: Save;
  /** Past the limit: what to do with the rest, in words. */
  wayOut: string;
  /** Past the limit, where the place takes files: the whole of it as one, in one press. */
  asFile?: Save;
  /** The marks tests and scripts find the box and its save by. */
  boxMark?: Record<`data-${string}`, string>;
  saveMark?: Record<`data-${string}`, string>;
  cls?: WholeCallLook;
}

export function WholeCallWriter({ place, box, label, saveLabel, onSave, wayOut, asFile, boxMark, saveMark, cls = LOOK }: WholeCallWriterProps) {
  const { t, i18n } = useLingui();
  const talk = useTalk();
  const id = useId();
  const [text, setText] = useKept(place, "");
  const kept = useStored(place);
  const [before] = useState(text);
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<SaveAnswer | null>(null);
  const over = text.trim().length - WHOLE_CALL_MAX;
  // The reason belongs to the box and to its save, for somebody who cannot see that they stand together.
  const why = over > 0 ? `${id}-over` : undefined;
  // Counted a moment behind the typing, so a key never waits on 200,000 characters.
  const settled = useDeferredValue(text);
  const long = settled.length > FOLDED_FROM;
  const words = useMemo(() => i18n.number(aboutWords(settled)), [settled, i18n]);
  const length = talk(settled.length);

  const send = async (how: Save) => {
    setSending(true);
    setSaid(null);
    const answer = await how(text);
    setSending(false);
    setSaid(answer);
    // What was written while it saved is not saved: it stays.
    if (answer.ok) setText((now) => (now.startsWith(text) ? now.slice(text.length).trimStart() : now));
  };

  return (
    <div className={cls.field} data-text-whole="">
      <label htmlFor={id} className={cls.label}>
        {label}
      </label>
      <GrowingTextField
        ref={box}
        id={id}
        className={cls.box}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (said?.ok) setSaid(null);
        }}
        aria-describedby={why}
        {...boxMark}
      />
      {before && text === before ? (
        <p className={cls.line}>{t({ message: "These are your words from before. They are not saved yet.", context: "a long note or comment: the box opened on what was written before a reload" })}</p>
      ) : null}
      {why ? (
        <p id={why} className={cls.over}>
          {t({ message: `Too long to save, by ${plural(over, { one: "# character", other: "# characters" })}. Every word is still here.`, context: "a long note or comment past its limit: nothing was cut" })} {wayOut}
        </p>
      ) : long ? (
        <p className={cls.line}>{t({ message: `About ${words} words, some ${length} of talk.`, context: "under a long note or comment while it is written" })}</p>
      ) : null}
      {long && !kept ? (
        <p className={cls.line}>{t({ message: "This browser cannot keep a copy while you write. Save before you close or reload this page.", context: "a long note or comment: the browser's storage is full or closed" })}</p>
      ) : null}
      {/* Said once when it goes over, for a screen reader: the line above changes with every key. */}
      <span className="sr-only" role="status">
        {why ? t({ message: "Too long to save. Nothing was cut.", context: "a long note or comment past its limit, read aloud once" }) : ""}
      </span>
      <div className={cls.row}>
        {why && asFile ? (
          <button type="button" className={cls.gold} disabled={sending} onClick={() => void send(asFile)}>
            {t({ message: "Keep it as a transcript file", context: "conversation notes: one press saves a text past the limit as a file" })}
          </button>
        ) : null}
        <button type="button" className={cls.button} disabled={sending || !!why || !text.trim()} aria-describedby={why} onClick={() => void send(onSave)} {...saveMark}>
          {sending ? t({ message: "Saving…", context: "a long note or comment: while it saves" }) : saveLabel}
        </button>
      </div>
      {said ? (
        <p ref={land} tabIndex={-1} role={said.ok ? "status" : "alert"} className={said.ok ? cls.line : cls.alert}>
          {said.words}
        </p>
      ) : null}
    </div>
  );
}

/** The whole text, each speaker's name a little stronger so the eye finds who is talking. Not one character changes. */
function spoken(text: string): ReactNode[] {
  const { parts, names } = speakersIn(text);
  return parts.map((p, i) => (names.has(p) ? <b key={i} className="font-semibold">{p}</b> : p));
}

/** `name` says whose words these are, for a screen reader that lists the page's buttons. */
export function WholeCallView({ body, rest, name, cls = LOOK }: { body: string; rest?: RestOfText; name: string; cls?: WholeCallLook }) {
  const { t } = useLingui();
  const [whole, setWhole] = useState("");
  const [state, setState] = useState<"folded" | "opening" | "failed" | "open">("folded");
  const [copied, setCopied] = useState("");
  const words = useRef<HTMLParagraphElement>(null);
  if (!rest) return <p className={cls.text}>{body}</p>;

  // Focus goes where the eye goes: to the words, which stand still as they open, and come back into sight when they fold
  // from their foot, screens below.
  const show = (next: "folded" | "open") => {
    setState(next);
    requestAnimationFrame(() => words.current?.focus({ preventScroll: next === "open" }));
  };
  const open = async () => {
    // Held here and never by switching the button off, which would drop a keyboard's focus while the words are fetched.
    if (state === "opening") return;
    if (!whole) {
      setState("opening");
      const got = await gameFetch(rest.href, { method: "GET", cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (!got?.body) return setState("failed");
      setWhole(got.body);
    }
    show("open");
  };
  const fold = () => {
    setCopied("");
    show("folded");
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(whole);
      setCopied(t({ message: "Copied.", context: "a long note or comment: every word is on the clipboard" }));
    } catch {
      setCopied(t({ message: "Your browser did not copy it. Select the words and copy them by hand.", context: "a long note or comment: the clipboard refused" }));
    }
  };

  const less = t({ message: "Show less", context: "a long note or comment, open: back to its first lines" });
  const more = t({ message: "Read the rest", context: "a long note or comment: opens the whole of it in place" });
  const isOpen = state === "open";
  return (
    <div className={cls.stack}>
      {isOpen ? (
        <div className={cls.row}>
          <button type="button" className={cls.button} onClick={fold}>
            {less}
          </button>
          <button type="button" className={cls.button} onClick={() => void copy()}>
            {t({ message: "Copy it all", context: "a long note or comment, open: every word to the clipboard" })}
          </button>
          <span role="status" className={cls.line}>
            {copied}
          </span>
        </div>
      ) : null}
      <p ref={words} tabIndex={-1} className={cls.text}>
        {isOpen ? spoken(whole) : body}
      </p>
      <div className={cls.row}>
        <button type="button" className={cls.button} aria-expanded={isOpen} aria-label={isOpen ? undefined : `${more}: ${name}`} onClick={isOpen ? fold : () => void open()}>
          {isOpen ? less : state === "opening" ? t({ message: "Opening…", context: "a long note or comment: while the whole of it is fetched" }) : more}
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

/** Your own words come off for good, so it is asked once: a note, or a comment, may hold a whole call. */
export function AskOnce({ label, busy, onYes, cls = LOOK }: { label: ReactNode; busy: boolean; onYes: () => void; cls?: WholeCallLook }) {
  const { t } = useLingui();
  const [asking, setAsking] = useState(false);
  return (
    <div className={cls.row}>
      {asking ? (
        <>
          <span ref={land} tabIndex={-1} className={cls.line}>
            {t({ message: "Take this off for good?", context: "conversation notes: confirm before deleting" })}
          </span>
          <button type="button" className={cls.button} disabled={busy} onClick={onYes}>
            {t({ message: "Yes, take it off", context: "conversation notes: confirm the delete" })}
          </button>
          <button type="button" className={cls.button} onClick={() => setAsking(false)}>
            {t({ message: "Keep it", context: "conversation notes: cancel the delete" })}
          </button>
        </>
      ) : (
        <button type="button" className={cls.button} disabled={busy} onClick={() => setAsking(true)}>
          {label}
        </button>
      )}
    </div>
  );
}
