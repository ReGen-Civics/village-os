/**
 * The lines that say where the words already in the form came from (applyStart.ts weighs which; Rye, 15 Nov 2026).
 */
import { useLingui } from "@lingui/react/macro";
import { NotYours } from "@/components/form/NotYours";
import { removeStored } from "@/lib/safeStorage";
import type { Start } from "./applyStart";
import { forgetFiles } from "./KeptFiles";
import { forgetDraft } from "./unfinished";

export { forgetFiles, KeptFiles } from "./KeptFiles"; // for the form, through the one file these all travel in (keptPieces.ts)

const MARK = { draft: "data-draft-restored", unsent: "data-unsent-brought", carry: "data-carried-over", server: "data-link-opened", away: "data-sign-in-for-words" };

/**
 * `start`: where the words came from. "draft": this role's own saved draft. "unsent": what they wrote for another role and
 * have not sent. "carry": their words from an earlier application. None: somebody signed in wrote here, and may be reading.
 *
 * When this browser does not keep the words they are on this open page only, and the line says so. `missing`: files the
 * draft names that did not come back. `role`, `link` and `reader`: whose words these are, so a person whose they are not
 * can take them out of this browser, and the page is read again without them.
 */
export function RestoredNote({ start, roles = [], missing = [], files = [], role = "", link = "", reader = "" }: { start?: Start; roles?: ReadonlyArray<{ id: string; name: string }>; missing?: readonly string[]; files?: readonly File[]; role?: string; link?: string; reader?: string }) {
  const { t } = useLingui();
  const kind = start?.kind ?? "away";
  const kept = start?.kept;
  const names = missing.filter((n) => !files.some((f) => f.name === n)).join(", ");
  const other = (roles.find((r) => r.id === start?.from?.roleId)?.name ?? start?.from?.name) || t({ message: "another role", context: "founding application: an unsent proposal for a role with no name here" });
  const back = kind === "draft" || kind === "unsent";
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
      {kept && (
        <RemoveKept
          ask={t({ message: "Not yours? Clear them.", context: "a form that opened with words kept from last time" })}
          onYes={() => void takeOut([role, start?.from?.roleId], link, reader, start?.from?.key).then(() => window.location.reload())}
        />
      )}
    </div>
  );
}

/** The press that takes a proposal's words, files and photo out of this browser. It asks once more (form/NotYours.tsx). */
export function RemoveKept({ ask, onYes }: { ask: string; onYes: () => void }) {
  const { t } = useLingui();
  return <NotYours ask={ask} yes={t({ message: "Yes, remove the words, files and photo", context: "words this browser kept: the second press that removes them" })} onYes={onYes} />;
}

/** Take these roles' proposals out of this browser, every copy this reader may see, and whatever is kept under `key`: the words at once, then the files and photo. */
export async function takeOut(roleIds: ReadonlyArray<string | undefined>, link: string, reader: string, key?: string): Promise<void> {
  if (key) removeStored("local", key);
  await forgetFiles([...(key ? [key] : []), ...roleIds.flatMap((id) => (id ? forgetDraft(id, link, reader) : []))]);
}
