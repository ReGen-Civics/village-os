// @vitest-environment jsdom
/**
 * THE PAGE'S STATE AT THE PRESS (spec 4.2): pathname only, Admin's three keys and nothing else from the query, every
 * string scrubbed, five slots per ring, `failed` empty, and the error ring fed by crashReport's own path.
 */
import { afterEach, describe, expect, it } from "vitest";
import { buildReportContext } from "./fixDeskContext";
import { captureNow, holdCapture, notePage, resetTrailForTests, takeCapture, type CaptureEnv } from "./fixDeskCapture";

import { sanitizeReportContext } from "@shared/fixDeskContext";

const captureReportContext = () => buildReportContext(captureNow());
/** A believable error time: 4 Dec 2026. */
const T0 = Date.parse("2026-12-04T09:00:00Z");
import { recentErrors, reportCrash, resetCrashReportsForTests } from "@/lib/crashReport";
import { openGuideFeedback } from "@/lib/guideFeedback";

const env = (over: Partial<CaptureEnv> = {}): CaptureEnv => ({
  pathname: "/quests",
  search: "",
  w: 390.4,
  h: 844,
  dpr: 3,
  touch: true,
  theme: "dark",
  locale: "es-CR",
  ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  bundle: "index-B6yHa53f",
  scrollY: 120.7,
  errors: [],
  trail: [],
  now: new Date("2026-12-04T10:00:00Z"),
  ...over,
});

afterEach(() => {
  resetTrailForTests();
  resetCrashReportsForTests();
  window.history.replaceState(null, "", "/");
});

describe("a secret in the page's address never leaves the browser", () => {
  it("blanks a door code in the path and every trail entry before the context is built, and keeps a profile's handle", () => {
    const c = buildReportContext(env({ pathname: "/door/K7Q2ZP", trail: ["/role-proposals/shared/s3cr3t", "/profile/ana-lucia", "/door/K7Q2ZP"] }));
    expect(c.path).toBe("/door/…");
    expect(c.trail).toEqual(["/role-proposals/shared/…", "/profile/ana-lucia", "/door/…"]);
    expect(JSON.stringify(c)).not.toMatch(/K7Q2ZP|s3cr3t/);
    // The server's sanitiser takes it back unchanged.
    expect(sanitizeReportContext(c)).toEqual(c);
  });

  it("a page the press read through the shell's trail comes out blanked too", () => {
    // The shell (fixDeskCapture.ts) keeps raw pathnames in memory only, as the address bar does; nothing it holds is sent
    // until buildReportContext has blanked it, so the first page pays nothing for this rule.
    notePage("/door/K7Q2ZP");
    notePage("/profile/ana-lucia");
    expect(captureReportContext().trail).toEqual(["/door/…", "/profile/ana-lucia"]);
  });
});

describe("buildReportContext", () => {
  it("holds the version, the viewport, touch, theme, locale, browser family, bundle and scroll", () => {
    const c = buildReportContext(env());
    expect(c).toEqual({
      v: 1,
      path: "/quests",
      viewport: { w: 390, h: 844, dpr: 3 },
      touch: true,
      theme: "dark",
      locale: "es-CR",
      browser: "Safari 17 iOS",
      bundle: "index-B6yHa53f",
      scrollY: 121,
      errors: [],
      failed: [],
      trail: [],
      capturedAt: "2026-12-04T10:00:00.000Z",
    });
  });

  it("keeps the pathname only, scrubbed: no query, no fragment, no address; a page's numeric id stays whole", () => {
    // A path is not prose (the coordinator, 4 Dec 2026): digits are a page's own id and go out whole.
    const c = buildReportContext(env({ pathname: "/people/someone@example.org/12345678?x=1#y", search: "?token=abc" }));
    expect(c.path).toBe("/people/<email>/12345678");
    expect(JSON.stringify(c)).not.toMatch(/token|abc|example\.org/);
  });

  it("takes place, view and tab on Admin, and nothing else from the query", () => {
    const c = buildReportContext(env({ pathname: "/admin", search: "?place=fire&view=fixes&tab=feedback&helper=open&email=a@b.co" }));
    expect(c.view).toEqual({ place: "fire", view: "fixes", tab: "feedback" });
    expect(JSON.stringify(c)).not.toMatch(/helper|a@b/);
  });

  it("takes nothing from the query off Admin", () => {
    const c = buildReportContext(env({ pathname: "/quests", search: "?place=fire&view=x" }));
    expect(c.view).toBeUndefined();
  });

  it("drops an Admin key that is not a short plain word", () => {
    const c = buildReportContext(env({ pathname: "/admin", search: "?place=fire%20%3Cscript%3E&view=" }));
    expect(c.view).toBeUndefined();
  });

  it("keeps the last five errors, scrubbed and cut to 300, and the last five pages", () => {
    const errors = Array.from({ length: 7 }, (_, i) => ({ message: `boom ${i} for x@y.org ${"z".repeat(400)}`, at: T0 + i }));
    const c = buildReportContext(env({ errors, trail: ["/a", "/b?q=1", "/c", "/d", "/e", "/f#g"] }));
    expect(c.errors).toHaveLength(5);
    expect(c.errors[0].message.startsWith("boom 2 for <email>")).toBe(true);
    expect(c.errors.every((e) => e.message.length <= 300)).toBe(true);
    expect(c.trail).toEqual(["/b", "/c", "/d", "/e", "/f"]);
  });

  it("reads a theme it does not know as light, and a locale of the wrong shape as not determined", () => {
    const c = buildReportContext(env({ theme: undefined, locale: "<script>" }));
    expect(c.theme).toBe("light");
    expect(c.locale).toBe("und");
  });

  it("keeps only an error's path, never its query, fragment or origin, and drops an error with no believable time", () => {
    const c = buildReportContext(env({ errors: [{ message: "Failed at https://user:pw@host.example/api/x?token=abc#f", at: T0 }, { message: "old", at: 5 }] }));
    expect(c.errors).toEqual([{ message: "Failed at /api/x", at: T0 }]);
  });
});

