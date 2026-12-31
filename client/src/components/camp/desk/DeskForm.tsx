/** The desk's forms, joined to the page's one save bar. */
import { useRef, useState, type ComponentProps } from "react";
import { toast } from "sonner";
import { useLingui } from "@lingui/react/macro";
import { confirmLeave, namesAtFault, useSaveSurface, type SaveChange } from "@/lib/unsavedChanges";
import { whyNot } from "../campApi";
import { Form } from "../parts";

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
  const running = useRef<Promise<Went> | null>(null);
  const [sending, setSending] = useState<boolean | undefined>(false);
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
    const ran = await p.act(() => p.go().catch((e) => { reason = whyNot(e); if (!byBar) throw e; }), byBar ? undefined : p.said);
    if (!ran || reason !== undefined) return { ok: false, reason: reason ?? "" };
    // Written on while it was sent: the form stays, and what was added is still waiting. A new one is there already, so
    // its form closes all the same: left open, its next Save would add a second.
    const more = edits() !== at;
    if (fresh || !more) p.onDone();
    if (fresh && more) toast.message(t({ message: "Added. What came in while it was being sent is not in it.", context: "camp desk, words that arrived, by voice for one, after a new question or person was sent" }));
    return { ok: true };
  };
  /** The bar's Save and the form's own are one: a second press while the first runs waits for the same answer. */
  const save = (byBar: boolean) => {
    if (!running.current) {
      setSending(fresh);
      running.current = send(byBar).finally(() => { running.current = null; setSending(false); });
    }
    return running.current;
  };
  const { id } = useSaveSurface({
    count: fields.reduce((n, one) => n + one.changed, 0),
    changes: () => fields.flatMap((one) => one.changes()),
    save: () => save(true),
    discard: () => fields.forEach((one) => one.reset()),
    what,
    place,
    guards,
  });
  return <Form {...p} formRef={form} inert={sending} act={async () => (await save(false)).ok} onDone={undefined} onCancel={p.onCancel ? () => { if (confirmLeave(id)) p.onCancel!(); } : undefined} />;
}
