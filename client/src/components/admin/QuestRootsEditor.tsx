/**
 * THE ROOTS A QUEST GROWS FROM, set by the hands that edit the quest (the five
 * archetypes as roots, 11 Nov 2026). The founder's door to
 * `PUT /api/admin/quests/:id/roots`, a request of its own so a roots change
 * never rides an unrelated edit. It saves from the save bar; confirming a guess
 * as it stands is an act, and keeps its button.
 *
 * One to three of the village's roots, with the coverage check to tag from the
 * kind of work (`RootPicker`). A seeded guess shows as a suggestion until
 * somebody saves it.
 */
import { useId, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { toast } from "sonner";
import RootPicker from "@/components/roots/RootPicker";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { named } from "./questName";
import { API_BASE, authHeaders } from "./adminApi";

export default function QuestRootsEditor({
  questId,
  quest,
  roots,
  suggested,
  password,
  onSaved,
}: {
  questId: string;
  /** Its title, so the save bar says which quest is waiting. */
  quest?: string;
  roots: string[];
  suggested: boolean;
  password: string;
  onSaved?: (roots: string[]) => void;
}) {
  const { t } = useLingui();
  const [value, setValue] = useState<string[]>(roots);
  const [start, setStart] = useState<string[]>(roots);
  const [wasGuess, setWasGuess] = useState(suggested);
  const [saving, setSaving] = useState(false);
  const id = useId();
  const failed = t({ message: "The roots did not save. Try again.", context: "admin quest roots" });
  const dirty = [...value].sort().join(",") !== [...start].sort().join(",");

  const save = async (): Promise<SaveResult> => {
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/admin/quests/${encodeURIComponent(questId)}/roots`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ roots: value }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) return { ok: false, reason: body?.error || failed };
      const saved: string[] = Array.isArray(body?.roots) ? body.roots : value;
      setStart(saved);
      // Changed again while it was sent: that stays, and is still waiting.
      setValue((now) => (now === value ? saved : now));
      setWasGuess(false);
      onSaved?.(saved);
      toast.success(t({ message: "Roots saved", context: "admin quest roots" }));
      return { ok: true };
    } catch {
      return { ok: false, reason: failed };
    } finally {
      setSaving(false);
    }
  };

  const confirm = async () => {
    const r = await save();
    if (!r.ok) toast.error(r.reason);
  };

  return (
    <div id={id} className="space-y-2 text-foreground">
      <RootPicker value={value} onChange={setValue} suggested={wasGuess} />
      {wasGuess && !dirty ? (
        <button type="button" onClick={() => void confirm()} disabled={saving} className="min-h-11 rounded-lg bg-teal-deep px-4 py-2 text-sm font-medium text-white disabled:opacity-40">
          {t({ message: "Confirm these roots", context: "admin quest roots" })}
        </button>
      ) : null}
      <SaveBar
        count={dirty ? 1 : 0}
        changes={() => [{ label: t({ message: "The roots it grows from", context: "admin quest roots, in the list of changes" }), at: id }]}
        onSave={save}
        onDiscard={() => setValue(start)}
        what={named(quest, t({ message: "Roots it grows from", context: "admin quest roots" }))}
      />
    </div>
  );
}
