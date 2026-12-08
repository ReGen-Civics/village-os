import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useIsAdmin } from "@/contexts/AuthContext";
import { gameFetch } from "@/lib/gameApi";
import { writeStored } from "@/lib/safeStorage";
import {
  DEFAULT_MAP_SKIN,
  FLOW_STYLES,
  ICON_MODES,
  LABEL_STYLES,
  MAP_SKIN_SAVED_EVENT,
  MAP_SKIN_SAVED_KEY,
  MAP_THEMES,
  RUNTIME_PAINTERLY,
  SKIN_BOUNDS,
  type MapSkin,
} from "@shared/mapSkin";
import { Trans, useLingui } from "@lingui/react/macro";
import MicInput from "@/components/form/MicInput";

/**
 * Admin, Make This Yours, step 6: how the Living Map draws this village.
 *
 * Every dial the map itself offers is here, which is deliberate. A founder
 * styling their land wants to see the map change while they decide, so the
 * wizard shows the whole set instead of a curated three.
 *
 * The stored shape is the map artifact's own export format (shared/mapSkin.ts),
 * so a founder can style inside the map, export, and land on these values.
 * Scales are fractions in storage and percent on screen; the conversion
 * happens at this boundary and nowhere else.
 *
 * Self-contained like LookPanel and TypographyPanel, for the same reason:
 * Admin.tsx is a large file other workstreams edit, so the mount is one line.
 *
 * ── IT TAKES NO PASSWORD PROP, AND THAT IS WHAT LETS IT LEAVE ADMIN ─────────
 *
 * It used to take `password` and spell `Authorization: Bearer ${password}` by
 * hand. That value was never a password: `AdminGate` (client/src/pages/Admin
 * .tsx) hands down `authToken()`, the session token, and `isAdmin` on the
 * server resolves it through `authedUser`. The prop name was wrong and
 * Admin.tsx said so, calling the rename "deliberate later cleanup".
 *
 * Reading the token from the session instead is what makes the panel mountable
 * anywhere. Rye asked for the map editors to live on the map, so this one has
 * to work on a page that has no admin password to pass it. `gameFetch` is the
 * one place that attaches the token (LivingMap.tsx:644 makes the same point
 * about the same deployment), so it does the whole job.
 *
 * The other nineteen admin panels still use `authHeaders(password)` from
 * components/admin/adminApi.ts. That call is EQUIVALENT, same header and same
 * token, so this is not a fix they are waiting on; converting them is the
 * cleanup Admin.tsx already named and it is not this change.
 *
 * ── AND IT ASKS FOR NOTHING WHEN THE VIEWER IS NOT AN ADMIN ─────────────────
 *
 * `load` is gated on `useIsAdmin`, not only the JSX. On a member-facing page a
 * panel that fetches an admin route on mount gives every member a 401 in the
 * console on a page they open daily, and a call that cannot succeed should
 * never leave the browser.
 */
