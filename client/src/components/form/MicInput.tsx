/**
 * THE STANDARD ONE-LINE FIELD (docs/TEXT_BOXES.md): a drop-in `<input>` with the voice button as a small trailing
 * button. The same props, the same onChange, the same ref.
 *
 * Each finished spoken phrase goes in at the caret, whole, and never replaces a selection (spoken.ts); nothing is sent
 * or saved by speaking. Where voice does not belong (a password, a code, a key, a card or bank number, an email or web
 * address, a phone number, a number, a date: voiceRule.ts) no button is drawn and the field is the plain input it was.
 * The browser's speech service does the listening; MicButton says where the sound goes. Where the browser cannot
 * listen, MicButton draws nothing.
 */
import { useCallback, useRef, type InputHTMLAttributes, type Ref } from "react";
import LazyMic from "./LazyMic";
import { caretPlaced, speakInto } from "./spoken";
import { useFieldName } from "./fieldName";
import { frameDisplay, splitLayout } from "./growRoom";
import { voiceBelongs } from "./voiceRule";

export { spokenInto } from "./spoken";

export type MicInputProps = InputHTMLAttributes<HTMLInputElement> & {
  ref?: Ref<HTMLInputElement>;
  /** The voice button. On wherever voice belongs (voiceRule.ts) unless the page says otherwise. */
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
  const speaks = mic && !rest.disabled && !rest.readOnly && voiceBelongs(rest);
  const { outer, inner, sized } = splitLayout(className);
  const heard = (chunk: string) => {
    if (own.current) speakInto(own.current, chunk);
  };
  return (
    <span data-text-frame="" className={`relative ${frameDisplay(outer, sized, "align-middle")} ${outer} ${frameClassName}`}>
      <input
        ref={setRef}
        {...rest}
        onFocus={(e) => {
          caretPlaced(e.currentTarget);
          onFocus?.(e);
        }}
        className={`${sized ? "w-full" : ""} min-w-0 ${speaks ? "pr-12" : ""} ${inner}`}
      />
      {speaks ? (
        <span className="absolute inset-y-0 right-0 flex items-center">
          <LazyMic onText={heard} disabled={rest.disabled} fieldName={fieldName} variant="ghost" />
        </span>
      ) : null}
    </span>
  );
}
