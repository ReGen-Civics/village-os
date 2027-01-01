/**
 * THE GARDEN, MOUNTED ON /admin (the Admin Garden rework, the mount).
 *
 * Admin has one set of pages and two ways to draw the shell around them. This
 * is the second: the garden. It is drawn only when the village's dial
 * `platform.admin_garden` is on, and it is loaded only then, so with the dial
 * off nothing here reaches a browser.
 *
 * WHAT IT DRAWS
 *   - HOME, when the address names no tab: the grounds. Through the Grounds
 *     lens the map is the dashboard and each of the ten places is a door.
 *     Through the Desk lens the same ten are a list.
 *   - A PLACE, when the address names a tab: the place that tab lives in, by
 *     its name (a person's own name for it first), a way back to the grounds,
 *     the place's pages as a row, and then the page itself.
 *
 * WHAT IT DOES NOT DO
 *   - It rewrites no page. `children` is the open tab's page exactly as the
 *     old shell draws it, handed in by Admin, on Admin's own night look. That
 *     is what makes every function reachable here on the first day.
 *   - It decides nothing about who may open anything. The rows behind a door
 *     are the menu's own, already filtered the way the rail filters them
 *     (groundTabs.ts). Every page keeps its own route and its own gate.
 *   - It counts nothing itself. The Hall's lantern is the review list's own
 *     one count, and no other place is given a number yet.
 *   - It draws no dock and no switch of its own. The guide's dock and the
 *     band's lens toggle are the frame lane's; `dock` and `switches` are the
 *     slots they go in. The band carries the lens toggle on the grounds,
 *     where it changes what is drawn.
 *
 * THE WAY OUT AND BACK (the founder, 28 Nov 2026: "yes new one live with the
 * old as a 'return to old' button for now", and "Okay a 'see the old admin
 * dashboard' button"; 1 Jan 2027: the garden "just is the main while keeping
 * the old dashboard as a backup"). The band's far end carries "See the old
 * admin dashboard", and the You menu does where no band is drawn. `ReturnRow`, exported from this same
 * chunk, is what the old shell draws for a person who chose it. Where the
 * choice is kept is useGardenDial.ts, the one reader of "is this person in
 * the garden right now".
 *
 * `?tab=<key>` is still the whole address of a page. Its place is derived, so
 * every link ever sent still lands on its control, now inside its place.
 */
