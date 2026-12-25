/** Small pieces both camp pages draw with. The look is the sheet's (components/journey/look.ts). */
import { cloneElement, useId, useState, type ButtonHTMLAttributes, type ComponentProps, type InputHTMLAttributes, type ReactElement, type ReactNode, type SelectHTMLAttributes } from "react";
import { useLingui } from "@lingui/react/macro";
import { LIMITS, inLocale, type CampBlock, type CampOffer } from "@shared/camp";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput, { type MicInputProps } from "@/components/form/MicInput";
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

/** A choice that is on or off, as a button. */
export function Choice(p: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`${CHOICE} ${p["aria-pressed"] ? "border-open bg-open/15 font-semibold" : "border-border font-medium"}`} {...p} />;
}

/** One of several, as buttons a thumb can find. Pressing the chosen one again lets it go when `clears`. */
export function Choices<T extends string>({ label, value, options, onPick, clears }: { label: string; value: T | ""; options: readonly (readonly [T, string])[]; onPick(v: T | ""): void; clears?: boolean }) {
  return (
    <div role="group" aria-label={label}>
      <p className={LABEL}>{label}</p>
      <div className={`${ROW} mt-2`}>
        {options.map(([id, words]) => <Choice key={id} aria-pressed={value === id} onClick={() => onPick(clears && value === id ? "" : id)}>{words}</Choice>)}
      </div>
    </div>
  );
}

/** Buttons and small things side by side, wrapping on a phone. */
export const ROW = "flex flex-wrap items-center gap-2";
export const TWO = "grid gap-4 sm:grid-cols-2";

interface Told {
  label: string;
  hint?: Maybe;
}
/** A labelled field. The label holds only its words and the help describes the field, so a screen reader reads each once. */
export function Field({ label, hint, children }: Told & { children: ReactElement<{ id?: string; "aria-describedby"?: Maybe }> }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={`${LABEL} mb-1 block`}>{label}</label>
      {cloneElement(children, { id, "aria-describedby": hint ? `${id}-help` : undefined })}
      {hint ? <p id={`${id}-help`} className={`${HINT} mt-1`}>{hint}</p> : null}
    </div>
  );
}

type Typed<P> = Told & Omit<P, "onChange" | "className"> & { onText(v: string): void };
/** One line of words, a longer box, a plain input (a day, a time, an address, a number) and a list to pick from, each with its label. */
export const Line = ({ label, hint, onText, ...p }: Typed<MicInputProps>) => <Field label={label} hint={hint}><MicInput className={FIELD} maxLength={LIMITS.short} {...p} onChange={(e) => onText(e.target.value)} /></Field>;
export const Long = ({ label, hint, onText, ...p }: Typed<ComponentProps<typeof GrowingTextField>>) => <Field label={label} hint={hint}><GrowingTextField className={FIELD} rows={2} maxLength={LIMITS.text} {...p} onChange={(e) => onText(e.target.value)} /></Field>;
export const Box = ({ label, hint, onText, ...p }: Typed<InputHTMLAttributes<HTMLInputElement>>) => <Field label={label} hint={hint}><input className={FIELD} {...p} onChange={(e) => onText(e.target.value)} /></Field>; // textbox-ok: days, times, numbers, addresses and the entry code, never words
export const Pick = ({ label, hint, onText, options, ...p }: Typed<SelectHTMLAttributes<HTMLSelectElement>> & { options: readonly (readonly [string | number, string])[] }) => (
  <Field label={label} hint={hint}>
    <select className={FIELD} {...p} onChange={(e) => onText(e.target.value)}>{options.map(([v, words]) => <option key={v} value={v}>{words}</option>)}</select>
  </Field>
);

const MOST: Record<string, number> = { ...LIMITS, titleEs: LIMITS.title };
/**
 * What a form holds, and each of its fields drawn by name: `line("title", "Give it a name")`. A name ending in Es is
 * Spanish, one the limits name is held to its limit, a number stays a number, and a nought shows as an empty box.
 */
export function useFields<F extends object>(first: F) {
  const [f, setF] = useState(first);
  const put = (p: Partial<F>) => setF((now) => ({ ...now, ...p }));
  const of = (k: keyof F & string, label: string) => ({
    label,
    ...(k in MOST ? { maxLength: MOST[k] } : {}),
    lang: k.endsWith("Es") ? "es" : undefined,
    value: (f[k] || "") as string | number,
    onText: (v: string) => put({ [k]: typeof first[k] === "number" ? Number(v) : v } as Partial<F>),
  });
  type More<P> = Partial<Omit<P, "value" | "label" | "onText">>;
  return {
    f,
    setF,
    put,
    line: (k: keyof F & string, label: string, more?: More<ComponentProps<typeof Line>>) => <Line {...of(k, label)} {...more} />,
    long: (k: keyof F & string, label: string, more?: More<ComponentProps<typeof Long>>) => <Long {...(of(k, label) as ComponentProps<typeof Long>)} {...more} />,
    box: (k: keyof F & string, label: string, type: string, more?: More<ComponentProps<typeof Box>>) => <Box {...of(k, label)} type={type} {...more} />,
    pick: (k: keyof F & string, label: string, options: ComponentProps<typeof Pick>["options"], more?: More<ComponentProps<typeof Pick>>) => <Pick {...of(k, label)} options={options} {...more} />,
  };
}

/** A tick box in a row a thumb can press. */
export const Tick = ({ children, onTick, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & { onTick(on: boolean): void }) => (
  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-foreground"><input type="checkbox" className={TICK} {...p} onChange={(e) => onTick(e.target.checked)} />{children}</label>
);

/** A form that runs one act, holds its button while it runs, and is done when it went through. */
export function Form({ x = "", act, go, said, off, save, onDone, onCancel, back, more, children }: { x?: string; act: Act; go(): Promise<unknown>; said?: Maybe; off?: boolean; save?: ReactNode; onDone(): void; onCancel?(): void; back?: string; more?: ReactNode; children: ReactNode }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  return (
    <form
      className={`grid gap-4 ${x}`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await act(go, said);
        setBusy(false);
        if (ok) onDone();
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
    <section id={id} className={CARD} aria-labelledby={`${id}-h`}>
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
