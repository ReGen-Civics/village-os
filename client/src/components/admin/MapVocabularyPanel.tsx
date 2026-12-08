/**
 * The village's own words for what is on its map.
 *
 * `PUT /api/admin/map/vocabulary` has existed, been sanitised and been round
 * tripped through the scene export since the map shipped, and nothing in the
 * browser ever called it: the only writer was `scripts/import-map-scene.ts`, a
 * CLI. So a village could rename nothing without a developer.
 *
 * The artifact does apply these live. Its message handler takes
 * `{type:"config", vocabulary}` through `applyVocabulary` over
 * `VOCAB_KEYS = ['road','water','zone','media','phases']`, and the shell pushes
 * the document into the frame on every load (`LivingMap.tsx`).
 *
 * THE WHOLE DOCUMENT GOES BACK, EVERY TIME. `sanitiseMapVocabulary` rebuilds
 * the document from named keys and `put` replaces it, so a save that omitted
 * `media` would erase every medium the village had named. This panel edits four
 * of the five keys and carries `media` through untouched, and it says so where
 * a founder can read it.
 *
 * Takes no password prop, and gates its FETCHES on `useIsAdmin` as well as its
 * JSX, so it can be mounted on the map page without handing a member a console
 * refusal on load. The reasoning in full is in MapSkinPanel.tsx, which moved
 * for the same reason on the same day.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useIsAdmin } from "@/contexts/AuthContext";
import { gameFetch } from "@/lib/gameApi";
import { API_BASE } from "./adminApi";
import { Trans, useLingui } from "@lingui/react/macro";

const inputCls =
  "border border-gray-200 rounded-lg px-2 py-1.5 text-sm min-h-[44px] w-full focus:outline-none focus:ring-2 focus:ring-teal-deep";
const btnCls =
  "min-h-[44px] px-3 text-sm rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-teal-deep disabled:opacity-40";

/** One word per line in, a trimmed list out. */
const linesOf = (list: unknown): string =>
  (Array.isArray(list) ? list : []).map((s) => String(s)).join("\n");
const wordsOf = (text: string): string[] =>
  text.split("\n").map((s) => s.trim()).filter(Boolean);

