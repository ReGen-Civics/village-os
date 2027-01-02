/**
 * WHAT A PLACE DECLARES FROM ITS OWN FOLDER, so a place's builder never edits the shell (the overseer's release note,
 * 28 Nov 2026: "a place declares its door, its pages, its rail and its dock in one file").
 *
 * Two files, both optional, in `client/src/components/admin/<place>/`, the folder named by the place key:
 *
 *   place.ts    small and read at once (no React, no data): the place's own VIEWS (its new pages, which are never
 *               rows of the old rail and never keys in shared/adminTabs.ts), the one its door opens FIRST, and its
 *               SUBTITLE on the plaque. Export `PLACE: PlaceMeta`.
 *   panel.tsx   loaded only when the place is open, in its own chunk: `View` (draws one of its views), `Rail` and
 *               `Dock` (the kit's KitPage rail and dock). Any of the three may be left out.
 *
 * A view has an address a person can bookmark and share: `/admin?place=<place>&view=<view>`, plus any parameters of
 * its own (one application, one module, one dial: `&id=...`), which the view reads as `params`. In the garden it opens
 * that view; with the garden off, or for a place that does not declare that view, Admin opens the place's first old
 * tab instead (Admin.tsx), so the link still lands where that person can work.
 *
 * Nothing here decides who may open anything: a view draws inside Admin, behind Admin's own sign-in, and every route
 * it calls keeps its own gate.
 */
import { lazy, useEffect, useState, type ComponentType, type LazyExoticComponent, type ReactNode } from "react";
import type { MessageDescriptor } from "@lingui/core";
import type { GardenPlaceKey } from "@shared/gardenArt";

/**
 * The places, by key, for the address checks below. Kept here, held equal to `GARDEN_PLACE_KEYS` by
 * placeKit.keys.test.ts, because Admin imports this file's address helpers with the dial off: a value import of
 * @shared/gardenArt put the garden's art chunk on every /admin load, the dial off and the viewer a member.
 */
export const PLACE_KEYS: readonly GardenPlaceKey[] = ["fire", "hall", "gate", "library", "greenhouse", "store", "tower", "spring", "stage", "ceiba", "nest", "watchtower"];
import type { InboxSource } from "@shared/reviewInboxSources";
import { formerHomeOfView, homeOfView } from "@shared/gardenHomes";

/** Words a place gives: plain text, or a message descriptor the shell translates. */
export type PlaceWords = string | MessageDescriptor;

export interface PlaceView {
  /** The view's key in the address (`view=`): lowercase letters, digits and hyphens. */
  key: string;
  label: PlaceWords;
  /** Opened only by its address (one application, one module's page): no button in the place's row or quick row. */
  hidden?: boolean;
}

/**
 * One old tab a place serves: a view key, or a view and the kinds it holds (`{ view: "board", types: [...] }`), so only
 * an address naming one of those kinds (`?tab=submissions&type=contact`) opens the view and every other address keeps
 * opening the old tab (the coordinator, 30 Nov 2026: the Hall's "All forms" stays the full list). `params` are added to
 * the address the view opens with, so a view can tell an old tab's link from its own (the Ceiba's `from=setup`).
 *
 * `settings` is a place's part of a tab ANOTHER place serves: only an address naming one of those settings
 * (`?tab=setup&setting=look.menu`) opens this view, with the params that setting stands for in its place, and every
 * other address of the tab goes on to the place that serves it (the Library's Look and names, beside the Ceiba's road).
 */
export type ServedView =
  | string
  | { view: string; types?: readonly string[]; params?: Readonly<Record<string, string>>; settings?: undefined }
  | { view: string; settings: Readonly<Record<string, Readonly<Record<string, string>>>> };

