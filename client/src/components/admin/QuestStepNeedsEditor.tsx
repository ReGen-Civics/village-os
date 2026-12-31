/**
 * WHICH STEPS NEED THEIR OWN SUBMISSION (0439; the lead, 27 Nov 2026). The
 * door to `PUT /api/admin/quests/:id/step-needs`, a request of its own so it never
 * rides an unrelated edit, saved from the save bar.
 *
 * One box per step. A ticked step asks the member for a photo, a document or a
 * few words before the quest can be turned in. Nothing ticked is a quest that
 * behaves as it always did. The boxes follow the saved steps, so a step added
 * in the story editor shows here once that edit is saved.
 */
import { useId, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { toast } from "sonner";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { named } from "./questName";
import { API_BASE, authHeaders } from "./adminApi";

export default function QuestStepNeedsEditor({
  questId,
  quest,
  steps,
  stepNeeds,
  password,
}: {
  questId: string;
  quest?: string;
  steps: string[];
  stepNeeds: boolean[];
  password: string;
}) {
  const { t } = useLingui();
  const initial = steps.map((_, i) => stepNeeds[i] === true);
  const [value, setValue] = useState<boolean[]>(initial);
  const [start, setStart] = useState<boolean[]>(initial);
  const id = useId();
  const changed = steps.map((_, i) => i).filter((i) => value[i] !== start[i]);
  const failed = t({ message: "The steps did not save. Try again.", context: "admin quest step needs" });

  const save = async (): Promise<SaveResult> => {
    try {
      const res = await fetch(`${API_BASE}/admin/quests/${encodeURIComponent(questId)}/step-needs`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ stepNeeds: value }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) return { ok: false, reason: body?.error || failed };
      const saved: boolean[] = Array.isArray(body?.stepNeeds) ? body.stepNeeds : value;
      setStart(saved);
      // Changed again while it was sent: that stays, and is still waiting.
      setValue((now) => (now === value ? saved : now));
      toast.success(t({ message: "Steps saved", context: "admin quest step needs" }));
      return { ok: true };
    } catch {
      return { ok: false, reason: failed };
    }
  };

  const said = (on: boolean) => (on ? t({ message: "Needs one", context: "admin quest step needs, in the list of changes: this step needs its own submission" }) : t({ message: "Needs none", context: "admin quest step needs, in the list of changes: this step needs no submission" }));

  if (steps.length === 0) {
    return <p className="text-xs text-muted-foreground">{t({ message: "This quest has no steps yet. Add them under Story, effort, steps, and poster, and save.", context: "admin quest step needs" })}</p>;
  }

  return (
    <div className="space-y-2 text-foreground">
      <ol className="space-y-1.5">
        {steps.map((step, i) => (
          <li key={i}>
            <label className="flex min-h-11 items-start gap-2 text-sm">
              <input
                type="checkbox"
                id={`${id}-${i}`}
                checked={value[i] === true}
                onChange={(e) => setValue(value.map((v, j) => (j === i ? e.target.checked : v)))}
                className="mt-1 size-4"
              />
              <span>
                <span className="font-semibold">{i + 1}.</span> {step}
              </span>
            </label>
          </li>
        ))}
      </ol>
      <SaveBar
        count={changed.length}
        changes={() => changed.map((i) => ({ label: steps[i], was: said(start[i]), now: said(value[i]), at: `${id}-${i}` }))}
        onSave={save}
        onDiscard={() => setValue(start)}
        what={named(quest, t({ message: "Steps that need a photo, document or words", context: "admin quest step needs" }))}
      />
    </div>
  );
}
