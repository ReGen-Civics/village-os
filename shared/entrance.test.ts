import { describe, expect, it } from "vitest";
import { apiBehindEntrance, brochureKeysFor, cleanCode, cleanLink, entrancePath, isApiPath, lookClosed, lookOver, cleanWhatsapp, isUpdatesAnswer, OPEN_APIS, OPEN_PAGES, pageBehindEntrance, parseEntrance, roleSlugOf, safeNext } from "./entrance";

describe("what stands behind the entrance (an allow-list)", () => {
  it("draws the entrance in front of every page but the doors, the legal pages and the applicant's own links", () => {
    for (const p of ["/", "/roles", "/roles/community-building-steward", "/roles/select", "/propose-a-role", "/propose-a-role?role=x", "/circles/anchor-circle", "/quests/q-1", "/game-mechanics", "/map", "/map/circles", "/powers", "/modules/forum", "/investor", "/steward", "/team", "/visit", "/governance", "/events", "/a-page-added-tomorrow", "/loginx", "/privacyx"]) {
      expect(pageBehindEntrance(p), p).toBe(true);
    }
  });

  it("leaves open signing in, its email links, an applicant's status, the legal pages", () => {
    for (const p of ["/login", "/login?next=%2Froles", "/register", "/forgot-password", "/set-password", "/verify-email", "/email/unsubscribe", "/oauth/authorize", "/claim", "/application-status/abc", "/propose-a-role/confirm", "/privacy", "/terms", "/404"]) {
      expect(pageBehindEntrance(p), p).toBe(false);
    }
  });

  it("refuses every read a page behind it makes, including ones nobody listed", () => {
    for (const p of ["/api/org", "/api/org/vision", "/api/org/role-card/x", "/api/map", "/api/map/draft", "/api/open-proposals", "/api/open-proposals/form", "/api/quests", "/api/game/mechanics", "/api/game/pulse", "/api/village/powers", "/api/modules/catalog", "/api/forum/threads", "/api/events", "/api/content/page-home", "/api/network", "/api/something-new", "/api/game/configx"]) {
      expect(apiBehindEntrance(p), p).toBe(true);
    }
  });

  it("keeps open what every page, signing in, an outside reader and the entrance itself need", () => {
    for (const p of ["/api/entrance", "/api/game/config", "/api/modules", "/api/settings", "/api/platform/info", "/api/i18n/es", "/api/brand", "/api/auth/me", "/api/invites/check", "/api/public/org.json", "/api/og/quest/q-1", "/api/comms/preferences", "/api/application-status/x", "/api/governance/applications/ref/status", "/api/open-proposals/confirm"]) {
      expect(apiBehindEntrance(p), p).toBe(false);
    }
    expect(apiBehindEntrance("/not-api")).toBe(false);
  });

  it("keeps open a gathering's join link and a member's own calendar feed, which carry no cookie", () => {
    expect(apiBehindEntrance("/api/events/ev-1/join")).toBe(false);
    expect(apiBehindEntrance("/api/events/calendar.ics", { token: "abc" })).toBe(false);
    expect(apiBehindEntrance("/api/events/calendar.ics", { token: "" })).toBe(true);
    expect(apiBehindEntrance("/api/events/ev-1/join/more")).toBe(true);
  });

  it("keeps open the routes that check a key of their own: a circles feed with its key, and the backup of uploads", () => {
    expect(apiBehindEntrance("/api/calendar/circles.ics", { key: "abc" })).toBe(false);
    expect(apiBehindEntrance("/API/calendar/circles.ics", { key: "abc" })).toBe(false);
    for (const query of [{}, { key: "" }, { key: ["abc"] }, { token: "abc" }]) expect(apiBehindEntrance("/api/calendar/circles.ics", query), JSON.stringify(query)).toBe(true);
    expect(apiBehindEntrance("/api/events/calendar.ics", { key: "abc" })).toBe(true);
    expect(apiBehindEntrance("/api/admin/backup/uploads-archive")).toBe(false);
    for (const p of ["/api/admin/backup", "/api/admin/backup/uploads-archive/x", "/api/admin/backup/uploads-archive.tar", "/api/admin/Backup/uploads-archive", "/api/admin/export/database", "/api/calendar/circles", "/api/calendar/circles.ics/x"]) {
      expect(apiBehindEntrance(p, { key: "abc", token: "abc" }), p).toBe(true);
    }
  });

  it("answers a visitor the founding team's open roles and nothing else", () => {
    expect(apiBehindEntrance("/api/org/founding-team")).toBe(true);
    expect(brochureKeysFor("/api/org/founding-team")).toEqual(["on", "roleIds", "names"]);
    expect(brochureKeysFor("/api/org")).toBeNull();
  });

  it("reads the api prefix in any letter case, as the router matches it", () => {
    for (const prefix of ["/API", "/Api", "/aPi", "/apI", "/api"]) {
      for (const rest of ["/org", "/season", "/org/role-card/x", "/map/draft", "/something-new", "/game/configx"]) {
        expect(apiBehindEntrance(`${prefix}${rest}`), `${prefix}${rest}`).toBe(true);
      }
      // A bare prefix is no page either.
      expect(apiBehindEntrance(prefix), prefix).toBe(true);
      expect(isApiPath(prefix), prefix).toBe(true);
    }
    // A page whose name only begins the same way is still a page.
    for (const p of ["/apiary", "/API-docs", "/Apis/x", "/not-api", "/", "/roles"]) {
      expect(isApiPath(p), p).toBe(false);
      expect(apiBehindEntrance(p), p).toBe(false);
    }
  });

  it("folds the prefix and nothing after it", () => {
    expect(entrancePath("/API/Org/Role-Card/AbC")).toBe("/api/Org/Role-Card/AbC");
    expect(entrancePath("/aPi")).toBe("/api");
    expect(entrancePath("/api/org")).toBe("/api/org");
    expect(entrancePath("/APIary/x")).toBe("/APIary/x");
    expect(entrancePath("/Roles/API/x")).toBe("/Roles/API/x");
  });

  it("answers the same for an open path whatever the case of the prefix", () => {
    for (const prefix of ["/API", "/Api", "/aPi"]) {
      for (const rest of ["/entrance", "/game/config", "/modules", "/auth/me", "/public/org.json", "/events/ev-1/join", "/share-card.jpg"]) {
        expect(apiBehindEntrance(`${prefix}${rest}`), `${prefix}${rest}`).toBe(false);
      }
      expect(apiBehindEntrance(`${prefix}/events/calendar.ics`, { token: "abc" })).toBe(false);
      expect(apiBehindEntrance(`${prefix}/events/calendar.ics`, { token: "" })).toBe(true);
    }
  });

  // FAIL CLOSED, ON PURPOSE. The open lists are compared in exact case, so an open path with a later segment in
  // another case is on no list and waits behind the entrance. Do not "fix" this open: the router would then serve a
  // path the list never named, and an id or a token in a path may be case sensitive.
  it("keeps an open path behind the entrance when a later segment is in another case", () => {
    for (const p of ["/api/Entrance", "/api/GAME/config", "/api/game/Config", "/api/Auth/me", "/api/MODULES", "/api/share-card.JPG", "/api/Public/org.json", "/api/events/ev-1/JOIN", "/API/Entrance", "/Api/Game/Config"]) {
      expect(apiBehindEntrance(p), p).toBe(true);
    }
    expect(apiBehindEntrance("/api/events/Calendar.ics", { token: "abc" })).toBe(true);
    expect(apiBehindEntrance("/api/Events/calendar.ics", { token: "abc" })).toBe(true);
  });

  it("answers the founding team's open roles under any case of the prefix, and nothing under another spelling", () => {
    for (const p of ["/API/org/founding-team", "/Api/org/founding-team", "/aPi/org/founding-team"]) {
      expect(apiBehindEntrance(p), p).toBe(true);
      expect(brochureKeysFor(p), p).toEqual(["on", "roleIds", "names"]);
    }
    for (const p of ["/api/org/Founding-Team", "/api/ORG/founding-team", "/API/org/FOUNDING-TEAM", "/api/org/founding-team/", "/api/org//founding-team"]) {
      expect(apiBehindEntrance(p), p).toBe(true);
      expect(brochureKeysFor(p), p).toBeNull();
    }
  });

  it("reads a trailing slash, a doubled slash and a percent-encoded letter on the closed side", () => {
    // The router answers a trailing slash as it answers the path, so the gate has to: every read stays behind.
    for (const p of ["/api/season/", "/api/org/", "/API/org/", "/api/modules/", "/api/share-card.jpg/", "/api/events/ev-1/join/"]) {
      expect(apiBehindEntrance(p), p).toBe(true);
    }
    // Under an open prefix a trailing slash is the same open route.
    expect(apiBehindEntrance("/api/entrance/")).toBe(false);
    // A doubled slash or an encoded letter after the prefix is on no list.
    for (const p of ["/api//season", "/api//entrance", "/api/%65ntrance", "/api/%73eason", "/API//org"]) {
      expect(apiBehindEntrance(p), p).toBe(true);
    }
    // Before the prefix, these are not the api to the router either: it answers them with no api route at all
    // (server/lib/entrance.test.ts asks a real router).
    for (const p of ["//api/season", "/%61pi/season", "/./api/season"]) {
      expect(isApiPath(p), p).toBe(false);
    }
  });

  it("lists every page and prefix once, each a clean path", () => {
    expect(new Set(OPEN_PAGES).size).toBe(OPEN_PAGES.length);
    expect(new Set(OPEN_APIS).size).toBe(OPEN_APIS.length);
    for (const p of [...OPEN_PAGES, ...OPEN_APIS]) expect(p.startsWith("/") && !p.endsWith("/"), p).toBe(true);
  });
});

