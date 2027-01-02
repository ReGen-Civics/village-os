/**
 * SMALL FILES THAT ALWAYS LOAD TOGETHER ARE ONE FILE (25 Dec 2026).
 *
 * BUILD-TIME ONLY: vite.config.ts reads this (namedChunkOf) and nothing in the app does, so it never ships.
 *
 * WHY. Every built file is charged whole 4 KB steps of the size budget and costs the page that needs it one request. The group
 * rules in vite.config.ts read import lists, and leave a module out when it imports something they left out: shared/lunar.ts
 * reads a table only it imports, so it had a file of its own, and so did every small module after it. On f592d586, 35 files
 * were under 1.6 KB, and most pages asked for nine of them, one request each.
 *
 * THE TABLE BELOW is asked only for what the group rules leave, and says what the import lists cannot, because they also name
 * what a page never uses. WHO LOADS A FILE was read off the finished build (dist/chunk-graph.json) for every page. A line
 * belongs here when whoever loads one of its files already loads the others, or gains well under 1 KB gzipped.
 *
 * SINCE VITE 8 the build finds most of these by itself (sharedChunks.ts puts a small file in one that is always loaded with
 * it), so the table is short. Two things it held came out, measured on the merge of 26 Dec 2026: the application's words as
 * one file put 12 KB gzipped on /roles and /propose-a-role, and one file for what every front door reaches put 7 KB on "/".
 *
 * WHAT NOT TO ADD: a module that imports something a page keeps in its own big file. The bundler takes a named chunk for one
 * that may load alone, so it splits what the chunk imports out of the big file: gardenMount/needs.ts named here split eighteen
 * files off the Admin page's own. Build, and compare the number of files.
 *
 * A stale line breaks no page. It only says which file to ride in, and the build still refuses a front door that carries
 * another page's code, admin code on a member's file, and garden code before the garden is drawn.
 */
export const RIDES_TOGETHER: Readonly<Record<string, readonly string[]>> = {
  // The import lists put this on two front doors, and neither uses it: it is loaded by the pages that load "smalls", and by no other.
  // The second is 469 bytes, for the voice notes.
  smalls: ["shared/beyondTheRole.ts", "client/src/components/voice/learnLength.ts"],
  // A picture with its frame, and what a season's plan is called: all but two of the files that load one load the other.
  image: ["client/src/components/Image.tsx", "shared/seasonPlans.ts"],
  // The names of the menu's places, and a small drawing: the same files load both.
  "menu-places": [
    "client/src/config/navPlaces.ts",
    "client/src/components/natural/celebrationPlan.ts",
    "client/src/components/natural/Celebration.tsx",
  ],
  // The kinds of notice, their words and the notices' words: Admin, two of its panels and the review page load all three, and nothing else loads any.
  "notice-kinds": ["shared/notificationKinds.ts", "shared/notificationKindWords.ts", "shared/noticeWords.ts"],
  // The import lists put this on two front doors, and only /propose-a-role uses it. It is the limits and words of a voice note; the recorder itself stays out of every group.
  "keyset-ProposeARole": ["shared/voiceNotes.ts"],
  // The import lists put this on every front door, and only /roles and /steward use it. It is 18 KB, and whoever loads it also loads
  // the signs of a role, the working days they count, and the role card's shared words, so the four are one file (31 Dec 2026).
  "keyset-Roles-StewardJourney": ["shared/seatSettings.ts", "shared/roleSigns.ts", "shared/businessDays.ts"],
  // Small drawings of the land. The files of the vesica and the fern already load the one of the fireflies; a page with fireflies alone gains about 1 KB gzipped.
  "land-drawings": ["client/src/components/journey/nature/Fireflies.tsx", "client/src/components/journey/nature/Vesica.tsx", "client/src/components/journey/nature/FernUnfurl.tsx"],
  // The village's drawings and what a room draws beside a name: the same pages load both, every time (31 Dec 2026).
  "room-marks": [
    "shared/natureArtFiles.ts",
    "shared/natureArt.ts",
    "shared/playerCardEdit.ts",
    "client/src/components/sessions/roomWords.ts",
    "client/src/lib/natureArt.ts",
    "client/src/components/roleProposal/roleWords.ts",
    "client/src/components/roleProposal/parts.tsx",
    "shared/alignments.ts",
    "shared/portraitFrame.ts",
    "client/src/components/FramelessImg.tsx",
    "client/src/components/alignment/AlignmentMarks.tsx",
    "client/src/components/roots/rootGlyph.ts",
    "client/src/components/roots/RootTags.tsx",
    "client/src/components/sessions/roomUi.ts",
    "client/src/components/sessions/GrowingText.tsx",
  ],
  // The crowdpool's pieces are drawn only by pages that already ride here.
  smallpages: ["client/src/components/crowdpool/PoolPieces.tsx", "client/src/components/crowdpool/NotMineDoor.tsx"],
  // What a proposal's versions and notes draw, with the rules of a decision (1 KB): every page that decides shows them.
  "proposal-versions": [
    "client/src/components/openProposal/ConversationNotes.tsx",
    "client/src/components/openProposal/ProposalVersions.tsx",
    "client/src/components/openProposal/ProposalEdits.tsx",
    "client/src/components/openProposal/OfferTrail.tsx",
    "shared/openProposalDecide.ts",
  ],
  // THE GARDEN, AND THE GUIDE'S DOCK. The dock also opens outside the garden, on the road to launch, so only what it draws with rides here.
  "garden-scope": [
    "client/src/components/admin/garden/Garden.tsx",
    "client/src/components/admin/garden/gardenMemory.ts",
    "client/src/components/admin/garden/speaking.tsx",
    "client/src/components/admin/garden/gardenScope.css",
    "client/src/components/admin/dock/dock.css",
    "shared/gardenArt.ts",
  ],
  // What the garden's rooms share. A room only opens inside the garden, which has loaded these by then.
  "garden-shared": [
    "client/src/components/admin/garden/places.ts",
    "client/src/components/admin/garden/placeNames.tsx",
    "client/src/components/admin/garden/oldAdmin.tsx",
    "client/src/components/admin/gardenMount/gardenRead.tsx",
    "client/src/components/admin/gardenMount/useLanterns.ts",
    "client/src/components/admin/stage/useInvestorGate.ts",
  ],
  // The garden's small stylesheets, 6 KB together. A chunk of nothing but styles, so they still load after garden.css, as each did alone.
  "garden-rooms": [
    "client/src/components/admin/gardenMount/gardenMount.css",
    "client/src/components/admin/gardenOutside/gardenOutside.css",
    "client/src/components/admin/hall/hall.css",
    "client/src/components/admin/spring/spring.css",
    "client/src/components/admin/tower/tower.css",
    "client/src/components/admin/watchtower/watchtower.css",
  ],
};

