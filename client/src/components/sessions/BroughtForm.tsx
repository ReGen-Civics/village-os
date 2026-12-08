/**
 * THE FORM FOR BRINGING AN ITEM, and for changing one that waits. The room's
 * own add form (AgendaList's ItemFields) without the minutes, because the
 * minutes come from the aim and the room changes them as it likes: the title in
 * the room's growing box, the aim with its one-line hint, an optional note, and
 * the circle it is for.
 *
 * THE CIRCLE MUST BE ANSWERED. It starts on "Choose a circle", or on the one
 * circle the member has standing in when there is exactly one, and "No circle
 * in particular" is the last choice. An item for no circle is offered to every
 * circle's next session, so it is a choice, never a default somebody skipped
 * past. When the circle is not this person's to change (a host rewording
 * somebody else's item), the select shows it and stays still.
 *
 * A CIRCLE THAT WENT DORMANT is still named in the select, as a choice that
 * cannot be made again, so the form never shows a different circle than the
 * one the item is for.
 *
 * Each box is named by its visible label for a screen reader, the hints under
 * the aim and the circle are read with them, and the line about who can read
 * it once a session takes it up is read with the note and the circle, before
 * anything is sent.
 *
 * WHICH MEETING (0401). When the chosen circle keeps two or more meeting
 * rhythms, one more select asks which meeting the item is for. It starts on
 * "Its next meeting", which is what every item meant before; a circle with one
 * rhythm never shows it.
 *
 * A FEW MORE QUESTIONS (0460, the lead, 7 Dec 2026: "ask a few basic
 * questions, such as which circles it should be suggested for, and anything
 * else to help the library be more effective"). Once a circle is chosen, the
 * other circles it should be suggested for, as boxes to tick; then "What would
 * settle it?" and "Needed by", both optional. The room's card shows them and
 * puts what is needed soonest first. Only whoever may change its circle may
 * change its other circles.
 *
 * Enter in the title saves; Escape puts the form away. Words come from
 * shared/sessionLibrary.ts.
 */
import { useState, type FormEvent } from "react";
import { useLingui } from "@lingui/react/macro";
import type { PickerCircle } from "@shared/circlePicker";
import { cleanLine, type ItemAim } from "@shared/sessions";
import { LIBRARY_AIMS, LIBRARY_LIMITS } from "@shared/sessionLibrary";
import CirclePicker from "@/components/circles/CirclePicker";
import GrowingText from "./GrowingText";
import { BTN_PRIMARY, BTN_QUIET, HINT, INPUT, LABEL, UNDER_BOX } from "./roomUi";
import { AIM_DEFS, LIBRARY_COPY } from "./libraryCopy";

/** The value the circle select sends for "No circle in particular". "" is "not chosen yet". */
const NO_CIRCLE = "none";

export interface BroughtValues {
  title: string;
  aim: ItemAim | null;
  note: string | null;
  circleId: string | null;
  /** One of the circle's rhythms, or null for its next meeting, whichever rhythm. */
  rhythmKey?: string | null;
  /** The other circles it is suggested for (0460). */
  alsoCircleIds?: string[];
  outcomeWanted?: string | null;
  /** YYYY-MM-DD, or null. */
  neededBy?: string | null;
}

/** A circle's meetings, as the "Which meeting?" select offers them. */
export type CircleMeetings = Readonly<Record<string, readonly { key: string; label: string }[]>>;

export interface BroughtFormProps {
  idBase: string;
  circles: PickerCircle[];
  /** The circles the member has standing in: one of them alone is chosen for them. */
  myCircleIds: readonly string[];
  /** Absent: a new item. */
  initial?: BroughtValues;
  /** The name of the circle `initial` is for, which may no longer be among the live ones. */
  initialCircleName?: string | null;
  /** The circle is shown and cannot be changed by this person. */
  circleLocked?: boolean;
  /** Each circle's meetings, by circle id: the select shows for a circle with two or more. */
  meetings?: CircleMeetings;
  busy: boolean;
  error: string | null;
  onSubmit(values: BroughtValues): void;
  onCancel(): void;
}

