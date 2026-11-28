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
