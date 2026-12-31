import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { CHARACTER_CARDS, GAME_TOKENS, OVERRIDE_SLOTS, deriveTheme, sanitizeGameTokens, sanitizeOverrides, type GameToken } from "@shared/brandTokens";
import { announceThemeChange } from "@/lib/liveTheme";
import EmailLookFields from "@/components/EmailLookFields";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { changedKeys } from "@/lib/unsavedChanges";

const LOOK_KEYS = ["seed", "character", "place", "accent", "mode", "overrides", "tokens", "email"] as const;

/** What each game token paints (gap G3). Every name in GAME_TOKENS has a line. */
const TOKEN_WORDS: Record<GameToken, MessageDescriptor> = {
  "paper": msg({ message: "Paper (anything signed or sworn)", context: "admin look, what a game token paints" }),
  "paper-2": msg({ message: "Second paper", context: "admin look, what a game token paints" }),
  "paper-foreground": msg({ message: "Ink on paper", context: "admin look, what a game token paints" }),
  "paper-muted": msg({ message: "Quiet ink on paper", context: "admin look, what a game token paints" }),
  "success": msg({ message: "Success", context: "admin look, what a game token paints" }),
  "ceremony": msg({ message: "Ceremony", context: "admin look, what a game token paints" }),
  "seal": msg({ message: "Seal ink", context: "admin look, what a game token paints" }),
  "stamp-alt": msg({ message: "Second stamp ink", context: "admin look, what a game token paints" }),
  "surface-deep": msg({ message: "Deepest ground", context: "admin look, what a game token paints" }),
  "glow": msg({ message: "Glow behind a picture", context: "admin look, what a game token paints" }),
  "place-1": msg({ message: "First place", context: "admin look, what a game token paints" }),
  "place-2": msg({ message: "Second place", context: "admin look, what a game token paints" }),
  "place-3": msg({ message: "Third place", context: "admin look, what a game token paints" }),
  "map-sea": msg({ message: "Map sea", context: "admin look, what a game token paints" }),
  "map-land": msg({ message: "Map land", context: "admin look, what a game token paints" }),
  "map-line": msg({ message: "Map lines", context: "admin look, what a game token paints" }),
  "map-water": msg({ message: "Map water", context: "admin look, what a game token paints" }),
  "map-grid": msg({ message: "Map grid", context: "admin look, what a game token paints" }),
  "map-fog": msg({ message: "Map fog", context: "admin look, what a game token paints" }),
  "destructive": msg({ message: "Danger", context: "admin look, what a game token paints" }),
  "day-ground": msg({ message: "Light mode: page ground", context: "admin look, what a game token paints" }),
  "day-panel": msg({ message: "Light mode: panels", context: "admin look, what a game token paints" }),
  "day-panel-raised": msg({ message: "Light mode: tiles inside a panel", context: "admin look, what a game token paints" }),
  "day-ink": msg({ message: "Light mode: text", context: "admin look, what a game token paints" }),
  "day-ink-dim": msg({ message: "Light mode: quiet text", context: "admin look, what a game token paints" }),
  "day-edge": msg({ message: "Light mode: edges and fields", context: "admin look, what a game token paints" }),
  "day-accent": msg({ message: "Light mode: main button, links and focus", context: "admin look, what a game token paints" }),
  "day-heading": msg({ message: "Light mode: page titles", context: "admin look, what a game token paints" }),
  "day-band": msg({ message: "Light mode: header band", context: "admin look, what a game token paints" }),
  "day-sky": msg({ message: "Light mode: sky at the top of a page", context: "admin look, what a game token paints" }),
  "day-rule": msg({ message: "Light mode: fine gold rules", context: "admin look, what a game token paints" }),
  "night-ground": msg({ message: "Dark mode: page ground", context: "admin look, what a game token paints" }),
  "night-panel": msg({ message: "Dark mode: panels", context: "admin look, what a game token paints" }),
  "night-panel-raised": msg({ message: "Dark mode: tiles inside a panel", context: "admin look, what a game token paints" }),
  "night-ink": msg({ message: "Dark mode: text", context: "admin look, what a game token paints" }),
  "night-ink-dim": msg({ message: "Dark mode: quiet text", context: "admin look, what a game token paints" }),
  "night-edge": msg({ message: "Dark mode: edges and fields", context: "admin look, what a game token paints" }),
  "night-accent": msg({ message: "Dark mode: main button, links and focus", context: "admin look, what a game token paints" }),
  "night-accent-highlight": msg({ message: "Dark mode: accent, lit", context: "admin look, what a game token paints" }),
  "night-accent-shadow": msg({ message: "Dark mode: accent, in shadow", context: "admin look, what a game token paints" }),
  "night-band": msg({ message: "Dark mode: header band", context: "admin look, what a game token paints" }),
};

