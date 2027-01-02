/**
 * THE ADMIN PAGES THAT LIVE OUTSIDE /admin, AND THE GARDEN PLACE EACH OPENS INSIDE (the Admin Garden, the
 * outside pages).
 *
 * Fifty-three of the parity ledger's functions live on pages beside Admin: the review hall, the mint, the
 * Treasury desks, role progress, the module pages, the Village board. With the village's dial
 * `platform.admin_garden` on, a person who may open Admin finds each of these pages inside its place, at its own
 * address, drawn unchanged inside the garden's frame. With the dial off, for a person who chose the old admin, and
 * for anybody who cannot open Admin, the page opens exactly as it does today.
 *
 * ONE ROW PER ROUTE, TYPED ONCE. Each `path` is the route's path exactly as the client router declares it
 * (client/src/App.tsx), `:name` parts included. The router wraps that route in `inGarden` and names nothing else:
 * the place is read from here. gardenOutsidePages.test.ts holds the two equal, both ways, and fails when an
 * admin-facing page has no row (an admin route, or a page an admin act or search entry sends a person to).
 *
 * THE SHAPE IS THE GARDEN'S MOUNT SHAPE. `{ place, pages }`, as `GardenMount` names it, so the list can be spread
 * into the garden's mounts where they are kept.
 *
 * NOTHING HERE DECIDES ACCESS. A row is a word about where a page is drawn. Every page keeps its own route, its
 * own gate and its own refusal.
 *
 * Pure: no I/O, no clock.
 */
import type { AdminPlace } from "./adminTabs";

/** One outside page: its route path, what it is called in the place's row, and whether the row lists it. */
export interface OutsidePage {
  /** The route's path as the client router declares it. */
  path: string;
  /** The page's name in its place's row: the same name its own heading uses. */
  label: string;
  /**
   * The address the row opens. Absent: the page is not listed in the row, because it opens on one thing (an
   * application, a batch, a module) and is reached from the page that lists those things.
   */
  href?: string;
  /** The module the page needs on: the row leaves it out while this village does not run it. */
  module?: string;
  /** The story page the page is (shared/brochure.ts): the place says so when the village does not serve it. */
  brochure?: string;
  /**
   * A DOOR, not a mount: a member's page that carries a steward's or an admin's control among a member's own things
   * (the wallet's redemptions, the profile's moon review, the roles list's waiting lists). The page stays exactly as
   * it is, for everyone; the place's row carries a door to it for a person who may use it. Its `path` is the page's
   * route, its `href` where the door opens. Never drawn inside the place, and never counted as mounted.
   */
  door?: true;
  /** The parity ledger's row for the control this entry homes, where the ledger's section I names one. */
  ledger?: string;
  /**
   * The place's own view that draws this page whole (its place.ts names it): the page's address lands there. Until the
   * place declares that view, the page opens as an outside page of the place, so nothing is lost either way.
   */
  view?: string;
}

/** One place and the outside pages that open inside it. */
export interface OutsideMount {
  place: AdminPlace;
  pages: readonly OutsidePage[];
}

/**
 * The outside pages by place. The order is the row's order.
 *
 * Not here, on purpose: the road to launch (`/journey-to-launch`, `/setup-game`) is the road lane's, and it moves
 * into the Ceiba by its own work. A member page that carries a steward's control among a member's own things stays
 * a member page, for everyone; its place lists a door to it (`door: true`, command-centre-rework/WEAVE.md list (a)).
 */
