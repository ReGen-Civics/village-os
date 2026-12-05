/**
 * EDIT WORDS' ROOT, mounted once in App.tsx beside the fix desk's root (docs/EDIT_WORDS_SPEC.md 8.3). It draws nothing
 * until the switch is on AND the server has said this person may edit words; then it fetches the one lazy chunk that
 * holds every screen (the bar, the outline, the editor, the list of waiting words).
 */
import { lazy, Suspense } from "react";
import { useCanEditWords, useEditing } from "./wordsSwitch";

const EditWords = lazy(() => import("./EditWords"));

export default function EditWordsRoot() {
  const may = useCanEditWords();
  const on = useEditing();
  if (!may || !on) return null;
  return (
    <Suspense fallback={null}>
      <EditWords />
    </Suspense>
  );
}
