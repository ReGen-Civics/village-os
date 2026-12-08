import { useState } from "react";
import { toast } from "sonner";
import { API_BASE, authHeaders } from "./adminApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { TICK } from "@/components/journey/look";

/**
 * Granting a stage, shown as the ladder it is (Rye, 2026-10-30: "when you click
 * on a level, have it automatically select all levels below so the UI is
 * showing that it's the floor and includes everything").
 *
 * A grant is ONE stage id on the server (`PUT /api/admin/players/:id/stage`),
 * and that stage is a floor: the member is at least there, with every stage
 * below it included. So ticking a level ticks everything beneath it, and
 * unticking a level moves the floor to the one below. Nothing here can tick a
 * set with a gap in it, because the server has no way to store one.
 */
export type Stage = { id: string; name: string };

export function floorAfterToggle(stages: Stage[], floor: string | null, index: number): string | null {
  const at = floor === null ? -1 : stages.findIndex((s) => s.id === floor);
  if (index > at) return stages[index]!.id;
  return index === 0 ? null : stages[index - 1]!.id;
}

export function StageFloorPicker({
  stages,
  value,
  onChange,
  label,
}: {
  stages: Stage[];
  value: string | null;
  onChange: (stageId: string | null) => void;
  label?: string;
}) {
  const { t } = useLingui();
  const at = value === null ? -1 : stages.findIndex((s) => s.id === value);
  const grantedName = at >= 0 ? stages[at]!.name : "";
  const summary = at < 0 ? t({ message: "No stage granted", context: "stage floor picker, summary when no stage is granted" }) : t({ message: `Granted: ${grantedName} and below`, context: "stage floor picker, summary of the granted stage" });
  return (
    <details className="relative text-xs">
      <summary className="flex min-h-11 cursor-pointer list-none items-center border border-gray-200 rounded-lg px-2 py-1.5 bg-white font-medium">
        {label ?? summary}
      </summary>
      <fieldset className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
        <legend className="sr-only"><Trans context="StageFloorPicker, legend">Stage floor</Trans></legend>
        <p className="px-1 pb-1 text-muted-foreground"><Trans context="StageFloorPicker, p">A stage includes every stage below it.</Trans></p>
        {stages.map((s, i) => (
          <label key={s.id} className="flex min-h-11 items-center gap-2 rounded-lg px-1 hover:bg-muted">
            <input type="checkbox" className={TICK} checked={i <= at} onChange={() => onChange(floorAfterToggle(stages, value, i))} />
            <span className={i === at ? "font-semibold" : undefined}>{s.name}</span>
          </label>
        ))}
        {at >= 0 && (
          <button type="button" onClick={() => onChange(null)} className="mt-1 w-full rounded px-1 py-1 text-left text-red-600 hover:bg-red-50">
            <Trans context="StageFloorPicker, button">Remove the grant
          </Trans></button>
        )}
      </fieldset>
    </details>
  );
}

/**
 * The bar that appears once players are ticked: one stage floor for all of
 * them. The server takes one player per call, so this walks the list and says
 * how many landed. A refusal (an example identity answers 409) stops nobody else.
 */
export function BulkStageGrant({
  stages,
  ids,
  password,
  onDone,
}: {
  stages: Stage[];
  ids: string[];
  password: string;
  onDone: () => void;
}) {
  const { t } = useLingui();
  const [floor, setFloor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    setBusy(true);
    let landed = 0;
    for (const id of ids) {
      try {
        const res = await fetch(`${API_BASE}/admin/players/${id}/stage`, {
          method: "PUT",
          headers: authHeaders(password, { "Content-Type": "application/json" }),
          body: JSON.stringify({ stageId: floor }),
        });
        if (res.ok) landed++;
      } catch {
        // counted below as not updated
      }
    }
    setBusy(false);
    const missed = ids.length - landed;
    const total = ids.length;
    if (missed === 0) toast.success(t({ message: plural(landed, { one: "Stage updated for # player", other: "Stage updated for # players" }), context: "stage floor picker, toast after a bulk grant" }));
    else toast.error(t({ message: `Updated ${landed} of ${total}. ${missed} could not be changed (example identities are refused).`, context: "stage floor picker, toast when some grants were refused" }));
    onDone();
  };
  const at = floor === null ? -1 : stages.findIndex((s) => s.id === floor);
  const floorName = at >= 0 ? stages[at]!.name : "";
  return (
    <div role="region" aria-label={t({ message: "Grant a stage to the selected players", context: "StageFloorPicker, aria-label" })} className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-teal-deep/30 bg-white px-4 py-3 shadow-sm">
      <span className="text-sm font-medium"><Trans context="StageFloorPicker, span">{ids.length} selected</Trans></span>
      <StageFloorPicker stages={stages} value={floor} onChange={setFloor} label={at < 0 ? t({ message: "Pick a stage floor", context: "StageFloorPicker, label" }) : t({ message: `${floorName} and below`, context: "stage floor picker, chosen floor on the bulk bar" })} />
      <button
        type="button"
        disabled={busy}
        onClick={apply}
        className="min-h-9 rounded-lg bg-teal-deep px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
      >
        {busy ? t({ message: "Granting...", context: "stage floor picker, bulk button while working" }) : floor === null ? t({ message: "Remove their grants", context: "stage floor picker, bulk button when no floor is picked" }) : t({ message: "Grant to selected", context: "stage floor picker, bulk button" })}
      </button>
      <button type="button" onClick={onDone} className="text-xs underline">
        <Trans context="StageFloorPicker, button">Clear selection
      </Trans></button>
    </div>
  );
}
