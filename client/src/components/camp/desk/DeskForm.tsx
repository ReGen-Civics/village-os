/** The desk's forms, joined to the page's one save bar. */
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { toast } from "sonner";
import { useLingui } from "@lingui/react/macro";
import { confirmLeave, everySurface, settle, useSaveSurface, type SaveChange } from "@/lib/unsavedChanges";
import { CARD } from "@/components/journey/look";
import { whyNot } from "../campApi";
import { Btn, Form } from "../parts";

/** The one form open under the desk's head, or in the walk: opening another there closes it. */
export const PANEL = "camp-panel";

/** What `useFields` hands the bar. */
interface Fields {
  changed: number;
  changes(): SaveChange[];
  edits: { current: number };
  reset(): void;
}
type Went = { ok: true } | { ok: false; reason: string };

/** The names of the fields that hold a form back: empty where they must not be, or not what they should be. */
const namesAtFault = (form: HTMLFormElement | null) =>
  Array.from(form?.querySelectorAll<HTMLInputElement>("input, textarea, select") ?? [])
    .filter((el) => !el.validity.valid || (el.required && !el.value.trim()))
    .map((el) => el.labels?.[0]?.textContent ?? "")
    .filter(Boolean)
    .join(", ");

/**
 * A desk form that tells the page's save bar (components/SaveBar.tsx) what it holds, so Save is in view from the first
 * change however long the form is, and asks before its words are thrown away.
 *
 * `guards` is a form whose button starts or adds something: a camp, a person. The bar must never press that for
 * anybody, so it only asks before the words are lost. `fresh` is a form for something not there yet, which a second
 * save would add twice, so it holds still while it is sent.
 */
export function DeskForm({ fields, what, place, guards, fresh = guards, ...p }: ComponentProps<typeof Form> & { onDone(): void; fields: Fields[]; what: string; place?: string; guards?: boolean; fresh?: boolean }) {
  const { t } = useLingui();
  const form = useRef<HTMLFormElement>(null);
  const id = useRef("");
  const running = useRef<Promise<Went> | null>(null);
  const [sending, setSending] = useState(false);
  const edits = () => fields.reduce((n, one) => n + one.edits.current, 0);
  const send = async (byBar: boolean): Promise<Went> => {
    const names = namesAtFault(form.current);
    if (names) {
      // The browser takes the person to the field, as the form's own Save does.
      form.current?.reportValidity();
      return { ok: false, reason: t({ message: `Look at this first: ${names}`, context: "camp desk, why the save bar could not save, then the names of the fields" }) };
    }
    const at = edits();
    let reason: string | undefined;
    // The bar speaks for every form it saves, so none raises a notice of its own beside it.
    // A refusal is told at once, and the desk is read again behind it: what was refused may have changed there.
    let refuse = (_: boolean) => {};
    const refused = new Promise<boolean>((done) => { refuse = done; });
    const ran = await Promise.race([refused, p.act(() => p.go().catch((e) => { reason = whyNot(e); if (!byBar) throw e; refuse(false); }), byBar ? undefined : p.said)]);
    if (!ran || reason !== undefined) return { ok: false, reason: reason ?? "" };
    // Written on while it was sent: the form stays, and what was added is still waiting. A new one is there already, so
    // its form closes all the same: left open, its next Save would add a second.
    const more = edits() !== at;
    if (fresh || !more) { settle(id.current); p.onDone(); }
    if (fresh && more) toast.message(t({ message: "Added. What came in while it was being sent is not in it.", context: "camp desk, words that arrived, by voice for one, after a new question or person was sent" }));
    return { ok: true };
  };
  /** The bar's Save and the form's own are one: a second press while the first runs waits for the same answer. */
  const save = (byBar: boolean) => {
    if (!running.current) {
      setSending(true);
      running.current = send(byBar).finally(() => { running.current = null; setSending(false); });
    }
    return running.current;
  };
  const surface = useSaveSurface({
    count: fields.reduce((n, one) => n + one.changed, 0),
    changes: () => fields.flatMap((one) => one.changes()),
    save: () => save(true),
    discard: () => fields.forEach((one) => one.reset()),
    what,
    place,
    guards,
    busy: sending,
  });
  id.current = surface.id;
  return <Form {...p} formRef={form} inert={fresh && sending} act={async () => (await save(false)).ok} onDone={undefined} onCancel={p.onCancel ? () => { if (confirmLeave(surface.id)) p.onCancel!(); } : undefined} />;
}

/** Everything typed and not saved, by its field, from the surfaces that report their changes by name. */
export const wordsWaiting = (): SaveChange[] => everySurface().flatMap((v) => (v.count > 0 ? v.changes?.() ?? [] : [])).filter((c) => c.typed?.());

/** What somebody was writing when the desk closed to them: their own words by field, to copy, and nothing else of the desk's. */
export function KeptWords({ kept, onAgain }: { kept: SaveChange[]; onAgain(): void }) {
  const { t } = useLingui();
  const top = useRef<HTMLElement>(null);
  // Leaving still asks: these are the only copy.
  const { id } = useSaveSurface({ count: kept.length, guards: true, save: async () => ({ ok: false }), discard: () => undefined });
  // The desk that stood above is gone, so the screen may be far below what is left.
  useEffect(() => { top.current?.focus(); top.current?.scrollIntoView?.({ block: "center" }); }, []);
  if (!kept.length) return null;
  return (
    <section ref={top} tabIndex={-1} className={CARD}>
      <p className="text-foreground">{t({ message: "This may not have been saved. Copy what you need, then open the desk again.", context: "camp desk, when it closes to somebody who is writing" })}</p>
      {kept.map((c, i) => <div key={i} className="mt-4"><h2 className="font-semibold text-foreground">{c.label}</h2><p className="whitespace-pre-line break-words text-foreground">{c.typed?.()}</p></div>)}
      <Btn x="mt-4" onClick={() => { if (confirmLeave(id)) onAgain(); }}>{t({ message: "Open the desk again", context: "camp desk, after it closed to somebody who was writing" })}</Btn>
    </section>
  );
}
