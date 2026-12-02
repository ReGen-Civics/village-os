import { describe, expect, it } from "vitest";
import { orgRoleForSera } from "./seraRoleLink";

const page = "1a2b3c4d-0000-4000-8000-00000000abcd";

describe("which of our roles a Sera role id means", () => {
  it("follows the link a person made, whatever the page id's dashes or case", () => {
    const links = { "1a2b3c4d00004000800000000000abcd": "role-ai-workforce" };
    expect(orgRoleForSera(page, links, new Set(["role-ai-workforce"]))).toBe("role-ai-workforce");
    expect(orgRoleForSera(page.toUpperCase().replace(/-/g, ""), links, new Set(["role-ai-workforce"]))).toBe("role-ai-workforce");
  });

  it("finds a role made from a Sera proposal by the id the proposal gave it", () => {
    expect(orgRoleForSera(page, {}, new Set([page]))).toBe(page);
  });

  it("keeps an id that is already one of ours", () => {
    expect(orgRoleForSera("water-steward", {}, new Set(["water-steward"]))).toBe("water-steward");
  });

  it("answers null for a role it cannot place, never a guess", () => {
    expect(orgRoleForSera(page, {}, new Set(["something-else"]))).toBeNull();
    expect(orgRoleForSera(null, {}, new Set(["x"]))).toBeNull();
    expect(orgRoleForSera("  ", {}, new Set(["x"]))).toBeNull();
  });

  it("ignores a link to a role that is gone", () => {
    expect(orgRoleForSera(page, { "1a2b3c4d00004000800000000000abcd": "deleted-role" }, new Set(["other"]))).toBeNull();
  });
});
