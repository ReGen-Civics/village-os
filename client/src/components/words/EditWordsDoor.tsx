/**
 * THE DOOR TO EDIT WORDS, mounted once in App.tsx beside the fix desk's root (docs/EDIT_WORDS_SPEC.md 8.3).
 *
 * What every page needs of Edit words is only this: whether the server has said this person may edit words, and the
 * keyboard shortcut (Ctrl Shift E, Cmd Shift E on a Mac), which works from that very moment. Everything else is the
 * root's (EditWordsRoot.tsx), and it is fetched for those few people alone: for anybody else it never did anything, and
 * every page carried it.
 */
import { Suspense, useEffect } from "react";
import { atOnce, lateExtra } from "@/lib/lateExtra";
import { isEditWordsShortcut, setEditing, useCanEditWords, useEditing } from "./wordsSwitch";

// At once: the server has just said yes, and the bar may be waiting for it after a reload.
const EditWordsRoot = lateExtra(() => import("./EditWordsRoot"), atOnce);

export default function EditWordsDoor() {
  const may = useCanEditWords();
  const on = useEditing();

  // The shortcut turns it on and off, from any page, even while typing in a field.
  useEffect(() => {
    if (!may) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isEditWordsShortcut(e)) return;
      e.preventDefault();
      setEditing(!on);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [may, on]);

  return may ? (
    <Suspense fallback={null}>
      <EditWordsRoot />
    </Suspense>
  ) : null;
}
