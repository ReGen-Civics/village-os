/**
 * THE VILLAGE'S OWN SEAT PRESETS, the founding write (seat settings PR3).
 *
 * A preset is a starting point for one group of a seat's terms. The
 * platform's are shapes with blank amounts and ship in code; the village's
 * own may carry the village's figures and are data, in the `seat-presets`
 * document, written here through `PUT /api/admin/seat-presets`. The rules a
 * save must meet are `seatPresetsDocProblems` (shared/seatTermsOffer.ts), and
 * the route answers with the same sentence this shows.
 *
 * RETIRED, NEVER DELETED. There is no delete button because the route refuses
 * one: an offer may name the preset it started from, and a drawer that cannot
 * find it cannot say so. Retiring takes a preset out of the picker and keeps
 * it in the document. Changing a preset's values raises its version.
 *
 * A person's own card is never copied in here. A preset is a shape a village
 * offers any seat, so it carries a seat's terms and no member's name.
 *
 * Light only, by ruling, in the admin's own inks.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { GROUP_LABELS, SETTINGS_GROUPS, type SeatSettings, type SettingsGroup } from "@shared/seatSettings";
import { seatPresetsDocProblems, villagePresetsFrom, type VillagePresetRow } from "@shared/seatTermsOffer";
import SeatSettingsFields from "@/components/governance/SeatSettingsFields";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { forgetVillagePresets } from "@/lib/seatPresetsRead";
import { gameFetch } from "@/lib/gameApi";
import { settingsWords } from "@shared/seatSettings";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

/** Each line is a message descriptor: the panel says it with `i18n._` where it draws it. */
export const PRESET_EDITOR_WORDS = {
  title: msg({ message: "Village role presets", context: "village presets panel, heading" }),
  sub: msg({ message: "Starting points for a role's terms, with this village's own figures. Members pick them after the platform's shapes. Retired presets leave the picker and stay on record.", context: "village presets panel, line under the heading" }),
  add: msg({ message: "Add a preset", context: "village presets panel, sub-heading of the add form" }),
  group: msg({ message: "Group", context: "village presets panel, add form: which group of a role's terms the preset sets" }),
  label: msg({ message: "Name", context: "village presets panel, add form: the preset's name" }),
  blurb: msg({ message: "One line a member reads", context: "village presets panel, add form: the line a member reads about the preset" }),
  save: msg({ message: "Save preset", context: "village presets panel, add form: save button" }),
  retire: msg({ message: "Retire", context: "village presets panel, button that takes a preset out of the picker" }),
  retired: msg({ message: "retired", context: "village presets panel, tag before the date a preset was retired" }),
  none: msg({ message: "No village presets yet.", context: "village presets panel, empty list" }),
  unread: msg({ message: "The village's presets could not be read just now. Nothing here was changed.", context: "village presets panel, the list could not be read" }),
} as const satisfies Record<string, MessageDescriptor>;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

