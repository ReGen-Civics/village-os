import { describe, expect, it } from "vitest";
import { adminSearchHref, dialGardenHref, rankAdminSearch } from "@shared/adminSearch";
import { viewAddress } from "../gardenMount/placeKit";
import { placeEntries, type PlaceFind } from "./placeIndex";

const gate: PlaceFind = { key: "gate", name: "The Gate", platformName: "The Gate", holds: "People", door: "/admin?place=gate&view=coming-in", views: [{ key: "coming-in", label: "Coming in", href: "/admin?place=gate&view=coming-in" }] };

describe("the places search can find", () => {
  it("a dial's garden address is the address Admin reads for the Greenhouse's Dials", () => {
    expect(dialGardenHref("comms.retention_months")).toBe(viewAddress("greenhouse", "dials", { variable: "comms.retention_months" }));
  });

  it("one entry for the place and one per page, each landing on its own address", () => {
    const entries = placeEntries([gate]);
    expect(entries.map((e) => [e.id, adminSearchHref(e)])).toEqual([
      ["place.gate", "/admin?place=gate&view=coming-in"],
      ["place.gate.coming-in", "/admin?place=gate&view=coming-in"],
    ]);
  });

  it("a person's own name for a place is the title, and the platform's name still finds it", () => {
    const entries = placeEntries([{ ...gate, name: "The Front Door" }]);
    expect(rankAdminSearch("The Gate", entries)[0].id).toBe("place.gate");
    expect(rankAdminSearch("front door", entries)[0].id).toBe("place.gate");
  });
});
