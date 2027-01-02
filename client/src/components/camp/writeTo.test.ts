import { describe, expect, it } from "vitest";
import { letterTo } from "./writeTo";

describe("writing to the camp's hosts by email (the lead, 31 Dec 2026)", () => {
  it("opens one letter to all of them, and nothing the hosts typed adds to it", () => {
    expect(letterTo(["camp@village.example", "hosts@village.example"], "Fire & song?")).toBe("mailto:camp@village.example,hosts@village.example?subject=Fire%20%26%20song%3F");
    expect(letterTo(["a?bcc=x&y@village.example"], "Camp")).toBe("mailto:a%3Fbcc%3Dx%26y@village.example?subject=Camp");
  });
});