export default function MapSkinPanel() {
  const { t } = useLingui();
  const mayAdminister = useIsAdmin();
  const [skin, setSkin] = useState<MapSkin | null>(null);
  const [saving, setSaving] = useState(false);

  /**
   * Read the skin the MAP reads.
   *
   * `/api/map/skin` is the same document the shell hands the iframe, so the
   * panel and the land can never show different answers. It sits behind the
   * map module's gate, so a village with the map off gets a 404 there; the
   * brand document is the fallback for exactly that case, and it is the same
   * object either way (both are `getBrand().skin`).
   */
  const load = useCallback(async () => {
    if (!mayAdminister) return;
    try {
      let stored: any = null;
      const viaMap = await gameFetch("/api/map/skin");
      if (viaMap.ok) stored = (await viaMap.json())?.skin;
      if (!stored) {
        const res = await gameFetch("/api/admin/brand");
        stored = (await res.json())?.brand?.skin;
      }
      setSkin({ ...DEFAULT_MAP_SKIN, ...(stored ?? {}) });
    } catch { toast.error(t({ message: "Could not load the map settings", context: "MapSkinPanel, toast" })); }
  }, [mayAdminister]);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!skin) return;
    setSaving(true);
    try {
      /*
       * `{ skin }` alone, and the server MERGES PER SECTION (server/index.ts,
       * the PUT handler): `project: { ...current.project, ...(req.body.project
       * ?? {}) }` and the same shape for currency, images, setup, theme and
       * identityPack. An absent section spreads from what is stored, so a map
       * style save cannot reach the village's name or its currency.
       */
      const res = await gameFetch("/api/admin/brand", {
        method: "PUT",
        body: JSON.stringify({ skin }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      // Read the saved document back. The server clamps and drops values it
      // does not recognise, so showing what it stored keeps the panel honest
      // about a colour or a scale that did not survive the trip.
      setSkin({ ...DEFAULT_MAP_SKIN, ...(data.brand?.skin ?? {}) });
      /*
       * Tell an open map to retint. Twice, for the two places it can be: the
       * custom event reaches this tab, the localStorage write reaches the
       * others. The timestamp is never read; it exists so the key CHANGES,
       * because writing an identical value fires no storage event.
       */
      window.dispatchEvent(new Event(MAP_SKIN_SAVED_EVENT));
      writeStored("local", MAP_SKIN_SAVED_KEY, String(Date.now()));
      toast.success(t({ message: "Map style saved. An open map retints straight away", context: "MapSkinPanel, toast" }));
    } catch { toast.error(t({ message: "Save failed", context: "MapSkinPanel, toast" })); }
    setSaving(false);
  };

  // Nothing for a member, not even a disabled shell: the controls here all
  // write, so a visible-but-dead copy would only advertise a refusal.
  if (!mayAdminister) return null;
  if (!skin) return null;
  const set = (patch: Partial<MapSkin>) => setSkin({ ...skin, ...patch });

  /** Percent on screen, fraction in storage. */
  const scaleRow = (
    key: "label_scale" | "global_scale",
    label: string,
    hint: string,
  ) => {
    const b = SKIN_BOUNDS[key];
    const pct = Math.round(skin[key] * 100);
    return (
      <div>
        <label className="block text-sm font-medium text-gray-900 mb-1" htmlFor={`skin-${key}`}>
          {label} <span className="font-normal text-muted-foreground">{pct}%</span>
        </label>
        <input
          id={`skin-${key}`}
          type="range"
          min={Math.round(b.min * 100)}
          max={Math.round(b.max * 100)}
          value={pct}
          onChange={(e) => set({ [key]: Number(e.target.value) / 100 } as Partial<MapSkin>)}
          className="w-full accent-teal-deep"
        />
        <p className="text-[11px] text-muted-foreground">{hint}</p>
      </div>
    );
  };

  /**
   * A painterly dial is a fraction or "not set", and the difference matters:
   * unset leaves the map's baked-in look alone.
   *
   * Percent on the slider, fraction in storage, converted here and nowhere
   * else, exactly like the two scales above. The map's own slider does the
   * same division, which is why the stored value round-trips through its
   * export untouched.
   */
  const dialRow = (key: "brush" | "palette", label: string) => {
    const value = skin.painterly[key];
    const setDial = (v: number | null) =>
      set({ painterly: { ...skin.painterly, [key]: v } });
    /*
     * An unset dial shows what the map ACTUALLY draws, not a middle guess.
     * The slider sits at the runtime default and storage stays null until the
     * founder moves it, so opening this panel and saving changes nothing.
     */
    const shown = value ?? RUNTIME_PAINTERLY[key];
    return (
      <div>
        <label className="block text-sm font-medium text-gray-900 mb-1" htmlFor={`skin-${key}`}>
          {label}{" "}
          <span className="font-normal text-muted-foreground">
            {Math.round(shown * 100)}%{value === null ? ` ${t({ message: "(map default)", context: "map style panel, slider note when the dial is unset" })}` : ""}
          </span>
        </label>
        <div className="flex items-center gap-2">
          <input
            id={`skin-${key}`}
            type="range"
            min={Math.round(SKIN_BOUNDS.painterly.min * 100)}
            max={Math.round(SKIN_BOUNDS.painterly.max * 100)}
            value={Math.round(shown * 100)}
            onChange={(e) => setDial(Number(e.target.value) / 100)}
            className="flex-1 accent-teal-deep"
          />
          {value !== null && (
            <button type="button" onClick={() => setDial(null)}
              className="text-xs text-muted-foreground underline underline-offset-2 shrink-0">
              <Trans context="MapSkinPanel, button">reset
            </Trans></button>
          )}
        </div>
      </div>
    );
  };

  const colourRow = (key: "accent" | "parchment", label: string, placeholder: string) => (
    <div>
      <label className="block text-sm font-medium text-gray-900 mb-1.5">{label}</label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(skin[key]) ? skin[key] : placeholder}
          onChange={(e) => set({ [key]: e.target.value } as Partial<MapSkin>)}
          aria-label={label}
          className="h-9 w-12 rounded border border-gray-200 cursor-pointer"
        />
        {/* textbox-ok: a hex colour beside its picker, never spoken */}
        <input
          value={skin[key]}
          onChange={(e) => set({ [key]: e.target.value } as Partial<MapSkin>)}
          placeholder={placeholder}
          className="text-sm border border-gray-200 rounded-lg px-2.5 py-2 w-28 font-mono"
        />
        {skin[key] && (
          <button type="button" onClick={() => set({ [key]: "" } as Partial<MapSkin>)}
            className="text-xs text-muted-foreground underline underline-offset-2"><Trans context="MapSkinPanel, button">clear</Trans></button>
        )}
      </div>
    </div>
  );

  /*
   * The three "pick one of the map's words" rows. Options come from the
   * shared allowlists rather than being typed here, so the panel cannot offer
   * a value the sanitiser will throw away on save.
   */
  const choiceRow = (
    key: "icon_mode" | "flow_style" | "label_style",
    label: string,
    options: readonly string[],
    hint: string,
  ) => (
    <div>
      <label className="block text-sm font-medium text-gray-900 mb-1.5" htmlFor={`skin-${key}`}>{label}</label>
      <select
        id={`skin-${key}`}
        value={skin[key]}
        onChange={(e) => set({ [key]: e.target.value } as Partial<MapSkin>)}
        className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-2 bg-white"
      >
        {options.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <p className="text-[11px] text-muted-foreground mt-1">{hint}</p>
    </div>
  );

  /*
   * The checkbox is named by the toggle, described by the line under it. A
   * wrapping <label> would otherwise read both as one name, so a reader
   * tabbing these heard "Dream mist A soft haze over the land." where the
   * useful word is the first two.
   */
  const toggleRow = (key: "mist" | "glow", label: string, hint: string) => (
    <label className="flex items-start gap-2.5 cursor-pointer">
      <input
        type="checkbox"
        checked={skin[key]}
        onChange={(e) => set({ [key]: e.target.checked } as Partial<MapSkin>)}
        aria-label={label}
        aria-describedby={`map-skin-${key}-hint`}
        className="h-4 w-4 mt-0.5 accent-teal-deep"
      />
      <span>
        <span className="block text-sm font-medium text-gray-900">{label}</span>
        <span id={`map-skin-${key}-hint`} className="block text-[11px] text-muted-foreground">{hint}</span>
      </span>
    </label>
  );

  return (
    <div>
      <div className="grid md:grid-cols-2 gap-5 mb-5">
        <div>
          <label className="block text-sm font-medium text-gray-900 mb-1.5" htmlFor="skin-theme"><Trans context="MapSkinPanel, label">Land theme</Trans></label>
          <select
            id="skin-theme"
            value={skin.theme}
            onChange={(e) => set({ theme: e.target.value })}
            className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-2 bg-white"
          >
            <option value="">{t({ message: "Keep the map's own theme", context: "map style panel, land theme choice that leaves the map as it is" })}</option>
            {MAP_THEMES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-900 mb-1.5" htmlFor="skin-words"><Trans context="MapSkinPanel, label">Your land, in words</Trans></label>
          <MicInput
            id="skin-words"
            value={skin.words}
            onChange={(e) => set({ words: e.target.value.slice(0, 160) })}
            placeholder={t({ message: "high desert, red rock and juniper", context: "MapSkinPanel, placeholder" })}
            className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-2"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            <Trans context="MapSkinPanel, p">Grows a theme from the words themselves. The map uses this when no theme is picked above.
          </Trans></p>
        </div>

        {/* theme-ok: neutral colour-input default, never rendered as chrome */}
        {colourRow("accent", t({ message: "Accent", context: "map style panel, accent colour label" }), "#157f7d")}
        {/* theme-ok: neutral colour-input default, never rendered as chrome */}
        {colourRow("parchment", t({ message: "Parchment", context: "map style panel, parchment colour label" }), "#f3e7cf")}

        {scaleRow("label_scale", t({ message: "Label size", context: "map style panel, label size slider label" }), t({ message: "How large place names are drawn.", context: "map style panel, label size slider hint" }))}
        {scaleRow("global_scale", t({ message: "Map scale", context: "map style panel, map scale slider label" }), t({ message: "How large the whole plate is drawn.", context: "map style panel, map scale slider hint" }))}

        {choiceRow("icon_mode", t({ message: "Icon style", context: "map style panel, icon style choice label" }), ICON_MODES,
          t({ message: "Painted buildings, flat isometric ones, or let the map choose per building.", context: "map style panel, icon style choice hint" }))}
        {choiceRow("flow_style", t({ message: "Flow lines", context: "map style panel, flow lines choice label" }), FLOW_STYLES,
          t({ message: "How water, energy and the rest are drawn moving between places.", context: "map style panel, flow lines choice hint" }))}
        {choiceRow("label_style", t({ message: "Place names", context: "map style panel, place names choice label" }), LABEL_STYLES,
          t({ message: "Ribbons under each place, or carved tablets.", context: "map style panel, place names choice hint" }))}

        <div className="space-y-3 self-center">
          {toggleRow("mist", t({ message: "Dream mist", context: "map style panel, dream mist switch label" }), t({ message: "A soft haze over the land.", context: "map style panel, dream mist switch hint" }))}
          {toggleRow("glow", t({ message: "Village pulse", context: "map style panel, village pulse switch label" }), t({ message: "Lit buildings breathe when something is happening there.", context: "map style panel, village pulse switch hint" }))}
        </div>

        {dialRow("brush", t({ message: "Paint brush", context: "map style panel, paint brush slider label" }))}
        {dialRow("palette", t({ message: "Palette", context: "map style panel, palette slider label" }))}
      </div>

      {/* The caveat that used to live here is gone: the map's applySkinExport
          now drives the repaint from painterly.brush and painterly.palette, so
          both dials are real. */}
      <p className="text-xs text-muted-foreground mb-4">
        <Trans context="MapSkinPanel, p">Saved styling reaches an open map straight away. Everything here travels with the
        map's own export, so you can style inside the map and bring the result back.
      </Trans></p>

      <button onClick={save} disabled={saving}
        className="px-4 py-2 bg-teal-deep text-white rounded-lg text-sm font-medium disabled:opacity-50">
        {saving ? t({ message: "Saving...", context: "map style panel, save button while saving" }) : t({ message: "Save map style", context: "map style panel, save button" })}
      </button>
    </div>
  );
}
