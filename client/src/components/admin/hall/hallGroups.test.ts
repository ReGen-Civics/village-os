import { describe, expect, it } from "vitest";
import { INBOX_SOURCES } from "@shared/reviewInboxSources";
import { lightsOf } from "@/components/admin/gardenMount/needs";
import { hallGroupOf } from "./hallGroups";

describe("the Hall's groups", () => {
  it("puts every kind in exactly one group, and agrees with the plaque", () => {
    for (const s of INBOX_SOURCES) {
      const g = hallGroupOf(s);
      if (g === "decide" || g === "needs" || g === "asked") expect(lightsOf("hall"), s).toContain(s);
      if (g === "elsewhere") expect(lightsOf("hall"), s).not.toContain(s);
    }
  });

  it("keeps applications apart, and sends other places' kinds elsewhere", () => {
    expect(hallGroupOf("application")).toBe("applications");
    expect(hallGroupOf("open")).toBe("applications");
    expect(hallGroupOf("form")).toBe("decide");
    expect(hallGroupOf("connector")).toBe("decide");
    expect(hallGroupOf("vote")).toBe("asked");
    expect(hallGroupOf("exit")).toBe("elsewhere");
  });
});
