/**
 * THE SPRING PLOT ON THE CONNECT STONE: the setup game's email plot, whole.
 *
 * The same component the setup game draws (SpringPlot), fed by the same four
 * reads (client/src/components/setupGame/setupGameApi.ts), so a key planted
 * here is the key Integrations shows and a domain laid here is the domain
 * Comms Settings checks. It draws on the setup game's own world styles.
 */
import { useCallback, useEffect, useState } from "react";
// A value import of the runtime, so the build compiles the message in `load` (config/navWords.ts says why).
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import type { DomainPanel, SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import SpringPlot from "@/components/setupGame/SpringPlot";
import { readComms, readDomain, readMap, said, type SetupGameMap } from "@/components/setupGame/setupGameApi";
import { useVillageName } from "@/hooks/useVillageName";
import "@/components/setupGame/forest.css";

export default function SpringHere() {
  const [map, setMap] = useState<SetupGameMap | null>(null);
  const [comms, setComms] = useState<SettingsPayload | null>(null);
  const [domain, setDomain] = useState<DomainPanel | null>(null);
  const [problem, setProblem] = useState("");
  const guide = useVillageName("");
  const load = useCallback(async () => {
    const [m, c, d] = await Promise.all([readMap(), readComms(), readDomain()]);
    if (!m.ok) return setProblem(said(m.data, i18n._(msg({ message: "The village's keys could not be read. Sign in again and try once more.", context: "road to launch, the Spring plot: the keys could not be read" }))));
    setProblem("");
    setMap(m.data);
    if (c.ok) setComms(c.data);
    if (d.ok) setDomain(d.data);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="sg-world sg-inline rounded-2xl" data-road-spring="">
      <div className="sg-wrap">
        {problem ? <div className="sg-card" role="alert">{problem}</div> : null}
        {!map && !problem ? (
          <p className="sg-note">
            <Trans context="road to launch, while the Spring plot is read">Reading the village's keys.</Trans>
          </p>
        ) : null}
        {map ? (
          <SpringPlot comms={comms} domain={domain} seeds={map.seeds} village={map.village} guide={guide || map.village} phase={map.phase} setComms={setComms} setDomain={setDomain} />
        ) : null}
      </div>
    </div>
  );
}
