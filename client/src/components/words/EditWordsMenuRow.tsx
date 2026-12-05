/**
 * THE ONE ROW IN THE MENUS (docs/EDIT_WORDS_SPEC.md 2.1): "Edit words", a switch in the account menu on a computer and in
 * the More sheet on a phone. It draws nothing unless the server says this person may edit words. A pencil drawn inline,
 * because a new lucide icon costs every first view.
 */
import { useLingui } from "@lingui/react/macro";
import { setEditing, useCanEditWords, useEditing } from "./wordsSwitch";

export type RowVariant = "menu" | "drawer" | "sheet";

const ROW: Record<RowVariant, string> = {
  menu: "flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left text-sm text-foreground hover:bg-muted border-t border-border",
  drawer:
    "flex min-h-11 w-full items-center gap-2 py-2 text-left text-sm text-white hover:underline",
  sheet:
    "flex min-h-11 w-full items-center gap-2 py-1.5 text-left text-sm text-foreground hover:underline",
};

function Pencil() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z" />
      <path d="M14 7l3 3" />
    </svg>
  );
}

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
      <Pencil />
      <span className="flex-1">
        {t({
          message: "Edit words",
          context:
            "edit words: the switch in the account menu and the More sheet",
        })}
      </span>
      <span className="text-xs text-muted-foreground" aria-hidden="true">
        {on
          ? t({ message: "On", context: "edit words: the switch's state, on" })
          : t({
              message: "Off",
              context: "edit words: the switch's state, off",
            })}
      </span>
    </button>
  );
}