import { Suspense, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { BuildingNames, Desk, GARDEN_PLACES, GARDEN_PLACE_KEYS, Garden, GardenFrame, GroundsHome, GroundsBack, useGardenPanelWidth, ReturnToGarden, type NeedsItem, SeeOldAdmin, StatusBand, useGardenLens, usePlaceNames, type GardenPlaceKey, type GardenPlaceState } from "@/components/admin/garden";
import type { NavGroup } from "@/components/admin/adminNavGroups";
import type { TabBadge } from "@/lib/adminNav";
import { useLanterns } from "./useLanterns";
import { usePlaceHolders } from "./usePlaceHolders";
import { useFirstEvening } from "./useFirstEvening";
import { YouMenuMore } from "@/components/admin/AdminHeader";
import { gardenNeeds } from "./needs";
import { RoomCatch } from "./gardenRead";
import { publishNeedsBrief, type NeedsBrief } from "./needsBrief";
import { LANTERN_OF } from "@shared/gardenLanternOf";
import type { InboxSource } from "@shared/reviewInboxSources";
import { setPlaces, type PlaceFind } from "@/components/admin/search/placeIndex";
import { firstView, hasView, lazyPart, PLACE_META, servedWhole, usePlaceParts, viewAddress, viewsOf, type OpenView, type PlaceViewProps, type PlaceWords } from "./placeKit";
import { GardenSwitches, GuideSlot, useGuideInGarden } from "@/components/admin/dock/GardenGuide";
import "@/components/admin/dock/buildingNames";
import { moveGuideSeat, useGuidePresent } from "@/components/admin/dock/guideSeat";
import { fetchHelperStatus } from "@/components/admin/adminHelperApi";
// From the kit's own files, never its barrel (the barrel pulls the whole kit into whatever imports it).
import { KIT_ROOM_MIN_PX, KitPage } from "@/components/kit/KitPage";
import { SidePanel } from "@/components/kit/SidePanel";
import { FindDoor } from "@/components/admin/search/AdminSearch";
import { outsidePagesIn } from "@/components/admin/gardenOutside/outsidePagesIn";
import { outsidePageAt } from "@shared/gardenOutsidePages";
import { outsideName } from "@/components/admin/gardenOutside/outsideWords";
// A place's row of outside pages, which Admin hands back in `afterRow`: in this file, so it is never fetched without the garden.
export { default as OutsideRow } from "@/components/admin/gardenOutside/OutsideRow";
import { moduleIsOn, useModules } from "@/modules/ModuleProvider";
import { DOOR_NEVER_OPENS, GROUND_LEADS, firstOnGround, groundOfTab, rowsOnGround, tabOfDoor, type TabTable } from "./groundTabs";
import "./gardenMount.css";

/** The road to launch, the band's one door while the village has not launched. */
const ROAD = "/journey-to-launch";

/** What the header names: a room by its own name, under its place (the header's own AdminTitle, kept here so this chunk never imports the header). */
export interface RoomTitle {
  name: string;
  help: string;
  place?: string;
  tab?: string;
  lit?: boolean;
}

export interface AdminGardenShellProps {
  /** Something that tells one person from another in a shared browser: an id, never a name. */
  personKey: string;
  /** The village's name, for the band when nothing else is to be said. */
  villageName: string;
  /** The table of admin tabs (shared/adminTabs.ts), handed in: this chunk never imports it (groundTabs.ts says why). */
  tabs: TabTable;
  /**
   * Where the village stands on the road to launch, in the launch strip's own two lines, or null when it has
   * nothing to say. Admin reads it and hands it in: imported here, the strip's read gained a second importer and
   * the build moved it into a chunk members download.
   */
  launch: { short: string; full: string } | null;
  /** The menu's groups as the rail would draw them now: a module that is off and the simple view already applied. */
  groups: readonly NavGroup[];
  /** The open tab, or null when the address names none: the grounds are home. */
  tab: string | null;
  onOpenTab: (tab: string) => void;
  /**
   * A place's own view open now (`/admin?place=<place>&view=<view>`, placeKit.ts), or null. It wins over `tab`: the
   * place draws its view on the garden's night surface, with none of Admin's own chrome above it.
   */
  view?: OpenView | null;
  onOpenView?: (place: GardenPlaceKey, view: string, params?: Readonly<Record<string, string>>) => void;
  /** The signed-in admin's token, handed to a place's own view. */
  token?: string;
  /** Back to the grounds. */
  onHome: () => void;
  /** An old tab key to the tab that holds it now (adminTabAliases.ts `tabLanding`). Left out: keys are taken as they are. */
  settle?: (key: string) => string;
  /** "See the old admin dashboard": this person leaves the garden, remembered on this device (useGardenDial.ts). */
  onSeeOldAdmin: () => void;
  /**
   * Admin's header as it is today: search, language, night, sign out, the helper. It is handed the room to name, the band
   * when it folds into the header's row, and on a phone the way back, which is the header's own first control there.
   */
  header: ReactNode | ((room: RoomTitle | null, inline?: ReactNode, phone?: { back: ReactNode | null }) => ReactNode);
  /** What an old tab is called and for, and the door to its filters (AdminHeader's `aboutRoom`), handed in like the table. */
  about?: (tab: string) => { name: string; help: string; filters: ReactNode | null };
  /** The class Admin's pages draw on (its night look or its light one). */
  pagesClass: string;
  /** The frame lane's two switches, for the band. Left out: the lens toggle, on the grounds. */
  switches?: ReactNode;
  /**
   * A place's own row of pages, drawn in place of the generic row of tabs. Return null for a place that has none, and
   * the generic row is drawn. For the places being rebuilt one by one (the Hall first): each draws its pages its own way
   * inside the same frame, and the page itself is still `children`.
   */
  rowsFor?: (place: GardenPlaceKey, at: { tab: string | null; onOpenTab: (tab: string) => void }) => ReactNode | null;
  /**
   * What a place shows after its row of tabs: the pages beside Admin that open from it (shared/gardenOutsidePages.ts),
   * or a page's own off-state line in place of a link that would 404. Admin passes it; the shell draws it as given.
   * In the Hall the rooms that moved away stand under the room (`moved`), and the rest above it (`pages`).
   */
  afterRow?: (place: GardenPlaceKey, part?: "pages" | "moved") => ReactNode | null;
  /** What stands above every room's page, a place's own and an old one alike: a connection that broke. Not in the Spring, which lists them. */
  aboveRoom?: ReactNode;
  /** The guide's dock. Left out, what you see takes the whole width. */
  dock?: ReactNode;
  /**
   * Find anything (Admin's search), for the side panel's top. With it given, the garden draws the kit's page: the
   * work in two thirds and ONE side panel in the last third (Find above the guide), at the same place in the tree on
   * the grounds and in every place, so the guide's conversation and a typed search survive a move. A sheet on a phone.
   */
  find?: ReactNode;
  /** The open tab's page, exactly as the old shell draws it. */
  children: ReactNode;
}

export default function AdminGardenShell(props: AdminGardenShellProps) {
  return (
    <Garden personKey={props.personKey}>
      <Mounted {...props} />
    </Garden>
  );
}

/** Inside <Garden>, where the lens and the place names are a person's own. */
function Mounted({ villageName, tabs, launch, groups, tab, onOpenTab, view = null, onOpenView, token = "", onHome, settle = (k: string) => k, onSeeOldAdmin, header, about, pagesClass, switches, rowsFor, afterRow, aboveRoom, dock, find, children }: AdminGardenShellProps) {
  const { t, i18n } = useLingui();
  const { lens } = useGardenLens();
  // Whether the village's guide is on (its own dial). Off, the panel shows Find alone and one quiet line, never an empty box.
  const guideOn = useGuidePresent();
  // A village nobody has begun, the first time this person opens it: she opens wide, with her welcome (useFirstEvening.ts).
  const firstEvening = useFirstEvening(guideOn && tab === null && !view, token);
  // The guide in the frame's own slot (#1896): this person's choice while the village's dock dial is on, shut while off.
  const guideAt = useGuideInGarden({ firstEvening });
  // Her width beside the grounds, dragged by this person and kept in their browser (Rye, 29 Nov 2026), and her full size:
  // her own corner arrows expand her over the whole grounds area and contract her back, and Escape contracts her.
  const panelSize = useGardenPanelWidth();
  const panelFull = !dock && guideOn && guideAt === "expanded";
  // THE SIDE PANEL'S FOOT (train 153's review, item 2): it says the guide is off only while she is not drawn, and why.
  // While she is off, the status route says whether for want of the village's own AI key ("Add the key", where the key
  // is added) or by the switch ("Turn her on"). Asked only while she is off, never while she answers.
  const guideShown = !!dock || guideOn;
  const [helperOff, setHelperOff] = useState<"switch" | "key" | null>(null);
  useEffect(() => {
    if (guideShown || !token) return;
    const ask = new AbortController();
    fetchHelperStatus(token, ask.signal).then((s) => setHelperOff(s.on ? null : s.off)).catch(() => { /* the plain line stands */ });
    return () => ask.abort();
  }, [guideShown, token]);
  const guideOff = guideShown
    ? undefined
    : helperOff === "key"
      ? { mayTurnOn: true, href: "/admin?tab=integrations", reason: "key" as const }
      : { mayTurnOn: true, href: "/admin?tab=variables&variable=platform.admin_guide_dock" };
  const names = usePlaceNames();
  const rowLabel = useId();

  // A place's own view wins over a tab: it is that place, drawing its own page.
  // A view the place does not declare opens the place's first view, never the grounds.
  const openView = view && hasView(view.place, view.view) ? view : view && firstView(view.place) ? { ...view, view: firstView(view.place)! } : null;
  const ground: GardenPlaceKey | null = openView ? openView.place : tab === null ? null : (groundOfTab(tabs, tab) ?? "fire");
  const words = (w: PlaceWords): string => (typeof w === "string" ? w : i18n._(w));
  // THE LANTERNS are the one count split by place: the decisions waiting on this person, as the review list's own
  // read says them (`byPlace`, shared/gardenInboxPlaces.ts). Together they are `counts.decisions`. Read on the grounds
  // only. A read that failed is said at the Hall, never shown as a quiet garden. A server one release behind sends
  // no split: the whole count then lights the Hall, as before.
  const lanterns = useLanterns(ground === null);
  // Who holds each building, for its line over the painting (usePlaceHolders.ts).
  const holders = usePlaceHolders(ground === null && !!token, token);
  // The one result the lanterns, the Fire's list and the guide's greeting read (needs.ts): no place counts on its own.
  const needs = gardenNeeds(lanterns);
  // Since when a row waits, in words ("Since 2 Nov"), never the stored time stamp: the strip shows it on hover and says it
  // to a screen reader (the live village showed "2026-11-02T20:33:35.000Z" there, 29 Nov 2026).
  const sinceWords = (at: string | null | undefined): string | null => {
    const when = at ? new Date(at) : null;
    if (!when || Number.isNaN(when.getTime())) return null;
    const day = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short" }).format(when);
    return t({ message: `Since ${day}`, context: "garden needs strip, since when a card has waited (a short date)" });
  };
  // The "Needs you" strip: the list's own first rows, each a door to where it is decided, from the same read as the lanterns.
  const needsItems: NeedsItem[] = lanterns.phase === "ready"
    ? (lanterns.items ?? []).map((row) => {
        const place = LANTERN_OF[row.source as InboxSource] ?? "hall";
        const tabThere = tabOfDoor(row.decideAt, place, tabs, groups, settle);
        return {
          key: row.key,
          place,
          what: row.summary,
          ...(sinceWords(row.filedAt) ? { since: sinceWords(row.filedAt)! } : {}),
          door: tabThere ? { onOpen: () => onOpenTab(tabThere) } : { href: row.decideAt },
        };
      })
    : [];
  // The guide's first words come from the same answer (needsBrief.ts, 5e): the strip's first row, or else the first lit
  // place (its waits are rows the list does not carry, the Tower's or a blocked draft), or nothing waits at all.
  // Where the first thing is decided, as the brief carries it: a tab of Admin, or an address of its own.
  const doorOfRow = (key: string): { tab: string } | { href: string } => {
    const row = (lanterns.phase === "ready" ? lanterns.items ?? [] : []).find((r) => r.key === key)!;
    const tabThere = tabOfDoor(row.decideAt, LANTERN_OF[row.source as InboxSource] ?? "hall", tabs, groups, settle);
    return tabThere ? { tab: tabThere } : { href: row.decideAt };
  };
  const doorOfPlace = (place: GardenPlaceKey): { door?: { tab: string } | { href: string } } => {
    const tab = firstOnGround(tabs, place, groups);
    if (tab) return { door: { tab } };
    return GROUND_LEADS[place] ? { door: { href: GROUND_LEADS[place]! } } : {};
  };
  // The strip's line when it has no cards: "Nothing needs you" only when the read answered. A read that failed or is
  // still on its way says so (QA wave A, P4-5 and P9-6: the strip said "Nothing needs you" beside plaques that said
  // "not known").
  const needsQuiet =
    lanterns.phase === "failed"
      ? t({ message: "We couldn't read what waits on you. Reload to try again.", context: "garden needs strip, the read of what waits failed" })
      : lanterns.phase === "loading"
        ? t({ message: "Reading what waits on you…", context: "garden needs strip, the read of what waits is on its way" })
        : null;
  const firstRow = needsItems[0];
  const firstLit = needs.fire.lit[0];
  const brief: NeedsBrief | null = lanterns.phase !== "ready"
    ? null
    : {
        first: firstRow
          ? {
              full: t({ message: `First waiting on you: ${firstRow.what}, in ${names.nameOf(firstRow.place)}.`, context: "admin garden, the guide's first words: the first thing waiting" }),
              brief: firstRow.what,
              door: doorOfRow(firstRow.key),
            }
          : firstLit
            ? {
                full: t({ message: `Something waits on you in ${names.nameOf(firstLit)}.`, context: "admin garden, the guide's first words: a lit place" }),
                brief: names.nameOf(firstLit),
                ...doorOfPlace(firstLit),
              }
            : null,
        nothingWaits: needs.fire.waiting === 0 && needs.fire.unknown.length === 0,
      };
  const briefKey = JSON.stringify(brief);
  useEffect(() => {
    publishNeedsBrief(brief);
  }, [briefKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => publishNeedsBrief(null), []);
  const waitingAt = (place: GardenPlaceKey): number => {
    const w = needs.waits[place];
    return w.known ? w.waiting.length : 0;
  };

  // The pages beside Admin follow the modules a person sees, as the place's own row of them does (OutsideRow.tsx).
  const modules = useModules();
  const runs = (module: string) => !modules.loaded || moduleIsOn(modules, module);
  // What Admin search may find: each place that is a door for this person, and each page of it (search/placeIndex.ts).
  const found: PlaceFind[] = [];
  const places: GardenPlaceState[] = GARDEN_PLACE_KEYS.map((place) => {
    // A lit place opens where its first waiting decision is made, when that is one of its own pages; else its named page.
    const waitingAtPage = lanterns.phase === "ready" && waitingAt(place) > 0 && lanterns.firstAt[place] ? tabOfDoor(lanterns.firstAt[place]!, place, tabs, groups, settle) : null;
    const first = waitingAtPage ?? firstOnGround(tabs, place, groups);
    // A place with views of its own opens its first view (placeKit.ts), unless a waiting decision names one of its tabs.
    // A place with views of its own opens its first view, even when lit: its own view is where its waiting work lives.
    const ownFirst = onOpenView ? firstView(place) : null;
    const subtitle = PLACE_META[place]?.subtitle;
    const line = { ...(subtitle ? { note: words(subtitle) } : {}), holders: holders?.[place] };
    const lead = GROUND_LEADS[place];
    const count = waitingAt(place);
    // Two states and no number (Rye): the plaque says "Needs you" when lit, from the one result.
    const lit = { lantern: needs.lantern[place] };
    const waiting =
      count > 0
        ? { waiting: count }
        : (lanterns.phase === "failed" && place === "hall") || (lanterns.phase === "ready" && needs.lantern[place] === "unknown")
            ? { note: t({ message: "What waits here is not known right now.", context: "admin garden, the Hall when its count did not load" }) }
            : {};
    // The quick row (#1911's Place `rooms`): every page this person may open here, one press from the map on a desktop,
    // in the menu's order, never a tab whose address leaves Admin.
    const rooms = [
      ...(onOpenView ? viewsOf(place).map((v) => ({ key: `view:${v.key}`, label: words(v.label), onOpen: () => onOpenView(place, v.key) })) : []),
      ...rowsOnGround(tabs, place, groups)
        .filter((r) => !DOOR_NEVER_OPENS.has(r.key))
        .map((r) => ({ key: r.key, label: r.label, onOpen: () => onOpenTab(r.key) })),
    ];
    const offer = (door: string) =>
      found.push({
        key: place,
        name: names.nameOf(place),
        platformName: i18n._(GARDEN_PLACES[place].name),
        holds: subtitle ? words(subtitle) : i18n._(GARDEN_PLACES[place].holds),
        door,
        views: onOpenView ? viewsOf(place).map((v) => ({ key: v.key, label: words(v.label), href: viewAddress(place, v.key) })) : [],
        // Its old rooms (one its own view names, or that a view now serves, is that view), then the pages beside Admin.
        rooms: [
          ...rowsOnGround(tabs, place, groups)
            .filter((r) => !servedWhole(r.key) && !(onOpenView && viewsOf(place).some((v) => words(v.label) === r.label)))
            .map((r) => ({ key: r.key, label: r.label, href: `/admin?tab=${encodeURIComponent(r.key)}` })),
          ...outsidePagesIn(place, runs).map(({ page, href }) => ({ key: page.path, label: outsideName(page), href })),
        ],
      });
    if (ownFirst && onOpenView) {
      offer(viewAddress(place, ownFirst));
      return { place, ...line, ...waiting, ...lit, rooms, onOpen: () => onOpenView(place, ownFirst) };
    }
    const settled = firstOnGround(tabs, place, groups);
    if (settled) offer(`/admin?tab=${encodeURIComponent(settled)}`);
    else if (first) offer(`/admin?tab=${encodeURIComponent(first)}`);
    else if (lead) offer(lead);
    if (first) return { place, ...line, ...waiting, ...lit, rooms, onOpen: () => onOpenTab(first) };
    if (lead) return { place, ...line, ...waiting, ...lit, href: lead };
    // Nothing behind this door is open to this person: it is drawn, and it is not a door. While something waits there it
    // is drawn CLOSED (5d: never dark while rows wait), and a closed place shows no lantern and leaks no count (Rye, 28
    // Nov: "the gate light won't be on and they won't be able to click on it").
    if (count > 0) return { place, closed: true, holders: holders?.[place] };
    return { place, ...line, note: t({ message: "Nothing here is open to you.", context: "admin garden, a place with no page for this person" }) };
  });

  // Handed to search when what is found changes, and taken back when the garden is no longer drawn.
  const foundKey = JSON.stringify(found);
  useEffect(() => {
    setPlaces(JSON.parse(foundKey));
    return () => setPlaces([]);
  }, [foundKey]);

  // ON A PHONE the band keeps to one line (mobile audit, 7 Dec 2026): its sentence wrapped to three lines above every page,
  // and with the band's two doors the page began some 190 px down. The sentence is read aloud.
  const phone = useMatch(PHONE);
  // ON A SHORT WIDE WINDOW it is one line too, and it folds into the header's own row, so the map keeps its painted size
  // (47 px at 1280 by 800) and a room its height. ONE ROW BESIDE THE PAGE'S NAME, NEITHER OF THEM CUT, OR ITS OWN ROW
  // UNDER THE HEADER (the Gate lane, 23 Dec 2026: folded over three rows, the header took 235 of 800 px).
  const short = useShortWide();
  const [folded, bandRow] = useOneRow(short && typeof header === "function", `${i18n.locale}|${lens}|${typeof window === "undefined" ? "" : window.location.search}|${launch?.short ?? ""}|${!!brief?.first?.door}`);
  const band = (
    <StatusBand
      label={launch ? launch.short : villageName || t({ message: "Admin", context: "admin garden, the band when the village has no name" })}
      sentence={launch ? launch.full : undefined}
      // One line: the short words show, the sentence is read aloud.
      short={(short || phone) && launch ? launch.short : undefined}
      action={launch ? { label: t({ message: "See the road to launch", context: "admin garden, the band's door" }), href: ROAD } : undefined}
      // The band's switch: the Grounds or the Desk. Where the guide stands is moved from her own dock.
      // "Open the next" (FIRE.md: it belongs to the band): the first thing waiting, from the same brief as the guide's
      // first words, so the band and her greeting can never name two different things.
      // In a room on a short window the lens waits on the grounds, as it does on a phone: the room's name needs the width.
      switches={<>{short && ground ? null : switches ?? <GardenSwitches />}{brief?.first?.door ? <OpenTheNext door={brief.first.door} onOpenTab={onOpenTab} /> : null}</>}
      // The short line is the road's door, so the band is one row.
      compact={phone || short}
      exit={<SeeOldAdmin onPress={onSeeOldAdmin} short={phone} />}
    />
  );
  // Where it would hold nothing but the village's name, which the header says already, it is not drawn.
  const says = !(short && ground) || !!launch || !!brief?.first?.door;

  // ON A PHONE a place's rows are one line that scrolls sideways (gardenMount.css, "a place's rows on a phone"): the open page
  // is brought into view in its line, so the row says where you are without a swipe.
  const navHere = `${ground ?? ""}|${tab ?? ""}|${openView?.view ?? ""}`;
  // The whole address, for the catch round a room: another card, or another page beside Admin, is another thing to draw.
  const openNow = `${navHere}|${typeof window === "undefined" ? "" : window.location.search}`;
  // "More rooms" is a button in the row's one line; its rooms open UNDER the line, outside its sideways scroll, so they
  // are never clipped and never open sideways (the kit's rooms row does the same, KitRooms.tsx). A new page closes it.
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();
  useEffect(() => setMoreOpen(false), [navHere]);

  const placeName = ground ? names.nameOf(ground) : "";
  const rows = ground ? rowsOnGround(tabs, ground, groups) : [];
  const ownRow = ground && rowsFor ? rowsFor(ground, { tab, onOpenTab }) : null;
  const views = ground && onOpenView ? viewsOf(ground) : [];
  // An old room the place's own view already names (the Greenhouse's Season tab beside its Season view) is that view, not a
  // second button: the view stays in the row, and while the old page is open the view is the one marked current.
  const viewNames = new Set(views.map((v) => words(v.label)));
  const roomRows = rows.filter((r) => !viewNames.has(r.label));
  const foldedOpen = !openView && tab !== null ? rows.find((r) => r.key === tab && viewNames.has(r.label)) : undefined;
  // A page beside Admin drawn as a place's view goes by the page's own name, never by the view's ("A page").
  const beside = openView?.params?.page ? outsidePageAt(openView.params.page.replace(/[?#].*$/, ""))?.page : undefined;
  const viewLabel = openView ? (beside ? outsideName(beside) : words(viewsOf(openView.place, true).find((v) => v.key === openView.view)!.label)) : "";
  const View = openView ? lazyPart<PlaceViewProps>(openView.place, "View") : null; // i18n-ok: key, the name of the export lazyPart loads
  // A place's own Rail and Dock (its panel.tsx), once loaded: a place that exports no Rail gets no rail column at all.
  const parts = usePlaceParts(ground);
  const Rail = parts?.Rail ?? null;
  const PlaceDock = parts?.Dock ?? null;
  // A place's rail and its head draw a moment after the address changes (the place's panel loads lazily), and the
  // audit caught the open page left off-screen when the line was measured before then. So it is centred on the next
  // frame and once more after the place has settled.
  useEffect(() => {
    if (!phone || typeof document === "undefined" || typeof window === "undefined") return;
    const centre = () => {
      for (const here of Array.from(document.querySelectorAll<HTMLElement>("[data-garden-line] [aria-current='page']"))) {
        const line = here.closest<HTMLElement>("[data-garden-line]");
        if (!line || line.scrollWidth <= line.clientWidth) continue;
        const a = here.getBoundingClientRect();
        const b = line.getBoundingClientRect();
        line.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
      }
    };
    const frame = window.requestAnimationFrame(centre);
    const later = window.setTimeout(centre, 350);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(later);
    };
  }, [navHere, phone, parts]);
  /** What stands beside the work here, by its own name ("Find", "Needs you"): the button it folds behind on a phone. */
  const railName = ground && PLACE_META[ground]?.rail ? words(PLACE_META[ground]!.rail!) : undefined;
  // THE WAY BACK holds the top-left corner of every place (the lead, 1 Dec 2026): one row above the place, outside the
  // rail and the work, so a place's rail (the Store's, which a phone draws under the work) can never move it. It is the
  // place's first stop for the keyboard.
  // On a phone it is the header's own first control (AdminHeader's `phone`), the same fill in the same corner, so the
  // place spends no row on it.
  const back = ground && !phone ? (
    <div className="p-4 pb-0 sm:p-6 sm:pb-0" data-garden-back-row="">
      <GroundsBack onHome={onHome} />
    </div>
  ) : null;
  // THE HEADER NAMES THE ROOM, under its place (23 Dec 2026: the Library's nineteen old rooms all read "The Library"). A
  // view by the view's name; an old tab by the name its own button in the row carries, with that page's own line.
  const placeLine = ground ? (PLACE_META[ground]?.subtitle ? words(PLACE_META[ground]!.subtitle!) : i18n._(GARDEN_PLACES[ground].holds)) : "";
  const room = ground && !openView && tab !== null ? about?.(tab) : undefined;
  const placeTitle: RoomTitle | null = ground
    ? openView
      ? { place: placeName, name: viewLabel, help: placeLine, lit: !beside && views.some((v) => v.key === openView.view) }
      : tab !== null
        ? { place: placeName, name: rows.find((r) => r.key === tab)?.label ?? room?.name ?? placeName, help: room?.help ?? placeLine, tab, lit: rows.some((r) => r.key === tab) }
        : { name: placeName, help: placeLine }
    : ground === null && lens === "desk"
      // The Desk lens names itself, never "The grounds".
      ? { name: t({ message: "The Desk", context: "admin header, the Desk lens on the garden's home" }), help: t({ message: "Every place as a list. Open one to work there.", context: "admin header, the Desk lens on the garden's home" }) }
      : null;

  // THE PLACE'S HEAD: its name and its row of rooms. In the kit it is KitPage's `head`, so on a phone it stands ABOVE the
  // place's rail (Find in the place, its filters), then the work; beside the rail from 1024 it heads the reading column as
  // before. The designs all ask for it ("Find first under the name", "the filter behind one button"); the phone used to
  // draw the rail first, so the work began up to 1,274 px down the page. Outside the kit it stays at the top of the section.
  // On a phone the header already names the place and its line, so the name here is kept for a screen reader only.
  const placeHead = ground ? (
    <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-md:sr-only" data-garden-place-name="">
              <div className="min-w-0">
                {/* Admin's header holds the page's first heading (the open page's name), so the place is the second. */}
                <h2 id={`${rowLabel}-name`} className="font-display text-2xl leading-tight text-foreground">{placeName}</h2>
                {names.isRenamed(ground) && <p className="text-sm text-muted-foreground" data-village-name=""><Trans context="admin garden, under a building's own-name title: the name everybody else sees">{names.villageNameOf(ground)} to everybody else</Trans></p>}
                <p className="text-sm text-muted-foreground">{PLACE_META[ground]?.subtitle ? words(PLACE_META[ground]!.subtitle!) : i18n._(GARDEN_PLACES[ground].holds)}</p>
              </div>
            </div>
            {/* ONE LINE ON A PHONE: the rooms, then the pages beside Admin and the rooms that moved, scrolling together
                (gardenMount.css). Above that the box is not there (`contents`): each row is its own. */}
            <div className="contents" data-garden-line="">
            {ownRow ?? (views.length > 0 ? (
              // A place with views of its own: its views first, its old tabs behind "More rooms", in one line.
              <nav aria-label={t({ message: `Pages in ${placeName}`, context: "admin garden, a place's pages" })} className="flex flex-wrap items-center gap-2" data-place-views="">
                {views.map((v) => {
                  const here = openView?.view === v.key || (!!foldedOpen && foldedOpen.label === words(v.label));
                  return (
                    <button key={v.key} type="button" data-place-view={v.key} aria-current={here ? "page" : undefined} onClick={() => onOpenView!(ground!, v.key)}
                      className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 text-sm font-medium ${here ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground"}`}>
                      {words(v.label)}
                    </button>
                  );
                })}
                {/* One of the place's old rooms is open (the Fire at ?tab=home): its rooms stand in this row, as every other
                    place's rooms do, so the row wraps like theirs. "More rooms" folds them only while a view is open. */}
                {roomRows.length > 0 && !openView && tab !== null && roomRows.map(({ key, label, badge }) => (
                  <button key={key} type="button" data-admin-tab={key} aria-current={key === tab ? "page" : undefined} onClick={() => onOpenTab(key)}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-sm font-medium ${key === tab ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground"}`}>
                    {label}
                    <StageMark badge={badge} />
                  </button>
                ))}
                {roomRows.length > 0 && !(!openView && tab !== null) && (
                  <button type="button" data-more-rooms="" aria-expanded={moreOpen} aria-controls={moreId} onClick={() => setMoreOpen((was) => !was)}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-border px-3 text-sm font-medium text-muted-foreground">
                    <Trans context="admin garden, a place's old pages behind its own views">More rooms</Trans>
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                      className={moreOpen ? "rotate-180" : undefined}>
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                )}
              </nav>
            ) : rows.length > 0 && (
              <nav aria-label={t({ message: `Pages in ${placeName}`, context: "admin garden, a place's pages" })} className="flex flex-wrap gap-2">
                {rows.map(({ key, label, icon: Icon, badge }) => {
                  const here = key === tab;
                  return (
                    <button
                      key={key}
                      type="button"
                      data-admin-tab={key}
                      aria-current={here ? "page" : undefined}
                      onClick={() => onOpenTab(key)}
                      className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3 text-sm font-medium ${here ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground"}`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                      <StageMark badge={badge} />
                    </button>
                  );
                })}
              </nav>
            ))}
            {/* The pages beside Admin and the rooms that moved. Empty, the box takes no gap. */}
            {ground && afterRow && (views.length === 0 || (!openView && tab !== null)) ? (
              <div className="flex flex-col gap-4 empty:hidden" data-garden-beside="">{ground === "hall" ? afterRow(ground, "pages") : afterRow(ground)}</div>
            ) : null}
            {/* The header's own "Change the filters" has no room on a phone, so the line carries it. */}
            {phone ? room?.filters ?? null : null}
            </div>
            {/* The rooms behind "More rooms", and the pages beside Admin that open from this place, so the place keeps one row. */}
            {!ownRow && views.length > 0 && moreOpen && roomRows.length > 0 && !(!openView && tab !== null) ? (
              <div id={moreId} className="flex flex-wrap gap-2" data-more-rooms-list="">
                {roomRows.map(({ key, label, badge }) => (
                  <button key={key} type="button" data-admin-tab={key} onClick={() => onOpenTab(key)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium text-muted-foreground">
                    {label}
                    <StageMark badge={badge} />
                  </button>
                ))}
                {afterRow?.(ground!) ?? null}
              </div>
            ) : null}
    </>
  ) : null;

  // What the person works on: the map on the grounds, or the place with its row and its page.
  const work = (
    <>
        {ground === null ? (
          // A plain block, never a flex column: the map binds itself to one screen with auto side margins, and an
          // item with auto margins in a flex column is not stretched, so the land had no width and every building
          // drew 0 wide. `w-full` gives it the width to fill. `--gd-grounds-above` is what stands above the map
          // (Admin's header, the band and this section's padding), so the land ends above the fold.
          <section
            aria-label={t({ message: "The grounds", context: "admin garden, home" })}
            className="block p-4 sm:p-6"
            data-garden-home={lens}
          >
            {lens === "grounds" ? (
              // The frame lane's two-thirds grounds: the map, and under it the first things waiting on this person.
              <GroundsHome grounds={{ places }} needs={{ items: needsItems, seeAll: { onOpen: () => onOpenTab("home") }, ...(needsQuiet ? { quiet: needsQuiet } : {}) }} />
            ) : (
              <Desk className="w-full" places={places} />
            )}
          </section>
        ) : (
          <section aria-labelledby={`${rowLabel}-name`} className={`flex flex-col gap-4 ${find ? "px-4 pb-4 sm:px-6 sm:pb-6" : "p-4 sm:p-6"}`} data-garden-place={ground}>
            {find ? null : placeHead}
            {ground === "spring" ? null : aboveRoom}
            {openView && View ? (
              // The place's own view, on the garden's night surface: no sheet, and none of Admin's chrome above it.
              <div data-place-page={`${openView.place}:${openView.view}`}>
                <RoomCatch name={viewLabel} of={openNow}>
                <Suspense fallback={<p role="status" className="text-sm text-muted-foreground"><Trans context="admin garden, a place's page is on its way">Opening {viewLabel}.</Trans></p>}>
                  <View view={openView.view} params={openView.params} token={token} onOpenTab={onOpenTab} onOpenView={(v, p) => onOpenView?.(openView.place, v, p)} />
                </Suspense>
                </RoomCatch>
              </div>
            ) : (
              <div className={`${pagesClass} rounded-2xl`} data-garden-pages="">
                <RoomCatch name={rows.find((r) => r.key === tab)?.label ?? placeName} of={openNow}>{children}</RoomCatch>
              </div>
            )}
            {ground === "hall" && !openView && tab !== null && afterRow ? <div className="empty:hidden" data-garden-moved="">{afterRow(ground, "moved")}</div> : null}
          </section>
        )}
    </>
  );

  return (
    <div className="min-h-screen" data-admin-garden="">
      {/* The way to the old dashboard, the backup: in the band, and in the You menu where a room draws no band (every room on a
          phone, whose header is one row, and a room on a short window). On a phone it is in that menu on the grounds too. */}
      <YouMenuMore.Provider value={<><BuildingNames key={ground ?? ""} here={ground} />{phone || !says ? <div className="border-t border-border py-1"><SeeOldAdmin onPress={onSeeOldAdmin} /></div> : null}</>}>
        {typeof header === "function" ? header(placeTitle, folded && says ? <div ref={bandRow}>{band}</div> : undefined, phone ? { back: ground ? <GroundsBack arrow onHome={onHome} /> : null } : undefined) : header}
      </YouMenuMore.Provider>
      {/* On a phone the launch strip stands on the grounds alone: in a room it stood over every page it had nothing to do with. */}
      <GardenFrame band={folded || !says || (phone && ground !== null) ? undefined : band} {...(find ? {} : { dock: dock ?? <GuideSlot />, dockState: dock ? "docked" : guideAt })}>
        {back}
        {find ? (
        // In a place the way back stands over the work, 4.25rem of it, so the side panel starts that much lower on first
        // view and is that much shorter: Scarlet's box is whole on the screen without a scroll, as it is on the grounds.
        <div style={{ ["--kit-sticky-top" as string]: "10rem", ["--kit-panel-top" as string]: ground === null ? "10rem" : "14.25rem" }} data-garden-kit="">
        <KitPage
          // The rail takes the work's own gutter (16 px, 24 px from sm up), whoever draws it: the shell's, or a place's own
          // rail that the kit portals into this slot. Under 1024 it stands full width between the place's head and the work,
          // with the gutter on both sides and the head's gap above it; from 1024 it sits beside the work, level with the head.
          className="[&_.kit-rail]:px-4 sm:[&_.kit-rail]:px-6 lg:[&_.kit-rail]:pr-0 lg:[&_.kit-rail]:pt-6"
          head={ground ? <div className="flex flex-col gap-4 px-4 pt-4 sm:px-6 sm:pt-6" data-garden-place-head={ground}>{placeHead}</div> : undefined}
          panel={<SidePanel find={find} guide={dock ?? (guideOn ? <GuideSlot /> : null)} guideOff={guideOff} findLabel={t({ message: "Find anything", context: "admin garden, the side panel's search" })} guideLabel={t({ message: "Your village guide", context: "admin garden, the side panel's guide" })} />}
          panelName={t({ message: "Find and the guide", context: "admin garden, the side panel's name" })}
          panelWidth={panelSize.width}
          onPanelWidthChange={panelSize.setWidth}
          // A room reflows, so the panel's edge has a real way to go there; the map keeps the width its paintings need.
          workMinPx={ground ? KIT_ROOM_MIN_PX : undefined}
          onPanelPulled={guideOn && !dock ? () => moveGuideSeat("expanded") : undefined}
          panelFull={panelFull}
          panelRaised={firstEvening}
          barLabel={t({ message: "Find and the guide", context: "admin garden, the side panel's bar on a phone" })}
          // On a phone the field stands in the shut sheet, so the bar carries its own door: every page is two presses away.
          barBeside={<FindDoor className="kit-bar"><Trans context="admin garden, the phone's door to the list of every page">All pages</Trans></FindDoor>}
          railName={railName}
          railOf={navHere}
          rail={Rail && ground ? <div data-garden-rail=""><RoomCatch part name={railName ?? t({ message: "Side tools", context: "admin garden, the name of what stands beside a room, when it could not be drawn" })} of={openNow}><Rail tab={tab} view={openView?.view ?? null} params={openView?.params ?? {}} onOpenTab={onOpenTab} onOpenView={(v, p) => onOpenView?.(ground, v, p)} /></RoomCatch></div> : undefined}
          dock={PlaceDock ? <RoomCatch part name={placeName} of={openNow}><PlaceDock tab={tab} view={openView?.view ?? null} /></RoomCatch> : undefined}
        >
          {work}
        </KitPage>
        </div>
        ) : work}
      </GardenFrame>
    </div>
  );
}

/** What the old admin page draws for a person who chose it: the way back, in a row above its header. */
export function ReturnRow({ personKey, onReturn }: { personKey: string; onReturn: () => void }) {
  return (
    <div className="flex justify-end border-b border-border bg-card px-4 sm:px-6" data-garden-return="">
      <ReturnToGarden personKey={personKey} onPress={onReturn} />
    </div>
  );
}

/** A window at least 1024 wide and at most 860 tall: the band keeps to one line, in the header's row where it fits. */
export const SHORT_WIDE = "(min-width: 64rem) and (max-height: 53.75rem)";
/** A phone: under 768 wide, where the members' tab bar would stand (index.css `--tabbar-h`). gardenMount.css uses the same width. */
export const PHONE = "(max-width: 47.99rem)";

const STAGE: Record<TabBadge, MessageDescriptor> = {
  preview: msg({ message: "preview", context: "admin garden, beside a room: who may see its module" }),
  members: msg({ message: "members", context: "admin garden, beside a room: who may see its module" }),
  everyone: msg({ message: "everyone", context: "admin garden, beside a room: who may see its module" }),
};

/** Beside a room of a module: who may see it. The same mark in every building. */
function StageMark({ badge }: { badge?: TabBadge }) {
  const { i18n } = useLingui();
  return badge ? <span className="rounded-full border border-border px-1.5 text-[11px] uppercase tracking-wide" data-stage={badge}>{i18n._(STAGE[badge])}</span> : null;
}

function useShortWide(): boolean {
  return useMatch(SHORT_WIDE);
}

/**
 * Whether the band stands in the header's row: `wanted`, and the row holds it beside the page's name on one line with
 * neither of them cut. Tried again when the window's width or the words change, and answered before anything is painted,
 * so nobody sees it try. The ref goes round the band in the header.
 */
function useOneRow(wanted: boolean, words: string): [boolean, RefObject<HTMLDivElement | null>] {
  const band = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? 0 : window.innerWidth));
  const [refused, setRefused] = useState("");
  useEffect(() => {
    const sync = () => setWidth(window.innerWidth);
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  const at = `${width}|${words}`;
  useLayoutEffect(() => {
    const row = band.current?.closest("header")?.firstElementChild;
    const name = row?.querySelector("h1");
    if (row && (row.scrollWidth > row.clientWidth || (!!name && name.scrollHeight > name.clientHeight + 1))) setRefused(at);
  });
  return [wanted && refused !== at, band];
}

function useMatch(queryText: string): boolean {
  const query = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(queryText).matches;
  const [on, setOn] = useState(query);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const m = window.matchMedia(queryText);
    const sync = () => setOn(m.matches);
    sync();
    m.addEventListener?.("change", sync);
    return () => m.removeEventListener?.("change", sync);
  }, [queryText]);
  return on;
}

/** The band's door to the first thing waiting on this person (the brief's `first.door`). */
function OpenTheNext({ door, onOpenTab }: { door: { tab: string } | { href: string }; onOpenTab: (tab: string) => void }) {
  const cls = "inline-flex min-h-[44px] items-center rounded-lg border border-border px-3 text-sm font-medium text-foreground";
  const label = <Trans context="admin garden, the band's door to the first thing waiting">Open the next</Trans>;
  return "tab" in door ? (
    <button type="button" className={cls} data-open-next="" onClick={() => onOpenTab(door.tab)}>{label}</button>
  ) : (
    <a className={cls} data-open-next="" href={door.href}>{label}</a>
  );
}
