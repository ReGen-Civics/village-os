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
import { useCallback, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { useIsAdmin } from "@/contexts/AuthContext";
import { gameFetch } from "@/lib/gameApi";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import type { SaveChange } from "@/lib/unsavedChanges";
import { API_BASE, refusal } from "./adminApi";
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
  const id = useId();

  const take = useCallback((v: any) => {
    setVocab(v);
    setRoad(linesOf(v.road));
    setWater(linesOf(v.water));
    setZone(linesOf(v.zone));
    setPhases(Object.entries(v.phases ?? {}).map(([k, val]) => [String(k), String(val)]));
  }, []);
  const load = useCallback(async () => {
    if (!mayAdminister) return;
    try {
      const res = await gameFetch(`${API_BASE}/map/vocabulary`);
      const d = res.ok ? await res.json() : null;
      take(d?.vocabulary ?? {});
    } catch { setVocab(null); }
  }, [mayAdminister, take]);
  useEffect(() => { void load(); }, [load]);

  // Nothing for a member, matching the fetch gate: every control here writes.
  if (!mayAdminister) return null;
  if (!vocab) return null;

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
  const NAMES = {
    road: t({ message: "Paths and roads", context: "MapVocabularyPanel, label of the paths words box" }),
    water: t({ message: "Water", context: "MapVocabularyPanel, label of the water words box" }),
    zone: t({ message: "Areas and zones", context: "MapVocabularyPanel, label of the areas words box" }),
    phases: t({ message: "Build phases", context: "MapVocabularyPanel, legend" }),
  };
  const said = (v: unknown) => (Array.isArray(v) ? v : Object.values(v ?? {})).join(", ");
  const changed = (Object.keys(NAMES) as (keyof typeof NAMES)[]).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(vocab[k] ?? (k === "phases" ? {} : [])));
  const changes = (): SaveChange[] => changed.map((k) => ({ label: NAMES[k], was: said(vocab[k]), now: said(next[k]), at: `${id}-${k}` }));

  const save = async (): Promise<SaveResult> => {
    const failed = t({ message: "That did not save", context: "MapVocabularyPanel, why the words did not save" });
    try {
      const res = await gameFetch(`${API_BASE}/admin/map/vocabulary`, {
        method: "PUT",
        body: JSON.stringify({ vocabulary: next }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, reason: refusal(d, failed) };
      // The server echoes back what SURVIVED the sanitiser, so a word it refused
      // disappears from the boxes rather than sitting there looking saved.
      take(d.vocabulary ?? next);
      toast.success(t({ message: "Words saved. The map reads them on its next load", context: "MapVocabularyPanel, toast" }));
      return { ok: true };
    } catch {
      return { ok: false, reason: failed };
    }
  };

  /*
   * THE FIELD NAME IS THE NAME, and the examples under it are a description.
   * A wrapping <label> names its control with every string it contains, so
   * without the explicit aria-label this box announced as "Paths and roads
   * Track, lane, camino. The first is the default." on every focus. The hint
   * earns its place on screen; it just cannot be part of the name.
   */
  const box = (k: keyof typeof NAMES, label: string, hint: string, value: string, onChange: (v: string) => void) => {
    const hintId = `map-vocab-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-hint`;
    return (
      <label className="text-xs text-gray-500 block">
        <span className="font-medium text-gray-700">{label}</span>
        <textarea id={`${id}-${k}`} rows={5} value={value} onChange={(e) => onChange(e.target.value)}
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
        {box("road", NAMES.road, t({ message: "Track, lane, camino. The first is the default.", context: "MapVocabularyPanel, hint under the paths words box" }), road, setRoad)}
        {box("water", NAMES.water, t({ message: "Creek, spring, quebrada.", context: "MapVocabularyPanel, hint under the water words box" }), water, setWater)}
        {box("zone", NAMES.zone, t({ message: "Zone one, food forest, the flats.", context: "MapVocabularyPanel, hint under the areas words box" }), zone, setZone)}
      </div>

      <fieldset id={`${id}-phases`} className="mt-4 border-0 p-0 m-0">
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

      <SaveBar count={changed.length} changes={changes} onSave={save} onDiscard={() => take(vocab)} what={t({ message: "The map's words", context: "MapVocabularyPanel, h3" })} />
    </div>
  );
}