export const GARDEN_OUTSIDE_PAGES: readonly OutsideMount[] = [
  {
    place: "fire",
    pages: [
      // The decision pages wait at the Fire (rooms audit, approved by the lead 1 Dec 2026), beside the review views it
      // took from the Hall (components/admin/fire/place.ts). Those views are not listed again here.
      { path: "/admin/review", label: "Review" },
      { path: "/admin/proposals", label: "Proposed changes" },
      { path: "/governance/work", label: "Approvals", href: "/governance/work", view: "approvals" },
      { path: "/governance/decisions", label: "Decisions", href: "/governance/decisions", module: "governance", view: "decisions" },
      { path: "/review/structure/:batchId", label: "Structure review" },
      { path: "/governance/decisions/:id", label: "A decision", ledger: "I6" },
      { path: "/governance/decisions/changes/:id", label: "A change request", ledger: "I7" },
      // Consent between meetings, a kind of decision drawn by the Decisions page (docs/CIRCLE_CONSENT_DESIGN.md).
      { path: "/governance/consent/:id", label: "A proposal sent for consent" },
    ],
  },
  {
    place: "hall",
    pages: [
      // An org chart draft is drafted in the Hall and decided at the Fire: the draft's own page stays here.
      { path: "/governance/decisions/drafts/:draftId", label: "An org chart draft", ledger: "I8" },
      { path: "/forum", label: "Forum proposals", href: "/forum", module: "forum", door: true, ledger: "I23" },
      // Who holds what lives in the Hall (the lead, 30 Nov 2026: "powers shouldn't be in the Gate!", "Yes in the Hall").
      // An outside page's garden address names its path, never its place, so every link ever shared lands here now.
      { path: "/powers", label: "Powers", href: "/powers" },
      { path: "/map/circles", label: "How the village holds power", href: "/map/circles", door: true, ledger: "I13" },
    ],
  },
  {
    place: "gate",
    pages: [
      { path: "/admin/role-progress", label: "Role progress", href: "/admin/role-progress" },
      { path: "/open-proposals/:id", label: "A proposal" },
      { path: "/open-proposals/:id/references", label: "A proposal's references" },
      { path: "/role-applications/:id", label: "A role proposal" },
      { path: "/roles", label: "Roles and waiting lists", href: "/roles", door: true, ledger: "I9" },
      { path: "/season", label: "Role renewals", href: "/season#plan", door: true, ledger: "I10" },
      { path: "/rites", label: "Door requests", href: "/rites", module: "rites", door: true, ledger: "I24" },
    ],
  },
  {
    place: "store",
    pages: [
      { path: "/governance/treasury", label: "Treasury", href: "/governance/treasury" },
      // An admin route: the size pass's guard holds its chunk back from members only while the router alone imports it,
      // so the garden reaches it by a door until that rule lets an admin-only importer through.
      { path: "/admin/mint", label: "Mint", href: "/admin/mint", door: true },
      { path: "/wallet", label: "Redemptions", href: "/wallet", door: true, ledger: "I16" },
      { path: "/profile", label: "Moon review", href: "/profile", door: true, ledger: "I17" },
      { path: "/funding-rounds", label: "Funding pots", href: "/funding-rounds", module: "funding-rounds", door: true, ledger: "I18" },
    ],
  },
  {
    place: "greenhouse",
    pages: [
      // The shelf is the Module Library in place. This door opens what the library's own page has beside it: the starter sets
      // a founder turns on with one press before launch, "Your plan" for weighing a choice, and the filters.
      { path: "/modules", label: "Starter sets and your plan", href: "/modules", door: true },
      // One module's page, with its steward's settings and dials: reached from the library, not listed twice.
      { path: "/modules/:id", label: "A module", door: true },
      { path: "/network", label: "Network", href: "/network", module: "network", ledger: "I15" },
      { path: "/map", label: "Map editor", href: "/map", module: "map", door: true, ledger: "I11" },
      { path: "/places", label: "Place photos", href: "/places", module: "places", door: true, ledger: "I12" },
      { path: "/season-places/circles", label: "Season places", href: "/season-places/circles", module: "season-places", door: true, ledger: "I14" },
      { path: "/governance/how", label: "Rule changes", href: "/governance/how", door: true, ledger: "I19" },
      { path: "/quests", label: "Quests on the board", href: "/quests", door: true, ledger: "I22" },
      // The land's regeneration ledger, the same module as the Village health tab here (the rooms audit, approved 1 Dec
      // 2026). It was the Spring's, whose health is the systems'; the Spring keeps a breadcrumb.
      { path: "/village-health", label: "Village health", href: "/village-health", door: true, ledger: "I26" },
    ],
  },
  {
    place: "stage",
    pages: [
      // The Stage draws the board as its own view (its builder's place.ts): the address lands there once that view exists.
      { path: "/project-history", label: "Village board", href: "/project-history", brochure: "/project-history", ledger: "I27", view: "board" },
    ],
  },
  {
    place: "library",
    pages: [
      { path: "/governance", label: "Agreements and public lines", href: "/governance", door: true, ledger: "I20" },
      // Documents are the Library's (the rooms audit, approved 1 Dec 2026); the Stage keeps a breadcrumb.
      { path: "/sessions", label: "Meeting templates", href: "/sessions", module: "sessions", door: true, ledger: "I25" },
    ],
  },
  {
    place: "tower",
    pages: [{ path: "/events", label: "Event check-in", href: "/events", module: "events", door: true, ledger: "I21" }],
  },

  {
    // The road to launch's own pages (train 152): the Ceiba IS the road, so they stay themselves and its row lists a door.
    place: "ceiba",
    pages: [
      { path: "/admin/road", label: "The road to launch", href: "/admin/road", door: true },
      { path: "/admin/road/:stone", label: "A stone on the road", door: true },
    ],
  },
];

/** Whether a route path (with `:name` parts) matches an address's path. */
export function pathMatches(pattern: string, path: string): boolean {
  const want = pattern.split("/");
  const got = path.replace(/[?#].*$/, "").replace(/\/+$/, "").split("/");
  if (want.length !== got.length) return false;
  return want.every((part, i) => (part.startsWith(":") ? got[i] !== "" : part === got[i]));
}

/** The place an address opens inside, with its page's row, or null when no outside page answers it. */
export function outsidePageAt(path: string, mounts: readonly OutsideMount[] = GARDEN_OUTSIDE_PAGES): { place: AdminPlace; page: OutsidePage } | null {
  for (const m of mounts) {
    for (const page of m.pages) if (!page.door && pathMatches(page.path, path)) return { place: m.place, page };
  }
  return null;
}

/** The outside pages a place's row lists, in order. */
export function outsideRow(place: AdminPlace, mounts: readonly OutsideMount[] = GARDEN_OUTSIDE_PAGES): OutsidePage[] {
  return mounts.filter((m) => m.place === place).flatMap((m) => m.pages.filter((p) => p.href));
}

/** Every route path the list MOUNTS (doors left out), for the router's test and the garden's mounts. */
export function outsidePaths(mounts: readonly OutsideMount[] = GARDEN_OUTSIDE_PAGES): string[] {
  return mounts.flatMap((m) => m.pages.filter((p) => !p.door).map((p) => p.path));
}
