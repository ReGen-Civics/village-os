/**
 * What a save of a sent application did (the lead, 8 Dec 2026; fireflyPath/useEditSent.tsx), in the words the record of
 * edits uses. Loaded with the rest of editing (fireflyPath/editMode.tsx), never on the form's first view, which has a
 * budget (scripts/route-first-view.json).
 */
import { useLingui } from "@lingui/react/macro";
import { BTN_SECONDARY, EYEBROW, HINT } from "@/components/journey/look";
import { EndScreen } from "@/components/fireflyPath/EditBits";
import { useEditKeyWords } from "@/components/openProposal/ProposalEdits";
import type { EditKey } from "@shared/proposalEdits";

/** After a save: what changed, in words, and the way back. */
export function EditSaved({ changed, back, onMore }: { changed: readonly EditKey[]; back: string; onMore: () => void }) {
  const { t } = useLingui();
  const words = useEditKeyWords(true);
  return (
    <EndScreen title={t({ message: "Your changes are saved", context: "application edit: saved" })}>
      <div className="grid gap-3" data-edit-saved={changed.join(" ")}>
        <p className={EYEBROW}>{t({ message: "What you changed", context: "application edit: saved" })}</p>
        <p className="break-words text-foreground">{changed.map((k) => words[k]).join(", ")}</p>
        <p className={HINT}>{t({ message: "The people reviewing your application see what changed. Your earlier answers are kept in its record.", context: "application edit: saved" })}</p>
        <div className="flex flex-wrap gap-3">
          <a className={BTN_SECONDARY} href={back} data-edit-back="">
            {t({ message: "Back to your application", context: "application edit: saved" })}
          </a>
          <button type="button" className={BTN_SECONDARY} onClick={onMore} data-edit-more="">
            {t({ message: "Change something else", context: "application edit: saved" })}
          </button>
        </div>
      </div>
    </EndScreen>
  );
}