describe("the keep-in-touch step and the pages opened", () => {
  it("takes yes or no and nothing else", () => {
    expect(isUpdatesAnswer("yes")).toBe(true);
    expect(isUpdatesAnswer("no")).toBe(true);
    for (const v of [true, "Yes", "", null, undefined, 1]) expect(isUpdatesAnswer(v), String(v)).toBe(false);
  });

  it("names the role a page shows, and only a role's own page", () => {
    expect(roleSlugOf("/roles/community-steward")).toBe("community-steward");
    expect(roleSlugOf("/roles/community-steward?seat=x")).toBe("community-steward");
    expect(roleSlugOf("/roles")).toBeNull();
    expect(roleSlugOf("/roles/select")).toBeNull();
    expect(roleSlugOf("/roles/x/apply")).toBeNull();
  });
});

describe("the form", () => {
  it("takes a name and an email and nothing else required; the keep-in-touch answer is never part of it", () => {
    const r = parseEntrance({ name: "  Ana   María ", email: " ana@example.org " });
    expect(r).toEqual({ ok: true, value: { name: "Ana María", email: "ana@example.org", whatsapp: null, link: null, interest: null } });
    expect(parseEntrance({ name: "Ana", email: "ana@example.org", interest: "seeder" })).toMatchObject({ ok: true, value: { interest: "seeder" } });
    expect(parseEntrance({ name: "Ana", email: "ana@example.org", interest: "investor" })).toMatchObject({ ok: true, value: { interest: null } });
    const sneaked = parseEntrance({ name: "Ana", email: "ana@example.org", updates: "yes" });
    expect(sneaked.ok && "updates" in sneaked.value).toBe(false);
  });

  it("names the first field that is wrong", () => {
    expect(parseEntrance({ email: "a@b.co" })).toEqual({ ok: false, problem: "name" });
    expect(parseEntrance({ name: "x".repeat(121), email: "a@b.co" })).toEqual({ ok: false, problem: "name" });
    expect(parseEntrance({ name: "Ana", email: "not an email" })).toEqual({ ok: false, problem: "email" });
    expect(parseEntrance({ name: "Ana", email: "a@b.co", whatsapp: "call me" })).toEqual({ ok: false, problem: "whatsapp" });
    expect(parseEntrance({ name: "Ana", email: "a@b.co", link: "javascript:alert(1)" })).toEqual({ ok: false, problem: "link" });
  });

  it("reads a WhatsApp number the way people type one", () => {
    expect(cleanWhatsapp("+506 8888-7777")).toBe("+506 8888-7777");
    expect(cleanWhatsapp("(555) 123.4567")).toBe("(555) 123.4567");
    expect(cleanWhatsapp("")).toBeNull();
    expect(cleanWhatsapp("12345")).toBe(false);
    expect(cleanWhatsapp("+1 234 567 890 123 456 7")).toBe(false);
  });

  it("reads a website or a social handle, and refuses a script", () => {
    expect(cleanLink("https://example.org/me")).toBe("https://example.org/me");
    expect(cleanLink("instagram.com/village")).toBe("instagram.com/village");
    expect(cleanLink("@village")).toBe("@village");
    expect(cleanLink("data:text/html,hi")).toBe(false);
    expect(cleanLink("two words")).toBe(false);
    expect(cleanLink(undefined)).toBeNull();
  });

  it("sends a visitor on within this site only: /roles lands on /roles", () => {
    expect(safeNext("/roles")).toBe("/roles");
    expect(safeNext("/roles/x?seat=y#apply")).toBe("/roles/x?seat=y#apply");
    expect(safeNext("")).toBeNull();
    expect(safeNext("roles")).toBeNull();
    expect(safeNext("//evil.example")).toBeNull();
    expect(safeNext("/\\evil.example")).toBeNull();
    expect(safeNext("https://evil.example")).toBeNull();
    expect(safeNext("/a\nb")).toBeNull();
    expect(safeNext(7)).toBeNull();
  });
});

