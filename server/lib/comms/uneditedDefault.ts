/**
 * IS THESE WORDS STILL THE PLATFORM'S OWN? (the email-words work, PR 1; docs/I18N.md, "Email words")
 *
 * A platform translation of a default email may stand in for the English only when the words about to be sent are still
 * the platform's default. Anything a village has changed is its own text and is sent as written, in the language it
 * wrote it, whatever the recipient prefers: edited text always wins over a platform translation.
 *
 * THE RULE, as one pure function. `isUneditedDefault(live, def)` is true when
 *   - `live.source` is "platform": the village holds no row, so the words ARE the default; or
 *   - the village's live row says, field for field and byte for byte, what the CURRENT default says:
 *     subject, preheader (null equals null; a blank is not null) and body.
 * and false for an unsaved draft (the editor's own text), for a row that differs in any one character, and when the key has
 * no default at all.
 *
 * WHY "SOURCE IS VILLAGE" PROVES NOTHING. A village row exists the moment a journey is turned on (`ensureAdopted` copies the
 * default in) or its first edit is saved (`saveWords` copies the default in, then the edit). An adopted copy of the CURRENT
 * default is unedited and reads as the default. An adopted copy of an OLDER default (the platform raised its version later)
 * differs from the current default, so it reads as edited and stays in English by design: nothing here can tell it from an
 * edit, and sending a translation of words the village did not see would be the worse mistake. `classifyLiveWords`
 * (server/lib/comms/wordsCensus.ts) separates those two for counting.
 *
 * LAYOUT IS NOT COMPARED. `layout` is stored with every version but `renderTemplate` never hands it to `composeEmail`: the one
 * layout is "plain", so it changes nothing a recipient reads.
 */
export interface WordsFields {
  subject: string;
  preheader: string | null;
  bodyMd: string;
}

/** Words as `readLiveWords` answers them (`source`), or as a repo row (no `source`: a row is a village's). */
export interface LiveWords extends WordsFields {
  source?: "village" | "platform" | "draft";
}

/** True when `live` is the platform default for its key, unedited. `def` is the CURRENT default (`platformTemplate(key)`), or null. */
export function isUneditedDefault(live: LiveWords | null | undefined, def: WordsFields | null | undefined): boolean {
  if (!live || !def) return false;
  if (live.source === "draft") return false;
  if (live.source === "platform") return true;
  return live.subject === def.subject && (live.preheader ?? null) === (def.preheader ?? null) && live.bodyMd === def.bodyMd;
}
