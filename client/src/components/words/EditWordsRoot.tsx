/**
 * EDIT WORDS' ROOT, mounted once in App.tsx beside the fix desk's root (docs/EDIT_WORDS_SPEC.md 8.3). It draws nothing
 * until the switch is on AND the server has said this person may edit words; then it fetches the one lazy chunk that
 * holds every screen (the bar, the outline, the editor, the list of waiting words).
 *
 * One more door: the address `/?words=list`, which the "Your words are live" notice links to, opens the Words waiting
 * sheet for a person who may edit words, switch or no switch. For anyone else it does nothing at all: no sheet, no
 * request, no message. The address is cleaned as the sheet opens, so a reload does not open it again.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useCanEditWords, useEditing } from "./wordsSwitch";

const EditWords = lazy(() => import("./EditWords"));
const WordsWaiting = lazy(() => import("./WordsWaiting"));

/** The address with the list's door taken out, everything else (the page, the other parameters) kept. */
function withoutTheDoor(): string {
  const params = new URLSearchParams(window.location.search);
  params.delete("words");
  const rest = params.toString();
  return `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`;
}

export default function EditWordsRoot() {
  const may = useCanEditWords();
  const on = useEditing();
  const search = useSearch();
  const [list, setList] = useState(false);
  const knocked = new URLSearchParams(search).get("words") === "list";

  // A holder who knocks gets the list; the address is cleaned at once. Anybody else is left exactly as they were.
  useEffect(() => {
    if (!knocked || !may) return;
    setList(true);
    window.history.replaceState(window.history.state, "", withoutTheDoor());
  }, [knocked, may]);

  return (
    <>
      {may && on ? (
        <Suspense fallback={null}>
          <EditWords />
        </Suspense>
      ) : null}
      {may && list ? (
        <Suspense fallback={null}>
          <WordsWaiting variant="sheet" onClose={() => setList(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
