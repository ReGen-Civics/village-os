/**
 * WHERE A FEEDBACK NOTICE TAKES ITS READER (server/lib/fixDeskLink.ts; docs/FIX_DESK_SPEC.md section 2.3): the page
 * the report came from, on this village only, with `#report-<id>`, and /profile#report-<id> for anything else.
 */
import { describe, expect, it } from "vitest";
import { reportLink, villageOrigin } from "./fixDeskLink";

const OWN = "https://village.example";

describe("the link a feedback notice carries", () => {
  it("goes back to the reported page on this village, with the report's anchor", () => {
    expect(reportLink("fb-1", "https://village.example/quests/q-12", OWN)).toBe("/quests/q-12#report-fb-1");
    expect(reportLink("fb-1", "https://village.example/", OWN)).toBe("/#report-fb-1");
  });

  it("drops whatever query or fragment the stored address kept", () => {
    expect(reportLink("fb-1", "https://village.example/claim?token=abc#x", OWN)).toBe("/claim#report-fb-1");
  });

  it("is a same-origin check, never a startsWith on the raw string", () => {
    // Each of these STARTS WITH the village's origin as text, and none is the village.
    expect(reportLink("fb-1", "https://village.example.evil.test/x", OWN)).toBe("/profile#report-fb-1");
    expect(reportLink("fb-1", "https://village.example@evil.test/x", OWN)).toBe("/profile#report-fb-1");
    expect(reportLink("fb-1", "https://village.example:8443/x", OWN)).toBe("/profile#report-fb-1");
    expect(reportLink("fb-1", "http://village.example/x", OWN)).toBe("/profile#report-fb-1");
  });

  it("falls back to the person's own reports for anything it cannot trust", () => {
    for (const raw of [null, undefined, "", "not a url", "/quests", "javascript:alert(1)", "https://other.example/x", 42]) {
      expect(reportLink("fb-9", raw, OWN), String(raw)).toBe("/profile#report-fb-9");
    }
    // A village that never said where it lives cannot check an origin, so it never guesses one.
    expect(reportLink("fb-9", "https://village.example/quests", null)).toBe("/profile#report-fb-9");
  });

  it("never hands back a path a browser reads as another host", () => {
    const link = reportLink("fb-1", "https://village.example//evil.test/x", OWN);
    expect(link.startsWith("//")).toBe(false);
  });

  it("rebuilds Admin's place and view from the captured context, known keys only", () => {
    expect(reportLink("fb-1", "https://village.example/admin", OWN, { place: "fire", view: "fixes" })).toBe("/admin?place=fire&view=fixes#report-fb-1");
    expect(reportLink("fb-1", "https://village.example/admin", OWN, { place: "nowhere", view: "fixes" })).toBe("/admin#report-fb-1");
    expect(reportLink("fb-1", "https://village.example/admin", OWN, { place: "fire", view: "Bad View" })).toBe("/admin?place=fire#report-fb-1");
    expect(reportLink("fb-1", "https://village.example/admin", OWN, { tab: "feedback" })).toBe("/admin?tab=feedback#report-fb-1");
    expect(reportLink("fb-1", "https://village.example/admin", OWN, { tab: "made-up" })).toBe("/admin#report-fb-1");
    // Off Admin the view is never added, whatever the context says.
    expect(reportLink("fb-1", "https://village.example/quests", OWN, { place: "fire", view: "fixes" })).toBe("/quests#report-fb-1");
  });
});

describe("the village's own origin", () => {
  it("is FRONTEND_URL's origin, or nothing", () => {
    expect(villageOrigin({ FRONTEND_URL: "https://village.example/" })).toBe("https://village.example");
    expect(villageOrigin({ FRONTEND_URL: "https://village.example/app/path" })).toBe("https://village.example");
    expect(villageOrigin({})).toBeNull();
    expect(villageOrigin({ FRONTEND_URL: "nonsense" })).toBeNull();
    expect(villageOrigin({ FRONTEND_URL: "ftp://village.example" })).toBeNull();
  });
});
