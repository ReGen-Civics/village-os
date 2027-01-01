/** Small pieces both camp pages draw with. The look is the sheet's (components/journey/look.ts). */
import { cloneElement, useId, useRef, useState, type ButtonHTMLAttributes, type ComponentProps, type ComponentType, type ElementType, type InputHTMLAttributes, type ReactElement, type ReactNode, type Ref, type SelectHTMLAttributes } from "react";
import { useLingui } from "@lingui/react/macro";
import { LIMITS, inLocale, type CampBlock, type CampOffer } from "@shared/camp";
import type { CampPicture } from "@shared/campPictures";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput, { type MicInputProps } from "@/components/form/MicInput";
import type { SaveChange } from "@/lib/unsavedChanges";
import { BTN_DANGER, BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD, FIELD, H2, HINT, LABEL, NOTE, TICK } from "@/components/journey/look";

/** A choice that shows whether it is on by its fill, its edge and its pressed state. */
const CHOICE =
  "jw-btn inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm text-foreground hover:bg-muted disabled:opacity-50";

/** The act a person runs, and whether it went through. The page says what happened. */
export type Act = (run: () => Promise<unknown>, said?: string) => Promise<boolean>;

type Maybe = string | undefined;

const KIND = { main: BTN_PRIMARY, notice: BTN_NOTICE, danger: BTN_DANGER, second: BTN_SECONDARY };
/** A button in the sheet's look. The plain one is the second act on a panel. */
export function Btn({ k = "second", x = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { k?: keyof typeof KIND; x?: string }) {
  return <button type="button" className={`${KIND[k]} ${x}`} {...p} />;
}

/** A way out of the page that looks like a button and is a link, so a phone offers what it can do with it. */
export function Go({ k = "second", x = "", ...p }: ComponentProps<"a"> & { k?: keyof typeof KIND; x?: string }) {
  return <a className={`${KIND[k]} ${x}`} {...p} />;
}

/** A choice that is on or off, as a button. */
export function Choice(p: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`${CHOICE} ${p["aria-pressed"] ? "border-open bg-open/15 font-semibold" : "border-border font-medium"}`} {...p} />;
}

/** A second press on the same choice this soon is one press, from somebody who double-clicks. */
export const SAME_PRESS_MS = 600;

/** One of several, as buttons a thumb can find. Pressing the chosen one again, a moment later, lets it go when `clears`. */
export function Choices<T extends string>({ label, value, options, onPick, clears }: { label: string; value: T | ""; options: readonly (readonly [T, string])[]; onPick(v: T | ""): void; clears?: boolean }) {
  const last = useRef({ id: "", at: 0 });
  const press = (id: T) => {
    const at = performance.now();
    if (clears && last.current.id === id && at - last.current.at < SAME_PRESS_MS) return;
    last.current = { id, at };
    onPick(clears && value === id ? "" : id);
  };
  return (
    <div role="group" aria-label={label}>
      <p className={LABEL}>{label}</p>
      <div className={`${ROW} mt-2`}>
        {options.map(([id, words]) => <Choice key={id} aria-pressed={value === id} onClick={() => press(id)}>{words}</Choice>)}
      </div>
    </div>
  );
}

/** Where a jump to a section stops: clear of the header, which scrolls away on a phone. */
export const LANDS = "scroll-mt-4 sm:scroll-mt-28";
/** Buttons and small things side by side, wrapping on a phone. */
export const ROW = "flex flex-wrap items-center gap-2";
export const TWO = "grid gap-4 sm:grid-cols-2";

interface Told {
  label: string;
  hint?: Maybe;
}
/** A labelled field. The label holds only its words and the help describes the field, so a screen reader reads each once. */
export function Field({ label, hint, children }: Told & { children: ReactElement<{ id?: string; "aria-describedby"?: Maybe }> }) {
  const own = useId();
  const id = children.props.id ?? own;
  return (
    <div>
      <label htmlFor={id} className={`${LABEL} mb-1 block`}>{label}</label>
      {cloneElement(children, { id, "aria-describedby": hint ? `${id}-help` : undefined })}
      {hint ? <p id={`${id}-help`} className={`${HINT} mt-1`}>{hint}</p> : null}
    </div>
  );
}

type Typed<P> = Told & Omit<P, "onChange" | "className"> & { onText(v: string): void };
/** A field of one kind, with its label over it and its help under it. */
const typed = <P extends object>(Kind: ElementType, base?: Partial<P>) =>
  function Typing({ label, hint, onText, ...p }: Typed<P>) {
    return <Field label={label} hint={hint}><Kind className={FIELD} {...base} {...p} onChange={(e: { target: { value: string } }) => onText(e.target.value)} /></Field>;
  };
