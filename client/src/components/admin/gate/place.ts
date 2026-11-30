// The build compiles the English of a file that imports `@lingui/core` as a value and fails on a file that only uses
// `msg` ("English message(s) reached the bundle uncompiled"). The garden's own places.ts says the same line.
export { i18n as gatePlaceRuntime } from "@lingui/core";
/**
 * THE GATE'S DECLARATION (Release 2, 28 Nov 2026): read at once by the shell, so no React and no data here.
 *
 * The Gate is the road from a person proposing to that person seated: everyone proposing to join or work with the
 * village. Who holds what is the Hall's (the lead, 30 Nov 2026: "powers shouldn't be in the Gate!"). Its own pages are views, never
 * rows of the old rail and never keys in shared/adminTabs.ts. "Coming in" is its first page (design/GATE.md 5.3, step 1):
 * every application by role and by stage, in the order they arrived, with no count of applicants anywhere. "One
 * application" is the path a person walks one application along (step 2); it is HIDDEN: it has no button in the row and
 * is never the door, and is opened by its address, `/admin?place=gate&view=application&id=op-<id>`.
 *
 * The lantern: every kind the platform's table puts at the Gate (shared/gardenLanternOf.ts), read from that table so the
 * two cannot drift, and quest ideas sent as a form (`form:quest-proposal`), which the table cannot name.
 */
import { msg } from "@lingui/core/macro";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";
import type { InboxSource } from "@shared/reviewInboxSources";
import { LANTERN_OF } from "@shared/gardenLanternOf";

/**
 * The form type a quest idea is sent under (shared/questIdeas.ts QUEST_IDEA_FORM, held equal by gate/gateLights.test.ts;
 * written out so this small file does not carry that one's code). A quest idea sent as a form is a proposal too, and
 * lights the Gate (the lead, 30 Nov 2026: every proposal waits at the Gate, a member's as much as anyone's).
 */
export const QUEST_IDEA_FORM_LIGHT = "form:quest-proposal" as const;

/** What lights the Gate: every kind the platform's table puts here, and quest ideas sent as a form. */
const GATE_LIGHTS: readonly (InboxSource | `form:${string}`)[] = [
  ...(Object.keys(LANTERN_OF) as InboxSource[]).filter((s) => LANTERN_OF[s] === "gate"),
  QUEST_IDEA_FORM_LIGHT,
];

export const PLACE: PlaceMeta = {
  views: [
    // The board (Rye, 29 Nov 2026: "a kanban board for all the applicants"): every applicant in the column of their
    // step, with the total and each column's number. The one view that may count applicants (gate/boardModel.ts).
    { key: "board", label: msg({ message: "The board", context: "admin gate, the board of everyone applying" }) },
    { key: "coming-in", label: msg({ message: "Coming in", context: "admin gate, the first page" }) },
    { key: "application", label: msg({ message: "One application", context: "admin gate, one application's path" }), hidden: true },
  ],
  first: "board",
  lights: GATE_LIGHTS,
  subtitle: msg({ message: "Everyone proposing to join or work with the village", context: "admin gate, the plaque's line" }),
};