export default function BroughtForm({ idBase, circles, myCircleIds, initial, initialCircleName, circleLocked, meetings, busy, error, onSubmit, onCancel }: BroughtFormProps) {
  const { t } = useLingui();
  const adding = !initial;
  const only = myCircleIds.filter((id) => circles.some((c) => c.id === id));
  const [title, setTitle] = useState(initial?.title ?? "");
  const [aim, setAim] = useState<ItemAim | "">(initial?.aim ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [circle, setCircle] = useState<string>(initial ? (initial.circleId ?? NO_CIRCLE) : only.length === 1 ? only[0] : "");
  const [asked, setAsked] = useState(false);
  const [meeting, setMeeting] = useState<string>(initial?.rhythmKey ?? "");
  const [also, setAlso] = useState<string[]>(initial?.alsoCircleIds ?? []);
  const [outcome, setOutcome] = useState(initial?.outcomeWanted ?? "");
  const [neededBy, setNeededBy] = useState(initial?.neededBy ?? "");

  const clean = cleanLine(title, LIBRARY_LIMITS.title);
  // The item's own circle, when it is no longer a live one: shown, never offered again.
  const dormant = initial?.circleId && !circles.some((c) => c.id === initial.circleId) ? initial.circleId : null;
  const seen = `${idBase}-seen`;
  const circleMissing = circle === "";
  // Only a circle that keeps two or more meetings asks which; a key it no longer keeps reads as its next meeting.
  const choices = circle && circle !== NO_CIRCLE ? (meetings?.[circle] ?? []) : [];
  const asksMeeting = choices.length > 1;
  const chosenMeeting = asksMeeting && choices.some((m) => m.key === meeting) ? meeting : null;
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    setAsked(true);
    if (!clean || circleMissing || busy) return;
    const own = circle === NO_CIRCLE ? null : circle;
    onSubmit({
      title: clean,
      aim: aim || null,
      note: note.trim() ? note : null,
      circleId: own,
      rhythmKey: chosenMeeting,
      // Only the boxes still offered: a circle that became the item's own, or went away, is not one of its others.
      alsoCircleIds: own ? also.filter((c) => c !== own && others.some((o) => o.id === c)) : [],
      outcomeWanted: cleanLine(outcome, LIBRARY_LIMITS.outcomeWanted) || null,
      neededBy: neededBy || null,
    });
  };
  // The circles it may also be suggested for: every live circle but its own, once it has one.
  const others = circle && circle !== NO_CIRCLE ? circles.filter((c) => c.id !== circle) : [];

  return (
    <form className="space-y-4" onSubmit={submit} noValidate>
      <div>
        <label htmlFor={`${idBase}-title`} className={LABEL}>
          {LIBRARY_COPY.titleLabel}
        </label>
        <div className="mt-1">
          <GrowingText
            id={`${idBase}-title`}
            value={title}
            onValue={setTitle}
            onSubmit={() => submit()}
            onCancel={onCancel}
            label={LIBRARY_COPY.titleLabel}
            placeholder={LIBRARY_COPY.titlePlaceholder}
            max={LIBRARY_LIMITS.title}
            minRows={1}
            singleLine
            mic
            autoFocus
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${idBase}-aim`} className={LABEL}>
          {LIBRARY_COPY.aimLabel}
        </label>
        <select
          id={`${idBase}-aim`}
          className={`mt-1 ${INPUT}`}
          value={aim}
          aria-describedby={`${idBase}-aim-hint`}
          onChange={(e) => setAim(e.target.value as ItemAim | "")}
        >
          <option value="">{LIBRARY_COPY.aimNotSure}</option>
          {LIBRARY_AIMS.map((a) => (
            <option key={a} value={a}>
              {AIM_DEFS[a].label}
            </option>
          ))}
        </select>
        <p id={`${idBase}-aim-hint`} className={`${HINT} mt-1`}>
          {aim ? AIM_DEFS[aim].hint : LIBRARY_COPY.aimNotSureHint}
        </p>
      </div>
      <div>
        <label htmlFor={`${idBase}-note`} className={LABEL}>
          {LIBRARY_COPY.noteLabel}
        </label>
        <div className="mt-1">
          <GrowingText
            id={`${idBase}-note`}
            value={note}
            onValue={setNote}
            onCancel={onCancel}
            label={LIBRARY_COPY.noteLabel}
            placeholder={LIBRARY_COPY.notePlaceholder}
            max={LIBRARY_LIMITS.note}
            minRows={2}
            describedBy={seen}
            mic
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${idBase}-circle`} className={LABEL}>
          {LIBRARY_COPY.circleLabel}
        </label>
        <CirclePicker
          id={`${idBase}-circle`}
          className={`mt-1 ${INPUT}`}
          circles={circles}
          value={circle}
          onChange={setCircle}
          disabled={circleLocked}
          aria-invalid={asked && circleMissing ? true : undefined}
          aria-describedby={seen}
          placeholder={LIBRARY_COPY.circleChoose}
          keepName={dormant ? (initialCircleName ?? dormant) : null}
          autoDefault={!initial}
          extra={<option value={NO_CIRCLE}>{LIBRARY_COPY.noCircle}</option>}
        />
        <p id={seen} className={`${HINT} mt-1`}>
          {LIBRARY_COPY.seenHint}
        </p>
      </div>
      {asksMeeting && (
        <div>
          <label htmlFor={`${idBase}-meeting`} className={LABEL}>
            {t`Which meeting is it for?`}
          </label>
          <select id={`${idBase}-meeting`} className={`mt-1 ${INPUT}`} value={chosenMeeting ?? ""} onChange={(e) => setMeeting(e.target.value)}>
            <option value="">{t`Its next meeting, whichever comes first`}</option>
            {choices.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {others.length > 0 && !circleLocked && (
        <fieldset>
          <legend className={LABEL}>{LIBRARY_COPY.alsoCirclesLabel}</legend>
          <p id={`${idBase}-also-hint`} className={`${HINT} mt-1`}>
            {LIBRARY_COPY.alsoCirclesHint}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1" aria-describedby={`${idBase}-also-hint`}>
            {others.map((c) => (
              <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={also.includes(c.id)}
                  disabled={!also.includes(c.id) && also.length >= LIBRARY_LIMITS.circles - 1}
                  onChange={(e) => setAlso((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id)))}
                />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div>
        <label htmlFor={`${idBase}-outcome`} className={LABEL}>
          {LIBRARY_COPY.outcomeLabel}
        </label>
        <div className="mt-1">
          <GrowingText
            id={`${idBase}-outcome`}
            value={outcome}
            onValue={setOutcome}
            onSubmit={() => submit()}
            onCancel={onCancel}
            label={LIBRARY_COPY.outcomeLabel}
            placeholder={LIBRARY_COPY.outcomePlaceholder}
            max={LIBRARY_LIMITS.outcomeWanted}
            minRows={1}
            singleLine
            mic
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${idBase}-needed`} className={LABEL}>
          {LIBRARY_COPY.neededByLabel}
        </label>
        <input
          id={`${idBase}-needed`}
          type="date"
          className={`mt-1 ${INPUT} w-auto`}
          value={neededBy}
          aria-describedby={`${idBase}-needed-hint`}
          onChange={(e) => setNeededBy(e.target.value)}
        />
        <p id={`${idBase}-needed-hint`} className={`${HINT} mt-1`}>
          {LIBRARY_COPY.neededByHint}
        </p>
      </div>
      {(error || (asked && circleMissing)) && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error ?? LIBRARY_COPY.circleNeeded}
        </p>
      )}
      <div className={UNDER_BOX}>
        <button type="submit" className={BTN_PRIMARY} disabled={busy || !clean}>
          {busy ? (adding ? LIBRARY_COPY.adding : LIBRARY_COPY.saving) : adding ? LIBRARY_COPY.addButton : LIBRARY_COPY.save}
        </button>
        <button type="button" className={BTN_QUIET} onClick={onCancel}>
          {LIBRARY_COPY.cancel}
        </button>
      </div>
    </form>
  );
}
