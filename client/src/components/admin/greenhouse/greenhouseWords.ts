/**
 * THE GREENHOUSE'S OWN WORDS, each in both forms (design GREENHOUSE.md, 2.15 and 2.17; lanes VOICE.md).
 *
 * Warm and plain is the default; brief and quiet is the person's own toggle (the garden's speaking dial, read through
 * `useGuideSpeaking`). Each pair is written side by side so a reader sees what the toggle changes, and each form is its
 * own message with its own translation. A line names a thing by what it is, never by the screen element that shows it.
 *
 * A hook, never a table of `msg` descriptors: the English precompile skips a module that does not import the lingui
 * runtime, and the build then stops (the frame lane's trap of 27 Nov 2026).
 */
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { useGuideSpeaking } from "@/components/admin/garden";

export function useGreenhouseWords() {
  const { t } = useLingui();
  const { quiet } = useGuideSpeaking();
  const say = (full: string, brief: string) => (quiet ? brief : full);
  /** An empty value or default, said as a word, never as nothing (the lead, 8 Dec 2026). */
  const blank = t({ message: "blank", context: "greenhouse dial card, an empty value" });

  return {
    quiet,
    row: {
      label: t({ message: "Pages in the Greenhouse", context: "greenhouse, the row of views and rooms" }),
      shelf: t({ message: "Shelf", context: "greenhouse, the view of every module" }),
      dials: t({ message: "Dials", context: "greenhouse, the view of every dial" }),
      season: t({ message: "Season", context: "greenhouse, the view of the season" }),
      more: t({ message: "More rooms", context: "greenhouse, the row's other pages" }),
      rooms: {
        "quests-admin": t({ message: "Quests", context: "greenhouse room" }),
        "seasons-patterns": t({ message: "Season shapes", context: "greenhouse room" }),
        "needs-admin": t({ message: "What this village is for", context: "greenhouse room" }),
        "circles-map": t({ message: "Circles and map", context: "greenhouse room" }),
        land: t({ message: "Where the land is", context: "greenhouse room" }),
        housing: t({ message: "Housing", context: "greenhouse room" }),
      } as Record<string, string>,
    },
    say,
    shelf: {
      heading: say(t({ message: "What the village runs", context: "greenhouse shelf heading" }), t({ message: "What runs", context: "greenhouse shelf heading, brief" })),
      lede: say(
        t({ message: "Every part of the Game this village can run, and every dial that tunes it. Turn on the ones your village wants, and set how they play.", context: "greenhouse shelf lede" }),
        t({ message: "Turn parts on. Set the dials.", context: "greenhouse shelf lede, brief" }),
      ),
      count: (n: { running: number; preview: number; needs: number; resting: number }) => {
        const full = [
          t({ message: `${n.running} running.`, context: "greenhouse count line, modules running" }),
          t({ message: `${n.preview} in preview.`, context: "greenhouse count line, modules in preview" }),
          n.needs > 0 ? t({ message: plural(n.needs, { one: "# needs answers first.", other: "# need answers first." }), context: "greenhouse count line, modules waiting on answers" }) : "",
          t({ message: `${n.resting} resting.`, context: "greenhouse count line, modules off" }),
        ];
        const brief = [
          t({ message: `${n.running} on.`, context: "greenhouse count line, brief" }),
          t({ message: `${n.preview} preview.`, context: "greenhouse count line, brief" }),
          n.needs > 0 ? t({ message: `${n.needs} need answers.`, context: "greenhouse count line, brief" }) : "",
          t({ message: `${n.resting} off.`, context: "greenhouse count line, brief" }),
        ];
        return (quiet ? brief : full).filter(Boolean).join(" ");
      },
      rows: {
        running: { name: t({ message: "Running", context: "greenhouse shelf row" }), line: say(t({ message: "On for members only, or for visitors and members.", context: "greenhouse shelf row line" }), t({ message: "On.", context: "greenhouse shelf row line, brief" })) },
        preview: { name: t({ message: "In preview", context: "greenhouse shelf row" }), line: say(t({ message: "On for the people who run the village. Nobody else sees it yet.", context: "greenhouse shelf row line" }), t({ message: "Preview. Only you see it.", context: "greenhouse shelf row line, brief" })) },
        needs: { name: t({ message: "Needs answers first", context: "greenhouse shelf row" }), line: say(t({ message: "Chosen, and waiting on a few answers before it can run.", context: "greenhouse shelf row line" }), t({ message: "Needs answers.", context: "greenhouse shelf row line, brief" })) },
        resting: { name: t({ message: "Resting", context: "greenhouse shelf row" }), line: say(t({ message: "Built and ready. Off until the village wants it.", context: "greenhouse shelf row line" }), t({ message: "Off.", context: "greenhouse shelf row line, brief" })) },
      },
      state: {
        core: t({ message: "Always on", context: "greenhouse tile state" }),
        members: t({ message: "On for members only", context: "greenhouse tile state" }),
        public: t({ message: "On for visitors and members", context: "greenhouse tile state" }),
        preview: t({ message: "Preview", context: "greenhouse tile state" }),
        needs: t({ message: "Needs answers first", context: "greenhouse tile state" }),
        off: t({ message: "Off", context: "greenhouse tile state" }),
      },
      nextGoLive: (name: string) => say(t({ message: `Next · ${name} is ready for members.`, context: "greenhouse next card, go live" }), t({ message: `Next · ${name} ready.`, context: "greenhouse next card, go live, brief" })),
      nextAnswer: (name: string, need: string) =>
        say(t({ message: `Next · ${name} needs one answer. ${need}.`, context: "greenhouse next card, a missing answer" }), t({ message: `Next · ${name}: 1 answer.`, context: "greenhouse next card, a missing answer, brief" })),
      open: (name: string) => t({ message: `Open ${name}`, context: "greenhouse, the door to one module" }),
      loading: say(t({ message: "Reading what the village runs.", context: "greenhouse loading" }), t({ message: "Reading.", context: "greenhouse loading, brief" })),
      failed: say(t({ message: "The modules didn't load. Reload to try again.", context: "greenhouse shelf failed" }), t({ message: "Modules didn't load. Retry.", context: "greenhouse shelf failed, brief" })),
      retry: t({ message: "Try again", context: "greenhouse, retry a read" }),
      shelfList: t({ message: "Every module", context: "greenhouse leaf, the shelf as a list of names" }),
      nothingOn: say(t({ message: "Nothing is turned on yet. Turn on the first one.", context: "greenhouse shelf, nothing running" }), t({ message: "Nothing on yet.", context: "greenhouse shelf, nothing running, brief" })),
    },
    leaf: {
      back: t({ message: "Back to the shelf", context: "greenhouse leaf, back to every module" }),
      whatItDoes: t({ message: "What it does", context: "greenhouse leaf heading" }),
      switchHeading: say(t({ message: "Who can see it", context: "greenhouse leaf, the switch" }), t({ message: "Who sees it", context: "greenhouse leaf, the switch, brief" })),
      rung: {
        off: t({ message: "Off", context: "greenhouse leaf rung" }),
        preview: t({ message: "Preview", context: "greenhouse leaf rung" }),
        members: t({ message: "Members only", context: "greenhouse leaf rung" }),
        public: t({ message: "Visitors and members", context: "greenhouse leaf rung" }),
      },
      changesHeading: t({ message: "What changes if you press", context: "greenhouse leaf, each rung's consequence" }),
      rungLine: {
        off: say(t({ message: "Off: its pages and its menu entry close to members. Nothing anyone made is deleted.", context: "greenhouse leaf rung line" }), t({ message: "Off: closed to members. Nothing deleted.", context: "greenhouse leaf rung line, brief" })),
        preview: say(t({ message: "Preview: only the people who run the village see it, to look before anyone else does.", context: "greenhouse leaf rung line" }), t({ message: "Preview: only you.", context: "greenhouse leaf rung line, brief" })),
        members: say(t({ message: "Members only: every signed in member sees it in the menu and can use it. Visitors do not.", context: "greenhouse leaf rung line" }), t({ message: "Members only: no visitors.", context: "greenhouse leaf rung line, brief" })),
        public: say(t({ message: "Visitors and members: visitors see it too, as well as every signed in member.", context: "greenhouse leaf rung line" }), t({ message: "Visitors and members: visitors too.", context: "greenhouse leaf rung line, brief" })),
      },
      now: t({ message: "Now", context: "greenhouse leaf, marks the rung it is on" }),
      core: say(t({ message: "Always on. The Game needs it.", context: "greenhouse leaf, a core module" }), t({ message: "Always on.", context: "greenhouse leaf, a core module, brief" })),
      youMay: t({ message: "You may switch it.", context: "greenhouse leaf, who may switch it" }),
      beforeLaunch: say(
        t({ message: "After the launch, turning a module on is the village's call. Before then, it is yours.", context: "greenhouse leaf, what flips at launch" }),
        t({ message: "Yours until launch. Then the village's call.", context: "greenhouse leaf, what flips at launch, brief" }),
      ),
      afterLaunch: t({ message: "Since the launch, widening it is the village's call. You can still pause it or turn it off, and the village is told.", context: "greenhouse leaf, after launch without the power" }),
      told: say(t({ message: "Since the launch, the village is told when it changes.", context: "greenhouse leaf, after launch" }), t({ message: "The village is told.", context: "greenhouse leaf, after launch, brief" })),
      turnOn: t({ message: "Turn on", context: "greenhouse leaf, confirm turning on with its menu name and place" }),
      notNow: t({ message: "Not now", context: "greenhouse leaf" }),
      needsHeading: t({ message: "Needs answers first", context: "greenhouse leaf heading" }),
      historyHeading: t({ message: "Its history here", context: "greenhouse leaf heading" }),
      everyChange: t({ message: "Every change to it", context: "greenhouse leaf, the full record of its switch" }),
      noHistory: say(t({ message: "Nothing has changed here yet.", context: "greenhouse leaf, no history" }), t({ message: "No changes yet.", context: "greenhouse leaf, no history, brief" })),
      settingsChanged: (by: string | null) =>
        by ? t({ message: `Its settings changed, by ${by}`, context: "greenhouse leaf history, a config change" }) : t({ message: "Its settings changed", context: "greenhouse leaf history, a config change" }),
      doorsHeading: t({ message: "Its work elsewhere", context: "greenhouse leaf heading, doors to other places" }),
      openTab: (name: string) => t({ message: `Open ${name}`, context: "greenhouse leaf, a door to a room" }),
      openIn: (place: string) => t({ message: `Open in ${place}`, context: "greenhouse leaf, a door to another place" }),
      /**
       * The places a module's work belongs to, by their platform names (garden/places.ts). Read here, never through the
       * garden's placeNames: that import split the garden's own file into a new admin chunk (a 4 KB block, 28 Nov).
       */
      placeName: {
        tower: t({ message: "The Tower", context: "garden place" }),
        store: t({ message: "The Store", context: "garden place" }),
        gate: t({ message: "The Gate", context: "garden place" }),
        hall: t({ message: "The Hall", context: "garden place" }),
      } as Partial<Record<string, string>>,
      stewardTools: t({ message: "Its settings, examples, card image and listing, on its own page", context: "greenhouse leaf, the door to the steward panel's tools" }),
      asMembers: t({ message: "See its page as members do", context: "greenhouse leaf, the public page" }),
      mapEditor: t({ message: "Open the map editor", context: "greenhouse leaf door" }),
      seasonPlaces: t({ message: "Open the season's places", context: "greenhouse leaf door" }),
      hiddenMap: t({ message: "Open the hidden map", context: "greenhouse leaf door" }),
      camp: t({ message: "Open the camp desk", context: "greenhouse leaf door" }),
      network: t({ message: "Open the village network", context: "greenhouse leaf door" }),
      photos: t({ message: "Open the photo reports", context: "greenhouse leaf door" }),
      storeLine: {
        library: t({ message: "Library credits and the library sweep move value, so they are set in the Store.", context: "greenhouse leaf, value tools live in the Store" }),
        stays: t({ message: "Corrections to stays and their credits move value, so they are set in the Store.", context: "greenhouse leaf, value tools live in the Store" }),
      } as Record<string, string>,
      unknown: t({ message: "This module is not on the shelf.", context: "greenhouse leaf, an address naming no module" }),
      dialsHeading: t({ message: "Its dials", context: "greenhouse leaf heading" }),
      noDials: (name: string) => say(t({ message: `${name} has no settings of its own.`, context: "greenhouse leaf, a module with no dials" }), t({ message: "No settings.", context: "greenhouse leaf, a module with no dials, brief" })),
    },
    dials: {
      heading: t({ message: "Every dial", context: "greenhouse dials heading" }),
      lede: say(
        t({ message: "Every dial that tunes how the village plays, whichever module owns it. Find one by a word or a plain question, change it, and save.", context: "greenhouse dials lede" }),
        t({ message: "Find a dial. Change it. Save.", context: "greenhouse dials lede, brief" }),
      ),
      find: t({ message: "Find a dial", context: "greenhouse, the dial finder's label" }),
      placeholder: say(t({ message: "A word, a key, or a question like: how many vouches admit a member?", context: "greenhouse, the dial finder's hint" }), t({ message: "Word or question", context: "greenhouse, the dial finder's hint, brief" })),
      // The same short words for a narrow screen (the long hint is cut at 390), whichever way the person speaks.
      placeholderNarrow: t({ message: "Word or question", context: "greenhouse, the dial finder's hint, brief" }),
      matches: (n: number, total: number) =>
        say(t({ message: `${plural(n, { one: "# dial answers that", other: "# dials answer that" })}, of ${total}.`, context: "greenhouse, the dial finder's match line" }), t({ message: `${n} of ${total}.`, context: "greenhouse, the dial finder's match line, brief" })),
      none: (q: string) => say(t({ message: `No dial answers "${q}". Try one word from what it changes.`, context: "greenhouse, nothing found" }), t({ message: "No dial answers that.", context: "greenhouse, nothing found, brief" })),
      total: (n: number) => t({ message: plural(n, { one: "# dial in all.", other: "# dials in all." }), context: "greenhouse dials, how many there are" }),
      byKind: say(t({ message: "By kind", context: "greenhouse dials, the kind chips" }), t({ message: "Kind", context: "greenhouse dials, the kind chips, brief" })),
      byModule: say(t({ message: "By module", context: "greenhouse dials, the module chips" }), t({ message: "Module", context: "greenhouse dials, the module chips, brief" })),
      every: t({ message: "Every kind", context: "greenhouse dials, clear the kind" }),
      // An empty value or default is said as "blank", never as nothing (the lead, 8 Dec 2026: "The platform starts at .").
      nowDefault: (raw: string, dflt: string) => {
        const value = raw.trim() === "" ? blank : raw;
        return dflt.trim() === ""
          ? say(t({ message: `Now ${value}. The platform starts with this blank.`, context: "greenhouse dial card, now and an empty default" }), t({ message: `Now ${value}. Default blank.`, context: "greenhouse dial card, now and an empty default, brief" }))
          : say(t({ message: `Now ${value}. The platform starts at ${dflt}.`, context: "greenhouse dial card, now and default" }), t({ message: `Now ${value}. Default ${dflt}.`, context: "greenhouse dial card, now and default, brief" }));
      },
      atDefault: (dflt: string) =>
        dflt.trim() === ""
          ? say(t({ message: "Now blank, the platform default.", context: "greenhouse dial card, at an empty default" }), t({ message: "Now blank. Default.", context: "greenhouse dial card, at an empty default, brief" }))
          : say(t({ message: `Now the platform default, ${dflt}.`, context: "greenhouse dial card, at the default" }), t({ message: `Now ${dflt}. Default.`, context: "greenhouse dial card, at the default, brief" })),
      rolesNamed: say(t({ message: "The roles this names, from the org chart:", context: "greenhouse dial card, a setting that holds role ids" }), t({ message: "Roles named:", context: "greenhouse dial card, a setting that holds role ids, brief" })),
      atOnce: say(t({ message: "Takes effect at once.", context: "greenhouse dial card, when it lands" }), t({ message: "Now.", context: "greenhouse dial card, when it lands, brief" })),
      atClose: say(t({ message: "Takes effect at the next cycle close.", context: "greenhouse dial card, when it lands" }), t({ message: "Next cycle close.", context: "greenhouse dial card, when it lands, brief" })),
      path: {
        host: say(t({ message: "This is set where the village is hosted. A village vote cannot set it.", context: "greenhouse dial card, who may change it" }), t({ message: "Set by the host.", context: "greenhouse dial card, who may change it, brief" })),
        founders: say(
          t({ message: "The founders set this until the Game starts. After that it changes only by the village's highest vote.", context: "greenhouse dial card, who may change it" }),
          t({ message: "Founders' until launch. Then the highest vote.", context: "greenhouse dial card, who may change it, brief" }),
        ),
        binds: say(
          t({ message: "Tonight this is yours to set. Once the Game starts it belongs to the village, and only a village vote can change it.", context: "greenhouse dial card, a dial that binds the village at launch" }),
          t({ message: "Yours to set now. Vote only after launch.", context: "greenhouse dial card, a dial that binds the village at launch, brief" }),
        ),
        village: say(
          t({ message: "This belongs to the village now. Only a village vote can change it. Propose the change, and the village decides.", context: "greenhouse dial card, who may change it" }),
          t({ message: "Village vote only.", context: "greenhouse dial card, who may change it, brief" }),
        ),
        held: say(
          t({ message: "Someone else holds the power to turn the village's dials. Ask them, or propose the change to the village.", context: "greenhouse dial card, who may change it" }),
          t({ message: "Held by someone else. Ask or propose.", context: "greenhouse dial card, who may change it, brief" }),
        ),
        "said-on-save": say(t({ message: "Who may change it is said when you save.", context: "greenhouse dial card, who may change it" }), t({ message: "Who may change it: said on save.", context: "greenhouse dial card, who may change it, brief" })),
      },
      /** P1, with the vote that can change it later, from the dial's criticality (routine when absent). */
      yours: (criticality?: string) =>
        say(
          criticality === "constitutional"
            ? t({ message: "Yours to set. The village can change it later by the highest vote.", context: "greenhouse dial card, who may change it" })
            : criticality === "structural"
              ? t({ message: "Yours to set. The village can change it later by a structural vote.", context: "greenhouse dial card, who may change it" })
              : t({ message: "Yours to set. The village can change it later by a routine vote.", context: "greenhouse dial card, who may change it" }),
          t({ message: "Yours to set.", context: "greenhouse dial card, who may change it, brief" }),
        ),
      proposeDoor: say(t({ message: "Propose a change to the village", context: "greenhouse dial card, the way forward" }), t({ message: "Propose", context: "greenhouse dial card, the way forward, brief" })),
      backToDefault: (raw: string) => {
        const dflt = raw.trim() === "" ? blank : raw;
        return say(t({ message: `Back to the platform default (${dflt})`, context: "greenhouse dial card" }), t({ message: "Default", context: "greenhouse dial card, brief" }));
      },
      on: t({ message: "On", context: "greenhouse dial card, a switch" }),
      off: t({ message: "Off", context: "greenhouse dial card, a switch" }),
      range: (min: number, max: number, unit: string) => `${t({ message: `From ${min} to ${max}`, context: "greenhouse dial card, the lowest and the highest number it takes" })}${unit ? ` ${unit}` : ""}.`,
      ownedBy: (names: string) => t({ message: `On the ${names} leaf too.`, context: "greenhouse dial card, the modules that own it" }),
      loading: say(t({ message: "Reading the dials.", context: "greenhouse dials loading" }), t({ message: "Reading.", context: "greenhouse dials loading, brief" })),
      failed: say(t({ message: "The dials didn't load. Reload to try again.", context: "greenhouse dials failed" }), t({ message: "Dials didn't load. Retry.", context: "greenhouse dials failed, brief" })),
      what: t({ message: "the dials", context: "greenhouse, the save bar's words for what it saves" }),
    },
  };
}

export type GreenhouseWords = ReturnType<typeof useGreenhouseWords>;