export default function MapVocabularyPanel() {
  const { t } = useLingui();
  const mayAdminister = useIsAdmin();
  const [vocab, setVocab] = useState<any>(null);
  const [road, setRoad] = useState("");
  const [water, setWater] = useState("");
  const [zone, setZone] = useState("");
  const [phases, setPhases] = useState<Array<[string, string]>>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!mayAdminister) return;
    try {
      const res = await gameFetch(`${API_BASE}/map/vocabulary`);
      const d = res.ok ? await res.json() : null;
      const v = d?.vocabulary ?? {};
      setVocab(v);
      setRoad(linesOf(v.road));
      setWater(linesOf(v.water));
      setZone(linesOf(v.zone));
      setPhases(Object.entries(v.phases ?? {}).map(([k, val]) => [String(k), String(val)]));
    } catch { setVocab(null); }
  }, [mayAdminister]);
  useEffect(() => { void load(); }, [load]);

  // Nothing for a member, matching the fetch gate: every control here writes.
  if (!mayAdminister) return null;
  if (!vocab) return null;

  const save = async () => {
    setSaving(true);
    const next = {
      ...vocab,
      road: wordsOf(road),
      water: wordsOf(water),
      zone: wordsOf(zone),
      phases: Object.fromEntries(phases.filter(([k, v]) => k.trim() && v.trim())),
      // Carried through untouched. Losing it here would erase every medium the
      // village named, because the server replaces the whole document.
      media: Array.isArray(vocab.media) ? vocab.media : [],
    };
    const res = await gameFetch(`${API_BASE}/admin/map/vocabulary`, {
      method: "PUT",
      body: JSON.stringify({ vocabulary: next }),
    });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) { toast.error(d?.message ?? d?.error ?? "That did not save"); return; }
    // The server echoes back what SURVIVED the sanitiser, so a word it refused
    // disappears from the boxes rather than sitting there looking saved.
    const v = d.vocabulary ?? next;
    setVocab(v);
    setRoad(linesOf(v.road));
    setWater(linesOf(v.water));
    setZone(linesOf(v.zone));
    setPhases(Object.entries(v.phases ?? {}).map(([k, val]) => [String(k), String(val)]));
    toast.success(t({ message: "Words saved. The map reads them on its next load", context: "MapVocabularyPanel, toast" }));
  };

  /*
   * THE FIELD NAME IS THE NAME, and the examples under it are a description.
   * A wrapping <label> names its control with every string it contains, so
   * without the explicit aria-label this box announced as "Paths and roads
   * Track, lane, camino. The first is the default." on every focus. The hint
   * earns its place on screen; it just cannot be part of the name.
   */
  const box = (label: string, hint: string, value: string, onChange: (v: string) => void) => {
    const hintId = `map-vocab-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-hint`;
    return (
      <label className="text-xs text-gray-500 block">
        <span className="font-medium text-gray-700">{label}</span>
        <textarea rows={5} value={value} onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          aria-describedby={hintId}
          className="w-full mt-1 border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-deep" />
        <span id={hintId} className="block text-[11px] text-muted-foreground mt-0.5">{hint}</span>
      </label>
    );
  };

  return (
    <div className="bg-white border border-gray-100 rounded-xl p-5">
      <h3 className="font-semibold text-gray-900 mb-1"><Trans context="MapVocabularyPanel, h3">The map's words</Trans></h3>
      <p className="text-xs text-gray-500 mb-3">
        <Trans context="MapVocabularyPanel, p">What this village calls its paths, its water and its areas, and what it
        calls each build phase. The map applies these the next time it loads.
        One word per line.
      </Trans></p>

      <div className="grid sm:grid-cols-3 gap-3">
        {box(t({ message: "Paths and roads", context: "MapVocabularyPanel, label of the paths words box" }), t({ message: "Track, lane, camino. The first is the default.", context: "MapVocabularyPanel, hint under the paths words box" }), road, setRoad)}
        {box(t({ message: "Water", context: "MapVocabularyPanel, label of the water words box" }), t({ message: "Creek, spring, quebrada.", context: "MapVocabularyPanel, hint under the water words box" }), water, setWater)}
        {box(t({ message: "Areas and zones", context: "MapVocabularyPanel, label of the areas words box" }), t({ message: "Zone one, food forest, the flats.", context: "MapVocabularyPanel, hint under the areas words box" }), zone, setZone)}
      </div>

      <fieldset className="mt-4 border-0 p-0 m-0">
        <legend className="text-xs font-medium text-gray-700"><Trans context="MapVocabularyPanel, legend">Build phases</Trans></legend>
        <p className="text-[11px] text-muted-foreground mb-2">
          <Trans context="MapVocabularyPanel, p">The map keeps the numbers for its export; these are the words a person reads.
        </Trans></p>
        <div className="space-y-2">
          {phases.map(([k, v], i) => (
            <div key={i} className="grid sm:grid-cols-12 gap-2 items-end">
              <label className="text-xs text-gray-500 sm:col-span-3">
                <Trans context="MapVocabularyPanel, label of the phase number box">Phase number</Trans>
                <input value={k} inputMode="numeric" className={`${inputCls} mt-1`}
                  onChange={(e) => setPhases(phases.map((p, j) => (j === i ? [e.target.value, p[1]] : p)))} />
              </label>
              <label className="text-xs text-gray-500 sm:col-span-7">
                <Trans context="MapVocabularyPanel, label of the phase name box">What it is called</Trans>
                <input value={v} className={`${inputCls} mt-1`}
                  onChange={(e) => setPhases(phases.map((p, j) => (j === i ? [p[0], e.target.value] : p)))} />
              </label>
              <div className="sm:col-span-2">
                <button type="button" className={`${btnCls} text-red-600 border-red-200 w-full`}
                  aria-label={t({ message: `Remove phase ${k}`, context: "MapVocabularyPanel, aria-label" })}
                  onClick={() => setPhases(phases.filter((_, j) => j !== i))}><Trans context="MapVocabularyPanel, button">Remove</Trans></button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" className={`${btnCls} mt-2`}
          onClick={() => setPhases([...phases, [String(phases.length + 1), ""]])}><Trans context="MapVocabularyPanel, button">Add a phase</Trans></button>
      </fieldset>

      <p className="text-[11px] text-muted-foreground mt-4">
        {Array.isArray(vocab.media) && vocab.media.length
          ? t({ message: `${vocab.media.length} named medium(s) travel with this document and are edited on the map itself. Saving here keeps them.`, context: "MapVocabularyPanel, note when media types are already named" })
          : t({ message: "Media types are named on the map itself and travel with this document.", context: "MapVocabularyPanel, note when no media types are named" })}
      </p>

      <button type="button" onClick={save} disabled={saving}
        className="mt-3 min-h-[44px] px-4 text-sm rounded-lg bg-teal-deep text-white font-medium focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-teal-deep disabled:opacity-40">
        {saving ? t({ message: "Saving…", context: "MapVocabularyPanel, save button while it works" }) : t({ message: "Save the words", context: "MapVocabularyPanel, save button" })}
      </button>
    </div>
  );
}
