/**
 * A LOT CATEGORY'S DESCRIPTION (K34, contract v1.2.13; the crowdpool coordinator, 13 Dec 2026): what a place in the
 * category buys, in one line of the village's plain text, edited beside the category's minimum on the Lots part.
 *
 * The draft is read with the contract's `descriptionVerdict` as it is typed, and the press sends what the verdict
 * returns, so the room never sends a text the server would store differently; ENGINE reads it again. A blank box
 * clears it, and the campaign page then shows the category's name alone. Shown as text, never as markup.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitAct } from "@/components/kit/KitAct";
import { KitTextBox } from "@/components/kit/textBox";
import { BTN_PRIMARY, FIELD, HINT, LABEL } from "@/components/journey/look";
import type { LotCategory } from "@shared/crowdpool/model";
import { CATEGORY_DESCRIPTION_MAX, descriptionVerdict, type DescriptionRefusal } from "@shared/crowdpool/plainText";
import { saveCategoryDescription, type BoardRead } from "./CrowdpoolApi";
import type { CrowdpoolWords } from "./CrowdpoolWords";
import { SaidLine, type Said } from "./CrowdpoolSetup";

const REASONS: readonly DescriptionRefusal[] = ["EMPTY", "TOO_LONG", "HIDDEN_CHARACTER", "CONTACT_DETAIL"];

/** The reason a refused press names, when it is one of the contract's four. PURE. */
export function refusedReason(extra: Record<string, unknown>): DescriptionRefusal | null {
  const r = extra.reason;
  return typeof r === "string" && (REASONS as readonly string[]).includes(r) ? (r as DescriptionRefusal) : null;
}

export function CategoryDescription({ token, board, w, reload, category }: { token: string; board: BoardRead; w: CrowdpoolWords; reload: () => void; category: LotCategory }) {
  const { t } = useLingui();
  const stored = category.description ?? null;
  const [draft, setDraft] = useState(stored ?? "");
  // A reload after a save, or another steward's, brings the stored text back into the box.
  useEffect(() => setDraft(stored ?? ""), [stored]);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);

  const blank = draft.trim() === "";
  const verdict = blank ? null : descriptionVerdict(draft);
  // What the press would store: null clears it; undefined is a draft the contract refuses.
  const next: string | null | undefined = blank ? null : verdict?.ok ? verdict.description : undefined;
  const changed = next !== undefined && next !== stored;
  const length = Array.from(draft.replace(/\s+/g, " ").trim()).length;
  const max = w.count(CATEGORY_DESCRIPTION_MAX);

  const save = async () => {
    if (!changed) return;
    setBusy(true);
    setSaid(null);
    const r = await saveCategoryDescription(token, board.campaign.id, category.id, next ?? null);
    setBusy(false);
    if (r.ok) {
      setSaid({ text: next === null ? t({ message: "Cleared. The campaign page shows the category's name alone.", context: "the Store, Crowdpool: a category's description cleared (K34)" }) : t({ message: "Saved.", context: "the Store, Crowdpool: a category's description saved (K34)" }) });
      reload();
      return;
    }
    const reason = refusedReason(r.extra);
    setSaid({ text: reason ? w.descriptionRefused[reason] : w.pressRefused(r.code, r.message), alert: true });
  };

  return (
    <div className="space-y-2" data-crowdpool-category-description={category.id}>
      <p className={stored === null ? HINT : "text-sm text-foreground"} data-crowdpool-description-now={stored === null ? "none" : "set"}>
        {stored ?? t({ message: "No description yet. The campaign page shows the category's name alone.", context: "the Store, Crowdpool: a category with no description (K34)" })}
      </p>
      <details className="space-y-2">
        <summary className="min-h-[44px] cursor-pointer py-2 text-sm font-semibold text-foreground">
          {stored === null
            ? t({ message: "Write its description", context: "the Store, Crowdpool: opens a category's description editor (K34)" })
            : t({ message: "Change its description", context: "the Store, Crowdpool: opens a category's description editor (K34)" })}
        </summary>
        <label className="block space-y-1">
          <span className={LABEL}>{t({ message: "What a place in this category buys, in a line", context: "the Store, Crowdpool: a category's description field (K34)" })}</span>
          <KitTextBox className={FIELD} value={draft} onChange={(e) => setDraft(e.target.value)} data-crowdpool-description-box={category.id} />
        </label>
        <p className={HINT} data-crowdpool-description-length={length}>
          {t({ message: `${length} of ${max} characters. Write a price or a date in words: the category's minimum shows beside it.`, context: "the Store, Crowdpool: a category description's length and its one rule (K34)" })}
        </p>
        {verdict && !verdict.ok ? (
          <p className="text-sm text-destructive" aria-live="polite" data-crowdpool-description-refused={verdict.reason}>
            {w.descriptionRefused[verdict.reason]}
          </p>
        ) : null}
        {verdict?.ok && verdict.description !== draft ? (
          <p className={HINT} data-crowdpool-description-kept="">
            {t({ message: `It is kept as: ${verdict.description}`, context: "the Store, Crowdpool: a category description after the plain-text clean-up (K34)" })}
          </p>
        ) : null}
        <KitAct
          kind="everyday"
          does={t({ message: "Saves the category's description. The campaign page and the offer builder show it under the category's name.", context: "the Store, Crowdpool: what saving a category's description does (K34)" })}
          told={t({ message: "Nobody is told.", context: "the Store, Crowdpool: who is told" })}
          line={t({ message: "Saves the description. Nobody is told.", context: "the Store, Crowdpool: saving a category's description, one line (K34)" })}
        >
          <button type="button" className={BTN_PRIMARY} disabled={busy || !changed} onClick={() => void save()} data-crowdpool-description-save={category.id}>
            {next === null && stored !== null
              ? t({ message: "Clear the description", context: "the Store, Crowdpool: a button (K34)" })
              : t({ message: "Save the description", context: "the Store, Crowdpool: a button (K34)" })}
          </button>
        </KitAct>
        <SaidLine said={said} />
      </details>
    </div>
  );
}
