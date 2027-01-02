/**
 * R32: the platform's acknowledgement keeps both halves of Rye's ruling, the mission and its shared success, and the
 * line it draws: no investment, no passive return. Lane MEMBER translates these words by their exact English, so a
 * change here is a change there too (client/src/components/crowdpool/words.ts).
 */
import { describe, expect, it } from "vitest";
import { PLATFORM_ACKNOWLEDGEMENT } from "./crowdpoolRoutes";

describe("PLATFORM_ACKNOWLEDGEMENT (R32)", () => {
  it("says the person joins the mission and shares in its success, and is no investment with a passive return", () => {
    for (const line of ["part of the mission of making it succeed", "share in the benefits of its success", "every co-founder gives some of their own time through a role", "It is no investment", "no passive return"]) {
      expect(PLATFORM_ACKNOWLEDGEMENT, line).toContain(line);
    }
  });
});
