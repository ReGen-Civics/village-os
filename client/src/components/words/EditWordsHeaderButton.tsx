/**
 * EDIT WORDS IN ADMIN'S HEADER: the same switch as the row in the menus (EditWordsMenuRow.tsx), as one button beside the
 * language picker, so an admin finds it on every Admin page (Rye, 9 Dec 2026: easy to find, and turned on first). It
 * says the keyboard shortcut on hover. It lives in its own file because Admin's header is not in the first view, and
 * its words should not be either.
 */
import { useLingui } from "@lingui/react/macro";
import { EditWordsMark } from "./EditWordsMark";
import { setEditing, useCanEditWords, useEditing } from "./wordsSwitch";

const ON_A_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform ?? "");

/** Draws nothing for anyone who may not edit words. `row`: the same switch as a row of the You menu, on a phone. */
export function EditWordsHeaderButton({ row = false }: { row?: boolean } = {}) {
  const { t } = useLingui();
  const may = useCanEditWords();
  const on = useEditing();
  if (!may) return null;
  const label = t({ message: "Edit words", context: "edit words: the switch in Admin's header" });
  const shortcut = ON_A_MAC
    ? t({ message: "Shortcut: Cmd Shift E", context: "edit words: the keyboard shortcut that turns it on and off, on a Mac" })
    : t({ message: "Shortcut: Ctrl Shift E", context: "edit words: the keyboard shortcut that turns it on and off" });
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={shortcut}
      data-edit-words-row=""
      onClick={() => setEditing(!on)}
      className={
        (row ? "flex w-full rounded-lg text-left " : "inline-flex rounded-full border ") +
        "min-h-11 items-center gap-2 px-3 text-sm font-medium " +
        (on ? "border-primary bg-primary text-primary-foreground" : "border-border text-foreground hover:bg-muted")
      }
    >
      <EditWordsMark className="size-5 shrink-0" />
      <span className={row ? "flex-1" : "hidden md:inline"} aria-hidden="true">
        {label}
      </span>
    </button>
  );
}
