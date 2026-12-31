/** The desk's forms, joined to the page's one save bar. */
import { useRef, type ComponentProps } from "react";
import { useLingui } from "@lingui/react/macro";
import { confirmLeave, useSaveSurface, type SaveChange } from "@/lib/unsavedChanges";
import { whyNot } from "../campApi";
import { Form } from "../parts";

/** The one form open under the desk's head, or in the walk: opening another there closes it. */
export const PANEL = "camp-panel";

/** What `useFields` hands the bar. */
interface Fields {
  changed: number;
  changes(): SaveChange[];
  reset(): void;
}

/**
 * A desk form that tells the page's save bar (components/SaveBar.tsx) what it holds, so Save is in view from the first
 * change however long the form is, and asks before its words are thrown away.
 */
export function DeskForm({ fields, what, place, ...p }: ComponentProps<typeof Form> & { fields: Fields[]; what: string; place?: string }) {
  const { t } = useLingui();
  const form = useRef<HTMLFormElement>(null);
  const save = async () => {
    // The browser shows the person the field at fault, as the form's own Save does.
    if (form.current?.reportValidity() === false || p.off) return { ok: false as const, reason: t({ message: "Something in this form still needs filling in.", context: "camp desk, why the save bar could not save" }) };
    let reason = "";
    const ok = await p.act(async () => { try { await p.go(); } catch (e) { reason = whyNot(e); throw e; } }, p.said);
    if (!ok) return { ok: false as const, reason };
    p.onDone();
    return { ok: true as const };
  };
  const { id } = useSaveSurface({
    count: fields.reduce((n, one) => n + one.changed, 0),
    changes: () => fields.flatMap((one) => one.changes()),
    save,
    discard: () => fields.forEach((one) => one.reset()),
    what,
    place,
  });
  return <Form {...p} formRef={form} onCancel={p.onCancel ? () => { if (confirmLeave(id)) p.onCancel!(); } : undefined} />;
}