describe("a short look, then the code", () => {
  it("reads six digits the way people type them", () => {
    expect(cleanCode("123456")).toBe("123456");
    expect(cleanCode("123 456")).toBe("123456");
    expect(cleanCode("123-456")).toBe("123456");
    for (const v of ["12345", "1234567", "12a456", 123456, null]) expect(cleanCode(v), String(v)).toBeNull();
  });

  it("ends the look at whichever comes first, the minutes or the pages, and never without a code to ask", () => {
    const look = { needsCode: true, startedAt: 1_000_000, lookMs: 3 * 60 * 1000, lookPages: 3 };
    expect(lookOver(look, 0, 1_000_000)).toBe(false);
    expect(lookOver(look, 2, 1_000_000 + 60_000)).toBe(false);
    expect(lookOver(look, 3, 1_000_000 + 60_000)).toBe(true);
    expect(lookOver(look, 0, 1_000_000 + 3 * 60 * 1000)).toBe(true);
    expect(lookOver({ ...look, needsCode: false }, 99, 9e12)).toBe(false);
  });

  it("is closed by the server a minute after its time, or one page past the pages allowed", () => {
    const look = { startedAt: 1_000_000, lookMs: 3 * 60 * 1000, lookPages: 3 };
    expect(lookClosed(look, 3, 1_000_000 + 4 * 60 * 1000)).toBe(false);
    expect(lookClosed(look, 0, 1_000_001 + 4 * 60 * 1000)).toBe(true);
    expect(lookClosed(look, 4, 1_000_000)).toBe(true);
  });
});
