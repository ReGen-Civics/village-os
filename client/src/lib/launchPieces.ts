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
 * THE TRADE, measured 29 Nov 2026 (the frame lane's yes): the members' side is 12 KB smaller, and the setup game now
 * fetches about 25 KB more real bytes when it opens (the whole group, where it used to carry WaitingKeys, about 3 KB,
 * in its own file). That holds because the setup game is a founder's page opened a few times. If a busy member page
 * ever comes to draw only one of the five, measure the trade again before keeping the group.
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
 * Measured and left out (29 Nov 2026): the canvas's baseline panel, which the old launch page also imports, splits
 * into a 12 KB file of its own beside the group. Sent into the group it saves those 12 KB and the companion module it
 * was carrying splits out instead (4 KB, and the companion may never join a group: SMALL_GROUP_NEVER in
 * vite.config.ts), with the group 8 KB larger: no saving. So the rule is the five.
 */

/**
 * AND THE LIST THE LAUNCH VOTE CARRIES, what people gave before the Game began (24 Dec 2026): the list on the vote's own
 * page, its words, the way it is asked for, and the first row of a line. A founder's vote page, the old launch page and
 * the road's stone share them, all through a lazy import. Left alone, whatever two of them import would join "smallui",
 * and so sit on the first view of most member pages (1.7 KB of real bytes, measured), for people who never see the list.
 */
export const LAUNCH_LIST_FILES = ["road/LaunchListOnVote.tsx", "road/launchListWords.ts", "road/contributionCalls.tsx", "road/WhoAndAmount.tsx"] as const;

/** Whether a module id is one of the five, or of the launch vote's list. */
export function isLaunchPiece(id: string): boolean {
  const file = id.split("?")[0].replace(/\\/g, "/");
  return [...LAUNCH_PIECE_FILES, ...LAUNCH_LIST_FILES].some((f) => file.endsWith(`/client/src/components/${f}`));
}