export interface PlaceMeta {
  /** The place's own pages, in the order its row shows them, before its old tabs. */
  views?: readonly PlaceView[];
  /** The view its door opens. Left out: the first view, or the place's door page among its old tabs. */
  first?: string;
  /** The plaque's line under the place's name. Left out: what the place holds. */
  subtitle?: PlaceWords;
  /**
   * What the place's rail is, in a word or two: the button it folds behind on a phone (KitPage's `railName`). Left out,
   * the rail stands open there (the Ceiba's trail, which is one line on a phone already).
   */
  rail?: PlaceWords;
  /**
   * Old Admin tabs this place now draws as one of its views, tab key to view key: `{ modules: "shelf" }`. In the
   * garden an old address (`?tab=modules&module=x`) opens that view, the rest of its address handed over as params,
   * so every link ever sent lands in the new page. Outside the garden the tab opens as it always did.
   */
  serves?: Readonly<Record<string, ServedView>>;
  /**
   * The kinds of decision that light this place's lantern (sources of the review list). Left out: the kinds the
   * platform's table puts here (shared/gardenLanternOf.ts). The lanterns, the Fire's list and the guide's greeting
   * all read the one result built from this (gardenMount/needs.ts), so they never disagree.
   */
  lights?: readonly (InboxSource | `form:${string}`)[];
  /**
   * Where one of this place's views opens when the garden is not drawn (its switch off, or this person on the old
   * admin), as an address with `{view}` standing for the view's key: `"/admin/road/{view}"`. Left out: the place's
   * first old Admin tab. A place with no old tab of its own (the Ceiba) names its own page here.
   */
  whenOff?: string;
}

/** What a place's panel.tsx may export, all optional. */
export interface PlaceParts {
  View?: ComponentType<PlaceViewProps>;
  Rail?: ComponentType<{ tab: string | null; view: string | null; params: Readonly<Record<string, string>>; onOpenTab: (tab: string) => void; onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void }>;
  Dock?: ComponentType<{ tab: string | null; view: string | null }>;
}

export interface PlaceViewProps {
  /** The view to draw: one of the place's own keys. */
  view: string;
  /** The rest of the view's address, beside place and view (or an old tab's address, beside tab). */
  params: Readonly<Record<string, string>>;
  /** The signed-in admin's token, for the place's own reads. */
  token: string;
  onOpenTab: (tab: string) => void;
  onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void;
  /**
   * Whether this viewer may open another of the place's views. Left out (an admin): every view. The member garden passes
   * it, so a view can leave out a door to a page the place keeps for an admin (shared/gardenOpensTo.ts `views`).
   */
  mayOpen?: (view: string) => boolean;
}

const VIEW_KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;

const METAS = import.meta.glob<{ PLACE?: PlaceMeta }>("../*/place.ts", { eager: true });
const PANELS = import.meta.glob<PlaceParts>("../*/panel.tsx");

const placeOfFile = (file: string): GardenPlaceKey | null => {
  const key = file.split("/").slice(-2, -1)[0];
  return (PLACE_KEYS as readonly string[]).includes(key) ? (key as GardenPlaceKey) : null;
};

/** Every place's declaration, by place key. A folder that is not a place, or a view key out of shape, is left out. */
export const PLACE_META: Partial<Record<GardenPlaceKey, PlaceMeta>> = Object.fromEntries(
  Object.entries(METAS)
    .map(([file, mod]) => [placeOfFile(file), mod.PLACE] as const)
    .filter((e): e is readonly [GardenPlaceKey, PlaceMeta] => !!e[0] && !!e[1])
    .map(([place, meta]) => [place, { ...meta, views: (meta.views ?? []).filter((v) => VIEW_KEY.test(v.key)) }]),
);

/** The place's own views, in order: empty for a place that declares none. Hidden views are left out unless asked for. */
export function viewsOf(place: GardenPlaceKey, withHidden = false): readonly PlaceView[] {
  const all = PLACE_META[place]?.views ?? [];
  return withHidden ? all : all.filter((v) => !v.hidden);
}

/** Whether a place declares this view. */
export function hasView(place: GardenPlaceKey, view: string | null | undefined): view is string {
  return !!view && viewsOf(place, true).some((v) => v.key === view);
}

/** The view a place's door opens, or null when the place has no views of its own. */
export function firstView(place: GardenPlaceKey): string | null {
  const views = viewsOf(place);
  const named = PLACE_META[place]?.first;
  if (named && views.some((v) => v.key === named)) return named;
  return views[0]?.key ?? null;
}

