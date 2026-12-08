import { describe, expect, it } from "vitest";
import { LIFECYCLE_HINT, LIFECYCLE_LABEL, lifecycleHint } from "./useModuleSwitch";

describe("the switch says the lead's rule (7 Dec 2026)", () => {
  it("names public as visitors and members, and members as members only", () => {
    expect(LIFECYCLE_LABEL.public).toBe("Visitors and members");
    expect(LIFECYCLE_LABEL.members).toBe("Members only");
    expect(LIFECYCLE_HINT.members).toBe("Signed-in members see it. Visitors do not.");
  });

  it("says nobody passes without the entrance only while the village keeps one", () => {
    expect(lifecycleHint("public", true)).toBe("Verified visitors and signed-in members see it. Nobody reaches it without passing the entrance.");
    expect(lifecycleHint("public", false)).toBe("Verified visitors and signed-in members see it.");
    expect(lifecycleHint("members", true)).toBe(LIFECYCLE_HINT.members);
  });
});