/**
 * What each exact-colour slot paints, in a founder's words. Every slot in
 * OVERRIDE_SLOTS has a line; the compiler holds the two lists together.
 */
const SLOT_WORDS: Record<(typeof OVERRIDE_SLOTS)[number], MessageDescriptor> = {
  "--background": msg({ message: "Page ground", context: "admin look, what an exact colour slot paints" }),
  "--foreground": msg({ message: "Text on the page", context: "admin look, what an exact colour slot paints" }),
  "--card": msg({ message: "Panels and cards", context: "admin look, what an exact colour slot paints" }),
  "--card-foreground": msg({ message: "Text on panels", context: "admin look, what an exact colour slot paints" }),
  "--popover": msg({ message: "Menus and pop-ups", context: "admin look, what an exact colour slot paints" }),
  "--popover-foreground": msg({ message: "Text in menus", context: "admin look, what an exact colour slot paints" }),
  "--primary": msg({ message: "Main button", context: "admin look, what an exact colour slot paints" }),
  "--primary-foreground": msg({ message: "Text on the main button", context: "admin look, what an exact colour slot paints" }),
  "--primary-hover": msg({ message: "Main button under the pointer", context: "admin look, what an exact colour slot paints" }),
  "--secondary": msg({ message: "Second button and chips", context: "admin look, what an exact colour slot paints" }),
  "--secondary-foreground": msg({ message: "Text on the second button", context: "admin look, what an exact colour slot paints" }),
  "--accent": msg({ message: "Highlighted row", context: "admin look, what an exact colour slot paints" }),
  "--accent-foreground": msg({ message: "Text on a highlighted row", context: "admin look, what an exact colour slot paints" }),
  "--muted": msg({ message: "Quiet panel", context: "admin look, what an exact colour slot paints" }),
  "--muted-foreground": msg({ message: "Quiet text", context: "admin look, what an exact colour slot paints" }),
  "--border": msg({ message: "Edges and dividers", context: "admin look, what an exact colour slot paints" }),
  "--input": msg({ message: "Field edges", context: "admin look, what an exact colour slot paints" }),
  "--ring": msg({ message: "Focus ring", context: "admin look, what an exact colour slot paints" }),
  "--destructive": msg({ message: "Warnings and errors", context: "admin look, what an exact colour slot paints" }),
  "--destructive-foreground": msg({ message: "Text on a warning", context: "admin look, what an exact colour slot paints" }),
  "--sidebar": msg({ message: "Side menu", context: "admin look, what an exact colour slot paints" }),
  "--sidebar-foreground": msg({ message: "Text in the side menu", context: "admin look, what an exact colour slot paints" }),
  "--chart-1": msg({ message: "Chart colour 1", context: "admin look, what an exact colour slot paints" }),
  "--chart-2": msg({ message: "Chart colour 2", context: "admin look, what an exact colour slot paints" }),
  "--chart-3": msg({ message: "Chart colour 3", context: "admin look, what an exact colour slot paints" }),
  "--chart-4": msg({ message: "Chart colour 4", context: "admin look, what an exact colour slot paints" }),
  "--chart-5": msg({ message: "Chart colour 5", context: "admin look, what an exact colour slot paints" }),
  "--tone-brand": msg({ message: "Brand fill (carries white text)", context: "admin look, what an exact colour slot paints" }),
  "--tone-brand-hover": msg({ message: "Brand fill under the pointer", context: "admin look, what an exact colour slot paints" }),
  "--tone-brand-mid": msg({ message: "Brand, middle tone", context: "admin look, what an exact colour slot paints" }),
  "--tone-brand-soft": msg({ message: "Brand, soft tone", context: "admin look, what an exact colour slot paints" }),
  "--tone-brand-text": msg({ message: "Brand as text (dark look)", context: "admin look, what an exact colour slot paints" }),
  "--tone-brand-band": msg({ message: "Header band", context: "admin look, what an exact colour slot paints" }),
  "--tone-sun": msg({ message: "Accent", context: "admin look, what an exact colour slot paints" }),
  "--tone-sun-on-band": msg({ message: "Accent as text on the band", context: "admin look, what an exact colour slot paints" }),
  "--tone-mist": msg({ message: "Mist", context: "admin look, what an exact colour slot paints" }),
  "--tone-mist-light": msg({ message: "Light mist", context: "admin look, what an exact colour slot paints" }),
  "--tone-cream": msg({ message: "Cream wash", context: "admin look, what an exact colour slot paints" }),
  "--radius": msg({ message: "Corner radius (rem, 0 to 1.5)", context: "admin look, what an exact colour slot paints" }),
};

