/**
 * FIELD NOTES: the same forest as a plain checklist, for a screen reader and
 * for anyone who would rather read a table than walk a forest. It reads the
 * very same state as the Journey, so if a thing cannot be shown here, the
 * game is hiding something.
 */
import type { SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import type { LaunchItem, SeedState, SetupGameMap } from "./setupGameApi";
import { LAYER_WORD, LIGHT_SAID, orderedLayers, seedLight } from "./journeyModel";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@lingui/core";

export default function FieldNotes({ map, launch, comms }: { map: SetupGameMap; launch: LaunchItem[]; comms: SettingsPayload | null }) {
  const { t } = useLingui();
  const rows = new Map(launch.map((i) => [i.id, i]));
  const seen = new Set<string>();
  const lines: Array<{ s: SeedState; where: string }> = [];
  for (const layer of orderedLayers(map)) {
    for (const id of layer.seeds) {
      if (map.seeds[id] && !seen.has(id)) {
        seen.add(id);
        lines.push({ s: map.seeds[id], where: LAYER_WORD[layer.layer] ?? layer.title });
      }
    }
  }
  for (const m of map.modules) {
    if (m.lifecycle === "off") continue;
    for (const id of m.seeds) {
      if (map.seeds[id] && !seen.has(id)) {
        seen.add(id);
        lines.push({ s: map.seeds[id], where: m.name });
      }
    }
  }
  return (
    <div className="sg-notes">
      <table>
        <thead>
          <tr>
            <th scope="col"><Trans context="FieldNotes, th">Planting</Trans></th>
            <th scope="col"><Trans context="FieldNotes, th">Where</Trans></th>
            <th scope="col"><Trans context="FieldNotes, th">Status</Trans></th>
            <th scope="col"><Trans context="FieldNotes, th">What it grants</Trans></th>
            <th scope="col"><Trans context="FieldNotes, th">Plant it</Trans></th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ s, where }) => {
            const l = seedLight(s, rows, comms);
            return (
              <tr key={s.id}>
                <td>
                  <b>{s.title}</b>
                  {s.keystone ? ` ${t({ message: "(keystone)", context: "field notes, tag after a planting that holds others up" })}` : ""}
                </td>
                <td>{where}</td>
                <td>
                  {i18n._(LIGHT_SAID[l.light])}.{l.detail ? ` ${l.detail}` : ""}
                </td>
                <td>{s.consequence}</td>
                <td>{l.spring ? t({ message: "In the Spring plot", context: "field notes, where to plant it: the Spring plot" }) : l.fixAt ? <a href={l.fixAt}>{l.fixLabel || t({ message: "Open", context: "field notes, link to where a planting is done" })}</a> : s.byHand ?? t({ message: "On the hosting service", context: "field notes, where to plant it: the hosting service" })}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