/** A small stylesheet of the garden that keeps a file of its own, and why. */
export const KEEPS_ITS_OWN_SHEET: Readonly<Record<string, string>> = {
  "client/src/components/admin/greenhouse/greenhouse.css": "two of its rules name the column beside any room's work, so loaded with the garden they would fold it in other rooms",
};

const chunkOfFile = new Map(Object.entries(RIDES_TOGETHER).flatMap(([chunk, files]) => files.map((f) => [f, chunk] as const)));

/** The chunk the table names for a module id, on either slash, or undefined. */
export function ridesWith(id: string): string | undefined {
  const file = id.split("?")[0].replace(/\\/g, "/");
  if (file.includes("/node_modules/")) return undefined;
  const at = file.includes("/client/src/") ? file.lastIndexOf("/client/src/") : file.lastIndexOf("/shared/");
  return at < 0 ? undefined : chunkOfFile.get(file.slice(at + 1));
}

/**
 * THE NAME OF A FILE THE FRONT DOORS SHARE. A built file's name is written into every file that loads it, and one of these was
 * named for all its pages in full: 60 letters, 151 times over. So the built name says each page by the shortest start no other
 * of them shares: "keyset-HPRolSV" for "keyset-Home-ProposeARole-Roles-StewardJourney-VillageWelcome". Measured on f592d586:
 * 36 KB fewer bytes, and no page loads anything else. No start begins another, so two sets never get one name.
 */
export function builtName(chunk: string | undefined, pages: readonly string[]): string | undefined {
  if (!chunk?.startsWith("keyset-")) return chunk;
  const short = (page: string): string => {
    let n = 1;
    while (n < page.length && pages.some((other) => other !== page && other.startsWith(page.slice(0, n)))) n += 1;
    return page.slice(0, n);
  };
  return `keyset-${chunk.slice("keyset-".length).split("-").map(short).join("")}`;
}