/** One line of words, a longer box, a plain input (a day, a time, an address, a number, never words) and a list to pick from. */
export const Line = typed<MicInputProps>(MicInput, { maxLength: LIMITS.short });
export const Long = typed<ComponentProps<typeof GrowingTextField>>(GrowingTextField, { rows: 2, maxLength: LIMITS.text });
export const Box = typed<InputHTMLAttributes<HTMLInputElement>>("input");
type Options = readonly (readonly [string | number, string])[];
type PickProps = SelectHTMLAttributes<HTMLSelectElement> & { options: Options };
export const Pick = typed<PickProps>(({ options, ...p }: PickProps) => <select {...p}>{options.map(([v, words]) => <option key={v} value={v}>{words}</option>)}</select>);

const MOST: Record<string, number> = { ...LIMITS, titleEs: LIMITS.title };
/**
 * What a form holds, and each of its fields drawn by name: `line("title", "Give it a name")`. A name ending in Es is
 * Spanish, one the limits name is held to its limit, a number stays a number, and a nought shows as an empty box.
 *
 * What was read can be read again while the form is open, when somebody else saves. A field nobody has touched here
 * takes the new words, and one that was touched keeps what was typed, so only this person's changes count as theirs.
 *
 * `shows` says which fields the save bar's list may quote. Left out, it quotes none: each is named and nothing more.
 */
export function useFields<F extends object>(first: F, shows?: (k: keyof F & string) => boolean) {
  type Name = keyof F & string;
  const [f, setF] = useState(first);
  const [read, setRead] = useState(first);
  const differs = (a: F, b: F) => (Object.keys(first) as Name[]).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if (differs(read, first)[0]) {
    const kept = differs(f, read);
    setRead(first);
    setF({ ...first, ...Object.fromEntries(kept.map((k) => [k, f[k]])) });
  }
  /** How many times this person has written here, so a save knows whether they wrote on while it ran. */
  const edits = useRef(0);
  const put = (p: Partial<F>) => { edits.current += 1; setF((now) => ({ ...now, ...p })); };
  /** Only what this person changed, for a save that leaves the rest as the village has it. */
  const mine = differs(f, first);
  const changedOnly = () => Object.fromEntries(mine.map((k) => [k, f[k]])) as Partial<F>;
  const reset = () => setF(first);
  const uid = useId();
  /** What each field is called on the form and how its value reads, kept as they are drawn. */
  const drawn = useRef<{ [K in Name]?: { label: string; say?: (v: F[K]) => string } }>({});
  /** The id of a field drawn by hand, and its name for the list of changes. */
  const mark = <K extends Name>(k: K, label: string, say?: (v: F[K]) => string) => {
    drawn.current[k] = { label, say };
    return { id: `${uid}-${k}` };
  };
  /** The fields that differ from what was read, by name, for the save bar's list. */
  const changes = (): SaveChange[] =>
    mine.map((k) => {
      const { label = k, say = (v: F[Name]) => String(v || "") } = drawn.current[k] ?? {};
      const typed = () => say(f[k]);
      return { label, typed, at: `${uid}-${k}`, ...(shows?.(k) ? { was: say(first[k]), now: typed() } : {}) };
    });
  const of = (k: Name, label: string, say?: (v: F[Name]) => string) => ({
    label,
    ...mark(k, label, say),
    ...(k in MOST ? { maxLength: MOST[k] } : {}),
    lang: k.endsWith("Es") ? "es" : undefined,
    value: (f[k] || "") as string | number,
    onText: (v: string) => put({ [k]: typeof first[k] === "number" ? Number(v) : v } as Partial<F>),
  });
  type More<P> = Partial<Omit<P, "value" | "label" | "onText">>;
  const draw = <P extends object>(Kind: ComponentType<P>) => (k: Name, label: string, more?: More<P>, say?: (v: F[Name]) => string) => <Kind {...({ ...of(k, label, say), ...more } as unknown as P)} />;
  const [box, pick] = [draw(Box), draw(Pick)];
  return {
    f,
    put,
    mark,
    changed: mine.length,
    changes,
    changedOnly,
    edits,
    reset,
    line: draw(Line),
    long: draw(Long),
    box: (k: Name, label: string, type: string, more?: Parameters<typeof box>[2], say?: (v: F[Name]) => string) => box(k, label, { type, ...more }, say),
    pick: (k: Name, label: string, options: Options, more?: Parameters<typeof pick>[2]) => pick(k, label, { options, ...more }, (v) => options.find(([id]) => id === v)?.[1] ?? ""),
  };
}

