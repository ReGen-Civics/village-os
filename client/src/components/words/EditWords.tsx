/**
 * EDIT WORDS, THE LAZY CHUNK'S FRONT DOOR (docs/EDIT_WORDS_SPEC.md 8.3), drawn only while the switch is on and the server
 * has said this person may edit words.
 *
 * The taps. While on and not paused, a click or a press on the page is caught in the capture phase on `document`, before
 * the page's own handlers, and read as "these words" (`tapKind`, wordsPointing.ts). The tap never presses the button or
 * follows the link under the words; the editor's "Go there" does what the tap would have done. Left alone: a tap in the
 * bar, the editor, and on a form field. And the person can always move around the app, and use an open dialog: a control with
 * no words (an icon) and a button that opens a menu behave as they always do, and words in the top bar, the bottom tab bar
 * an open menu or an open dialog offer a small choice, "Change these words" or "Go there", instead of the full editor.
 *
 * The keyboard. `Alt+W` walks a visible ring through the changeable words on the page (`Alt+Shift+W` goes back), `Enter`
 * opens the editor on the ringed words, `Esc` closes it. Focus returns where it was.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLingui } from "@lingui/react/macro";
import { useWordsDesk, waitingCount } from "./wordsDesk";
import { findWords, startWordsIndex, stopWordsIndex } from "./wordsApi";
import {
  changeableWords,
  isLeftAlone,
  tapKind,
  whatItDoes,
} from "./wordsPointing";
import { setEditing } from "./wordsSwitch";
import WordsBar from "./WordsBar";
import WordsChoice from "./WordsChoice";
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
  /** Words in the navigation that can be changed: the small choice is open on this element. */
  const [choice, setChoice] = useState<{ el: Element; act?: HTMLElement; opens?: boolean } | null>(null);
  const letThrough = useRef(false);
  const latest = useRef(state);
  latest.current = state;

  // Record which message each piece of text is, from now until the switch goes off (the page draws once more to fill it).
  useEffect(() => {
    startWordsIndex();
    return () => stopWordsIndex();
  }, []);

  const open = useCallback(
    (el: Element | null, text?: string, act?: HTMLElement) => {
      const found = el ? findWords(el) : null;
      setHover(null);
      setRing(null);
      setChoice(null);
      setEditor({
        matches: found?.matches ?? [],
        text: found?.text ?? text ?? el?.textContent?.trim() ?? "",
        el,
        act,
        pagePath: pagePath(),
      });
    },
    [setEditor]
  );

  // The taps.
  useEffect(() => {
    if (paused) return;
    const decide = (e: Event) => {
      if (letThrough.current) return null;
      const el = e.target instanceof Element ? e.target : null;
      if (!el || isLeftAlone(el)) return null;
      const at =
        e instanceof MouseEvent ? { x: e.clientX, y: e.clientY } : undefined;
      const k = tapKind(el, at);
      return k.kind === "normal" ? null : k;
    };
    const onClick = (e: MouseEvent) => {
      const k = decide(e);
      if (!k) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (k.kind === "choice") {
        setHover(null);
        setChoice({ el: k.pointed.el, act: k.pointed.act, opens: k.opens });
        return;
      }
      setChoice(null);
      open(k.pointed.el, undefined, k.pointed.act);
    };
    // A press that opens a menu on the way down (a pointer-down handler) would act before the click; it hears nothing.
    const onDown = (e: Event) => {
      if (decide(e)) e.stopPropagation();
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

  // Inside an open dialog. A dialog library (and some hand-made dialogs) listens on `document` for a press, a focus or a
  // scroll outside it: a press closes the dialog, focus is pulled back into it, and scrolling is blocked. The editor is
  // drawn outside the dialog, so each of those, heard from the editor, would close the dialog or take the box away from
  // the person typing. Stopped on `body` on the way up, after the editor's own handlers have run.
  useEffect(() => {
    const ours = (n: EventTarget | null) => n instanceof Element && !!n.closest("[data-words-ui]");
    const stop = (e: Event) => {
      const related = e instanceof FocusEvent ? e.relatedTarget : null;
      if (ours(e.target) || ours(related)) e.stopPropagation();
    };
    const kinds = ["pointerdown", "mousedown", "touchstart", "focusin", "focusout", "wheel", "touchmove"];
    const body = document.body;
    for (const k of kinds) body.addEventListener(k, stop);
    return () => {
      for (const k of kinds) body.removeEventListener(k, stop);
    };
  }, []);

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
        const k = tapKind(target, { x: e.clientX, y: e.clientY });
        const p = k.kind === "normal" ? null : k.pointed;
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

  // "Go there": close the editor or the choice, then do what the tap would have done, past our own listener.
  const goThere =
    editor?.act ?? (editor?.el && whatItDoes(editor.el) ? whatItDoes(editor.el) : null);
  const goTo = (act: HTMLElement | null) => {
    setEditor(null);
    setChoice(null);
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
  const doGoThere = () => goTo(goThere);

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
      <WordsOutline el={editor ? (editor.el ?? null) : (choice?.el ?? hover)} />
      <WordsOutline el={ring} kind="ring" />
      {/* Drawn straight into <body>, so a dialog that hides the rest of the page from a screen reader while it is open
          (it marks what was there when it opened) does not hide the editor opened on its own words. */}
      {editor
        ? createPortal(
            <WordsEditor
              key={editor.text + String(editor.el?.tagName)}
              target={editor}
              onClose={() => setEditor(null)}
              onGoThere={goThere ? doGoThere : undefined}
              onSaved={setSaid}
            />,
            document.body
          )
        : null}
      {choice
        ? createPortal(
            <WordsChoice
              el={choice.el}
              opens={choice.opens}
              onChange={() => open(choice.el, undefined, choice.act)}
              onGo={() => goTo(choice.act ?? whatItDoes(choice.el))}
              onClose={() => setChoice(null)}
            />,
            document.body
          )
        : null}
      {list ? (
        <WordsWaiting variant="sheet" onClose={() => setList(false)} />
      ) : null}
    </>
  );
}
