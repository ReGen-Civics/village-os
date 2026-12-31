/**
 * THE EDITOR (docs/EDIT_WORDS_SPEC.md 2.3): a small panel anchored to the words on a computer, a bottom sheet on a phone.
 *
 * It opens on what a tap found, asks the server about each message (`GET /api/words-desk/message/:id`), and then is one of
 * four things: a note that the words belong to a binding screen, the village's own words (VillageWords.tsx, for words that
 * are not one of the app's sentences), the boxes, or (while it waits) a quiet line. The boxes come from the shared rules (`toFields`) and go back through them
 * (`fromFields`) on every key, so the page changes as the person types (`previewWords`) and a sentence that would break a
 * moving part is refused in plain words before it is sent. Save sends exactly the body 5.2 gives.
 *
 * Esc closes it, focus goes back where it was, and every refusal is in a live region so a screen reader hears it.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { X } from "lucide-react";
import VoiceArea from "@/components/voice/VoiceArea";
import BreathingLoader from "@/components/natural/BreathingLoader";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  EYEBROW,
  FIELD,
  HINT,
  LABEL,
  NOTE,
  TILE,
} from "@/components/journey/look";
import { openGuideFeedbackWith } from "@/lib/guideFeedback";
import {
  bracketTags,
  unbracketTags,
  edgesOf,
  editable,
  fixedInBoxes,
  unwrapArgs,
  wrapArgs,
  fromFields,
  getMessage,
  plainText,
  previewWords,
  saveWords,
  toFields,
  undoChange,
  type Compiled,
  type WordsField,
  type WordsMatch,
  type WordsMessage,
  type WordsProblem,
} from "./wordsApi";
import {
  liveRowFor,
  reloadDesk,
  useWordsDesk,
  waitingRowFor,
} from "./wordsDesk";
import { useEscape, useFocusBack } from "./wordsKeys";
import { besideTheWords, liesOver, wordsBox } from "./wordsPlace";
import { sitsOnAButton } from "./wordsPointing";
import { exampleText, useSentences } from "./wordsSentences";
import type { VillageFound } from "./villageText";
import VillageWords from "./VillageWords";
import type { VillageUndo } from "./villageUndo";

/** What opened the editor: the words a tap found, or a change the list sent here. */
export interface EditorTarget {
  /** Counts the openings, so each one is an editor of its own. */
  opening?: number;
  matches: WordsMatch[];
  /** The words as they read on the page. */
  text: string;
  /** The element the words sit in; null when the list opened the editor. */
  el: Element | null;
  /** What a tap on them would have pressed, when it is not the words' own link or button (a card's covering link). */
  act?: HTMLElement;
  /** The village's own record that holds them, when they are not one of the app's sentences and it was already read. */
  village?: VillageFound | null;
  /** The language to change; the page's own when missing. */
  locale?: string;
  pagePath: string;
}

type Loaded =
  | { state: "loading" }
  | { state: "failed"; error: string }
  | { state: "ready"; msgs: WordsMessage[] };

/** The words a person sees now for one message in one language, as compiled words. */
function currentFor(
  msg: WordsMessage,
  locale: string,
  heard: (id: string) => Compiled | undefined
): Compiled {
  // A waiting change is this person's own future; `null` is a waiting put-back, which reads as the words under it.
  const waiting = msg.waiting[locale];
  if (waiting) return waiting;
  const underneath =
    msg.live[locale] ??
    (locale === "en" ? undefined : heard(msg.id)) ??
    msg.source;
  return underneath;
}