/**
 * Admin → Make This Yours → Look: the THREE decisions everything visual
 * derives from (docs/DESIGN_TOKENS_SPEC.md §3.1). A founder with no design
 * background picks a colour, a character, and writes one sentence about
 * their place — palette, radius and type pairing derive, with every colour
 * pairing WCAG-measured before it ships (shared/brandTokens.ts).
 *
 * The preview and the contrast report are computed CLIENT-SIDE from the same
 * shared derivation the server emits, so what the founder sees while
 * deciding is exactly what /api/brand/theme.css will serve — one function,
 * two callers, no drift.
 *
 * Self-contained like TypographyPanel, for the same reason: Admin.tsx is a
 * large file another workstream edits; the mount is one line.
 */
export default function LookPanel({ password }: { password: string }) {
  const { t, i18n } = useLingui();
  const [theme, setTheme] = useState<any>(null);
  /** The four look fields as the server last had them. */
  const [saved, setSaved] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/brand", { headers: { Authorization: `Bearer ${password}` } });
      const data = await res.json();
      setTheme(data.brand?.theme ?? {});
      setSaved(data.brand?.theme ?? {});
    } catch { toast.error(t({ message: "Could not load the look settings", context: "LookPanel, toast" })); }
  }, [password]);
  useEffect(() => { load(); }, [load]);

  const save = async (): Promise<SaveResult> => {
    try {
      const res = await fetch("/api/admin/brand", {
        method: "PUT",
        headers: { Authorization: `Bearer ${password}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          theme: {
            seed: theme.seed ?? "",
            character: theme.character ?? "",
            place: theme.place ?? "",
            accent: theme.accent ?? "",
            mode: theme.mode === "dark" ? "dark" : "",
            overrides: sanitizeOverrides(theme.overrides),
            tokens: {
              ...sanitizeGameTokens(theme.tokens),
              ...(typeof theme.tokens?.["font-label"] === "string" && theme.tokens["font-label"].trim()
                ? { "font-label": theme.tokens["font-label"].trim().slice(0, 300) }
                : {}),
            },
            // Read again by the server on every email, which drops what an email cannot carry (shared/comms/mailLook.ts).
            email: theme.email ?? {},
          },
        }),
      });
      if (!res.ok) return { ok: false, reason: t({ message: "The server did not accept the look.", context: "admin look, save refused by the server" }) };
      setSaved(theme);
      announceThemeChange();
      return { ok: true };
    } catch { return { ok: false, reason: t({ message: "The save could not reach the server.", context: "admin look, save could not reach the server" }) }; }
  };

  if (!theme) return null;
  const derived = deriveTheme(theme.seed, theme.character, theme.accent, { mode: theme.mode, overrides: theme.overrides, tokens: theme.tokens });
  const pairCount = derived?.contrast.pairs.length;
  const worstRatio = derived?.contrast.worstRatio;
  const tokens: Record<string, string> = theme.tokens && typeof theme.tokens === "object" ? theme.tokens : {};
  const setToken = (name: string, value: string) => {
    const next = { ...tokens };
    if (value) next[name] = value;
    else delete next[name];
    setTheme({ ...theme, tokens: next });
  };
  const overrides: Record<string, string> = theme.overrides && typeof theme.overrides === "object" ? theme.overrides : {};
  const setOverride = (slot: string, value: string) => {
    const next = { ...overrides };
    if (value) next[slot] = value;
    else delete next[slot];
    setTheme({ ...theme, overrides: next });
  };
  const overrideCount = Object.keys(sanitizeOverrides(overrides)).length + Object.keys(sanitizeGameTokens(tokens)).length;

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-6 mt-6">
      <h3 className="font-semibold text-gray-900 mb-1"><Trans context="library, look and names: a part">Colours and style</Trans></h3>
      <p className="text-xs text-muted-foreground mb-4">
        <Trans context="LookPanel, p">Three decisions; everything else derives. Leave the colour empty to keep the platform's
        neutral look. Every derived pairing is contrast-checked, so your colour keeps its hue,
        legibility is non-negotiable.
      </Trans></p>
      {/* THE ACCENT, the one optional fourth answer. The character turns the
          seed's hue a fixed step to find an accent, which suits most villages
          and cannot reach a brand whose accent is a different family from its
          seed: a deep green seed turns to blue, never to gold. A village whose
          guide names its accent writes it here; its hue and depth are kept and
          its lightness is still measured against the ink and the band, the
          same as the derived one. Blank keeps the character's own. */}

      <div className="flex flex-wrap items-start gap-6 mb-5">
        <div>
          <label className="block text-sm font-medium text-gray-900 mb-1.5"><Trans context="LookPanel, label">Seed colour</Trans></label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(theme.seed ?? "") ? theme.seed : "#6e7376" /* theme-ok: neutral colour-input default before a founder has picked a seed, never rendered as chrome */}
              onChange={(e) => setTheme({ ...theme, seed: e.target.value })}
              aria-label={t({ message: "Seed colour", context: "LookPanel, aria-label" })}
              className="h-9 w-12 rounded border border-gray-200 cursor-pointer"
            />
            <input
              value={theme.seed ?? ""}
              onChange={(e) => setTheme({ ...theme, seed: e.target.value })}
              placeholder={t({ message: "#157f7d", context: "LookPanel, placeholder" })} // theme-ok: format hint text in an empty field, never applied as a rendered colour
              className="text-sm border border-gray-200 rounded-lg px-2.5 py-2 w-28 font-mono"
            />
            {theme.seed && (
              <button type="button" onClick={() => setTheme({ ...theme, seed: "" })}
                className="text-xs text-muted-foreground underline underline-offset-2"><Trans context="LookPanel, button">clear</Trans></button>
            )}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-foreground mb-1.5" htmlFor="look-accent"><Trans context="LookPanel, label">Accent colour, if your guide names one</Trans></label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(theme.accent ?? "") ? theme.accent : "#6e7376" /* theme-ok: neutral colour-input default before a founder has picked an accent, never rendered as chrome */}
              onChange={(e) => setTheme({ ...theme, accent: e.target.value })}
              aria-label={t({ message: "Accent colour", context: "LookPanel, aria-label" })}
              className="h-9 w-12 rounded border border-gray-200 cursor-pointer"
            />
            <input
              id="look-accent"
              value={theme.accent ?? ""}
              onChange={(e) => setTheme({ ...theme, accent: e.target.value })}
              placeholder={t({ message: "optional", context: "LookPanel, placeholder" })}
              className="text-sm border border-gray-200 rounded-lg px-2.5 py-2 w-28 font-mono"
            />
            {theme.accent && (
              <button type="button" onClick={() => setTheme({ ...theme, accent: "" })}
                className="text-xs text-muted-foreground underline underline-offset-2"><Trans context="LookPanel, button">clear</Trans></button>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1 max-w-[16rem]">
            <Trans context="LookPanel, p">Blank lets your character choose one from the seed.
          </Trans></p>
        </div>
        <div className="flex-1 min-w-[220px]">
          <label className="block text-sm font-medium text-gray-900 mb-1.5"><Trans context="LookPanel, label">Your place, in one sentence</Trans></label>
          <input
            value={theme.place ?? ""}
            onChange={(e) => setTheme({ ...theme, place: e.target.value.slice(0, 160) })}
            placeholder={t({ message: "e.g. river valley among old oaks, temperate and misty", context: "LookPanel, placeholder" })}
            className="w-full text-sm border border-gray-200 rounded-lg px-2.5 py-2"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            <Trans context="LookPanel, p">Used to ground generated imagery when the design agency lands. Never shown publicly.
          </Trans></p>
        </div>
      </div>

      <label className="block text-sm font-medium text-gray-900 mb-1.5"><Trans context="LookPanel, label">Character</Trans></label>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 mb-5" role="radiogroup" aria-label={t({ message: "Character", context: "LookPanel, aria-label" })}>
        {CHARACTER_CARDS.map((c) => {
          const active = theme.character === c.id;
          // Each card previews ITSELF: its radius, its palette applied to the
          // current seed, its display face. Deciding blind is the failure mode.
          const p = deriveTheme(theme.seed || "#6e7376" /* theme-ok: same neutral default as the colour input above, feeds derivation rather than bypassing it */, c.id, theme.accent);
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setTheme({ ...theme, character: active ? "" : c.id })}
              className={`text-left border px-3 py-2.5 transition-colors ${active ? "border-teal-deep ring-1 ring-teal-deep" : "border-gray-200 hover:border-gray-300"}`}
              style={{ borderRadius: `${c.radiusRem}rem`, background: p?.vars?.["--tone-cream"] }}
            >
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block h-4 w-4 rounded-full" style={{ background: p?.vars?.["--tone-brand"] }} />
                <span aria-hidden="true" className="inline-block h-4 w-4 rounded-full" style={{ background: p?.vars?.["--tone-sun"] }} />
                <span className="text-sm font-semibold" style={{ color: p?.vars?.["--foreground"] }}>{c.label}</span>
              </span>
              <span className="block text-xs mt-1" style={{ color: p?.vars?.["--muted-foreground"] }}>{c.hint}</span>
            </button>
          );
        })}
      </div>

      {/* THE SCHEME (gap G1). Dark promotes the night layer to every member
          page; Admin stays light by ruling. Both need a seed, like every
          other derived colour. */}
      <fieldset className="mb-5">
        <legend className="block text-sm font-medium text-foreground mb-1.5"><Trans context="admin look: light or dark page heading">Page look</Trans></legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t({ message: "Page look", context: "admin look: light or dark page heading" })}>
          {([["", t({ message: "Light", context: "admin look: page scheme choice" })], ["dark", t({ message: "Dark", context: "admin look: page scheme choice" })]] as const).map(([value, label]) => {
            const active = (theme.mode === "dark" ? "dark" : "") === value;
            return (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme({ ...theme, mode: value })}
                className={`rounded-lg border px-3 py-2 text-sm text-foreground ${active ? "border-teal-deep ring-1 ring-teal-deep" : "border-border"}`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground mt-1 max-w-prose">
          <Trans>Dark draws every member page on a dark ground, from your seed. Admin stays light. Needs a seed colour.</Trans>
        </p>
      </fieldset>

      <details className="mb-5 rounded-lg border border-border px-3 py-2.5" open={overrideCount > 0}>
        <summary className="cursor-pointer text-sm font-medium text-foreground">
          {overrideCount ? t`Exact colours (${overrideCount} set)` : t({ message: "Exact colours", context: "admin look: section of exact colour overrides" })}
        </summary>
        <p className="text-xs text-muted-foreground mt-2 mb-3 max-w-prose">
          <Trans>
            Set any colour exactly. A text colour you leave blank is chosen to read on the ground you set.
            Every pair is measured below, and a colour you set can fail: the report says so.
          </Trans>
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {OVERRIDE_SLOTS.map((slot) => {
            const value = overrides[slot] ?? "";
            const isRadius = slot === "--radius";
            const start = derived?.vars?.[slot];
            return (
              <div key={slot} className="flex items-center gap-2">
                {!isRadius && (
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(value) ? value : start && /^#[0-9a-f]{6}$/i.test(start) ? start : "#6e7376" /* theme-ok: the colour input's starting point before a founder sets one, never rendered as chrome */}
                    onChange={(e) => setOverride(slot, e.target.value)}
                    aria-label={i18n._(SLOT_WORDS[slot])}
                    className="h-8 w-10 shrink-0 rounded border border-border cursor-pointer"
                  />
                )}
                <input
                  value={value}
                  onChange={(e) => setOverride(slot, e.target.value.trim().slice(0, 7))}
                  placeholder={isRadius ? "1" : t({ message: "blank", context: "admin look: empty exact colour field" })}
                  aria-label={t({ message: `${i18n._(SLOT_WORDS[slot])}, exact value`, context: "admin look: exact colour field label" })}
                  className="w-24 shrink-0 text-xs border border-border rounded-lg px-2 py-1.5 font-mono"
                />
                <span className="text-xs text-foreground">{i18n._(SLOT_WORDS[slot])}</span>
              </div>
            );
          })}
        </div>
        <p className="text-sm font-medium text-foreground mt-4 mb-1">
          <Trans context="admin look: the game colour tokens heading">Game colours</Trans>
        </p>
        <p className="text-xs text-muted-foreground mb-2 max-w-prose">
          <Trans>The colours the game's own pieces use: paper, stamps, the map, the places a quest happens. Blank keeps each one on the page colour it falls back to.</Trans>
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(GAME_TOKENS) as GameToken[]).map((name) => {
            const value = tokens[name] ?? "";
            return (
              <div key={name} className="flex items-center gap-2">
                <input
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#6e7376" /* theme-ok: the colour input's starting point before a founder sets one, never rendered as chrome */}
                  onChange={(e) => setToken(name, e.target.value)}
                  aria-label={i18n._(TOKEN_WORDS[name])}
                  className="h-8 w-10 shrink-0 rounded border border-border cursor-pointer"
                />
                <input
                  value={value}
                  onChange={(e) => setToken(name, e.target.value.trim().slice(0, 7))}
                  placeholder={t({ message: "blank", context: "admin look: empty exact colour field" })}
                  aria-label={t({ message: `${i18n._(TOKEN_WORDS[name])}, exact value`, context: "admin look: exact colour field label" })}
                  className="w-24 shrink-0 text-xs border border-border rounded-lg px-2 py-1.5 font-mono"
                />
                <span className="text-xs text-foreground">{i18n._(TOKEN_WORDS[name])}</span>
              </div>
            );
          })}
          <div className="flex items-center gap-2 sm:col-span-2">
            <input
              value={tokens["font-label"] ?? ""}
              onChange={(e) => setToken("font-label", e.target.value.slice(0, 300))}
              placeholder={t({ message: "blank", context: "admin look: empty exact colour field" })}
              aria-label={t({ message: "Label face, as a font stack", context: "admin look: the label font field" })}
              className="flex-1 text-xs border border-border rounded-lg px-2 py-1.5 font-mono"
            />
            <span className="text-xs text-foreground"><Trans context="admin look: the label font field">Label face</Trans></span>
          </div>
        </div>
      </details>

      {derived && (
        <div className="mb-4 text-xs rounded-lg border border-gray-100 px-3 py-2.5">
          {/* The honest report (amendment A3): measured pairs, named verdicts,
              and "adjusted" spelled out — never a green tick it didn't earn. */}
          <p className="font-medium text-gray-900 mb-1">
            <Trans context="admin look, contrast report, how many colour pairs were measured">Contrast: {pairCount} pairs measured</Trans> ·{" "}
            {derived.contrast.status === "ok" && <span className="text-emerald-700"><Trans context="LookPanel, span">all pass as-is</Trans></span>}
            {derived.contrast.status === "adjusted" && <span className="text-amber-700"><Trans context="LookPanel, span">passes, and your colour's lightness was adjusted to stay readable</Trans></span>}
            {derived.contrast.status === "fail" && (
              <span className="text-red-700">
                {overrideCount ? <Trans>FAILING. A colour you set does not read on its partner; see the pairs marked fail</Trans> : <Trans>FAILING. This should not happen; please report it</Trans>}
              </span>
            )}
          </p>
          <p className="text-muted-foreground">
            <Trans context="admin look, contrast report, the lowest contrast ratio found">worst ratio {worstRatio}:1</Trans> ·{" "}
            {derived.contrast.pairs.map((p) => `${p.name} ${p.ratio}${p.verdict === "fail" ? " (fail)" : ""}`).join(" · ")}
          </p>
        </div>
      )}

      <EmailLookFields value={theme.email ?? {}} onChange={(email) => setTheme({ ...theme, email })} />

      <SaveBar count={changedKeys(saved, theme, LOOK_KEYS).length} onSave={save} onDiscard={() => setTheme(saved)} what="the look" />
    </div>
  );
}
