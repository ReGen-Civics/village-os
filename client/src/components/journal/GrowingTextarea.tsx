/**
 * The journal's text box: the standard growing box (GrowingTextField, docs/TEXT_BOXES.md) in the journal's look. It
 * grows with what is written to two thirds of the visible screen, then scrolls inside itself, and carries the voice
 * button in its corner. Each finished spoken phrase goes in at the caret; where the browser cannot listen, MicButton
 * renders nothing and typing works as ever.
 */
import type { TextareaHTMLAttributes } from "react";
import GrowingTextField from "@/components/form/GrowingTextField";
import { INPUT } from "./ui";

export { appendSpoken } from "@/components/form/spoken";

export default function GrowingTextarea({
  value,
  onValue,
  minRows = 3,
  mic = true,
  className = "",
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
  value: string;
  onValue: (next: string) => void;
  minRows?: number;
  mic?: boolean;
}) {
  return (
    <GrowingTextField
      rows={minRows}
      value={value}
      onChange={(e) => onValue(e.target.value)}
      mic={mic}
      className={`${INPUT} w-full text-base leading-relaxed ${className}`}
      {...rest}
    />
  );
}
