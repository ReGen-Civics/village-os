/**
 * EDIT WORDS, THE LAZY CHUNK'S FRONT DOOR (docs/EDIT_WORDS_SPEC.md 8.3), drawn only while the switch is on and the server
 * has said this person may edit words.
 *
 * The taps. While on and not paused, a click or a press anywhere on the page is caught in the capture phase on `document`,
 * before the page's own handlers, and read as "these words". The tap never presses the button or follows the link under
 * the words; the editor's "Go there" does what the tap would have done. Left alone: a tap in the bar, the editor, any
 * dialog or sheet, and on a form field.
 *
 * The keyboard. `Alt+W` walks a visible ring through the changeable words on the page (`Alt+Shift+W` goes back), `Enter`
 * opens the editor on the ringed words, `Esc` closes it. Focus returns where it was.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { useWordsDesk, waitingCount } from "./wordsDesk";
import { findWords, startWordsIndex } from "./wordsApi";
import {
  changeableWords,
  isLeftAlone,
  pointAt,
  whatItDoes,
} from "./wordsPointing";
import { setEditing } from "./wordsSwitch";
import WordsBar from "./WordsBar";
import WordsEditor, { type EditorTarget } from "./WordsEditor";
import WordsOutline from "./WordsOutline";
import WordsWaiting from "./WordsWaiting";

/** The state of edit mode: on, paused, the open editor, the list, and the waiting count. */
export function useEditWords() {
  const { desk } = useWordsDesk();
  const [paused, setPaused] = useState(false);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [list, setList] = useState(false);
  return {
    on: true,
    paused,
    setPaused,
    editor,
    setEditor,
    list,
    setList,
    count: waitingCount(desk),
  };
}

const pagePath = () => window.location.pathname;

export default function EditWords() {
  const { t } = useLingui();
  const state = useEditWords();
  const { paused, editor, setEditor, list, setList } = state;
  const [hover, setHover] = useState<Element | null>(null);
  const [ring, setRing] = useState<Element | null>(null);
  const [said, setSaid] = useState("");
  const letThrough = useRef(false);
  const latest = useRef(state);
  latest.current = state;

  // Record which message each piece of text is, from now until the switch goes off.
  useEffect(() => startWordsIndex(), []);

  const open = useCallback(
    (el: Element | null, text?: string) => {
      const found = el ? findWords(el) : null;
      setHover(null);
      setRing(null);
      setEditor({
        matches: found?.matches ?? [],
        text: found?.text ?? text ?? el?.textContent?.trim() ?? "",
        el,
        pagePath: pagePath(),
      });
    },
    [setEditor]
  );

  // The taps.
  useEffect(() => {
    if (paused) return;
    const mine = (e: Event): Element | null => {
      if (letThrough.current) return null;
      const el = e.target instanceof Element ? e.target : null;
      return el && !isLeftAlone(el) ? el : null;
    };
    const onClick = (e: MouseEvent) => {
      const el = mine(e);
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const p = pointAt(el);
      open(p?.el ?? null, p ? undefined : "");
    };
    // A press that opens a menu on the way down (a pointer-down handler) would act before the click; it hears nothing.
    const onDown = (e: Event) => {
      if (mine(e)) e.stopPropagation();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("mousedown", onDown, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("mousedown", onDown, true);
    };
  }, [paused, open]);

  // The soft outline under a mouse.
  useEffect(() => {
    if (paused || editor) {
      setHover(null);
      return;
    }
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const target = e.target instanceof Element ? e.target : null;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!target || isLeftAlone(target)) return setHover(null);
        const p = pointAt(target);
        setHover(p?.found && p.found.matches.length > 0 ? p.el : null);
      });
    };
    document.addEventListener("pointermove", onMove, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", onMove, true);
    };
  }, [paused, editor]);

  // The keyboard path.
  useEffect(() => {
    if (paused) return;
    const onKey = (e: KeyboardEvent) => {
      const inside =
        e.target instanceof Element && e.target.closest("[data-words-ui]");
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyW") {
        e.preventDefault();
        const all = changeableWords();
        if (all.length === 0)
          return setSaid(
            t({
              message: "There are no words on this page that can be changed.",
              context:
                "edit words: read aloud when the keyboard path finds nothing",
            })
          );
        const at = ring ? all.findIndex(x => x.el === ring) : -1;
        const next = e.shiftKey
          ? at <= 0
            ? all.length - 1
            : at - 1
          : (at + 1) % all.length;
        const pick = all[next]!;
        setRing(pick.el);
        pick.el.scrollIntoView?.({ block: "center", inline: "nearest" });
        const n = next + 1;
        const total = all.length;
        const words = pick.found.text;
        setSaid(
          t({
            message: `Words ${n} of ${total}: ${words}. Press Enter to change them.`,
            context: "edit words: read aloud as the keyboard's ring moves",
          })
        );
        return;
      }
      if (
        e.key === "Enter" &&
        ring &&
        !inside &&
        !editor &&
        e.target instanceof Element &&
        !isLeftAlone(e.target)
      ) {
        e.preventDefault();
        open(ring);
        return;
      }
      if (e.key === "Escape" && ring && !editor && !list) setRing(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paused, ring, editor, list, open, t]);

  // "Go there": close the editor, then do what the tap would have done, past our own listener.
  const goThere =
    editor?.el && whatItDoes(editor.el) ? whatItDoes(editor.el) : null;
  const doGoThere = () => {
    const act = goThere;
    setEditor(null);
    if (!act) return;
    letThrough.current = true;
    try {
      act.click();
    } finally {
      window.setTimeout(() => {
        letThrough.current = false;
      }, 0);
    }
  };

  return (
    <>
      <WordsBar
        count={state.count}
        paused={paused}
        said={said}
        onList={() => setList(true)}
        onPause={() => {
          state.setPaused(!paused);
          setEditor(null);
          setRing(null);
        }}
        onDone={() => setEditing(false)}
      />
      <WordsOutline el={editor ? (editor.el ?? null) : hover} />
      <WordsOutline el={ring} kind="ring" />
      {editor ? (
        <WordsEditor
          key={editor.text + String(editor.el?.tagName)}
          target={editor}
          onClose={() => setEditor(null)}
          onGoThere={goThere ? doGoThere : undefined}
          onSaved={setSaid}
        />
      ) : null}
      {list ? (
        <WordsWaiting variant="sheet" onClose={() => setList(false)} />
      ) : null}
    </>
  );
}
