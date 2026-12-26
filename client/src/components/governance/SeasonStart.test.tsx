// @vitest-environment jsdom
/**
 * THE DAY A PROPOSAL MADE FOR A SEASON BEGINS, above the walk "Carry on" opens. The walk's First day field says an empty
 * one starts "as soon as you join", while the server starts a season still to come on its own first day.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => ({ calendar: null as unknown }));
vi.mock("@/lib/gameApi", () => ({ useSeason: () => read.calendar }));

import SeasonStart from "./SeasonStart";

const SEASONS = [
  { id: "s1", name: "Season of Roots", startsOn: "2028-02-07", endsOn: "2028-05-07" },
  { id: "s2", name: "Season of Fruit", startsOn: "2028-05-08", endsOn: "2028-08-06" },
  { id: "s3", name: "Season of Rest", startsOn: "2028-08-07", endsOn: "" },
];
const said = (today: string, seasonId?: string, picked?: string, settings?: object) => {
  read.calendar = { today, seasons: SEASONS };
  const { container } = render(<SeasonStart seasonId={seasonId} picked={picked} settings={settings} />);
  const text = container.textContent;
  cleanup();
  return text;
};
afterEach(cleanup);

describe("when a proposal made for a season begins", () => {
  it("names the season's first day while it is still to come, though the field was left empty", () => {
    expect(said("2028-04-20", "s2")).toBe("Your new terms start on 8 May 2028, or the day they are accepted if that is later.");
  });

  it("from that day on, says the day the terms are accepted", () => {
    expect(said("2028-05-08", "s2")).toBe("Your new terms start the day they are accepted.");
    expect(said("2028-05-10", "s2")).toBe("Your new terms start the day they are accepted.");
  });

  it("follows a later first day the member picked", () => {
    expect(said("2028-05-10", "s2", "2028-06-01")).toBe("Your new terms start on 1 June 2028, or the day they are accepted if that is later.");
  });

  it("says that a season has no end day yet, which the walk is refused for at its end, unless the terms name their own", () => {
    const yet = "This season has no end day yet. Write your proposal now, and send it once the village sets one, or once your terms name their own.";
    expect(said("2028-08-10", "s3")).toBe(`Your new terms start the day they are accepted.${yet}`);
    expect(said("2028-08-10", "s3", "", { v: 1, term: { endsOn: null } })).toContain(yet);
    expect(said("2028-08-10", "s3", "", { v: 1, term: { endsOn: "2028-10-01" } })).not.toContain(yet);
    expect(said("2028-08-10", "s3", "", { v: 1, term: { lengthMoons: 3 } })).not.toContain(yet);
  });

  it("says nothing for a proposal that names no season, or while the seasons cannot be read", () => {
    expect(said("2028-04-20")).toBe("");
    read.calendar = null;
    expect(render(<SeasonStart seasonId="s2" picked="" />).container.textContent).toBe("");
  });
});
