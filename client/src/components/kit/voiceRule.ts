/**
 * WHERE VOICE DOES NOT GO (PASS-2, 28 Nov 2026): passwords, codes, keys, card or bank fields, and number-only fields.
 *
 * Decided from the field's own attributes, so a builder cannot forget it: its `type`, its `autoComplete` and its
 * `inputMode`, and as a last word its `name` or `id` when they name a secret or an account. A textarea has no type and
 * is free text unless its inputMode or autoComplete says otherwise.
 */

/** Input types that are free words. Every other type (password, number, tel, date, email...) takes no voice. */
const WORD_TYPES = new Set(["", "text", "search"]);

/** inputMode values that mean digits only. */
const NUMBER_MODES = new Set(["numeric", "decimal", "tel"]);

/** autoComplete tokens for secrets, codes, cards and money. */
const SECRET_AUTOCOMPLETE = /\b(current-password|new-password|one-time-code|cc-[a-z-]+|transaction-amount|transaction-currency)\b/;

/** Names that say a field holds a secret, a key or an account number. */
const SECRET_NAME = /(password|passcode|passphrase|\botp\b|one.?time.?code|secret|token|api.?key|private.?key|card.?number|\bcvc\b|\bcvv\b|\biban\b|routing|bank.?account|account.?number|sort.?code)/i;

export interface VoiceFieldFacts {
  /** The input's type; leave out for a textarea. */
  type?: string;
  autoComplete?: string;
  inputMode?: string;
  name?: string;
  id?: string;
}

/** Whether a microphone may sit on this field. */
export function voiceAllowed({ type, autoComplete, inputMode, name, id }: VoiceFieldFacts): boolean {
  if (type !== undefined && !WORD_TYPES.has(type.toLowerCase())) return false;
  if (inputMode && NUMBER_MODES.has(inputMode.toLowerCase())) return false;
  if (autoComplete && SECRET_AUTOCOMPLETE.test(autoComplete.toLowerCase())) return false;
  if ((name && SECRET_NAME.test(name)) || (id && SECRET_NAME.test(id))) return false;
  return true;
}