export default function WordsEditor({
  target,
  onClose,
  onGoThere,
  onSaved,
  onVillageSaved,
}: {
  target: EditorTarget;
  onClose: () => void;
  /** Does what the tap would have done. Missing when the words sit on nothing that acts. */
  onGoThere?: () => void;
  /** Said once a save or a put back has gone through, with the sentence the bar reads aloud. */
  onSaved: (said: string) => void;
  /** The village's own words were saved, live at once, with the way to take it back. */
  onVillageSaved?: (said: string, undo: VillageUndo | null) => void;
}) {
  const { t, i18n } = useLingui();
  const { problemSentence, boxLabel } = useSentences();
  const locale = target.locale ?? i18n.locale;
  const { desk } = useWordsDesk();
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [fields, setFields] = useState<WordsField[]>([]);
  const [first, setFirst] = useState<WordsField[]>([]);
  const [heard, setHeard] = useState<Record<string, Compiled | undefined>>({});
  const [which, setWhich] = useState<"all" | number>("all");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const [wide] = useState(
    () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia("(min-width: 768px)").matches
  );

  useEscape(onClose);
  useFocusBack();

  // Ask about every message the words are, once.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const told = await Promise.all(target.matches.map(m => getMessage(m.id)));
      const bad = told.find(r => !r.ok);
      if (!alive) return;
      if (bad && !bad.ok) {
        // A message the build does not list is the same note as one that cannot be changed.
        setLoaded(
          bad.status === 404
            ? { state: "ready", msgs: [] }
            : { state: "failed", error: bad.error }
        );
        return;
      }
      const msgs = told.flatMap(r => (r.ok ? [r.data] : []));
      // What the active language already says for each message, when it has words of its own.
      const ears: Record<string, Compiled | undefined> = {};
      const catalog =
        (i18n as unknown as { messages?: Record<string, unknown> }).messages ??
        {};
      if (locale !== "en")
        for (const m of msgs)
          ears[m.id] = Array.isArray(catalog[m.id])
            ? (catalog[m.id] as Compiled)
            : undefined;
      setHeard(ears);
      setLoaded({ state: "ready", msgs });
    })();
    return () => {
      alive = false;
    };
  }, [target, locale]); // eslint-disable-line react-hooks/exhaustive-deps

  const msgs = loaded.state === "ready" ? loaded.msgs : [];
  const shown =
    msgs.length === 0
      ? null
      : which === "all"
        ? msgs[0]!
        : (msgs[which] ?? msgs[0]!);
  const binding = msgs.some(m => m.protected);
  const stuck = msgs.length === 0 || msgs.some(m => !editable(m.source).ok);

  // The boxes, from the message as it stands for this language; redone when a different place is picked.
  useEffect(() => {
    if (!shown || binding || stuck) return;
    const f = toFields(
      currentFor(shown, locale, id => heard[id]),
      shown.source
    );
    setFields(f);
    setFirst(f);
    setRefusal("");
  }, [shown?.id, binding, stuck, locale, heard]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus goes to the first box once it is there.
  const focused = useRef(false);
  useEffect(() => {
    if (fields.length === 0 || focused.current) return;
    focused.current = true;
    box.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
  }, [fields.length]);

  // Which messages a save would touch, and what each would become.
  const targets = shown ? (which === "all" ? msgs : [shown]) : [];
  const built = useMemo(() => {
    if (!shown || fields.length === 0) return null;
    return targets.map(m => ({
      msg: m,
      result: fromFields(
        fields.map(f => ({ ...f })),
        m.source,
        { locale }
      ),
    }));
  }, [fields, which, shown?.id, msgs.length, locale]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = fields.some((f, i) => f.text !== first[i]?.text);
  // The tags at the very start or end of each box (an icon, a link around the whole sentence) stay out of it and go back
  // around what the person types, exactly as they were (shared/uiWords.ts, edgesOf).
  const edges = useMemo(() => first.map(f => edgesOf(f.text)), [first]);
  const middleOf = (e: { before: string; after: string } | undefined, text: string) =>
    e && text.startsWith(e.before) && text.endsWith(e.after) && text.length >= e.before.length + e.after.length
      ? text.slice(e.before.length, text.length - e.after.length)
      : text;
  // A tag around one moving part and nothing else (an explained word: `<0>{credits}</0>`) shows as the part alone and
  // gets its tags back on the way out (shared/uiWords.ts, wrapArgs). Found live on 6 Dec 2026.
  const wraps = useMemo(() => first.map((f, i) => wrapArgs(middleOf(edges[i], f.text)).wraps), [first, edges]);
  // A mark left in the middle of the sentence, around plain words, shows as square brackets: `Take a [Quest]`
  // (shared/uiWords.ts, bracketTags). Found live on 7 Dec 2026 on the quests page's first sentence.
  const tagsOf = useMemo(
    () => first.map((f, i) => bracketTags(wrapArgs(middleOf(edges[i], f.text)).shown).tags),
    [first, edges]
  );
  const bracketing = tagsOf.some(tags => tags.length > 0);
  const inBox = (i: number, text: string) => {
    const shown = wrapArgs(middleOf(edges[i], text)).shown;
    return tagsOf[i]?.length ? bracketTags(shown).shown : shown;
  };
  const fromBox = (i: number, v: string) => {
    const e = edges[i];
    const tags = tagsOf[i] ?? [];
    // Brackets that no longer pair up stay as typed, so the box keeps them and the refusal says to put them back.
    const back = tags.length ? (unbracketTags(v, tags) ?? v) : v;
    const whole = unwrapArgs(back, wraps[i] ?? []);
    return e ? e.before + whole + e.after : whole;
  };
  const bad = built?.find(b => !b.result.ok);
  const problem = dirty && bad && !bad.result.ok ? bad.result : null;
  const ready = dirty && !!built && built.every(b => b.result.ok);

  // The page changes as the person types: every message the words are shows the new words, for this person only.
  useEffect(() => {
    if (!built) return;
    for (const b of built) {
      if (!dirty) previewWords(b.msg.id, null);
      else if (b.result.ok) previewWords(b.msg.id, b.result.compiled);
    }
  }, [built, dirty]);
  useEffect(
    () => () => {
      for (const m of target.matches) previewWords(m.id, null);
    },
    [target]
  );

  // On a phone the sheet covers the foot of the page: bring the words up above it.
  useEffect(() => {
    if (wide || !target.el) return;
    const r = target.el.getBoundingClientRect();
    if (r.bottom > window.innerHeight * 0.45)
      window.scrollBy({ top: r.bottom - window.innerHeight * 0.35 });
  }, [wide, target.el]);

  const reasonLine = (p: { why: WordsProblem; detail?: string }) =>
    bracketing && (p.why === "broken_tag" || /<\/?\d/.test(p.detail ?? ""))
      ? t({
          message: "Keep each pair of square brackets around words, as many pairs as there were.",
          context: "edit words: the square brackets around words with their own look no longer pair up",
        })
      : problemSentence(p.why, p.detail);
  const wrapWarning =
    !!target.el &&
    sitsOnAButton(target.el) &&
    dirty &&
    (fields[0]?.text.length ?? 0) > (first[0]?.text.length ?? 0) * 1.5;

  const finish = async (said: string) => {
    await reloadDesk();
    for (const m of target.matches) previewWords(m.id, null);
    onSaved(said);
    onClose();
  };

  const save = async () => {
    if (!built || !ready || busy) return;
    setBusy(true);
    setRefusal("");
    for (const b of built) {
      if (!b.result.ok) continue;
      const r = await saveWords({
        id: b.msg.id,
        locale,
        words: b.result.compiled,
        pagePath: target.pagePath,
      });
      if (!r.ok) {
        setRefusal(r.error);
        setBusy(false);
        await reloadDesk();
        return;
      }
    }
    setBusy(false);
    await finish(
      t({
        message: "Saved. It is waiting to go live for everyone.",
        context: "edit words: read aloud after a save",
      })
    );
  };

  const putBack = async () => {
    if (!shown || busy) return;
    setBusy(true);
    setRefusal("");
    for (const m of targets) {
      const waiting = m.waiting[locale];
      const waitingRow = m.waitingRows[locale] ?? waitingRowFor(desk, m.id, locale);
      const live = !!m.live[locale] || !!liveRowFor(desk, m.id, locale);
      // Words already live are put back with an empty change (a change waiting over them is replaced by it); a put-back
      // already waiting is left as it is; words only waiting are simply withdrawn.
      const r = live
        ? waiting === null
          ? null
          : await saveWords({
              id: m.id,
              locale,
              words: null,
              pagePath: target.pagePath,
            })
        : waitingRow
          ? await undoChange(waitingRow.id)
          : null;
      if (r && !r.ok) {
        setRefusal(r.error);
        setBusy(false);
        await reloadDesk();
        return;
      }
    }
    setBusy(false);
    await finish(
      t({
        message: "The platform's words are on their way back.",
        context:
          "edit words: read aloud after putting the platform's words back",
      })
    );
  };

  const askForAChange = () => {
    const page = target.pagePath;
    const words = target.text;
    onClose();
    openGuideFeedbackWith(
      t({
        message: `These words on ${page} need a change: "${words}". What I would like them to say instead: `,
        context:
          "edit words: the first lines of a Fixes and features report about words that cannot be changed here",
      })
    );
  };

  const fixed =
    shown && editable(shown.source).ok
      ? fixedInBoxes(
          (editable(shown.source) as { ok: true; shape: { fixed: string[] } }).shape.fixed,
          first.map((f, i) => inBox(i, f.text))
        ).join(" ")
      : "";
  const places = msgs.length;
  /**
   * Each place is named by its message's note, written beside it in the code ("quests page: the hero's subtitle"), so the
   * person can tell which one they mean; a message with no note keeps its number alone. Before 7 Dec 2026 the places were
   * only numbered, and nothing said which number was which.
   */
  const onlyPlace = (n: number, note: string) => {
    const where = note.trim();
    return where
      ? t({
          message: `Only place ${n}: ${where}`,
          context:
            "edit words: change just one of the places the words appear in; after the colon, the note that says where it shows",
        })
      : t({
          message: `Only place ${n}`,
          context: "edit words: change just one of the places the words appear in",
        });
  };
  const screens = shown?.screens ?? 0;
  const hasChange =
    !!shown &&
    (shown.waiting[locale] !== undefined || shown.live[locale] !== undefined);
  const liveText = shown?.live[locale] ? plainText(shown.live[locale]!) : null;

  // Where it stands: beside the words on a computer, as a sheet on a phone. It stays where it opened, and steps aside only
  // when the words grow under it as they are typed, or it grows over them.
  const [place, setPlace] = useState<React.CSSProperties | undefined>(
    wide ? { visibility: "hidden", left: 0, top: 0, width: Math.min(448, window.innerWidth - 16) } : undefined
  );
  useLayoutEffect(() => {
    const el = box.current;
    if (!wide || !el) return;
    const at = target.el;
    const width = Math.min(448, window.innerWidth - 16);
    const bar = document.querySelector("[data-words-bar]")?.getBoundingClientRect().bottom ?? 0;
    let now: { left: number; top: number } | null = null;
    const stand = () => {
      const size = { width, height: el.offsetHeight };
      const words = at?.isConnected ? wordsBox(at) : null;
      const inside = !!now && now.top + size.height <= window.innerHeight;
      if (now && inside && !(words && liesOver(now, size, words))) return;
      now = words
        ? besideTheWords(words, size, { width: window.innerWidth, height: window.innerHeight }, bar)
        : (now ?? { left: (window.innerWidth - width) / 2, top: bar + 12 });
      setPlace({ width, ...now });
    };
    stand();
    const sized = typeof ResizeObserver === "function" ? new ResizeObserver(stand) : null;
    sized?.observe(el);
    const typed = at && typeof MutationObserver === "function" ? new MutationObserver(stand) : null;
    if (at) typed?.observe(at, { characterData: true, childList: true, subtree: true });
    return () => {
      sized?.disconnect();
      typed?.disconnect();
    };
  }, [wide, target.el]);

  const title = t({
    message: "Change these words",
    context: "edit words: the editor's title",
  });
  const refusalId = "words-editor-refusal";
  const noteStyle = `${TILE} flex flex-col gap-3`;

  return (
    <div
      ref={box}
      role="dialog"
      aria-label={title}
      aria-describedby={refusalId}
      data-words-ui=""
      data-words-editor=""
      data-scene=""
      style={place}
      className={`sheet-night pointer-events-auto fixed z-[111] overflow-y-auto border border-border bg-background p-4 shadow-sm ${
        wide
          ? "max-h-[min(34rem,calc(100vh-5rem))] rounded-2xl"
          : "inset-x-0 bottom-0 max-h-[min(80vh,calc(var(--vvh,100vh)-1rem))] rounded-t-2xl"
      }`}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <p className={EYEBROW}>
            {t({
              message: "Edit words",
              context: "edit words: the switch's name over the editor",
            })}
          </p>
          <h2 className="font-display text-xl font-bold text-card-foreground">
            {title}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t({
            message: "Close",
            context: "edit words: the editor's close button, read aloud",
          })}
          className="jw-btn inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div
        role="status"
        aria-live="polite"
        className={loaded.state === "loading" ? "py-4" : "sr-only"}
      >
        {loaded.state === "loading" ? <BreathingLoader /> : null}
      </div>

      {loaded.state === "failed" ? (
        <p role="alert" className="text-destructive">
          {loaded.error}
        </p>
      ) : null}

      {loaded.state === "ready" && binding ? (
        <div className={noteStyle} data-words-note="binding">
          <p className={NOTE}>
            {t({
              message:
                "These words are part of a binding screen and are changed elsewhere.",
              context: "edit words: the note for words on a binding screen",
            })}
          </p>
          <p className={HINT}>
            {t({
              message:
                "People sign in, pay, agree or vote on the strength of these words, so a change to them is read by others first.",
              context: "edit words: why words on a binding screen are changed elsewhere",
            })}
          </p>
          <button
            type="button"
            onClick={askForAChange}
            className={`${BTN_SECONDARY} self-start`}
          >
            {t({
              message: "Ask for a change",
              context:
                "edit words: opens Fixes and features with the words filled in",
            })}
          </button>
        </div>
      ) : null}

      {loaded.state === "ready" && !binding && stuck ? (
        <VillageWords
          el={target.el}
          first={target.village ?? null}
          wide={wide}
          onAsk={askForAChange}
          onClose={onClose}
          onSaved={(said, undo) => onVillageSaved?.(said, undo)}
        />
      ) : null}

      {loaded.state === "ready" && !binding && !stuck && shown ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={e => {
            e.preventDefault();
            void save();
          }}
        >
          <div>
            <p className={LABEL}>
              {t({
                message: "The platform's words",
                context: "edit words: the label over the platform's own words",
              })}
            </p>
            <p className={`${HINT} mt-0.5`} data-words-source="">
              {shown.sourceText}
            </p>
          </div>
          {liveText !== null ? (
            <div>
              <p className={LABEL}>
                {t({
                  message: "Your village's words now",
                  context:
                    "edit words: the label over the words the village has live",
                })}
              </p>
              <p className={`${HINT} mt-0.5`}>{liveText}</p>
            </div>
          ) : null}
          {locale !== "en" ? (
            <p className={HINT}>
              {t({
                message:
                  "You are changing the words people read in this language.",
                context:
                  "edit words: said when the person is editing another language than English",
              })}
            </p>
          ) : null}

          {fields.map((f, i) => {
            const id = `words-box-${f.key}`;
            const example = exampleText(fields, f.key, shown.source);
            const mine = problem && (!problem.field || problem.field === f.key);
            return (
              <div key={f.key}>
                <label htmlFor={id} className={LABEL}>
                  {boxLabel(f.key, shown.source, f.label)}
                </label>
                <VoiceArea
                  value={inBox(i, f.text)}
                  onValue={v =>
                    setFields(all =>
                      all.map((x, j) => (j === i ? { ...x, text: fromBox(i, v) } : x))
                    )
                  }
                >
                  <textarea
                    id={id}
                    value={inBox(i, f.text)}
                    rows={2}
                    onChange={e => {
                      const v = fromBox(i, e.target.value);
                      setFields(all =>
                        all.map((x, j) => (j === i ? { ...x, text: v } : x))
                      );
                    }}
                    onKeyDown={e => {
                      // Enter saves, as it does in any one-line box. A sentence with its own line breaks keeps them.
                      if (
                        e.key !== "Enter" ||
                        e.shiftKey ||
                        e.nativeEvent.isComposing ||
                        shown.source.some(
                          p => typeof p === "string" && p.includes("\n")
                        )
                      )
                        return;
                      e.preventDefault();
                      if (ready && !busy) void save();
                    }}
                    aria-invalid={mine ? true : undefined}
                    aria-describedby={`${id}-hint`}
                    className={`${FIELD} text-base`}
                  />
                </VoiceArea>
                <p id={`${id}-hint`} className={`${HINT} mt-1`}>
                  {example !== null
                    ? t({
                        message: `Example: ${example}`,
                        context:
                          "edit words: an example of how a box reads with a number in it",
                      })
                    : null}
                </p>
              </div>
            );
          })}

          {bracketing ? (
            <p className={HINT} data-words-brackets="">
              {t({
                message:
                  "Words in [square brackets] have their own look, such as a link or an explained word. Keep the brackets around them.",
                context: "edit words: what square brackets in the box mean",
              })}
            </p>
          ) : null}

          {fixed ? (
            <p className={HINT} data-words-fixed="">
              {t({
                message: `Keep these as they are: ${fixed}`,
                context: "edit words: the fixed parts of a sentence",
              })}
              {/\{\d+\}/.test(fixed)
                ? ` ${t({
                    message: "The app fills in each one, for example with a number or a name.",
                    context: "edit words: what a numbered fixed part of a sentence is",
                  })}`
                : null}
              {/<\d+/.test(fixed)
                ? ` ${t({
                    message: "A mark like <0> and </0> holds a link, an icon or a word with its own look: keep it around the same words.",
                    context: "edit words: what a tag mark inside a sentence is",
                  })}`
                : null}
            </p>
          ) : null}

          {msgs.length > 1 ? (
            <fieldset
              className={`${TILE} flex flex-col gap-1`}
              data-words-places=""
            >
              <legend className={LABEL}>
                {t({
                  message: `These words appear in ${places} places here`,
                  context:
                    "edit words: the same words are used in more than one place",
                })}
              </legend>
              <label className="flex min-h-11 items-center gap-2 text-sm text-foreground">
                <input
                  type="radio"
                  name="wordsWhich"
                  checked={which === "all"}
                  onChange={() => setWhich("all")}
                  className="size-5 accent-notice"
                />
                {t({
                  message: `Change all ${places}`,
                  context: "edit words: change every place the words appear in",
                })}
              </label>
              {msgs.map((m, i) => (
                <label
                  key={m.id}
                  className="flex min-h-11 items-center gap-2 text-sm text-foreground"
                >
                  <input
                    type="radio"
                    name="wordsWhich"
                    checked={which === i}
                    onChange={() => setWhich(i)}
                    className="size-5 accent-notice"
                  />
                  {onlyPlace(i + 1, m.context)}
                </label>
              ))}
            </fieldset>
          ) : null}

          {screens > 1 ? (
            <p className={HINT}>
              {t({
                message: `Also used on about ${screens} screens.`,
                context: "edit words: the words are used in more than one file",
              })}
            </p>
          ) : null}
          {wrapWarning ? (
            <p className={HINT}>
              {t({
                message:
                  "These words are much longer than before and may not fit on the button.",
                context:
                  "edit words: a warning that longer words may not fit on a button",
              })}
            </p>
          ) : null}

          <div
            id={refusalId}
            role="alert"
            aria-live="assertive"
            data-words-refusal=""
          >
            {problem ? (
              <p className="text-sm text-destructive">{reasonLine(problem)}</p>
            ) : null}
            {refusal ? (
              <p className="text-sm text-destructive">{refusal}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={!ready || busy}
              aria-disabled={!ready || busy}
              className={`${BTN_PRIMARY} flex-1`}
            >
              {t({
                message: "Save",
                context: "edit words: saves the new words",
              })}
            </button>
            <button type="button" onClick={onClose} className={BTN_SECONDARY}>
              {t({
                message: "Cancel",
                context: "edit words: closes the editor with nothing saved",
              })}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {hasChange ? (
              <button
                type="button"
                onClick={() => void putBack()}
                disabled={busy}
                className={BTN_SECONDARY}
              >
                {t({
                  message: "Put back the platform's words",
                  context: "edit words: removes the village's change",
                })}
              </button>
            ) : null}
            {onGoThere ? (
              <button
                type="button"
                onClick={onGoThere}
                className={BTN_SECONDARY}
              >
                {t({
                  message: "Go there",
                  context: "edit words: does what the tap would have done",
                })}
              </button>
            ) : null}
          </div>
        </form>
      ) : null}

      {loaded.state === "ready" && (binding || stuck) && onGoThere ? (
        <div className="mt-2">
          <button type="button" onClick={onGoThere} className={BTN_SECONDARY}>
            {t({
              message: "Go there",
              context: "edit words: does what the tap would have done",
            })}
          </button>
        </div>
      ) : null}
    </div>
  );
}
