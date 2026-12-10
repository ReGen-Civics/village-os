/**
 * RAISE A TENSION, IN THE READER'S LANGUAGE (the roles Spanish walk, 9 Dec 2026).
 *
 * RaiseTension drew its words straight from `TENSION_COPY` (shared/roleTensions.ts), which is English because the
 * server prints some of it too, so a Spanish reader met "Raise a tension" at the foot of every Spanish role page.
 * These are the words of that table the control itself draws; the holders' answering row keeps its own.
 * raiseTensionWords.test.ts holds the English equal to the shared table and every entry to the catalog.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it and skips one
// that only uses `msg` (client/src/components/roleCard/payBandWords.ts says the same).
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { TENSION_COPY, TENSION_REFUSALS } from "@shared/roleTensions";
import { drawWords, mirrorOf, useWords } from "@/i18n/wordTable";

/** The words the control draws, read from the shared tables so the two cannot differ. */
export const RAISE_TENSION_WORDS = {
  raise: TENSION_COPY.raise,
  privacy: TENSION_COPY.privacy,
  label: TENSION_COPY.label,
  hint: TENSION_COPY.hint,
  send: TENSION_COPY.send,
  cancel: TENSION_COPY.cancel,
  sent: TENSION_COPY.sent,
  sendFailed: TENSION_COPY.sendFailed,
  count: TENSION_COPY.count,
  textEmpty: TENSION_REFUSALS.textEmpty,
};

// The client ships TENSION_COPY anyway (the holders' row draws it), so the build drops these messages and keeps one copy.
export const RAISE_TENSION_MIRROR = mirrorOf(() => RAISE_TENSION_WORDS, {
  raise: msg({ message: "Raise a tension", context: "raise a tension with a role: the button" }),
  privacy: msg({ message: "Only the role's holders and you can read this until it's answered.", context: "raise a tension with a role: who can read it" }),
  label: msg({ message: "What could this role do differently?", context: "raise a tension with a role: the box's label" }),
  hint: msg({ message: "Say what you noticed and what you need. Up to 600 characters.", context: "raise a tension with a role: the box's hint" }),
  send: msg({ message: "Send to the role", context: "raise a tension with a role: send it" }),
  cancel: msg({ message: "Not now", context: "raise a tension with a role: close it" }),
  sent: msg({ message: "Sent. The role's holders will see it in their tasks.", context: "raise a tension with a role: it was sent" }),
  sendFailed: msg({ message: "That did not send. Try again.", context: "raise a tension with a role: it did not send" }),
  count: (n) => msg({ message: plural(n, { one: "# character left", other: "# characters left" }), context: "raise a tension with a role: characters left" }),
  textEmpty: msg({ message: "Write the tension first.", context: "raise a tension with a role: nothing written" }),
});

/** The words in `i18n`'s language, for code outside a component. */
export function raiseTensionWords(i18n: I18n = appI18n) {
  return drawWords(RAISE_TENSION_MIRROR, i18n);
}

/** The words in the reader's language. */
export function useRaiseTensionWords() {
  return useWords(RAISE_TENSION_MIRROR);
}