describe("the server takes what the client builds, unchanged (shared/fixDeskContext.ts)", () => {
  const busy = (over: Partial<CaptureEnv>) =>
    env({
      errors: [{ message: "TypeError: x is undefined at https://v.example/assets/a.js?v=2 for me@example.org", at: T0 }, { message: "second", at: T0 + 5 }],
      trail: ["/", "/quests?tab=mine", "//evil", "/people/12345678"],
      ...over,
    });
  it("a plain page", () => {
    const built = buildReportContext(busy({ pathname: "/quests", search: "?secret=1" }));
    expect(sanitizeReportContext(built)).toEqual(built);
    expect(sanitizeReportContext(JSON.stringify(built))).toEqual(built);
  });
  it("an Admin page with place, view and tab", () => {
    const built = buildReportContext(busy({ pathname: "/admin", search: "?place=fire&view=fixes&tab=feedback&helper=open" }));
    expect(built.view).toEqual({ place: "fire", view: "fixes", tab: "feedback" });
    expect(sanitizeReportContext(built)).toEqual(built);
  });
  it("the page as the browser reports it, through the shell's reading", () => {
    window.history.replaceState(null, "", "/admin?place=fire&view=fixes");
    notePage("/admin");
    const built = buildReportContext(captureNow());
    expect(sanitizeReportContext(built)).not.toBeNull();
    expect(sanitizeReportContext(built)).toEqual(built);
  });
});

describe("the rings", () => {
  it("the trail keeps five pathnames and counts a repeat once", () => {
    for (const p of ["/a", "/a", "/b", "/c?x=1", "/d", "/e", "/f"]) notePage(p);
    window.history.replaceState(null, "", "/f?secret=1");
    expect(captureReportContext().trail).toEqual(["/b", "/c", "/d", "/e", "/f"]);
  });

  it("crashReport notes every reported error in a five-slot ring, scrubbed, past its own sending limits", () => {
    const sender = { sent: 0, send() { this.sent++; }, now: () => 1000 };
    for (let i = 0; i < 7; i++) reportCrash(new Error(`fault ${i} at me@example.org`), "boundary", sender);
    const ring = recentErrors();
    expect(ring).toHaveLength(5);
    expect(ring.map((e) => e.message)).toEqual(["fault 2 at <email>", "fault 3 at <email>", "fault 4 at <email>", "fault 5 at <email>", "fault 6 at <email>"]);
    // The page sent one (the gap between reports), and still remembers five.
    expect(sender.sent).toBe(1);
  });

  it("crashReport leaves noise out of the ring", () => {
    reportCrash({ message: "Script error." }, "error", { send() {}, now: () => 1 });
    expect(recentErrors()).toEqual([]);
  });
});

describe("the press", () => {
  it("the footer's button captures the page at the press, held once for this page", () => {
    window.history.replaceState(null, "", "/gratitude?x=1");
    openGuideFeedback();
    const c = takeCapture("/gratitude");
    expect(c && buildReportContext(c).path).toBe("/gratitude");
    expect(c?.search).toBe("?x=1"); // read raw in the shell, dropped when the context is built
    expect(takeCapture("/gratitude")).toBeNull();
  });

  it("a context held for another page is not handed out here", () => {
    holdCapture(env({ pathname: "/a" }));
    expect(takeCapture("/b")).toBeNull();
  });

  it("failed is always empty: there is no one door to record it from", () => {
    expect(captureReportContext().failed).toEqual([]);
  });
});