const PANEL_OF = new Map<GardenPlaceKey, () => Promise<PlaceParts>>(
  Object.entries(PANELS)
    .map(([file, load]) => [placeOfFile(file), load] as const)
    .filter((e): e is readonly [GardenPlaceKey, () => Promise<PlaceParts>] => !!e[0]),
);

type Part = "View" | "Rail" | "Dock";
const lazyCache = new Map<string, LazyExoticComponent<ComponentType<any>>>();

/** One part of a place's panel, lazily: null when the place has no panel.tsx. A part the file leaves out draws nothing. */
export function lazyPart<P>(place: GardenPlaceKey, part: Part): LazyExoticComponent<ComponentType<P>> | null {
  const load = PANEL_OF.get(place);
  if (!load) return null;
  const key = `${place}:${part}`;
  let found = lazyCache.get(key);
  if (!found) {
    found = lazy(async () => {
      const mod = await load();
      const C = mod[part] as ComponentType<any> | undefined;
      return { default: C ?? ((): ReactNode => null) };
    });
    lazyCache.set(key, found);
  }
  return found as LazyExoticComponent<ComponentType<P>>;
}

/** Whether a place has a panel.tsx at all. */
export function hasPanel(place: GardenPlaceKey): boolean {
  return PANEL_OF.has(place);
}

/** A view open in the garden: its place, its key, and the rest of its address. */
export interface OpenView {
  place: GardenPlaceKey;
  view: string;
  params: Readonly<Record<string, string>>;
}

const restOf = (q: URLSearchParams, drop: readonly string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  q.forEach((v, k) => { if (!drop.includes(k)) out[k] = v; });
  return out;
};

/** A view's address as Admin reads it: `?place=<place>&view=<view>&...`, or null when the address names none. */
export function viewFromSearch(search: string): OpenView | null {
  const q = new URLSearchParams(search);
  const place = q.get("place");
  if (!place || !(PLACE_KEYS as readonly string[]).includes(place)) return null;
  // A place named with no view (a shared link, /admin?place=gate) opens that place's first view; a place with none
  // stays on the grounds. A bare /admin names no place and stays on the grounds.
  const view = q.get("view") ?? firstView(place as GardenPlaceKey) ?? hiddenFirst(place as GardenPlaceKey);
  if (!view || !VIEW_KEY.test(view)) return null;
  // A view that changed place opens where it lives now (shared/gardenHomes.ts), so every address ever shared lands.
  const home = homeOf(place as GardenPlaceKey, view);
  // What the move carries (Held's `focus` on the desk's connector group) comes first; the address's own words win.
  return { place: home.place, view: home.view, params: { ...(home.params ?? {}), ...restOf(q, ["place", "view"]) } };
}

/**
 * The view a bare place address opens when the place's `first` is a HIDDEN view: no door opens it, but an address
 * shared before the view moved (`/admin?place=hall`, the review list) still lands where that view lives now.
 */
function hiddenFirst(place: GardenPlaceKey): string | null {
  const named = PLACE_META[place]?.first;
  return named && hasView(place, named) ? named : null;
}

/**
 * The view the address names in its OWN place, before any move is followed, when that place still declares it; else
 * null. Admin draws this for a person who cannot open the place the view moved to but can open the one it left (a
 * holder of a Hall power who is not an admin, until the Fire opens to them: 6B, Rye's Q12).
 */
export function askedView(search: string): OpenView | null {
  const q = new URLSearchParams(search);
  const place = q.get("place");
  if (!place || !(PLACE_KEYS as readonly string[]).includes(place)) return null;
  const view = q.get("view") ?? firstView(place as GardenPlaceKey) ?? hiddenFirst(place as GardenPlaceKey);
  if (!view || !hasView(place as GardenPlaceKey, view)) return null;
  return { place: place as GardenPlaceKey, view, params: restOf(q, ["place", "view"]) };
}

