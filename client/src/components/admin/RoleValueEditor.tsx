/**
 * WHAT A ROLE IS WORTH AND PAYS EACH SEAT EVERY CYCLE (0265, Rye 2026-10-21).
 *
 * Roles are paid in the village's own tokens, never in Gratitude, and each role
 * says what it pays: the value in the village's currency, and the token amounts
 * the cycle settlement pays each seat, in full, from the village's `role.cycle`
 * rules (no ceiling binds work, Rye 2026-10-22). A role with no list of its own is paid nothing by those rules:
 * a flat amount on a role rule pays dues-paying members instead (Rye, 2026-11-01), so the boxes open empty. The cash a role pays each seat is set here too
 * (0285), and the platform records it as owed each cycle and never pays it. The
 * cash in its terms on offer is the agreement's own figure, set through the
 * terms editor beside this one.
 *
 * Admin is a light-only workspace by ruling (2026-09-04): fixed grays here.
 */
import { lazy, Suspense, useState } from "react";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { keepTyped } from "@/lib/keepTyped";
import { Trans, useLingui } from "@lingui/react/macro";
import WorkValueEditor, { draftFrom, draftToBody, usePayOptions, type WorkValueDraft } from "@/components/WorkValueEditor";
import type { TokenAmount } from "@shared/workValue";

// The valuation engine loads only when somebody opens it (spec, PR C).
const RolePayWithEngine = lazy(() => import("@/components/valuation/RolePayWithEngine"));

export default function RoleValueEditor({
  role,
  call,
  onSaved,
}: {
  role: { id: string; name?: string; valueMinor?: number | null; valueCurrency?: string | null; valueTokens?: TokenAmount[] | null; cashMinor?: number | null; cashCurrency?: string | null };
  call: (path: string, body?: unknown, method?: string) => Promise<any>;
  onSaved: () => void;
}) {
  const { t } = useLingui();
  const options = usePayOptions();
  const offered = options?.role ?? null;
  // Always the village's currency today: the server stamps it on save (WorkValueEditor.tsx).
  const currency = options?.currency || "";
  const [draft, setDraft] = useState<WorkValueDraft | null>(null);
  const [open, setOpen] = useState(false);
  const [engine, setEngine] = useState(false);
  const base = draftFrom(role, offered ?? [], currency);
  const shown = draft ?? base;
  const dirty = JSON.stringify(shown) !== JSON.stringify(base);
  const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";
  /** Saved from the page's one save bar (components/SaveBar.tsx). */
  const savePay = async (): Promise<SaveResult> => {
    const body = draftToBody(shown, offered ?? [], currency, { required: false });
    if (!body.ok) return { ok: false, reason: body.error };
    const ok = await call(`/admin/org/roles/${role.id}`, { valueMinor: body.valueMinor, valueTokens: body.valueTokens, cashMinor: body.cashMinor }, "PUT");
    if (!ok) return { ok: false, reason: t({ message: "That did not save. The reason is in the note above.", context: "RoleValueEditor, refused" }) };
    setDraft(keepTyped(draft, null));
    onSaved();
    return { ok: true };
  };

  return (
    <div className="mt-3 rounded-lg border border-gray-100 px-3 py-2 text-gray-700">
      <button type="button" onClick={() => setEngine((o) => !o)} className="block text-xs font-semibold text-gray-600 min-h-[32px]">
        {engine ? t`Hide the valuation engine` : t`Work out this role's pay with the valuation engine`}
      </button>
      {engine && (
        <div className="mt-2 mb-3">
          <Suspense fallback={<p className="text-sm text-gray-500"><Trans context="role pay">Opening…</Trans></p>}>
            <RolePayWithEngine role={{ id: role.id, name: role.name ?? role.id }} call={call} onSaved={onSaved} />
          </Suspense>
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs font-semibold text-gray-600 min-h-[32px]">
        {open ? t({ message: "Hide what this role is worth and pays", context: "RoleValueEditor, toggle when open" }) : t({ message: "What this role is worth and pays", context: "RoleValueEditor, toggle when closed" })}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <WorkValueEditor draft={shown} onChange={setDraft} offered={offered} currency={currency || null} cadence="cycle" inputClassName={inputCls} />
        </div>
      )}
      <SaveBar
        count={dirty ? 1 : 0}
        onSave={savePay}
        onDiscard={() => setDraft(null)}
        what={t({ message: `what ${role.name ?? role.id} pays`, context: "RoleValueEditor, what the save bar saves" })}
      />
    </div>
  );
}
