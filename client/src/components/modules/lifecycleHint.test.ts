import { describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { LIFECYCLE_HINT, LIFECYCLE_LABEL, LIFECYCLE_NOW, lifecycleHint } from "./useModuleSwitch";

describe("the switch says the lead's rule (7 Dec 2026)", () => {
  it("names public as visitors and members, and members as members only", () => {
    expect(i18n._(LIFECYCLE_LABEL.public)).toBe("Visitors and members");
    expect(i18n._(LIFECYCLE_LABEL.members)).toBe("Members only");
    expect(i18n._(LIFECYCLE_HINT.members)).toBe("Signed-in members see it. Visitors do not.");
    expect(i18n._(LIFECYCLE_NOW.public)).toBe("open to visitors and members");
  });

  it("says nobody passes without the entrance only while the village keeps one", () => {
    expect(lifecycleHint("public", true)).toBe("Verified visitors and signed-in members see it. Nobody reaches it without passing the entrance.");
    expect(lifecycleHint("public", false)).toBe("Verified visitors and signed-in members see it.");
    expect(lifecycleHint("members", true)).toBe("Signed-in members see it. Visitors do not.");
  });
});
