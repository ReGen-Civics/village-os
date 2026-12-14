/**
 * THE FACTUAL NOTE USES THE VILLAGE'S OWN KEY ONLY (the lead, 14 Dec 2026, Technical Operations' note 106): whatever
 * the assistant's key order found, a platform key or a member's key is never borrowed for applicants' words.
 */
import { describe, expect, it } from "vitest";
import { villageOnlyKey } from "./applicantNote";

describe("villageOnlyKey", () => {
  it("takes the village's own key", () => {
    expect(villageOnlyKey({ key: "sk-village-test", source: "village" })).toBe("sk-village-test");
  });
  it("never the platform's key, never a member's, and nothing when none was found", () => {
    expect(villageOnlyKey({ key: "sk-platform-test", source: "platform" })).toBeNull();
    expect(villageOnlyKey({ key: "sk-member-test", source: "member" })).toBeNull();
    expect(villageOnlyKey({ key: "   ", source: "village" })).toBeNull();
    expect(villageOnlyKey(null)).toBeNull();
  });
});
