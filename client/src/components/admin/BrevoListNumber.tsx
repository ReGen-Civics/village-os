/**
 * THE BREVO LIST'S NUMBER, on the Brevo card in Admin, Integrations (lead's ask, 25 Nov 2026: "should be set on
 * the same card"). It reads and writes the game variable `entrance.brevo_list_id` through the variables route
 * every dial uses, so there is one store and Game Mechanics shows the same value.
 */
import { useEffect, useId, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { API_BASE, authHeaders, refusal } from "./adminApi";

export const BREVO_LIST_DIAL = "entrance.brevo_list_id";

export default function BrevoListNumber({ password }: { password: string }) {
  const { t } = useLingui();
  const id = useId();
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/admin/variables`, { headers: authHeaders(password) })
      .then((r) => r.json().catch(() => null))
      .then((body) => {
        if (!live) return;
        const dial = (body?.categories ?? []).flatMap((c: any) => c.variables ?? []).find((v: any) => v.key === BREVO_LIST_DIAL);
        const value = dial ? String(dial.value ?? dial.default ?? "0") : "0";
        setSaved(value);
        setDraft(value);
      })
      .catch(() => live && setSaved("0"));
    return () => {
      live = false;
    };
  }, [password]);

  const failed = t({ message: "That number was not saved.", context: "admin integrations: Brevo list number" });
  const save = async (): Promise<SaveResult> => {
    const sent = draft.trim();
    if (!sent) return { ok: false, reason: t({ message: "Write a number, or 0 for none.", context: "admin integrations: Brevo list number" }) };
    try {
      const res = await fetch(`${API_BASE}/admin/variables/${encodeURIComponent(BREVO_LIST_DIAL)}`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ value: sent }),
      });
      if (!res.ok) return { ok: false, reason: refusal(await res.json().catch(() => ({})), failed) };
      setSaved(sent);
      return { ok: true };
    } catch {
      return { ok: false, reason: t({ message: "That number was not saved. Check your connection.", context: "admin integrations: Brevo list number" }) };
    }
  };

  const changed = saved !== null && draft.trim() !== saved;
  return (
    <div className="mt-3 flex flex-col gap-1" data-brevo-list="">
      <label htmlFor={`${id}-list`} className="text-sm font-medium text-foreground">
        {t({ message: "List number", context: "admin integrations: Brevo list number field" })}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id={`${id}-list`}
          inputMode="numeric"
          value={draft}
          disabled={saved === null}
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ""))}
          className="w-32 rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {t({ message: "The number of the Brevo list visitors join. 0 means nobody is sent to Brevo.", context: "admin integrations: Brevo list number hint" })}
      </p>
      <SaveBar
        count={changed ? 1 : 0}
        changes={() => [{ label: t({ message: "List number", context: "admin integrations: Brevo list number field" }), was: saved ?? "", now: draft, at: `${id}-list` }]}
        onSave={save}
        onDiscard={() => setDraft(saved ?? "")}
        what="Brevo" /* i18n-ok: the service's own name */
      />
    </div>
  );
}
