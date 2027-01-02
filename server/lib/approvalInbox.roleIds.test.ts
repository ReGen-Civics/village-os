/**
 * A setting card that holds role ids reads with the roles' names, whenever it was filed (the lead, 8 Dec 2026: the card
 * read "Set The roles that consent to a member's role proposal to 3830a88e-..."). Read from the stored call, so a card
 * filed before this change reads with names too.
 */
import { describe, expect, it } from "vitest";
import { roleIdsCard, roleIdsOnCards, roleIdsSetting } from "./approvalInbox";
import type { InboxBody } from "../../shared/approvalInbox";

const body = (key: string, before: string, after: string): InboxBody => ({
  words: { what: "as filed", before, after },
  call: { method: "PUT", path: `/api/admin/variables/${encodeURIComponent(key)}`, body: { value: after } },
  revert: { method: "PUT", path: `/api/admin/variables/${encodeURIComponent(key)}`, body: { value: before } },
});
const CHART = new Map([
  ["r-source", "Source Steward"],
  ["r-garden", "Gardener"],
  ["r-liaison", "Local Liaison"],
]);

describe("a role-id setting's card", () => {
  it("names the roles in its title and in Now and If you approve, and lists each id with its name", () => {
    const s = roleIdsSetting(body("org.role_proposal_consent_roles", "", "r-source,r-garden,r-liaison,r-gone"))!;
    expect(s).toBeTruthy();
    const c = roleIdsCard(s, (id) => CHART.get(id));
    expect(c.title).toBe("Set the roles that consent to a member's role proposal to the Source Steward and 3 more");
    expect(c.words.before).toBe("No role named");
    expect(c.words.after).toBe("Source Steward, Gardener, Local Liaison, unknown role");
    expect(c.roles.after.roles.at(-1)).toEqual({ id: "r-gone", name: null });
    expect(c.title).not.toContain("r-source");
  });

  it("reads a single-role setting the same way", () => {
    const s = roleIdsSetting(body("org.partnerships_role", "r-garden", "r-liaison"))!;
    const c = roleIdsCard(s, (id) => CHART.get(id));
    expect(c.title).toBe("Set the role that answers partner proposals to the Local Liaison");
    expect(c.words).toMatchObject({ before: "Gardener", after: "Local Liaison" });
  });

  it("leaves every other card as filed: another setting, a module, or a body with no call", () => {
    expect(roleIdsSetting(body("consent.daily_digest", "false", "true"))).toBeNull();
    expect(roleIdsSetting({ words: { what: "", before: "", after: "" }, call: { method: "PUT", path: "/api/admin/modules/map/lifecycle", body: {} }, revert: null })).toBeNull();
    expect(roleIdsSetting({ words: { what: "", before: "", after: "" }, call: null, revert: null })).toBeNull();
    expect(roleIdsSetting(null)).toBeNull();
  });

  it("gathers every id the cards name, before and after, for one read of the chart", () => {
    const ids = roleIdsOnCards([body("org.role_proposal_advise_roles", "r-garden", "anchor, r-source"), body("consent.daily_digest", "x", "y"), null]);
    expect(ids.sort()).toEqual(["r-garden", "r-source"]);
  });
});
