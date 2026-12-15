// The build compiles the English of a file that imports `@lingui/core` as a value and fails on a file that only uses
// `msg` ("English message(s) reached the bundle uncompiled"). The garden's own places.ts says the same line.
export { i18n as gatePlaceRuntime } from "@lingui/core";
/**
 * THE GATE'S DECLARATION (Release 2, 28 Nov 2026): read at once by the shell, so no React and no data here.
 *
 * The Gate is the road from a person proposing to that person seated: everyone proposing to join or work with the
 * village. Who holds what is the Hall's (the lead, 30 Nov 2026: "powers shouldn't be in the Gate!"). Its own pages are views, never
 * rows of the old rail and never keys in shared/adminTabs.ts. ONE BOARD (the lead, 30 Nov 2026: "The board" and "Coming
 * in" become one place, with the same tools on every card): the board is the Gate's one page, and the old Coming in
 * address lands on it through shared/gardenHomes.ts. A reader the board's desk refuses sees Coming in's page there. "One
 * application" is the path a person walks one application along (step 2); it is HIDDEN: it has no button in the row and
 * is never the door, and is opened by its address, `/admin?place=gate&view=application&id=op-<id>`.
 *
 * The lantern: every kind the platform's table puts at the Gate (shared/gardenLanternOf.ts), read from that table so the
 * two cannot drift; quest ideas sent as a form (`form:quest-proposal`), which the table cannot name; and every outside
 * form the board's inbound tabs hold (shared/gateInbound.ts: questions, joining and investors), read from those tabs so
 * the lantern and the board cannot drift (the lead's rooms audit, 1 Dec 2026: a new investor is the Gate's; once let in,
 * the Store's). Each such form is counted here and nowhere else (gardenMount/needs.ts `claimedFormTypes`).
 */
import { msg } from "@lingui/core/macro";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";
import { INBOUND_TABS, INBOUND_TYPES } from "@shared/gateInbound";
import type { InboxSource } from "@shared/reviewInboxSources";
import { LANTERN_OF } from "@shared/gardenLanternOf";

/**
 * The form type a quest idea is sent under (shared/questIdeas.ts QUEST_IDEA_FORM, held equal by gate/gateLights.test.ts;
 * written out so this small file does not carry that one's code). A quest idea sent as a form is a proposal too, and
 * lights the Gate (the lead, 30 Nov 2026: every proposal waits at the Gate, a member's as much as anyone's).
 */
export const QUEST_IDEA_FORM_LIGHT = "form:quest-proposal" as const;

/** Every outside form type the board's inbound tabs hold, as a light (`form:<type>`). */
export const INBOUND_FORM_LIGHTS: readonly `form:${string}`[] = INBOUND_TABS.flatMap((t) => INBOUND_TYPES[t]).map((t) => `form:${t}` as const);

/** What lights the Gate: every kind the platform's table puts here, quest ideas sent as a form, and every inbound form. */
const GATE_LIGHTS: readonly (InboxSource | `form:${string}`)[] = [
  ...(Object.keys(LANTERN_OF) as InboxSource[]).filter((s) => LANTERN_OF[s] === "gate"),
  QUEST_IDEA_FORM_LIGHT,
  ...INBOUND_FORM_LIGHTS,
];

export const PLACE: PlaceMeta = {
  views: [
    // The board (Rye, 29 Nov 2026: "a kanban board for all the applicants"): every applicant in the column of their
    // step, with the total and each column's number. The one view that may count applicants (gate/boardModel.ts).
    { key: "board", label: msg({ message: "The board", context: "admin gate, the board of everyone applying" }) },
    // MY NEXT STEPS (14 Dec 2026): every act waiting on the reader across open applications (gate/MyNextSteps.tsx). HIDDEN,
    // so the board stays the Gate's one page (the lead, 30 Nov 2026): opened from the board's count line, and by its address.
    { key: "next-steps", label: msg({ message: "My next steps", context: "admin gate, the screen of every act waiting on you across open applications" }), hidden: true },
    { key: "application", label: msg({ message: "One proposal", context: "admin gate, one application's path" }), hidden: true },
  ],
  first: "board",
  lights: GATE_LIGHTS,
  // The Hall's "All forms" (the old tab `submissions`) stays the full list; a link to it for a kind the board holds
  // (`?tab=submissions&type=contact`) opens the board on that kind's tab (the coordinator, 30 Nov 2026, ruling 4 (b)).
  serves: { submissions: { view: "board", types: INBOUND_TABS.flatMap((t) => INBOUND_TYPES[t]) } },
  subtitle: msg({ message: "Everyone proposing to join or work with the village", context: "admin gate, the plaque's line" }),
};