/**
 * Where a place's view lives now: the regroup's one table (shared/gardenHomes.ts), followed only once the new place
 * declares the view, and only to a place the garden has. A view that never moved comes back as it was asked.
 */
export function homeOf(place: GardenPlaceKey, view: string): { place: GardenPlaceKey; view: string; params?: Readonly<Record<string, string>> } {
  const to = homeOfView(place, view, (p, v) => (PLACE_KEYS as readonly string[]).includes(p) && hasView(p as GardenPlaceKey, v));
  return { place: to.place as GardenPlaceKey, view: to.view, ...(to.params ? { params: to.params } : {}) };
}

/**
 * The address the bar should show for an address that names a view by its OLD home (`/admin?place=hall&view=held` once
 * the Fire holds Held), so a link copied from the bar is the new one; null when the address already names the home.
 */
export function movedAddress(search: string): string | null {
  const q = new URLSearchParams(search);
  const asked = q.get("place");
  const open = viewFromSearch(search);
  if (!open || !asked) return null;
  const named = q.get("view") ?? firstView(asked as GardenPlaceKey);
  if (open.place === asked && open.view === named) return null;
  return viewAddress(open.place, open.view, open.params);
}

/** The address of a place's view, with its own parameters. */
export function viewAddress(place: GardenPlaceKey, view: string, params: Readonly<Record<string, string>> = {}): string {
  const q = new URLSearchParams({ place, view });
  for (const [k, v] of Object.entries(params)) if (k !== "place" && k !== "view") q.set(k, v);
  return `/admin?${q.toString()}`;
}

/**
 * THE REVIEW LIST'S ADDRESS AS THE HALL'S VIEW (command-centre-rework/design/HALL.md 2.2), for a person in the garden:
 * /admin/review?<search> becomes /admin?place=hall&view=<waiting|held|decided|batches>, carrying the list's own words
 * (find, tags, kind). Pure. It lives here, with the other addresses Admin keeps, because Admin imports it eagerly and the
 * Hall's own folder is the garden's code, fetched only when the garden draws (scripts/lib/distSplit.mjs, isGardenModule).
 */
const HALL_VIEWS = ["waiting", "held", "decided", "batches"] as const;
const HALL_CARRIED = ["find", "tags", "kind"] as const;
export function hallFromReview(search: string): string {
  const from = new URLSearchParams(search);
  const asked = from.get("view");
  const view = (HALL_VIEWS as readonly string[]).includes(asked ?? "") ? asked! : "waiting";
  const params: Record<string, string> = {};
  for (const k of HALL_CARRIED) {
    const v = from.get(k);
    if (v) params[k] = v;
  }
  // The review views' home (the Hall today; the Fire once it declares them, 6B step 4).
  const home = homeOf("hall", view);
  return viewAddress(home.place, home.view, { ...(home.params ?? {}), ...params }).replace(/%2C/g, ",");
}

/** Every old tab a place now draws as one of its views (PlaceMeta.serves), by tab key. A view the place does not declare is left out. */
export const SERVED_BY_TAB: Readonly<Record<string, { place: GardenPlaceKey; view: string; types?: readonly string[]; params?: Readonly<Record<string, string>> }>> = Object.fromEntries(
  (Object.entries(PLACE_META) as [GardenPlaceKey, PlaceMeta][]).flatMap(([place, meta]) =>
    Object.entries(meta.serves ?? {})
      .flatMap(([tab, s]) => (typeof s === "string" ? [[tab, { view: s }] as const] : s.settings ? [] : [[tab, { view: s.view, types: s.types, params: s.params }] as const]))
      .filter(([, s]) => (meta.views ?? []).some((v) => v.key === s.view))
      .map(([tab, s]) => [tab, { place, ...s }] as const),
  ),
);

