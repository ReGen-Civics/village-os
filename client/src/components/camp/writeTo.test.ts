import { describe, expect, it } from "vitest";
import { emailsIn, letterTo } from "./writeTo";

describe("writing to the camp's hosts by email (the lead, 31 Dec 2026)", () => {
  it("finds every address in the hosts' own words, once, however they stand", () => {
    expect(emailsIn("Nia on WhatsApp: +000 0000 0000. Or email camp@village.example and Hosts@village.example.")).toEqual(["camp@village.example", "hosts@village.example"]);
    expect(emailsIn("(camp@village.example), <camp@village.example>; “hosts@village.example”!")).toEqual(["camp@village.example", "hosts@village.example"]);
    for (const none of ["", "Ask for Nia at the gate", "@nia on Telegram", "nia@village", "a@b@c.example", "Find us: https://maps.example/place/Camp/@9.1234,-83.5678,15z", "https://video.example/@camp.example", "www.maps.example/@9.1,2", "maps.example/@camp.example"]) expect(emailsIn(none), none).toEqual([]);
  });

  it("opens one letter to all of them, and nothing the hosts typed adds to it", () => {
    expect(letterTo(["camp@village.example", "hosts@village.example"], "Fire & song?")).toBe("mailto:camp@village.example,hosts@village.example?subject=Fire%20%26%20song%3F");
    expect(letterTo(emailsIn("a?bcc=x&y@village.example"), "Camp")).toBe("mailto:a%3Fbcc%3Dx%26y@village.example?subject=Camp");
  });
});
