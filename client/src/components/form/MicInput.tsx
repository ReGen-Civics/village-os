/**
 * THE STANDARD ONE-LINE FIELD (docs/TEXT_BOXES.md): a drop-in `<input>` with the voice button as a small trailing
 * button. The same props, the same onChange, the same ref.
 *
 * Each finished spoken phrase goes in at the caret, whole, and never replaces a selection (spoken.ts); nothing is sent
 * or saved by speaking. Where voice does not belong (a password, a code, a key, a card or bank number, an email or web
 * address, a phone number, a number, a date: voiceBelongs, below) no button is drawn and the field is the plain input it was.
 * The browser's speech service does the listening; MicButton says where the sound goes. Where the browser cannot
 * listen, MicButton draws nothing.
 */
import { useCallback, useRef, type InputHTMLAttributes, type Ref } from "react";
import LazyMic from "./LazyMic";
import { caretPlaced, speakInto } from "./spoken";
import { useFieldName } from "./fieldName";
import { FOCUS_RING, frameRow, splitField } from "./growRoom";

export { spokenInto } from "./spoken";

export type MicInputProps = InputHTMLAttributes<HTMLInputElement> & {
  ref?: Ref<HTMLInputElement>;
  /** The voice button. On wherever voice belongs (voiceBelongs, below) unless the page says otherwise. */
  mic?: boolean;
  /** Classes for the frame around the field and its button; layout classes on `className` move there by themselves. */
  frameClassName?: string;
};

export default function MicInput({ ref: theirRef, mic = true, frameClassName = "", className = "", onFocus, ...rest }: MicInputProps) {
  const own = useRef<HTMLInputElement | null>(null);
  const setRef = useCallback(
    (node: HTMLInputElement | null) => {
      own.current = node;
      if (typeof theirRef === "function") theirRef(node);
      else if (theirRef && typeof theirRef === "object") (theirRef as { current: HTMLInputElement | null }).current = node;
    },
    [theirRef],
  );
  const fieldName = useFieldName(own);
  const speaks = mic && !rest.disabled && !rest.readOnly && canListen() && voiceBelongs(rest);
  // The frame wears the field's look; the field inside is bare; the mic sits beside the field, never over it
  // (browser-smoke on train 151: a button lying over the field's own box is a field something covers).
  const { outer, look, field, sized } = splitField(className);
  const row = frameRow(outer, sized, "align-middle");
  const heard = (chunk: string) => {
    if (own.current) speakInto(own.current, chunk);
  };
  return (
    <span
      data-text-frame=""
      className={`relative ${row.display} items-center ${row.outer} ${look} ${FOCUS_RING} ${frameClassName}`}
      // A press on the frame's padding puts the caret in the field, as a press on the old field's edge did.
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget || !own.current) return;
        e.preventDefault();
        own.current.focus();
      }}
    >
      <input
        ref={setRef}
        {...rest}
        onFocus={(e) => {
          caretPlaced(e.currentTarget);
          onFocus?.(e);
        }}
        className={`min-w-0 flex-auto border-0 bg-transparent p-0 shadow-none outline-none ${field}`}
      />
      {speaks ? (
        // The button is a finger's 44px; its margins tuck it into the frame's padding, so the field keeps its height.
        // Empty (no way to listen here after all: no engine, and the server does not write words down), it takes no room.
        <span className="-my-2.5 -mr-2 ml-1 flex size-11 shrink-0 items-center justify-center empty:hidden">
          <LazyMic onText={heard} disabled={rest.disabled} fieldName={fieldName} variant="ghost" />
        </span>
      ) : null}
    </span>
  );
}

/**
 * Whether this browser can listen at all: a speech engine, or a recorder for the village's server to write the words
 * down (Firefox has only the recorder; components/form/dictation.ts). Where it has neither, no room is kept for a mic.
 */
function canListen(): boolean {
  return typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window || "MediaRecorder" in window);
}

/**
 * WHERE VOICE DOES NOT BELONG (docs/TEXT_BOXES.md, "Where voice is left out"). A one-line field takes the mic unless
 * it holds something a speech service should never hear or cannot write down: a password, a code, a key or token, a
 * card or bank number, an email address, a web address, a phone number, a number or a date. Read from the field's own
 * type, inputMode, autoComplete and name, so a page never has to remember. scripts/check-text-boxes.mjs exempts the
 * same types, inputModes and autoCompletes from its count.
 */
const NO_VOICE_TYPES = new Set(["password", "email", "url", "number", "tel", "date", "datetime-local", "time", "month", "week", "hidden", "checkbox", "radio", "file", "range", "color", "submit", "button", "reset", "image"]);
const NO_VOICE_MODES = new Set(["numeric", "decimal", "tel", "email", "url", "none"]);
const NO_VOICE_AUTOCOMPLETE = /^(?:one-time-code|email|username|current-password|new-password|tel(?:-.*)?|url|postal-code|cc-.*|bday(?:-.*)?|transaction-amount|webauthn)$/;
/** Words in a field's name or id that mean a secret or a number. */
const NO_VOICE_WORDS = new Set(["password", "pass", "passcode", "passphrase", "otp", "pin", "code", "token", "secret", "key", "apikey", "card", "cvc", "cvv", "iban", "bank", "account", "routing", "swift", "bic", "mnemonic", "wallet"]);

const words = (s: string) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

export function voiceBelongs(field: { type?: string; inputMode?: string; autoComplete?: string; name?: string; id?: string; tabIndex?: number; maxLength?: number }): boolean {
  // Kept off the keyboard path (a honeypot, a field the page fills itself): no button to reach.
  if (field.tabIndex === -1) return false;
  // Four characters or fewer is a code (a currency, a type, initials).
  if (typeof field.maxLength === "number" && field.maxLength > 0 && field.maxLength <= 4) return false;
  if (field.type && NO_VOICE_TYPES.has(field.type)) return false;
  if (field.inputMode && NO_VOICE_MODES.has(field.inputMode)) return false;
  if (field.autoComplete && field.autoComplete.split(/\s+/).some((v) => NO_VOICE_AUTOCOMPLETE.test(v))) return false;
  for (const w of [...words(field.name ?? ""), ...words(field.id ?? "")]) if (NO_VOICE_WORDS.has(w)) return false;
  return true;
}
