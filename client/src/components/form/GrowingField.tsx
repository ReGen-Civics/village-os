/**
 * A sentence box that wraps and grows with what is typed, with the voice button in its corner.
 *
 * A single-line input cuts a sentence off at the edge of the screen. This stays at least 44px tall, wraps long words,
 * and grows to the text: up to two thirds of the visible screen, or half its dialog, then it scrolls inside itself
 * (GrowingTextField, the standard: docs/TEXT_BOXES.md). Spoken words go in at the caret.
 */
import { useRef, type Ref, type TextareaHTMLAttributes } from "react";
import { spokenInto } from "@/components/form/spoken";
import { ClipBar } from "@/components/voice/VoiceClips";
import { useFieldName } from "@/components/form/fieldName";
import { useLingui } from "@lingui/react/macro";
import { LimitSigns } from "@/components/form/LimitSigns";
import GrowingTextField from "@/components/form/GrowingTextField";

export { growHeight } from "@/components/form/growRoom";

export default function GrowingField({
  value,
  onChange,
  minRows = 2,
  className = "",
  mic = true,
  clip,
  counter = false,
  limit,
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  minRows?: number;
  /** The voice button in the box's corner (MicButton; the browser's speech service turns speech into text, see MicButton for where it goes). On unless the page says otherwise. */
  mic?: boolean;
  /** The answer's key for a voice clip beside it (components/voice/VoiceClips.tsx); drawn only inside the application's clip provider. */
  clip?: string;
  /** Show how many characters are left of `maxLength`, so the box never cuts an answer off unseen (a11y sweep, 14 Nov 2026). */
  counter?: boolean;
  /**
   * A limit that never cuts (the ops request of 19 Nov 2026): the box takes every word, typed, pasted or spoken,
   * always shows its count, warns at 80% and 95%, and past the limit says how much to trim (LimitSigns.tsx). The
   * page's send holds an answer over its limit. Use it in place of `maxLength`, which lets the browser cut a paste.
   */
  limit?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fieldName = useFieldName(ref);
  // A ref from the page (VoiceArea hands one down) reaches the box, and this field keeps its own.
  const theirs = (rest as { ref?: Ref<HTMLTextAreaElement> }).ref;
  delete (rest as { ref?: unknown }).ref;
  const joined = (node: HTMLTextAreaElement | null) => {
    ref.current = node;
    if (typeof theirs === "function") theirs(node);
    else if (theirs && typeof theirs === "object") (theirs as { current: HTMLTextAreaElement | null }).current = node;
  };
  const box = (
    <GrowingTextField
      ref={joined}
      rows={minRows}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      mic={mic}
      className={`min-h-[44px] w-full ${className}`}
      {...rest}
      {...(limit && value.length > limit && rest["aria-invalid"] === undefined ? { "aria-invalid": true } : {})}
      aria-describedby={[rest["aria-describedby"], (limit || (counter && rest.maxLength)) && rest.id ? `${rest.id}-count` : ""].filter(Boolean).join(" ") || undefined}
    />
  );
  const said = (chunk: string) => onChange(spokenInto(value, chunk, limit ? undefined : rest.maxLength));
  const clipBar = clip ? <ClipBar field={clip} onWords={said} fieldName={fieldName} answer={{ value, set: onChange, limit: limit ?? rest.maxLength }} /> : null;
  const max = typeof rest.maxLength === "number" && rest.maxLength > 0 ? rest.maxLength : 0;
  const countId = rest.id ? `${rest.id}-count` : undefined;
  const count = limit ? <LimitSigns value={value} max={limit} id={countId} voice={mic || !!clip} /> : counter && max ? <CharacterCount used={value.length} max={max} id={countId} /> : null;
  return clipBar || count ? <div>{box}{count}{clipBar}</div> : box;
}

/**
 * How much of the box is used, under it. Read with the box (aria-describedby),
 * and said once aloud only when the limit is reached, never on every key.
 */
function CharacterCount({ used, max, id }: { used: number; max: number; id?: string }) {
  const { t } = useLingui();
  const full = used >= max;
  const usedText = used.toLocaleString();
  const maxText = max.toLocaleString();
  return (
    <div className="mt-1 flex justify-end text-sm">
      <span id={id} className={`tabular-nums ${full ? "font-semibold text-foreground" : "text-muted-foreground"}`} data-character-count="">
        {t({ message: `${usedText} / ${maxText} characters`, context: "character count under a box" })}
      </span>
      <span className="sr-only" role="status">
        {full ? t({ message: `You have reached the ${maxText} character limit.`, context: "character count under a box" }) : ""}
      </span>
    </div>
  );
}
