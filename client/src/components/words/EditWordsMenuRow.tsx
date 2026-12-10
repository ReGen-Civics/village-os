/**
 * THE ONE ROW IN THE MENUS (docs/EDIT_WORDS_SPEC.md 2.1): "Edit words", a switch in the account menu on a computer and in
 * the More sheet on a phone. It draws nothing unless the server says this person may edit words. A pencil on lines
 * (EditWordsMark.tsx), drawn inline because a new lucide icon costs every first view. When the village has uploaded the
 * Edit words guide, a small download link stands beside the switch (feedback/GuideDownload.tsx).
 *
 * The same switch is one button in Admin's header (EditWordsHeaderButton.tsx), kept in its own file so its words stay
 * out of the first view.
 */
import { useLingui } from "@lingui/react/macro";
import { GuideDownloadLink } from "@/components/feedback/GuideDownload";
import { EditWordsMark } from "./EditWordsMark";
import { setEditing, useCanEditWords, useEditing } from "./wordsSwitch";

export type RowVariant = "menu" | "drawer" | "sheet";

/** The row's frame: the menu's rule above it sits on the frame so the download link beside the switch is under it too. */
const FRAME: Record<RowVariant, string> = {
  menu: "flex w-full items-center border-t border-border",
  drawer: "flex w-full items-center",
  sheet: "flex w-full items-center",
};
const ROW: Record<RowVariant, string> = {
  menu: "flex min-h-11 min-w-0 flex-1 items-center gap-2 px-4 py-2 text-left text-sm text-foreground hover:bg-muted",
  drawer:
    "flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2 text-left text-sm text-white hover:underline",
  sheet:
    "flex min-h-11 min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-sm text-foreground hover:underline",
};

export default function EditWordsRow({
  variant,
  onDone,
}: {
  variant: RowVariant;
  onDone?: () => void;
}) {
  const { t } = useLingui();
  const may = useCanEditWords();
  const on = useEditing();
  if (!may) return null;
  return (
    <div className={FRAME[variant]}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        data-edit-words-row=""
        onClick={() => {
          setEditing(!on);
          onDone?.();
        }}
        className={ROW[variant]}
      >
        <EditWordsMark className="size-5 shrink-0" />
        <span className="flex-1">
          {t({
            message: "Edit words",
            context:
              "edit words: the switch in the account menu and the More sheet",
          })}
        </span>
        <span className="text-xs text-muted-foreground" aria-hidden="true">
          {on
            ? t({
                message: "On",
                context: "edit words: the switch's state, on",
              })
            : t({
                message: "Off",
                context: "edit words: the switch's state, off",
              })}
        </span>
      </button>
      {/* Beside the switch and never inside it; drawn only while the village has uploaded the guide. */}
      <GuideDownloadLink
        guide="editWords"
        tone={variant === "drawer" ? "band" : "plain"}
      />
    </div>
  );
}

