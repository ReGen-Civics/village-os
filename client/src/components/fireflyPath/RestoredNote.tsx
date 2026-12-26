/**
 * The lines that say where the words already in the form came from (applyStart.ts weighs which; Rye, 15 Nov 2026).
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { removeStored } from "@/lib/safeStorage";
import type { Start } from "./applyStart";
import { bySomebody, DRAFT_KEY_START, keptNames, knownHere } from "./draftKeyStart";
import { forgetFiles } from "./KeptFiles";
import { LAST_STONE } from "./stones";
import { draftAt, forgetDraft, hasWords } from "./unfinished";

export { forgetFiles, KeptFiles } from "./KeptFiles"; // for the form, through the one file these all travel in (keptPieces.ts)

/** Whether words wait here that only signing in brings back: somebody's own, or ones that bear an address we have known. */
export const wordsWait = (now = new Date()): boolean =>
  keptNames().some((n) => {
    const d = draftAt(DRAFT_KEY_START + n, now, LAST_STONE);
    return !!d && hasWords(d) && (bySomebody(n) || knownHere(d.email));
  });

const MARK = { draft: "data-draft-restored", unsent: "data-unsent-brought", carry: "data-carried-over", server: "data-link-opened", away: "data-sign-in-for-words" };

/**
 * `start`: where the words came from. "draft": this role's own saved draft. "unsent": what they wrote for another role and
 * have not sent. "carry": their words from an earlier application. None: somebody signed in wrote here, and may be reading.
 *
 * When this browser does not keep the words they are on this open page only, and the line says so. `missing`: files the
 * draft names that did not come back. `role`, `link` and `reader`: whose words these are, so a person whose they are not
 * can take them out of this browser, and the page is read again without them. Brought to another role, the press names the
 * proposal that goes, and is not there for a reader we know: they are only ever handed their own.
 */
export function RestoredNote({ start, roles = [], missing = [], files = [], role = "", link = "", reader = "" }: { start?: Start; roles?: ReadonlyArray<{ id: string; name: string }>; missing?: readonly string[]; files?: readonly File[]; role?: string; link?: string; reader?: string }) {
  const { t } = useLingui();
  const kind = start?.kind ?? "away";
  const kept = start?.kept;
  const names = missing.filter((n) => !files.some((f) => f.name === n)).join(", ");
  const other = (roles.find((r) => r.id === start?.from?.roleId)?.name ?? start?.from?.name) || t({ message: "another role", context: "founding application: an unsent proposal for a role with no name here" });
  const back = kind === "draft" || kind === "unsent";
  // Read once, whatever the line says first: the same line may be drawn again a moment later, over words that came back.
  const [waits] = useState(() => wordsWait());
  if (kind === "away" && (reader || !waits)) return null;
  return (
    <div className="mt-2 text-sm text-foreground" {...{ [MARK[kind]]: "" }}>
      {kind === "away" && t({ message: "Did you write here while signed in? Sign in again, and your words come back.", context: "unfinished proposals: this browser keeps words for somebody who was signed in" })}
      {kind === "carry" && t({ message: "We filled in what you wrote in your earlier proposal: your name, contact, about you, what you bring and your voice note's words. Change anything you like. Answers for this role, your price, references, consent and recordings start fresh.", context: "founding application carried over" })}
      {kind === "unsent" &&
        (kept
          ? t({ message: `We brought over what you wrote for ${other}. That proposal is still saved as you left it. Change what is different for this role, and set its terms.`, context: "founding application: an unsent proposal's words brought to another role" })
          : t({ message: `We brought over what you wrote for ${other}. Change what is different for this role, and set its terms.`, context: "founding application: an unsent proposal's words brought to another role" }))}
      {kind === "draft" && kept && t({ message: "We kept your answers from last time. This browser never keeps references, the background check tick, the agreements or recordings, so add those again.", context: "founding application draft" })}
      {back && !kept && <> {t({ message: "Only on this open page. It goes when you close it.", context: "unfinished proposals: this browser does not keep them" })}</>}
      {names && (
        <span className="mt-1 block font-semibold" data-files-missing="">
          {t({ message: `Please add these files again: ${names}.`, context: "founding application draft: files this browser did not keep" })}
        </span>
      )}
      {back && <span className="mt-1 block">{t({ message: "Check that your files and photo are still here.", context: "founding application: over words that came back" })}</span>}
      {kept && !(kind === "unsent" && reader) && (
        <RemoveKept
          {...(kind === "unsent"
            ? {
                ask: t({ message: `Not yours? Remove the proposal for ${other} from this browser`, context: "founding application: under words brought from another role" }),
                yes: t({ message: `Yes, remove the proposal for ${other} and empty this page`, context: "founding application: under words brought from another role, the second press" }),
              }
            : { ask: t({ message: "Not yours? Clear them.", context: "a form that opened with words kept from last time" }) })}
          onYes={() => void takeOut([role, start?.from?.roleId], link, reader, start?.from?.key).then(() => window.location.reload())}
        />
      )}
    </div>
  );
}

export const QUIET = "min-h-11 text-left underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";

/**
 * The press that takes somebody's words out of this browser. It asks once more, in its own place: "No" stands first and takes
 * the cursor, so a second tap or a held key keeps them. After "Yes" the cursor is for the page to place. `yes`: what the
 * second press says it does, when it is more than that.
 */
export function RemoveKept({ ask, yes, onYes }: { ask: string; yes?: string; onYes: () => void }) {
  const { t } = useLingui();
  /** Null until the first press, so nothing takes the cursor when the page arrives. */
  const [asking, setAsking] = useState<boolean | null>(null);
  if (!asking) return <button type="button" autoFocus={asking === false} onClick={() => setAsking(true)} className={QUIET}>{ask}</button>;
  return (
    <span role="group" aria-label={ask} className="inline-flex flex-wrap gap-x-4">
      <button type="button" autoFocus onClick={() => setAsking(false)} className={QUIET}>{t({ message: "No, keep them", context: "words this browser kept: the way back from removing them" })}</button>
      <button type="button" onClick={() => { setAsking(null); onYes(); }} className={`${QUIET} font-semibold text-destructive`}>{yes ?? t({ message: "Yes, remove the words, files and photo", context: "words this browser kept: the second press that removes them" })}</button>
    </span>
  );
}

/** Take these roles' proposals out of this browser, every copy this reader may see, and whatever is kept under `key`: the words at once, then the files and photo. */
export async function takeOut(roleIds: ReadonlyArray<string | undefined>, link: string, reader: string, key?: string): Promise<void> {
  if (key) removeStored("local", key);
  await forgetFiles([...(key ? [key] : []), ...roleIds.flatMap((id) => (id ? forgetDraft(id, link, reader) : []))]);
}