/** A tick box in a row a thumb can press. */
export const Tick = ({ children, onTick, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & { onTick(on: boolean): void }) => (
  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-foreground"><input type="checkbox" className={TICK} {...p} onChange={(e) => onTick(e.target.checked)} />{children}</label>
);

/** A form that runs one act, holds its button while it runs, and is done when it went through. */
export function Form({ x = "", act, go, said, off, save, onDone, onCancel, back, more, formRef, inert, children }: { x?: string; act: Act; go(): Promise<unknown>; said?: Maybe; off?: boolean; save?: ReactNode; onDone?(): void; onCancel?(): void; back?: string; more?: ReactNode; formRef?: Ref<HTMLFormElement>; inert?: boolean; children: ReactNode }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  return (
    <form
      ref={formRef}
      inert={inert}
      className={`grid gap-4 ${x}`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await act(go, said);
        setBusy(false);
        if (ok) onDone?.();
      }}
    >
      {children}
      <div className={ROW}>
        <button className={BTN_PRIMARY} disabled={busy || off}>{save ?? t({ message: "Save", context: "camp" })}</button>
        {onCancel ? <Btn disabled={busy} onClick={onCancel}>{back ?? t({ message: "Cancel", context: "camp" })}</Btn> : null}
        {more}
      </div>
    </form>
  );
}

/** A section of the page: its heading, a sentence under it, and what it holds. */
export function Panel({ id, title, note, children }: { id: string; title: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return (
    <section id={id} className={`${CARD} ${LANDS}`} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className={H2}>{title}</h2>
      {note ? <p className={`${NOTE} mt-1`}>{note}</p> : null}
      {children}
    </section>
  );
}

/** Text somebody wrote, with its own line breaks, in the reader's language when there is one. */
export function Said({ en, es = "", x = "", quiet }: { en: string; es?: string; x?: string; quiet?: boolean }) {
  const { i18n } = useLingui();
  const text = inLocale(en, es, i18n.locale);
  return text ? <p className={`whitespace-pre-line break-words ${quiet ? NOTE : "text-foreground"} ${x}`}>{text}</p> : null;
}

/** One picture, cut to its frame, and under it what it shows when it is `named`. One that can't be loaded goes away whole. */
export function Photo({ p, x, named }: { p?: CampPicture; x: string; named?: boolean }) {
  const { i18n } = useLingui();
  const [gone, setGone] = useState("");
  if (!p || gone === p.url) return null;
  const shows = named ? inLocale(p.alt, p.altEs, i18n.locale) : "";
  return (
    <>
      <img src={p.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className={`bg-muted object-cover ${x}`} onError={() => setGone(p.url)} />
      {shows ? <p className={`${HINT} mt-1`}>{shows}</p> : null}
    </>
  );
}

/** A day's pictures side by side, or with no day the camp's own, each over the words for what it shows. */
export function Photos({ all, day }: { all: readonly CampPicture[]; day: string }) {
  const mine = all.filter((p) => p.day === day);
  return mine.length ? <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">{mine.map((p) => <li key={p.url}><Photo p={p} named x="aspect-4/5 w-full rounded-xl" /></li>)}</ul> : null;
}

/** Who wrote something: the reader, somebody who shares their name, or nobody named. */
export function By({ w }: { w: { mine: boolean; by: string } }) {
  const { t } = useLingui();
  return w.mine ? t({ message: "Written by you", context: "camp" }) : w.by ? t({ message: `Written by ${w.by}`, context: "camp" }) : null;
}

/** What a time on the schedule is called: the session placed in it, or its own name. */
export const titleOf = (b: CampBlock, offers: readonly CampOffer[], locale: string): string => offers.find((o) => o.id === b.offerId)?.title || inLocale(b.title, b.titleEs, locale);

/** A button that asks once more, in its own place, before its act runs: one that cannot be undone, or that sends. The way back holds the focus. */
export function AskTwice({ ask, yes, no, k, onYes, children }: { ask: ReactNode; yes: string; no?: ReactNode; k?: "danger" | "notice"; onYes(): void; children: ReactNode }) {
  const { t } = useLingui();
  const id = useId();
  const [open, setOpen] = useState(false);
  if (!open) return <Btn k={k} onClick={() => setOpen(true)}>{children}</Btn>;
  return (
    <div role="alertdialog" aria-labelledby={id} className={`w-full rounded-xl border p-4 ${k === "notice" ? "border-notice" : "border-destructive/60"}`}>
      <p id={id} className="text-foreground">{ask}</p>
      <div className={`${ROW} mt-3`}>
        <Btn k={k === "notice" ? "main" : "danger"} onClick={() => { setOpen(false); onYes(); }}>{yes}</Btn>
        <Btn autoFocus onClick={() => setOpen(false)}>{no ?? t({ message: "Keep it", context: "camp" })}</Btn>
      </div>
    </div>
  );
}
