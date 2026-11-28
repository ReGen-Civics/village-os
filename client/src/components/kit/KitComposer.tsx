/**
 * THE COMPOSER AND THE GROWING TEXT BOX: one shared piece, two shapes (PASS-2, 28 Nov 2026).
 *
 * Built FROM the app's one composer, ChatComposer (components/chat/ChatComposer.tsx, #1885), so there stays one:
 *
 * - KitComposer: the chat shape. The box, the microphone, and a Send that names its act ("Ask Scarlet"), waiting while
 *   the box is empty. The draft is kept per place and per person (useChatDraft).
 * - KitTextBox: the plain free-text shape. The microphone at the box's corner, no Send, Enter adds a line. The draft is
 *   the form's (value, onChange), or kept per place when the caller names one.
 * - KitInput: one line of free words with the microphone at its corner, where voice may go (voiceRule.ts).
 * - KitChat: a holder for a conversation and its composer. The conversation scrolls on its own and always keeps a
 *   third of the holder.
 *
 * Every shape: one or two lines when empty, growing line by line to two thirds of whatever holds it (growth.ts), then
 * scrolling inside itself with the newest line in view. Text is body size (1rem) everywhere, never smaller. Speaking
 * never sends, saves or submits: the words land in the box and wait.
 */
import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode, type RefObject } from "react";
import ChatComposer from "@/components/chat/ChatComposer";
import { useChatDraft } from "@/components/chat/chatDraft";
import MicButton from "@/components/MicButton";
import { appendSpoken } from "@/components/journal/GrowingTextarea";
import { measureCeiling } from "./growth";
import { MIC_MARKS, useVoiceFirstUse, VoiceFirstUse } from "./KitVoice";
import { voiceAllowed } from "./voiceRule";

/** The box's look: the composer's field at body size on every device, and growth that moves only where motion is welcome. */
export const KIT_FIELD_CLASS =
  "rounded-xl border border-border bg-background px-3 py-2.5 text-base leading-6 text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 motion-safe:transition-[height] motion-safe:duration-100";
/** Send with its words on it (BTN_PRIMARY's gold). */
export const KIT_SEND_CLASS =
  "inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-notice px-4 text-base font-semibold text-background hover:bg-notice/90 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** What a send may answer: false keeps the draft (it did not go), anything else clears it. */
export type KitSendResult = void | boolean | Promise<void | boolean>;

export interface KitComposerProps {
  /** The place this composer belongs to ("admin:store", "guide"): the draft is kept per place and per person. */
  place: string;
  /** The box's name, read aloud (shown when `showLabel`). */
  label: string;
  showLabel?: boolean;
  /** Send's words, naming its act: "Ask Scarlet", "Send to 42 people now". */
  sendLabel: string;
  /** Called with the words. Return false (or a promise of false) to keep the draft; a throw keeps it too. */
  onSend: (text: string) => KitSendResult;
  placeholder?: string;
  /** A reply is on its way: Send waits. */
  busy?: boolean;
  disabled?: boolean;
  maxLength?: number;
  /** The brief and quiet setting of the speaking dial (components/admin/garden/speaking.tsx): the first-use line is short. */
  brief?: boolean;
  /** Whatever holds the composer (a side panel, a dialog). Left out, the window. */
  holder?: RefObject<HTMLElement | null>;
  /** The conversation above, which keeps a third of the holder. */
  conversation?: RefObject<HTMLElement | null>;
  /** Changes when the conversation changes (its length). */
  follow?: unknown;
  id?: string;
  className?: string;
}

/** Hands the words over and clears the draft unless the send says it did not go. */
async function handOver(text: string, onSend: (text: string) => KitSendResult, clear: () => void) {
  try {
    const result = await onSend(text);
    if (result !== false) clear();
  } catch {
    // It did not go: the words stay in the box.
  }
}

export function KitComposer({
  place,
  label,
  showLabel = false,
  sendLabel,
  onSend,
  placeholder,
  busy,
  disabled,
  maxLength,
  brief = false,
  holder,
  conversation,
  follow,
  id,
  className = "",
}: KitComposerProps) {
  const own = useId();
  const boxId = id ?? `kit-composer-${own}`;
  const [draft, setDraft] = useChatDraft(`kit:${place}`);
  const box = useRef<HTMLTextAreaElement>(null);
  const voice = useVoiceFirstUse(brief);
  const told = `${boxId}-voice`;
  return (
    <div className={className} data-kit-composer="chat">
      <ChatComposer
        id={boxId}
        value={draft}
        onChange={setDraft}
        onSend={() => void handOver(draft, onSend, () => setDraft(""))}
        label={label}
        labelClassName={showLabel ? "mb-1 block text-sm font-semibold text-foreground" : "sr-only"}
        placeholder={placeholder}
        maxLength={maxLength}
        busy={busy}
        disabled={disabled}
        sendLabel={sendLabel}
        sendText={sendLabel}
        sendClassName={KIT_SEND_CLASS}
        fieldClassName={KIT_FIELD_CLASS}
        inputRef={box}
        minRows={1}
        follow={follow}
        ceiling={(below) => measureCeiling(holder?.current, box.current, conversation?.current, below)}
        micMarks={MIC_MARKS}
        onListen={voice.onListen}
        fieldProps={voice.line ? { "aria-describedby": told } : undefined}
      />
      <VoiceFirstUse line={voice.line} id={told} />
    </div>
  );
}

