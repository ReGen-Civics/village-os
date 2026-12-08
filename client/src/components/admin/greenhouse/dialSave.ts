/**
 * SAVING DIALS: the route Game Mechanics saves through, unchanged (`PUT /api/admin/variables/:key`, `writeDial` on
 * the server, every check and every refusal its own). One write per changed dial, through the save bar's own
 * `saveEach`, so the bar says only what the server said and a refused dial keeps its typed value.
 */
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { saveEach, type SaveResult } from "@/components/SaveBar";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { changedDials, type DialRow } from "./dials";

export async function saveDials(password: string, dials: readonly DialRow[], drafts: Readonly<Record<string, string>>): Promise<{ result: SaveResult; failedKeys: Set<string>; refusals: Record<string, string> }> {
  // The server's sentence for each refused dial, so its card can say it beside the field as well as on the bar.
  const refusals: Record<string, string> = {};
  const saved = await saveEach(
    changedDials(dials, drafts).map((d) => ({
      key: d.key,
      label: String(d.label ?? d.key),
      run: async () => {
        const res = await fetch(`${API_BASE}/admin/variables/${encodeURIComponent(d.key)}`, {
          method: "PUT",
          headers: authHeaders(password, { "Content-Type": "application/json" }),
          body: JSON.stringify({ value: drafts[d.key] }),
        });
        if (res.ok) return null;
        const said = refusal(await res.json().catch(() => ({})), i18n._(msg({ message: "Invalid value", context: "greenhouse dials, error when the server refused a dial value" })));
        refusals[d.key] = said;
        return said;
      },
    })),
  );
  return { ...saved, refusals };
}