export default function VillagePresetsEditor({ password }: { password: string }) {
  const { t, i18n } = useLingui();
  const [rows, setRows] = useState<VillagePresetRow[] | null>(null);
  const [group, setGroup] = useState<SettingsGroup>("pay");
  const [label, setLabel] = useState("");
  const [blurb, setBlurb] = useState("");
  const [draft, setDraft] = useState<SeatSettings>({ v: 1 });
  const [busy, setBusy] = useState(false);
  const [unread, setUnread] = useState(false);

  // The house helper, like every sibling panel, and a read that fails says so
  // rather than drawing "no presets yet": an unread list is not an empty one.
  const load = useCallback(async () => {
    try {
      const res = await gameFetch(`${API_BASE}/admin/seat-presets`, { headers: authHeaders(password) });
      const body = await res.json().catch(() => ({}));
      setUnread(!res.ok);
      setRows(res.ok && Array.isArray(body?.presets) ? body.presets : []);
    } catch {
      setUnread(true);
      setRows([]);
    }
  }, [password]);
  useEffect(() => {
    void load();
  }, [load]);

  const put = async (presets: VillagePresetRow[], said: string) => {
    const problems = seatPresetsDocProblems({ presets }, { presets: rows ?? [] });
    if (problems.length > 0) {
      toast.error(problems[0]);
      return false;
    }
    setBusy(true);
    try {
      const res = await gameFetch(`${API_BASE}/admin/seat-presets`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ presets }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(refusal(body, t({ message: "That did not save", context: "VillagePresetsEditor, toast" })));
        return false;
      }
      toast.success(said);
      forgetVillagePresets();
      setRows(Array.isArray(body?.presets) ? body.presets : presets);
      return true;
    } catch {
      toast.error(t({ message: "That did not save", context: "VillagePresetsEditor, toast" }));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    const id = `custom:${slug(label)}`;
    const row: VillagePresetRow = { id, group, label: label.trim(), blurb: blurb.trim(), version: 1, values: draft[group] ?? null, retiredAt: null };
    if (await put([...(rows ?? []), row], t({ message: "Preset saved", context: "VillagePresetsEditor, toast after a preset was saved" }))) {
      setLabel("");
      setBlurb("");
      setDraft({ v: 1 });
    }
  };

  const retire = (id: string) =>
    void put(
      (rows ?? []).map((r) => (r.id === id ? { ...r, retiredAt: new Date().toISOString().slice(0, 10) } : r)),
      t({ message: "Preset retired", context: "VillagePresetsEditor, toast after a preset was retired" }),
    );

  const readable = new Map(villagePresetsFrom({ presets: rows ?? [] }).map((p) => [p.id, p]));
  const inputCls = "mt-1 w-full rounded-lg border border-gray-200 px-2 py-1.5 text-sm";

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5" data-village-presets-editor="">
      <h3 className="font-semibold text-gray-900">{i18n._(PRESET_EDITOR_WORDS.title)}</h3>
      <p className="mt-1 text-xs text-gray-500">{i18n._(PRESET_EDITOR_WORDS.sub)}</p>

      <ul className="mt-3 space-y-2">
        {unread && <li className="text-xs text-amber-800">{i18n._(PRESET_EDITOR_WORDS.unread)}</li>}
        {!unread && rows !== null && rows.length === 0 && <li className="text-xs text-muted-foreground">{i18n._(PRESET_EDITOR_WORDS.none)}</li>}
        {(rows ?? []).map((r) => {
          const p = readable.get(r.id);
          const headline = p ? settingsWords({ v: 1, [p.group]: p.values } as SeatSettings).find((w) => w.group === p.group)?.headline : null;
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-100 px-3 py-2 text-sm">
              <span className="font-medium text-gray-800">{r.label}</span>
              <span className="text-xs text-gray-500">
                <Trans context="VillagePresetsEditor, span">{GROUP_LABELS[r.group] ?? r.group} · v{r.version}</Trans>
              </span>
              {headline && <span className="text-xs text-gray-600">{headline}</span>}
              {r.retiredAt ? (
                <span className="ml-auto text-xs text-muted-foreground">{i18n._(PRESET_EDITOR_WORDS.retired)} {r.retiredAt}</span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => retire(r.id)}
                  className="ml-auto min-h-[44px] rounded-lg px-3 text-xs text-gray-600 hover:bg-gray-100 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-deep"
                >
                  {i18n._(PRESET_EDITOR_WORDS.retire)}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-4 border-t border-gray-100 pt-3">
        <p className="text-sm font-medium text-gray-800">{i18n._(PRESET_EDITOR_WORDS.add)}</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <label className="text-xs text-gray-500">
            {i18n._(PRESET_EDITOR_WORDS.group)}
            <select value={group} onChange={(e) => setGroup(e.target.value as SettingsGroup)} className={inputCls}>
              {SETTINGS_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {GROUP_LABELS[g]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-gray-500">
            {i18n._(PRESET_EDITOR_WORDS.label)}
            <input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} className={inputCls} />
          </label>
          <label className="text-xs text-gray-500">
            {i18n._(PRESET_EDITOR_WORDS.blurb)}
            <input value={blurb} maxLength={200} onChange={(e) => setBlurb(e.target.value)} className={inputCls} />
          </label>
        </div>
        <div className="mt-3">
          <SeatSettingsFields group={group} settings={draft} onChange={setDraft} />
        </div>
        <button
          type="button"
          disabled={busy || !label.trim() || draft[group] === undefined}
          onClick={() => void add()}
          className="mt-3 min-h-[44px] rounded-lg border border-gray-200 px-3 text-sm disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-deep"
        >
          {i18n._(PRESET_EDITOR_WORDS.save)}
        </button>
      </div>
    </div>
  );
}