export interface KitTextBoxProps {
  /** The field's name, shown above it unless `hideLabel`. */
  label: ReactNode;
  hideLabel?: boolean;
  /** The form's value; with `onChange` the form keeps the words. */
  value?: string;
  onChange?: (next: string) => void;
  /** Without value/onChange: the place whose draft this is, kept per person. */
  place?: string;
  placeholder?: string;
  /** Rows when empty: one or two (default two). */
  minRows?: 1 | 2;
  maxLength?: number;
  disabled?: boolean;
  /** These decide whether the microphone may sit here (voiceRule.ts): a number-only or secret field gets none. */
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  autoComplete?: string;
  name?: string;
  brief?: boolean;
  /** Whatever holds the box (a dialog, a side panel). Left out, the window. */
  holder?: RefObject<HTMLElement | null>;
  id?: string;
  className?: string;
  "aria-describedby"?: string;
}

export function KitTextBox({
  label,
  hideLabel = false,
  value,
  onChange,
  place,
  placeholder,
  minRows = 2,
  maxLength,
  disabled,
  inputMode,
  autoComplete,
  name,
  brief = false,
  holder,
  id,
  className = "",
  "aria-describedby": describedBy,
}: KitTextBoxProps) {
  const own = useId();
  const boxId = id ?? `kit-text-${own}`;
  const [draft, setDraft] = useChatDraft(`kit:${place ?? ""}`);
  const controlled = value !== undefined && onChange !== undefined;
  const words = controlled ? value : place ? draft : "";
  const setWords = controlled ? onChange : place ? setDraft : () => {};
  const box = useRef<HTMLTextAreaElement>(null);
  const voice = useVoiceFirstUse(brief);
  const told = `${boxId}-voice`;
  const mic = voiceAllowed({ inputMode, autoComplete, name, id: boxId });
  return (
    <div className={className} data-kit-composer="field">
      <ChatComposer
        shape="field"
        id={boxId}
        value={words}
        onChange={setWords}
        label={label}
        labelClassName={hideLabel ? "sr-only" : "mb-1 block text-sm font-semibold text-foreground"}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={disabled}
        sendLabel=""
        fieldClassName={KIT_FIELD_CLASS}
        inputRef={box}
        minRows={minRows}
        mic={mic}
        ceiling={(below) => measureCeiling(holder?.current, box.current, undefined, below)}
        micMarks={MIC_MARKS}
        onListen={voice.onListen}
        fieldProps={{
          inputMode,
          autoComplete,
          name,
          "aria-describedby": [describedBy, voice.line ? told : ""].filter(Boolean).join(" ") || undefined,
        }}
      />
      <VoiceFirstUse line={voice.line} id={told} />
    </div>
  );
}

export interface KitInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  value: string;
  onChange: (next: string) => void;
  /** The field's name, read aloud and shown unless `hideLabel`. */
  label: ReactNode;
  hideLabel?: boolean;
  brief?: boolean;
}

/** One line of words. The microphone sits at its corner only where voice may go (voiceRule.ts). */
export function KitInput({ value, onChange, label, hideLabel = false, brief = false, className = "", id, ...rest }: KitInputProps) {
  const own = useId();
  const fieldId = id ?? `kit-input-${own}`;
  const latest = useRef(value);
  latest.current = value;
  const voice = useVoiceFirstUse(brief);
  const told = `${fieldId}-voice`;
  const mic = voiceAllowed({ type: rest.type ?? "text", autoComplete: rest.autoComplete, inputMode: rest.inputMode, name: rest.name, id: fieldId });
  return (
    <div className={className} data-kit-input="">
      <label htmlFor={fieldId} className={hideLabel ? "sr-only" : "mb-1 block text-sm font-semibold text-foreground"}>
        {label}
      </label>
      <div className="relative">
        <input
          {...rest}
          id={fieldId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={[rest["aria-describedby"], voice.line ? told : ""].filter(Boolean).join(" ") || undefined}
          className={`min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${mic ? "pr-14" : ""}`}
        />
        {mic ? (
          <MicButton
            className="absolute right-0 top-0"
            disabled={rest.disabled}
            onText={(chunk) => {
              const next = appendSpoken(latest.current, chunk);
              latest.current = next;
              onChange(next);
            }}
            marks={MIC_MARKS}
            onListen={voice.onListen}
          />
        ) : null}
      </div>
      <VoiceFirstUse line={voice.line} id={told} />
    </div>
  );
}

export interface KitChatProps {
  /** What sits above the conversation (her greeting for this screen). */
  head?: ReactNode;
  /** The conversation. */
  children: ReactNode;
  /** The composer at the foot. Its holder and conversation are this chat's own. */
  composer: Omit<KitComposerProps, "holder" | "conversation">;
  /** The conversation's name, read aloud ("Your conversation with Scarlet"). */
  conversationLabel: string;
  className?: string;
}

/**
 * A conversation with its composer pinned to the foot. Fills its parent's height: put it in something with a height
 * (the side panel, a dialog). The conversation scrolls on its own, follows the newest message, and keeps a third.
 */
export function KitChat({ head, children, composer, conversationLabel, className = "" }: KitChatProps) {
  const holder = useRef<HTMLDivElement>(null);
  const talk = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = talk.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [composer.follow]);
  return (
    <div ref={holder} data-kit-chat="" className={`flex h-full min-h-0 flex-col gap-3 ${className}`}>
      {head ? <div data-kit-chat-head="">{head}</div> : null}
      <div ref={talk} data-kit-conversation="" role="log" aria-label={conversationLabel} className="min-h-[33.34%] flex-1 overflow-y-auto">
        {children}
      </div>
      <KitComposer {...composer} holder={holder} conversation={talk} />
    </div>
  );
}
