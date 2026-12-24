import { describe, expect, it } from "vitest";
import { setupI18n } from "@lingui/core";
import { LUNAR_CLOCK } from "@shared/cycleClock";
import { planTargetAt, planWindowPayload } from "@shared/seasonPlans";
import { planningLine } from "./planningLine";

const WINDOW = { opensOn: "2026-12-05", closesOn: "2027-02-06" };
const en = setupI18n({ locale: "en", messages: { en: {} } });

describe("the planning line", () => {
  it("says one thing about today, whichever side of the window it is", () => {
    expect(planningLine({ ...WINDOW, state: "before" }, en)).toBe("Planning opens on 5 December 2026.");
    expect(planningLine({ ...WINDOW, state: "open" }, en)).toBe("Planning is open until 6 February 2027.");
    expect(planningLine({ ...WINDOW, state: "closed" }, en)).toBe("Planning closed on 6 February 2027. You can still file.");
  });

  it("writes the day the reader's way", () => {
    const es = setupI18n({ locale: "es-CR", messages: { "es-CR": {} } });
    expect(planningLine({ ...WINDOW, state: "open" }, es)).toContain("6 de febrero de 2027");
    expect(planningLine({ ...WINDOW, state: "open" }, en)).not.toContain("febrero");
  });

  /*
   * A village whose next season carries no window of its own, on the days its teams plan it: one season closes as
   * 3 January begins, the next starts on 4 January. Planning has been open for the next one since 5 December.
   */
  it("is true for a village whose next season has no window set by hand", () => {
    const seasons = [
      { id: "s-one", name: "Season One", startsOn: "2026-09-21", endsOn: "2027-01-03" },
      { id: "s-two", name: "Season Two", startsOn: "2027-01-04", endsOn: "2027-04-04" },
    ];
    const on = (day: string) => {
      const now = new Date(`${day}T18:00:00Z`);
      const w = planWindowPayload(planTargetAt(seasons, LUNAR_CLOCK, "America/Costa_Rica", now), now)!;
      return `${w.seasonName}: ${planningLine(w, en)}`;
    };
    expect(on("2026-12-04")).toBe("Season One: Planning closed on 9 November 2026. You can still file.");
    expect(on("2026-12-23")).toBe("Season Two: Planning is open until 6 February 2027.");
    expect(on("2027-01-03")).toBe("Season Two: Planning is open until 6 February 2027.");
    expect(on("2027-02-07")).toBe("Season Two: Planning closed on 6 February 2027. You can still file.");
  });
});
