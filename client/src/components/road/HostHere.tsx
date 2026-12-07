/**
 * HOSTING IN ONE SITTING, on the Host stone: every variable the hosting service holds for this village, by name, with
 * whether this server can see it set, and the ones still to set as one block to paste, so a founder sets them all in
 * one sitting and restarts the server once.
 *
 * Read from the setup game's own map (`GET /api/admin/setup-game`): each seed's `env` handles, and whether the
 * server reads the variable as set. Never a value: the map carries none. Read-only: nothing here writes.
 */
import { useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { readMap, type SetupGameMap } from "@/components/setupGame/setupGameApi";
import { HINT, LABEL, TILE } from "@/components/journey/look";

interface HostVar {
  name: string;
  set: boolean;
  seed: string;
  need: string;
}

/** Every env variable a seed names, once, the first seed that names it giving its title. */
export function hostVariables(map: Pick<SetupGameMap, "seeds">): HostVar[] {
  const out = new Map<string, HostVar>();
  for (const s of Object.values(map.seeds)) {
    for (const h of s.handles) {
      if (h.store !== "env" || out.has(h.name)) continue;
      out.set(h.name, { name: h.name, set: h.planted === true, seed: s.title, need: s.need });
    }
  }
  const rank = (n: string) => (n === "required" ? 0 : n === "recommended" ? 1 : 2);
  return Array.from(out.values()).sort((a, b) => rank(a.need) - rank(b.need) || a.name.localeCompare(b.name));
}

export default function HostHere() {
  const { t } = useLingui();
  const [vars, setVars] = useState<HostVar[] | null>(null);
  useEffect(() => {
    let live = true;
    void readMap().then((r) => {
      if (live) setVars(r.ok ? hostVariables(r.data) : []);
    });
    return () => {
      live = false;
    };
  }, []);
  if (!vars || vars.length === 0) return null;
  const toSet = vars.filter((v) => !v.set);
  return (
    <div className={`${TILE} flex flex-col gap-2`} data-road-host-sitting={`${vars.length - toSet.length}/${vars.length}`}>
      <p className={LABEL}>
        {t({ message: `${vars.length - toSet.length} of ${vars.length} hosting variables are set`, context: "road to launch, hosting in one sitting: the count" })}
      </p>
      <p className={HINT}>
        <Trans context="road to launch, hosting in one sitting: how">Set the ones still open on the hosting service in one sitting, then restart the server once. This page shows names only, never a value.</Trans>
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {vars.map((v) => (
          <li key={v.name} className="text-sm" data-road-host-var={v.name} data-set={v.set ? "yes" : "no"}>
            <span className="font-medium text-foreground">{v.name}</span>
            <span className="text-muted-foreground">
              {" · "}
              {v.set
                ? t({ message: "set", context: "road to launch, a hosting variable the server reads as set" })
                : t({ message: "not set", context: "road to launch, a hosting variable the server reads as not set" })}
              {" · "}
              {v.seed}
            </span>
          </li>
        ))}
      </ul>
      {toSet.length ? (
        // The same names as the list above, as one block to paste: folded, so the list is said once (mobile pass, 7 Dec 2026).
        <details data-road-host-paste="">
          <summary className="cursor-pointer py-3 text-sm font-medium text-foreground">
            {t({ message: `Show the ${toSet.length} still to set as one block to paste`, context: "road to launch, hosting in one sitting: opens the paste block" })}
          </summary>
          <pre className="m-0 whitespace-pre-wrap text-sm text-foreground" aria-label={t({ message: "The variables still to set, to paste", context: "road to launch, hosting in one sitting: the paste block" })}>
            {toSet.map((v) => `${v.name}=`).join("\n")}
          </pre>
        </details>
      ) : null}
    </div>
  );
}
