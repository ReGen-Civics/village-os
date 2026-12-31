/**
 * THE VILLAGE'S OWN WORDS IN THE EDITOR (docs/EDIT_WORDS_SPEC.md section 13): what the editor shows when the words a person
 * tapped are not one of the app's sentences. It is one of three things:
 *   - a box, for words a record holds: the page changes as the person types, and Save writes the record through its own
 *     route, live for everyone at once, with Undo in the bar;
 *   - a door, for words whose change does more than read differently: why, and a link to the record's own editor;
 *   - a plain note, when no record that this person may read holds them, with Ask for a change.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import VoiceArea from "@/components/voice/VoiceArea";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, HINT, LABEL, NOTE, TILE } from "@/components/journey/look";
import {
  findVillageText,
  previewOf,
  readTheRest,
  saveVillageText,
  villageProblem,
  type VillageFound,
  type VillageHit,
  type VillageRefusal,
} from "./villageText";
import { rememberUndo, type VillageUndo } from "./villageUndo";
import { keepVillageChange } from "./wordsApi";

/** The sentence for each way a save is refused before the server is asked. */
export function useVillageRefusals(): (why: VillageRefusal, max?: number) => string {
  const { t } = useLingui();
  return (why, max) => {
    switch (why) {
      case "blank":
        return t({ message: "Write something here first.", context: "edit words: the village's own words cannot be saved blank here" });
      case "long":
        return t({ message: `That is too long. Keep it under ${max ?? 0} characters.`, context: "edit words: the village's own words are too long for their place" });
      case "moved":
        return t({ message: "Somebody changed these words since you opened this page. Reload it to see them, then make your change again.", context: "edit words: the village's own words moved while the editor was open" });
      case "unread":
        return t({ message: "These words could not be read again, so nothing was saved. Try again.", context: "edit words: the record could not be read before a save" });
    }
  };
}

export default function VillageWords({
  el,
  first,
  wide,
  onAsk,
  onClose,
  onSaved,
}: {
  el: Element | null;
  /** What the tap found, when the index already held it. */
  first: VillageFound | null;
  wide: boolean;
  onAsk: () => void;
  onClose: () => void;
  /** `undo` is null for the one kind of change that is not taken back here. */
  onSaved: (said: string, undo: VillageUndo | null) => void;
}) {
  const { t } = useLingui();
  const [found, setFound] = useState<VillageFound | null>(first);
  const [looking, setLooking] = useState(!first && !!el);
  /** Which record is meant. With more than one, nothing is chosen for the person: the first is not more likely than the rest. */
  const [which, setWhich] = useState<number | null>(null);

  // Nothing in the records this page was expected to show: read every other one before saying so.
  useEffect(() => {
    if (first || !el) return;
    let alive = true;
    void readTheRest().then(() => {
      if (!alive) return;
      setFound(findVillageText(el));
      setLooking(false);
    });
    return () => {
      alive = false;
    };
  }, [first, el]);

  const hits = found?.hits ?? [];
  const hit = which !== null ? (hits[which] ?? null) : hits.length === 1 ? hits[0]! : null;
  const place = hit?.place ?? null;

  if (looking)
    return (
      <div role="status" aria-live="polite" className="py-4">
        <BreathingLoader />
      </div>
    );

  if (!found || hits.length === 0)
    return (
      <div className={`${TILE} flex flex-col gap-3`} data-words-note="other">
        <p className={NOTE}>
          {t({
            message: "Edit words can't find where these words are kept. They may be a name, a date or a number the app fills in, something a member wrote, or words still fixed in the app.",
            context: "edit words: the note for words no record holds",
          })}
        </p>
        <button type="button" onClick={onAsk} className={`${BTN_SECONDARY} self-start`}>
          {t({ message: "Ask for a change", context: "edit words: opens Fixes and features with the words filled in" })}
        </button>
      </div>
    );

  const places = hits.length;
  const picker =
    places > 1 ? (
      <fieldset className={`${TILE} flex flex-col gap-1`} data-words-places="">
        <legend className={LABEL}>
          {t({ message: `These words are kept in ${places} places. Which one do you mean?`, context: "edit words: the village's own words are kept in more than one record" })}
        </legend>
        {hits.map((h, i) => (
          <label key={h.place.id} className="flex min-h-11 items-center gap-2 text-sm text-foreground">
            <input type="radio" name="villageWhich" checked={which === i} onChange={() => setWhich(i)} className="size-5 accent-notice" />
            {h.place.where}
          </label>
        ))}
      </fieldset>
    ) : null;

  // More than one record holds these words: ask first. There is no box, and the page does not change, until one is picked.
  if (!hit || !place) return picker;

  if (place.door)
    return (
      <div className="flex flex-col gap-3">
        <div className={`${TILE} flex flex-col gap-3`} data-words-note="door">
          <p className={LABEL}>{place.where}</p>
          <p className={NOTE}>{place.door.why}</p>
          <a href={place.door.href} className={`${BTN_PRIMARY} self-start`}>
            {t({ message: "Open its editor", context: "edit words: goes to the record's own editor in Admin" })}
          </a>
        </div>
        {picker}
      </div>
    );

  return (
    <VillageBox key={place.id} found={found} hit={hit} wide={wide} onClose={onClose} onSaved={onSaved}>
      {picker}
    </VillageBox>
  );
}

