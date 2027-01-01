/**
 * THE OLD DOORS: where each address of the old launch page and the old setup
 * game lands on the road.
 *
 * With the village's dial on (`platform.admin_garden`), `/journey-to-launch`
 * and `/setup-game` send their people to the road. Nothing is deleted: the two
 * pages are still in the build, a village with the dial off sees them exactly
 * as before, and `?old=1` on either address keeps a person on the old page
 * with the dial on, which is the way back while both exist.
 *
 * Every view the old pages had lands on the stone that now holds it:
 *
 *   /journey-to-launch                    the road
 *   /journey-to-launch?view=launch        the road
 *   /journey-to-launch?view=economics     Set the money, which holds the economics
 *   /journey-to-launch?view=canvas        Agree how you decide and part, which
 *                                         holds the canvas. A block's own anchor
 *                                         (`#canvas-block-<id>`) is kept.
 *   /setup-game                           the road, or by the view this person
 *                                         last had open there:
 *       journey                           the road
 *       spring                            Connect, which holds the Spring plot
 *       notes                             the road as one list of every item
 *
 * A notice about a key waiting for a second signature links to `/setup-game`.
 * The waiting keys are drawn on the road itself and on Connect, so that link
 * still lands on its control whichever view was remembered.
 *
 * PURE, and held by shared/roadDoors.test.ts, which walks every one.
 */
import { ROAD_PATH, roadStonePath, type RoadStoneId } from "./roadStones";

export const OLD_LAUNCH_PATH = "/journey-to-launch";
export const OLD_SETUP_PATH = "/setup-game";

/** Add this to an old address to stay on the old page with the dial on. */
export const OLD_PAGE_FLAG = "old";

/** The old launch page's views, and the stone each one's content sits on. Null is the road itself. */
export const OLD_LAUNCH_VIEWS: Readonly<Record<string, RoadStoneId | null>> = {
  launch: null,
  economics: "money",
  canvas: "agreements",
};

/** The old setup game's views (kept on the device, never in the address), and where each lands. */
export const OLD_SETUP_VIEWS: Readonly<Record<string, string>> = {
  journey: ROAD_PATH,
  spring: roadStonePath("connect"),
  notes: `${ROAD_PATH}?view=list`,
};

/** The road as one list of every item, which is what the setup game's field notes were. */
export const ROAD_LIST_VIEW = "list";

/** The practice rehearsal's own page, linked from the Rehearse stone while the rehearsal runs from a terminal. */
export const REHEARSAL_DOC_URL = "https://github.com/ReGen-Civics/village-os/blob/main/docs/REHEARSAL.md"; // brand-ok: the upstream platform repository's own address, never a village's brand

export interface OldAddress {
  pathname: string;
  /** With or without its leading "?". */
  search?: string;
  /** With or without its leading "#". */
  hash?: string;
  /** The setup game's remembered view, where the caller has read it. */
  setupView?: string | null;
}

/**
 * Where an old address lands on the road, or null when it is not an old door
 * or the person asked to stay (`?old=1`).
 */
export function roadDoorFor(at: OldAddress): string | null {
  const query = new URLSearchParams((at.search ?? "").replace(/^\?/, ""));
  if (query.get(OLD_PAGE_FLAG) === "1") return null;
  const path = at.pathname.replace(/\/+$/, "") || "/";

  if (path === OLD_LAUNCH_PATH) {
    const view = query.get("view") ?? "launch";
    const stone = OLD_LAUNCH_VIEWS[view] ?? null;
    if (stone === null) return ROAD_PATH;
    const hash = (at.hash ?? "").replace(/^#/, "");
    // Only the canvas has anchors of its own. Any other fragment belonged to the old page's layout.
    return `${roadStonePath(stone)}${stone === "agreements" && hash.startsWith("canvas-block-") ? `#${hash}` : ""}`;
  }

  if (path === OLD_SETUP_PATH) return OLD_SETUP_VIEWS[String(at.setupView ?? "journey")] ?? ROAD_PATH;

  return null;
}

/**
 * A link written for the old pages (a launch row's `fixAt`, say), as the
 * address to follow from the road. An address that is not an old door comes
 * back unchanged.
 */
export function roadHref(href: string): string {
  if (!href.startsWith(OLD_LAUNCH_PATH) && !href.startsWith(OLD_SETUP_PATH)) return href;
  const [beforeHash, hash = ""] = href.split("#");
  const [pathname, search = ""] = beforeHash.split("?");
  return roadDoorFor({ pathname, search, hash }) ?? href;
}

/** The old address with the flag that keeps a person on it. */
export function oldPageHref(path: typeof OLD_LAUNCH_PATH | typeof OLD_SETUP_PATH): string {
  return `${path}?${OLD_PAGE_FLAG}=1`;
}
