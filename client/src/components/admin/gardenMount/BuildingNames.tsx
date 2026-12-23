/**
 * A PERSON'S OWN NAMES FOR THE BUILDINGS (Rye, 27 Nov 2026: "allowed to be editable for each user to create their own
 * names that are saved in their own browser"). One fold in the You menu, so it is in the same spot on a phone and on a
 * computer and in every place: pick a building, give it a name, keep it (garden/placeNames.tsx `RenamePlace`).
 *
 * THE BUILDING'S REAL NAME IS NEVER LOST. The list here names every building as the village does, with the person's own
 * name after it; the place itself says it under its own title (AdminGardenShell.tsx); and Find answers to both.
 */
import { useId, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { FIELD, LABEL } from "@/components/journey/look";
import { GARDEN_PLACE_KEYS, RenamePlace, usePlaceNames, type GardenPlaceKey } from "@/components/admin/garden";

/** `here`: the place the person is in, which the list starts on. */
export function BuildingNames({ here }: { here: GardenPlaceKey | null }) {
  const { t } = useLingui();
  const names = usePlaceNames();
  const pickId = useId();
  const [place, setPlace] = useState<GardenPlaceKey>(here ?? GARDEN_PLACE_KEYS[0]);
  return (
    <details className="border-t border-border py-1" data-building-names="">
      <summary className="flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm font-medium text-card-foreground hover:bg-muted">
        <Trans context="admin garden, the You menu's fold where a person names the buildings for themselves">Your names for the buildings</Trans>
      </summary>
      <div className="flex flex-col gap-3 px-3 pb-3 pt-1">
        <div className="flex flex-col gap-1">
          <label htmlFor={pickId} className={LABEL}><Trans context="admin garden, naming a building: which one">Building</Trans></label>
          <select id={pickId} value={place} onChange={(e) => setPlace(e.target.value as GardenPlaceKey)} className={FIELD}>
            {GARDEN_PLACE_KEYS.map((k) => {
              const real = names.villageNameOf(k);
              const own = names.nameOf(k);
              return <option key={k} value={k}>{names.isRenamed(k) ? t({ message: `${real}: yours is ${own}`, context: "admin garden, naming a building: one the person has named, its real name first" }) : real}</option>;
            })}
          </select>
        </div>
        <RenamePlace key={place} place={place} />
      </div>
    </details>
  );
}
