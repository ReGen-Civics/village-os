/**
 * Beyond the role on the member door's Review: each answered prompt, then the answer as written. Empty when
 * nothing was written, so Review shows nothing for it. The prompts are the platform's, in the reader's language.
 */
import { BEYOND_KEYS, beyondOf } from "@shared/beyondTheRole";
import { beyondWords, platformPrompt } from "./beyondWords";

export function beyondReview(raw: unknown): string {
  const b = beyondOf(raw);
  const w = beyondWords();
  return BEYOND_KEYS.filter((k) => b[k].trim() !== "")
    .map((k) => `${platformPrompt(w, k)}\n${b[k]}`)
    .join("\n\n");
}
