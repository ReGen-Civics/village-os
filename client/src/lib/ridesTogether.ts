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
 * TWO RULES, both only for what the group rules leave:
 *   1. What every front door loads is one file, and what the strip under the header adds is another, both found from the
 *      import graph (everyViewChunk). A new module joins by itself. They are two because a visitor at "/" is shown no strip
 *      (NextStepTrail.tsx, VISITOR_QUIET): in one file that visitor would have fetched 10 KB gzipped more, and the build's own
 *      count, which puts the strip on every route, would not have said so.
 *   2. The table below, for what the import lists cannot say, because they also name what a page never uses. WHO LOADS A FILE
 *      was read off the finished build (dist/chunk-graph.json) for every page. A line belongs here when whoever loads one of
 *      its files already loads the others, or gains well under 1 KB gzipped.
 *
 * WHAT NOT TO ADD: a module that imports something a page keeps in its own big file. The bundler takes a named chunk for one
 * that may load alone, so it splits what the chunk imports out of the big file: gardenMount/needs.ts named here split eighteen
 * files off the Admin page's own. Build, and compare the number of files.
 *
 * A stale line breaks no page. It only says which file to ride in, and the build still refuses a front door that carries
 * another page's code, admin code on a member's file, and garden code before the garden is drawn.
 */
export const RIDES_TOGETHER: Readonly<Record<string, readonly string[]>> = {
  // An application's words (37 KB), and the small modules that import them or are only loaded with one that does.
  applying: [
    "shared/applicantWords.ts",
    "shared/applicationReview.ts",
    "shared/counterOffer.ts",
    "shared/seatApplications.ts",
    "shared/openProposals.ts",
    "shared/applicantText.ts",
    "shared/openProposalTerm.ts",
  ],
  // The import lists put this on two front doors, and neither uses it: it is loaded by the pages that load "smalls", and by no other.
  smalls: ["shared/beyondTheRole.ts"],
  // The import lists put this on two front doors, and only /propose-a-role uses it. It is the limits and words of a voice note; the recorder itself stays out of every group.
  "keyset-ProposeARole": ["shared/voiceNotes.ts"],
  // The import lists put this on every front door, and only /roles and /steward use it. It is 18 KB, so it stays by itself.
  "seat-settings": ["shared/seatSettings.ts"],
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

/** What the first rule reads of a module: who imports it, and its code after its transforms. */
export interface Rider {
  importers: readonly string[];
  code?: string | null;
}

/** An index that only passes names on: nothing is left of it without its `export ... from` lines. (A stylesheet has no code at all, and is none.) */
const onlyPassesOn = (code: string): boolean =>
  code.trim() !== "" && code.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "").replace(/\bexport\s*(?:\*[^"'{}]*|\{[^{}]*\}\s*)from\s*["'][^"']+["'];?/g, "").trim() === "";

/**
 * The file a module the group rules left out rides in because every view of its kind loads it. `setOf` is the import graph's
 * answer: the label of the front doors when all of them reach it, of the strip when the strip does, and nothing for any other
 * module. A module only one other imports goes where that one goes, so the strip's own parts stay in the strip's file. An
 * index stays out: it ships nothing, and in a named chunk it would pull in every neighbour it names.
 */
export function everyViewChunk(id: string, setOf: (id: string) => string | undefined, module: (id: string) => Rider | null, chunkOf: (id: string) => string | undefined): string | undefined {
  const set = setOf(id);
  const m = set ? module(id) : null;
  if (!m || onlyPassesOn(m.code ?? "")) return undefined;
  const chunk = `keyset-${set}`;
  return m.importers.length > 1 || (m.importers.length === 1 && chunkOf(m.importers[0]) === chunk) ? chunk : undefined;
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
