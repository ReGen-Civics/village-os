/**
 * THE STAGE'S OWN WORDS, each in both forms (design STAGE.md, 2.15 and 2.18; lanes VOICE.md).
 *
 * Warm and plain is the default; brief and quiet is the person's own toggle (the garden's speaking dial). Each pair
 * sits side by side so a reader sees what the toggle changes. A hook, never a table of `msg` descriptors: the English
 * precompile skips a module that does not import the lingui runtime (the frame lane's trap of 27 Nov 2026).
 */
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { useGuideSpeaking } from "@/components/admin/garden/speaking";

export function useStageWords() {
  const { t } = useLingui();
  const { quiet } = useGuideSpeaking();
  const say = (full: string, brief: string) => (quiet ? brief : full);

  return {
    quiet,
    face: {
      eyebrow: t({ message: "How we appear", context: "stage, the view's eyebrow" }),
      heading: say(t({ message: "How the village appears", context: "stage, how we appear, heading" }), t({ message: "How we appear", context: "stage, how we appear, heading, brief" })),
      numbers: t({ message: "What we show in numbers", context: "stage, the milestones visitors read" }),
      progressLine: say(
        t({ message: "What has been built and what is still ahead. Visitors read it on your home page while your story pages show.", context: "stage, build progress lede" }),
        t({ message: "On your home page.", context: "stage, build progress lede, brief" }),
      ),
      openProgress: t({ message: "Open Build progress", context: "stage, the door to the milestones room" }),
    },
    board: {
      eyebrow: t({ message: "The team's working page", context: "stage, the board's eyebrow" }),
      name: t({ message: "The Village board", context: "stage, the board's name" }),
      intro: t({ message: "Intro line", context: "stage, the plan's intro line while it is edited" }),
      count: (c: number, total: number, d: number) =>
        say(
          t({ message: `${c} of ${total} items confirmed. ${d} more delivered and waiting on a confirmation.`, context: "stage, the board's count in place of its meter" }),
          t({ message: `${c} of ${total} confirmed. ${d} waiting.`, context: "stage, the board's count, brief" }),
        ),
      road: t({ message: "What is left before launch: Journey to Launch", context: "stage, the board's door to the road" }),
      tilesLabel: t({ message: "Parts of the board", context: "stage, the board's tiles" }),
      tiles: {
        timeline: t({ message: "The plan", context: "stage, board tile" }),
        kanban: t({ message: "Kanban", context: "stage, board tile" }),
        decisions: t({ message: "Decisions", context: "stage, board tile" }),
        discussion: t({ message: "Discussion", context: "stage, board tile" }),
        documents: t({ message: "Working documents", context: "stage, board tile" }),
        economics: t({ message: "Village economics", context: "stage, board tile" }),
        links: t({ message: "Quick links", context: "stage, board tile" }),
        progress: t({ message: "Build progress", context: "stage, board tile" }),
      },
      sources: {
        plan: say(t({ message: "From the plan the team keeps here. Saved for every admin.", context: "stage, board tile source" }), t({ message: "The plan. Every admin.", context: "stage, board tile source, brief" })),
        kanban: say(t({ message: "Cards the team has picked up. Saved for every admin.", context: "stage, board tile source" }), t({ message: "Cards. Every admin.", context: "stage, board tile source, brief" })),
        decisions: say(t({ message: "Decisions the team records here. The village's own votes are on the Decisions page.", context: "stage, board tile source" }), t({ message: "The team's decisions.", context: "stage, board tile source, brief" })),
        discussion: say(t({ message: "Kept in this browser only. Nobody else on the team sees these.", context: "stage, board tile source" }), t({ message: "This browser only.", context: "stage, board tile source, brief" })),
        documents: say(t({ message: "Links the team works from, shown only to admins.", context: "stage, board tile source" }), t({ message: "Admins only.", context: "stage, board tile source, brief" })),
        economics: say(t({ message: "What comes in, goes out and is held. Kept here until the Store holds it.", context: "stage, board tile source" }), t({ message: "Money in and out.", context: "stage, board tile source, brief" })),
        links: say(t({ message: "Doors to the public pages, each in a new tab.", context: "stage, board tile source" }), t({ message: "Public pages.", context: "stage, board tile source, brief" })),
        progress: say(t({ message: "What visitors read on your home page while the story pages show.", context: "stage, board tile source" }), t({ message: "On your home page.", context: "stage, board tile source, brief" })),
      },
      open: (n: number) => t({ message: plural(n, { one: "# open", other: "# open" }), context: "stage, a tile's open count" }),
      links: (n: number) => t({ message: plural(n, { one: "# link", other: "# links" }), context: "stage, the documents tile's count" }),
      villageDecisions: t({ message: "The village's decisions", context: "stage, door to the village's own votes" }),
      documents: {
        note: (name: string) => t({ message: `Sheets, docs and boards this team works from. They are stored with the rest of the board and shown only to whoever is signed in as ${name}.`, context: "stage, working documents note" }),
        none: t({ message: "No documents yet. Add the first one.", context: "stage, working documents empty" }),
        edit: t({ message: "Edit links", context: "stage, working documents" }),
        add: t({ message: "Add the documents this team works from", context: "stage, working documents" }),
        what: t({ message: "What it is", context: "stage, working documents, a link's name" }),
        addressHint: t({ message: "https://", context: "stage, working documents, a link's address" }),
        nameFor: (i: number) => t({ message: `Name for link ${i}`, context: "stage, working documents" }),
        addressFor: (i: number) => t({ message: `Web address for link ${i}`, context: "stage, working documents" }),
        remove: t({ message: "Remove", context: "stage, working documents" }),
        addRow: t({ message: "Add a link", context: "stage, working documents" }),
        save: t({ message: "Save links", context: "stage, working documents" }),
        cancel: t({ message: "Cancel", context: "stage, working documents" }),
      },
    },
    story: {
      reading: say(t({ message: "Reading how the village appears.", context: "stage, loading" }), t({ message: "Reading.", context: "stage, loading, brief" })),
      failed: say(
        t({ message: "Where your story pages stand didn't load. Reload to try again.", context: "stage, the switches did not load" }),
        t({ message: "Story switches didn't load. Retry.", context: "stage, the switches did not load, brief" }),
      ),
      off: say(
        t({ message: "Your story pages are off. Visitors see the welcome page at your front door, and no story page answers.", context: "stage, the story line while the story pages are off" }),
        t({ message: "Story pages off.", context: "stage, the story line, brief" }),
      ),
      on: (n: number) =>
        say(
          t({ message: `Your story pages are showing. Visitors see your home page and the ${n} pages listed here.`, context: "stage, the story line while the story pages show" }),
          t({ message: `Story pages showing: ${n}.`, context: "stage, the story line, brief" }),
        ),
      library: t({ message: "Change it in the Library", context: "stage, the door to the Pages tab" }),
    },
  };
}

export type StageWords = ReturnType<typeof useStageWords>;