/** The settings of an old tab a place draws as one of its views (`ServedView.settings`), as `<tab>:<setting>`. */
const SERVED_BY_SETTING: ReadonlyMap<string, OpenView> = new Map(
  (Object.entries(PLACE_META) as [GardenPlaceKey, PlaceMeta][]).flatMap(([place, meta]) =>
    Object.entries(meta.serves ?? {}).flatMap(([tab, s]) =>
      typeof s === "string" || !s.settings || !(meta.views ?? []).some((v) => v.key === s.view)
        ? []
        : Object.entries(s.settings).map(([setting, params]) => [`${tab}:${setting}`, { place, view: s.view, params }] as const),
    ),
  ),
);

/** Whether a place now draws this old tab whole as one of its views, so a list of pages names the view and not the tab. */
export function servedWhole(tab: string): boolean {
  return !!SERVED_BY_TAB[tab] && !SERVED_BY_TAB[tab].types;
}

/** In the garden, the view an old tab's address now opens, with the rest of that address as params; else null. */
export function viewForTab(tab: string, search: string): OpenView | null {
  const q = new URLSearchParams(search);
  const panel = SERVED_BY_SETTING.get(`${tab}:${q.get("setting") ?? ""}`);
  if (panel) return { ...panel, params: { ...restOf(q, ["tab", "setting"]), ...panel.params } };
  const served = SERVED_BY_TAB[tab];
  if (!served) return null;
  // The old tab asked for by name (`desk=1`): a board's "decide it on its own page" link must reach the desk itself,
  // never the view that serves its kind, which would send the person back where they came from.
  if (q.get("desk") === "1") return null;
  // A view that holds only some kinds of what the tab lists opens only for an address naming one of them.
  if (served.types && !served.types.includes(q.get("type") ?? "")) return null;
  return { place: served.place, view: served.view, params: { ...restOf(q, ["tab"]), ...(served.params ?? {}) } };
}

/**
 * The place whose old tabs a view falls back to when the garden is not drawn and no page is named for it: the place
 * that held the view before it moved (shared/gardenHomes.ts), so a person on the old admin lands where they did.
 */
export function placeWhenOff(place: GardenPlaceKey, view: string): GardenPlaceKey {
  const former = formerHomeOfView(place, view);
  return former && (PLACE_KEYS as readonly string[]).includes(former.place) ? (former.place as GardenPlaceKey) : place;
}

/** The address a place's view opens at when the garden is not drawn, or null when the place names none. Same-site only. */
export function viewWhenOff(place: GardenPlaceKey, view: string, params: Readonly<Record<string, string>> = {}): string | null {
  // A view that moved here and that this place names no page for lands where its old home sent it (the Hall's review
  // views on /admin/review once the Fire draws them), so a link still lands on the same work with the garden off.
  const former = PLACE_META[place]?.whenOff ? null : formerHomeOfView(place, view);
  if (former && (PLACE_KEYS as readonly string[]).includes(former.place)) return viewWhenOff(former.place as GardenPlaceKey, former.view, params);
  const at = PLACE_META[place]?.whenOff;
  if (!at || !at.startsWith("/") || at.startsWith("//")) return null;
  const base = at.split("{view}").join(encodeURIComponent(view));
  // The view's own parameters ride along, so a link keeps its filter (kind, find, tags) on the page it opens.
  const [path, query = ""] = base.split("?");
  const q = new URLSearchParams(query);
  for (const [k, v] of Object.entries(params)) if (!q.has(k)) q.set(k, v);
  const rest = q.toString();
  return rest ? `${path}?${rest}` : path;
}

/**
 * A place's panel.tsx, once loaded: which of View, Rail and Dock it exports. null until it has loaded, or when the place
 * has none. The shell reads it so a place with no Rail gets no empty rail column and its work takes the whole width.
 */
export function usePlaceParts(place: GardenPlaceKey | null): PlaceParts | null {
  const [parts, setParts] = useState<{ place: GardenPlaceKey; mod: PlaceParts } | null>(null);
  useEffect(() => {
    if (!place) return;
    const load = PANEL_OF.get(place);
    if (!load) return;
    let live = true;
    load().then((mod) => { if (live) setParts({ place, mod }); }).catch(() => { /* drawn without its panel */ });
    return () => { live = false; };
  }, [place]);
  return parts && parts.place === place ? parts.mod : null;
}
