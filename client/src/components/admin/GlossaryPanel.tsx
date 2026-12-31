/**
 * Admin → Make This Yours → Identity → Words you explain (the lead, 25 Nov 2026).
 *
 * One plain sentence per word the village uses for itself (shared/glossary.ts), opened from the word itself, which
 * wears a thin dotted underline (the lead, 27 Nov 2026: tooltips on the word). Blank leaves the word plain. Saved as the content section `app-glossary`, apart from the boxes
 * above it, so saving one never writes over the other.
 */
import { useCallback, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { GLOSSARY_SECTION, GLOSSARY_SLOTS, GLOSSARY_SLOT_IDS, MEANING_MAX, glossaryOf, type Glossary, type GlossarySlot } from "@shared/glossary";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { changedKeys } from "@/lib/unsavedChanges";
import { API_BASE, authHeaders, refusal } from "./adminApi";

export default function GlossaryPanel({ password }: { password: string }) {
  const { t } = useLingui();
  const [draft, setDraft] = useState<Glossary | null>(null);
  const [base, setBase] = useState<Glossary | null>(null);
  const id = useId();

  const load = useCallback(async () => {
    const res = await fetch(`/api/content/${GLOSSARY_SECTION}`, { cache: "no-cache" }).catch(() => null);
    const read = glossaryOf(res?.ok ? await res.json().catch(() => null) : null);
    setBase(read);
    setDraft(read);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!draft) return null;
  const set = (slot: GlossarySlot, v: string) => setDraft({ ...draft, [slot]: v.slice(0, MEANING_MAX) });

  const changed = changedKeys(base, draft, GLOSSARY_SLOT_IDS);

  const save = async (): Promise<SaveResult> => {
    const sent = draft;
    const res = await fetch(`${API_BASE}/admin/content/${GLOSSARY_SECTION}`, {
      method: "PUT",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify(glossaryOf(draft)),
    }).catch(() => null);
    if (!res?.ok) return { ok: false, reason: refusal(await res?.json().catch(() => null), t`Your explanations did not save.`) };
    setBase(sent);
    toast.success(t`Your explanations are saved. Pages show them from the next page a visitor opens.`);
    return { ok: true };
  };

  return (
    <div className="md:col-span-2 rounded-lg border border-border px-3 py-3" data-glossary-panel="">
      <p className="text-sm font-medium text-foreground mb-0.5">
        <Trans context="admin identity: the words the village explains">Words you explain</Trans>
      </p>
      <p className="text-xs text-muted-foreground mb-3 max-w-prose">
        <Trans>
          One plain sentence for each word a visitor may not know. The word wears a thin dotted underline, and a tap or a hover on it opens the sentence. Blank leaves the word plain.
        </Trans>
      </p>
      <div className="grid gap-3">
        {GLOSSARY_SLOT_IDS.map((slot) => (
          <label key={slot} className="grid gap-1">
            <span className="text-xs text-muted-foreground">{GLOSSARY_SLOTS[slot].what}</span>
            <textarea
              id={`${id}-${slot}`}
              value={draft[slot] ?? ""}
              onChange={(e) => set(slot, e.target.value)}
              rows={2}
              maxLength={MEANING_MAX}
              className="text-sm border border-border rounded-lg px-2.5 py-1.5"
            />
          </label>
        ))}
      </div>
      <SaveBar
        count={changed.length}
        changes={() => changed.map((slot) => ({ label: GLOSSARY_SLOTS[slot].what, was: base?.[slot] ?? "", now: draft[slot] ?? "", at: `${id}-${slot}` }))}
        onSave={save}
        onDiscard={() => setDraft(base)}
        what={t({ message: "Words you explain", context: "admin identity: the words the village explains" })}
      />
    </div>
  );
}
