/**
 * THE LAUNCH JOURNEY'S SHARED PIECES RIDE ONE FILE (road to launch, 29 Nov 2026).
 *
 * The old launch page and the setup game (member pages) and the road's stones (admin) all draw the same five pieces:
 * the canvas, the test run, the hand-over, the launch guide and the keys that wait. While only the member pages drew
 * them, each sat inside its page's own chunk. Once the road lazily imports them too, rollup gives each one a file of
 * its own, and the total is charged in 4 KB blocks per file, so five small files cost the members' side 16 KB more
 * for the same bytes. vite.config.ts sends the five to one named chunk, "launch-pieces", which costs the blocks of
 * its bytes once. No page's first view loads it: every importer reaches it through `lazy()`.
 *
 * Read by vite.config.ts (`baseChunkOf`) and by ./launchPieces.test.ts.
 */
export const LAUNCH_PIECES_CHUNK = "launch-pieces";

/** The five, by path under client/src/components. A module they alone import rides with them. */
export const LAUNCH_PIECE_FILES = [
  "canvas/CanvasView.tsx",
  "journey/TestRun.tsx",
  "journey/LaunchGuide.tsx",
  "governance/HandOverPowers.tsx",
  "setupGame/WaitingKeys.tsx",
] as const;

/**
 * The old launch page rides with them (measured 29 Nov 2026). It draws four of the five, so it always loaded the
 * group, and on its own it split into a page group's share plus that leftover baseline file. With it in the group
 * the baseline panel, imported only by the page and CanvasView, rides inside too.
 */
export const LAUNCH_PIECE_PAGE = "pages/JourneyToLaunch.tsx";

/** Whether a module id is one of the five, or the old launch page that draws them. */
export function isLaunchPiece(id: string): boolean {
  const file = id.split("?")[0].replace(/\\/g, "/");
  return file.endsWith(`/client/src/${LAUNCH_PIECE_PAGE}`) || LAUNCH_PIECE_FILES.some((f) => file.endsWith(`/client/src/components/${f}`));
}
