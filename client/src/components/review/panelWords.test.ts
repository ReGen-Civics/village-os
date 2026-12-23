import { describe, it } from "vitest";
import { GUT_WORDS, LEVEL_WORDS, PANEL_WORDS } from "@shared/applicationReview";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { PANEL_MIRROR, type PanelTable } from "./panelWords";

describe("the scorecard's words in the reader's language (23 Dec 2026)", () => {
  it("draws exactly the shared English, and every entry goes through the catalog", () => {
    // The lines the panel draws: the rest of the shared table is the applicant's status page and the server's.
    const panel = Object.fromEntries(Object.keys(PANEL_MIRROR.panel).map((k) => [k, PANEL_WORDS[k as keyof typeof PANEL_WORDS]]));
    const shared = { panel, level: LEVEL_WORDS, gut: GUT_WORDS } as unknown as PanelTable;
    expectMirrorMatches(shared, PANEL_MIRROR, { "panel.yourTurn": [[30], [60]], "panel.minutes": [[30]] });
  });
});