/** The box for one piece of the village's words. Drawn anew for each piece, so it is born holding that piece's words. */
function VillageBox({
  found,
  hit,
  wide,
  onClose,
  onSaved,
  children,
}: {
  found: VillageFound;
  hit: VillageHit;
  wide: boolean;
  onClose: () => void;
  /** `undo` is null for the one kind of change that is not taken back here. */
  onSaved: (said: string, undo: VillageUndo | null) => void;
  /** Which record is meant, when more than one holds these words. */
  children: React.ReactNode;
}) {
  const { t, i18n } = useLingui();
  const refusals = useVillageRefusals();
  const { place } = hit;
  const [reason, setReason] = useState("");
  const [text, setText] = useState(place.raw);
  const [refusal, setRefusal] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const [preview] = useState(() => previewOf(found, hit));
  const saved = useRef(false);

  // Closed with nothing saved, or another piece picked: the page says again what it said.
  useEffect(() => {
    box.current?.focus();
    return () => {
      if (!saved.current) preview.back();
    };
  }, [preview]);

  const dirty = text !== place.raw;
  const problem = dirty ? villageProblem(place, text) : null;
  const ready = dirty && !problem;
  const tokens = Array.from(new Set(place.fill ? (place.raw.match(/\{[a-z][a-z-]*\}/g) ?? []) : [])).join(" ");

  const change = (next: string) => {
    setText(next);
    setRefusal("");
    preview.show(next);
  };

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setRefusal("");
    const told = await saveVillageText(place, text);
    setBusy(false);
    if (!told.ok) {
      setRefusal("why" in told ? refusals(told.why, place.max) : told.error);
      return;
    }
    const drawn = !place.everywhere && told.kept === text && preview.show(text);
    saved.current = true;
    const noteLocale = place.english ? "en" : i18n.locale;
    // What the words said is kept for the history and the library (VillageHistory.tsx). The save is done either way.
    const noted = keepVillageChange({ placeId: place.id, where: place.where, locale: noteLocale, before: place.raw, after: told.kept, reason, pagePath: window.location.pathname });
    const record = { placeId: place.id, path: window.location.pathname, locale: i18n.locale, before: place.kept ?? place.raw, after: told.kept, shown: place.raw, where: place.where, noteLocale };
    rememberUndo(place.noUndo ? null : record);
    onSaved(
      t({ message: "Saved. Everyone reads these words now.", context: "edit words: read aloud after the village's own words are saved" }),
      place.noUndo ? null : { record, back: () => !place.everywhere && preview.show(place.raw) }
    );
    onClose();
    // Words drawn in several pieces, trimmed as they were saved, or read once for the whole app: the page is read again.
    if (!drawn) {
      await noted;
      window.location.reload();
    }
  };

  return (
    <form
      className="flex flex-col gap-3"
      data-words-village={place.id}
      onSubmit={e => {
        e.preventDefault();
        void save();
      }}
    >
      <div>
        <label htmlFor="village-words-box" className={LABEL}>
          {place.where}
        </label>
        <VoiceArea value={text} onValue={change}>
          <textarea
            ref={box}
            id="village-words-box"
            value={text}
            rows={Math.min(wide ? 10 : 6, Math.max(2, text.split("\n").length + 1))}
            onChange={e => change(e.target.value)}
            onKeyDown={e => {
              // Enter saves a one-line piece, as in the editor for the app's own words; a longer one keeps its line breaks.
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || place.lines) return;
              e.preventDefault();
              void save();
            }}
            aria-invalid={problem ? true : undefined}
            aria-describedby="village-words-hint"
            className={`${FIELD} text-base`}
          />
        </VoiceArea>
        <p id="village-words-hint" className={`${HINT} mt-1`}>
          {t({ message: "These are your village's own words. Everyone reads the change as soon as you save.", context: "edit words: said under the box for the village's own words" })}
          {place.english
            ? ` ${t({ message: "There is nothing in this language yet, so you are changing the English.", context: "edit words: the page is read in another language and these words have no translation" })}`
            : null}
          {place.everyLanguage
            ? ` ${t({ message: "They have no other language, so this changes them for every reader.", context: "edit words: the page is read in another language than English and these words are kept once, for every language" })}`
            : null}
          {tokens
            ? ` ${t({ message: `The app fills in ${tokens}, so keep it as it is.`, context: "edit words: words in braces in the village's own words" })}`
            : null}
          {place.raw.includes("**")
            ? ` ${t({ message: "Double stars around words make them bold.", context: "edit words: the stars in the village's own words" })}`
            : null}
        </p>
      </div>
      <div>
        <label htmlFor="village-words-why" className={LABEL}>
          {t({ message: "Why? (you can leave this blank)", context: "edit words: the label over the reason for a change to the village's own words" })}
        </label>
        <VoiceArea value={reason} onValue={v => setReason(v.slice(0, 400))}>
          <textarea id="village-words-why" value={reason} rows={1} maxLength={400} onChange={e => setReason(e.target.value)} className={`${FIELD} text-base`} />
        </VoiceArea>
      </div>
      {children}
      <div role="alert" aria-live="assertive" data-words-refusal="">
        {problem || refusal ? <p className="text-sm text-destructive">{problem ? refusals(problem, place.max) : refusal}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!ready || busy} aria-disabled={!ready || busy} className={`${BTN_PRIMARY} flex-1`}>
          {t({ message: "Save for everyone", context: "edit words: saves the village's own words, live at once" })}
        </button>
        <button type="button" onClick={onClose} className={BTN_SECONDARY}>
          {t({ message: "Cancel", context: "edit words: closes the editor with nothing saved" })}
        </button>
      </div>
    </form>
  );
}
