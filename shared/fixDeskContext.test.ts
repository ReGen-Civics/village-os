/**
 * THE PRIVACY BOUNDARY OF A REPORT'S PAGE STATE (shared/fixDeskContext.ts; docs/FIX_DESK_SPEC.md section 4.2).
 *
 * Whatever a browser sends, only what `sanitizeReportContext` returns is stored. Nothing with a query string, a
 * fragment, a header, a cookie, a body, storage, form values or a name may survive it; every field is checked for
 * its type and bounded; the rings hold five at most; and a context too large is dropped whole.
 */
import { describe, expect, it } from "vitest";
import {
  blankSecretSegments,
  blankSecretsInAddress,
  blankStoredContextSecrets,
  SECRET_MARK,
  SECRET_PATH_SEGMENTS,
  CONTEXT_MAX_BYTES,
  CONTEXT_MESSAGE_MAX,
  cleanContextPath,
  contextBytes,
  readStoredContext,
  sanitizeReportContext,
  scrubContextText,
  scrubPathText,
  stampReportContext,
  type ReportContext,
} from "./fixDeskContext";

const AT = Date.parse("2026-12-04T10:00:00.000Z");

function good(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    v: 1,
    path: "/quests/q-12",
    viewport: { w: 390, h: 844, dpr: 3 },
    touch: true,
    theme: "dark",
    locale: "es-CR",
    browser: "Safari 17 iOS",
    bundle: "index-B6yHa53f",
    scrollY: 1200,
    errors: [{ message: "TypeError: x is undefined", at: AT }],
    failed: [{ method: "GET", path: "/api/quests/q-12", status: 500, at: AT }],
    trail: ["/", "/quests", "/quests/q-12"],
    capturedAt: "2026-12-04T10:00:01.000Z",
    ...over,
  };
}

const stored = (raw: unknown) => JSON.stringify(sanitizeReportContext(raw));

describe("a good context", () => {
  it("comes back field for field, and nothing else", () => {
    const out = sanitizeReportContext(good());
    expect(out).toEqual(good());
    expect(Object.keys(out!).sort()).toEqual(["browser", "bundle", "capturedAt", "errors", "failed", "locale", "path", "scrollY", "theme", "touch", "trail", "v", "viewport"]);
  });

  it("reads the JSON string a multipart form carries the same way as an object", () => {
    expect(sanitizeReportContext(JSON.stringify(good()))).toEqual(sanitizeReportContext(good()));
  });

  it("keeps Admin's three view keys and only those", () => {
    const out = sanitizeReportContext(good({ path: "/admin", view: { place: "fire", view: "fixes", tab: "feedback", token: "abc", q: "x" } }));
    expect(out?.view).toEqual({ place: "fire", view: "fixes", tab: "feedback" });
  });
});

describe("nothing private survives", () => {
  it("drops every key it does not know, at every level", () => {
    const raw = good({
      headers: { authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.e30.sig" },
      cookie: "sid=s3cret",
      body: { password: "hunter2" },
      name: "Ana Lopez",
      userId: "m-ana",
      storage: { token: "x" },
      form: { email: "ana@example.org" },
      viewport: { w: 390, h: 844, dpr: 3, name: "Ana" },
      errors: [{ message: "boom", at: AT, stack: "secret stack", user: "Ana" }],
      failed: [{ method: "POST", path: "/api/x", status: 400, at: AT, body: "{\"password\":\"x\"}", headers: { cookie: "a" } }],
    });
    const text = stored(raw);
    for (const leak of ["Bearer", "s3cret", "hunter2", "Ana", "m-ana", "ana@example.org", "secret stack", "password", "cookie", "authorization"]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it("keeps the pathname only, everywhere a path is held", () => {
    const out = sanitizeReportContext(
      good({
        path: "/set-password?token=abc.def.ghi#top",
        failed: [{ method: "GET", path: "/api/claim?code=123456&email=a@b.co#x", status: 404, at: AT }],
        trail: ["/reset?t=1", "/forum#reply-3", "/plain"],
      }),
    )!;
    expect(out.path).toBe("/set-password");
    expect(out.failed[0].path).toBe("/api/claim");
    expect(out.trail).toEqual(["/reset", "/forum", "/plain"]);
    expect(JSON.stringify(out)).not.toMatch(/[?#]/);
  });

  it("refuses a path that is not this site's own pathname", () => {
    for (const p of ["https://evil.test/x", "//evil.test/x", "quests", "", "\\\\host\\share", 42, null]) {
      expect(cleanContextPath(p), String(p)).toBeNull();
    }
    expect(sanitizeReportContext(good({ path: "https://village.example/quests" }))).toBeNull();
    // A trail entry that is not a path is left out, never kept.
    expect(sanitizeReportContext(good({ trail: ["https://evil.test/", "/ok"] }))?.trail).toEqual(["/ok"]);
  });

  it("scrubs an address, a token, a phone number and a long number out of messages and paths", () => {
    const out = sanitizeReportContext(
      good({
        path: "/reset/aZ9aZ9aZ9aZ9aZ9aZ9aZ9aZ9aZ9",
        errors: [
          { message: "Could not mail ana.lopez@example.org at +506 8888 1234, order 1234567", at: AT },
          { message: "jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJtLWFuYSJ9.c2lnbmF0dXJl rejected", at: AT },
        ],
      }),
    )!;
    expect(out.path).toBe("/reset/<token>");
    const text = JSON.stringify(out.errors);
    expect(text).not.toContain("ana.lopez");
    expect(text).not.toContain("8888");
    expect(text).not.toContain("1234567");
    expect(text).not.toContain("eyJ");
    expect(out.errors[0].message).toContain("<email>");
    expect(out.errors[1].message).toContain("<token>");
  });

  it("cuts a query string or a fragment out of a message, and an address down to its path", () => {
    const out = sanitizeReportContext(
      good({ errors: [{ message: "Failed to fetch https://user:pw@village.example/api/me?session=abc#frag and /claim?code=9", at: AT }] }),
    )!;
    expect(out.errors[0].message).toBe("Failed to fetch /api/me and /claim");
  });

  it("takes control characters out of messages", () => {
    const out = sanitizeReportContext(good({ errors: [{ message: "line one\nline\u0000two\u001b[31m", at: AT }] }))!;
    expect(out.errors[0].message).not.toMatch(/[\u0000-\u001f]/);
  });

  it("scrubContextText marks what it replaced", () => {
    expect(scrubContextText("write to a@b.org or call 8888-1234-55")).toBe("write to <email> or call <number>");
  });
});

/*
 * A PATH IS NOT PROSE (the coordinator, 4 Dec 2026; Rye: "The public github issue can have the whole address"). Digits
 * on a path are a page's own id and go out whole; an email and a long token are still scrubbed there. Free text keeps
 * every scrub.
 */
describe("a path keeps its digits; free text keeps every scrub", () => {
  it("keeps a numeric id and a phone-shaped run whole in the path, the trail and failed requests", () => {
    const out = sanitizeReportContext(
      good({
        path: "/quests/12345",
        trail: ["/events/2026-12-04/88881234", "/quests/12345"],
        failed: [{ method: "GET", path: "/api/quests/12345/steps", status: 500, at: AT }],
      }),
    )!;
    expect(out.path).toBe("/quests/12345");
    expect(out.trail).toEqual(["/events/2026-12-04/88881234", "/quests/12345"]);
    expect(out.failed[0].path).toBe("/api/quests/12345/steps");
    expect(scrubPathText("/quests/12345")).toBe("/quests/12345");
  });

  it("still scrubs an email and a long token on a path, and still blanks a secret segment", () => {
    expect(cleanContextPath("/people/ana@example.org/12345")).toBe("/people/<email>/12345");
    expect(cleanContextPath("/links/aZ9aZ9aZ9aZ9aZ9aZ9aZ9aZ9aZ9")).toBe("/links/<token>");
    expect(cleanContextPath("/door/12345")).toBe(`/door/${SECRET_MARK}`);
  });

  it("free text keeps every scrub: an error message still loses its long numbers and phone numbers", () => {
    const out = sanitizeReportContext(good({ path: "/quests/12345", errors: [{ message: "Quest 1234567 failed, call +506 8888 1234", at: AT }] }))!;
    expect(out.errors[0].message).toBe("Quest <number> failed, call <number>");
    expect(out.path).toBe("/quests/12345");
  });
});

describe("every field is checked for its type and bounded", () => {
  it("refuses a context that is not version 1, or not a context at all", () => {
    for (const raw of [null, undefined, 1, "x", "{", "[]", [], { ...good(), v: 2 }, { ...good(), v: "1" }]) {
      expect(sanitizeReportContext(raw), JSON.stringify(raw)).toBeNull();
    }
  });

  it.each([
    ["path", 12],
    ["viewport", { w: "390", h: 844, dpr: 3 }],
    ["viewport", { w: 390, h: 844 }],
    ["viewport", { w: -1, h: 844, dpr: 3 }],
    ["viewport", { w: Infinity, h: 844, dpr: 3 }],
    ["touch", "yes"],
    ["theme", "sepia"],
    ["locale", "es CR; drop table"],
    ["browser", 7],
    ["bundle", "index.js?x=1"],
    ["scrollY", -5],
    ["scrollY", Number.NaN],
    ["capturedAt", "yesterday"],
    ["capturedAt", 1764842400000],
  ])("refuses a context whose %s is %j", (key, value) => {
    expect(sanitizeReportContext(good({ [key]: value }))).toBeNull();
  });

  it("drops a ring entry of the wrong shape and keeps the rest", () => {
    const out = sanitizeReportContext(
      good({
        errors: [{ message: 5, at: AT }, { message: "real", at: AT }, { message: "no time" }, "a string", { message: "too old", at: 5 }],
        failed: [
          { method: "TRACE", path: "/x", status: 200, at: AT },
          { method: "get", path: "/ok", status: 200, at: AT },
          { method: "GET", path: "/x", status: 1000, at: AT },
        ],
        trail: ["/a", 3, null, "/b"],
      }),
    )!;
    expect(out.errors).toEqual([{ message: "real", at: AT }]);
    expect(out.failed).toEqual([{ method: "GET", path: "/ok", status: 200, at: AT }]);
    expect(out.trail).toEqual(["/a", "/b"]);
  });

  it("holds the last five of each ring at most", () => {
    const errors = Array.from({ length: 9 }, (_, i) => ({ message: `e${i}`, at: AT + i }));
    const failed = Array.from({ length: 9 }, (_, i) => ({ method: "GET", path: `/p${i}`, status: 500, at: AT + i }));
    const trail = Array.from({ length: 9 }, (_, i) => `/t${i}`);
    const out = sanitizeReportContext(good({ errors, failed, trail }))!;
    expect(out.errors.map((e) => e.message)).toEqual(["e4", "e5", "e6", "e7", "e8"]);
    expect(out.failed.map((f) => f.path)).toEqual(["/p4", "/p5", "/p6", "/p7", "/p8"]);
    expect(out.trail).toEqual(["/t4", "/t5", "/t6", "/t7", "/t8"]);
  });

  it("cuts a message at 300 characters and a path at 200", () => {
    const out = sanitizeReportContext(good({ path: `/${"a".repeat(400)}`, errors: [{ message: "word ".repeat(200), at: AT }] }))!;
    expect(out.errors[0].message.length).toBeLessThanOrEqual(CONTEXT_MESSAGE_MAX);
    expect(out.path.length).toBe(200);
  });

  it("drops a view key that is not a plain word", () => {
    const out = sanitizeReportContext(good({ view: { place: "fire&x=1", view: "Fixes", tab: "a".repeat(41) } }));
    expect(out).not.toBeNull();
    expect(out!.view).toBeUndefined();
  });
});

describe("a context that is too large is dropped whole", () => {
  it("refuses a body over 6 KB, as a string or as an object", () => {
    const big = good({ padding: "x".repeat(CONTEXT_MAX_BYTES) });
    expect(sanitizeReportContext(big)).toBeNull();
    expect(sanitizeReportContext(JSON.stringify(big))).toBeNull();
  });

  it("never stores more than the ceiling", () => {
    const out = sanitizeReportContext(good({ errors: Array.from({ length: 5 }, () => ({ message: "m".repeat(300), at: AT })) }));
    expect(out).not.toBeNull();
    expect(contextBytes(out)).toBeLessThanOrEqual(CONTEXT_MAX_BYTES);
  });

  it("refuses a value no browser sends as JSON, without throwing", () => {
    const cyclic: Record<string, unknown> = good();
    cyclic.self = cyclic;
    expect(sanitizeReportContext(cyclic)).toBeNull();
  });
});

/*
 * A SECRET IN A PAGE'S ADDRESS (the security review, 4 Dec 2026). Rye: "The public github issue can have the whole
 * address". But a door code, a link made for one person or a share key carried as a path segment is a credential, never
 * an address, so that one segment is blanked wherever a path is kept: the path, every entry of the trail, and failed
 * requests. Nothing else is shortened or masked.
 */
describe("a secret segment in a path is blanked, and nothing else", () => {
  it("blanks a door code, a link made for one person and a share key, in the path, the trail and failed requests", () => {
    const c = sanitizeReportContext(
      good({
        path: "/door/K7Q2ZP",
        trail: ["/propose-a-role/abc123def", "/role-proposals/shared/s3cr3t", "/profile/ana-lucia"],
        failed: [
          { method: "GET", path: "/api/rites/door/K7Q2ZP", status: 404, at: AT },
          { method: "POST", path: "/api/crews/join/ZZ9", status: 409, at: AT },
          { method: "GET", path: "/api/governance/role-proposals/shared/s3cr3t/comments", status: 401, at: AT },
        ],
      }),
    )!;
    expect(c.path).toBe(`/door/${SECRET_MARK}`);
    expect(c.trail).toEqual([`/propose-a-role/${SECRET_MARK}`, `/role-proposals/shared/${SECRET_MARK}`, "/profile/ana-lucia"]);
    expect(c.failed.map((f) => f.path)).toEqual([`/api/rites/door/${SECRET_MARK}`, `/api/crews/join/${SECRET_MARK}`, `/api/governance/role-proposals/shared/${SECRET_MARK}/comments`]);
    const text = JSON.stringify(c);
    for (const secret of ["K7Q2ZP", "abc123def", "s3cr3t", "ZZ9"]) expect(text).not.toContain(secret);
  });

  it("CONTROL: an ordinary path, a row id, a profile handle and a page word are kept whole", () => {
    for (const p of ["/profile/ana-lucia", "/open-proposals/op-ab12cd34ef56ab78cd90", "/role-applications/ra-7", "/messages/th-42", "/propose-a-role/confirm", "/propose-a-role", "/door", "/doors/x", "/quests/q-12"]) {
      expect(cleanContextPath(p), p).toBe(p);
    }
  });

  it("matches the route however it is cased, and blanks only the one segment", () => {
    expect(blankSecretSegments("/Door/K7Q2ZP/extra")).toBe(`/Door/${SECRET_MARK}/extra`);
    expect(blankSecretSegments("/door/")).toBe("/door/");
  });

  it("blanks the segment in a whole address too, keeping the origin and the rest", () => {
    expect(blankSecretsInAddress("https://village.example/door/K7Q2ZP")).toBe(`https://village.example/door/${SECRET_MARK}`);
    expect(blankSecretsInAddress("/door/K7Q2ZP")).toBe(`/door/${SECRET_MARK}`);
    expect(blankSecretsInAddress("https://village.example/profile/ana-lucia")).toBe("https://village.example/profile/ana-lucia");
  });

  it("a stored context written before the rule is blanked again when it is read for an order", () => {
    const old = { ...(sanitizeReportContext(good()) as ReportContext), path: "/door/K7Q2ZP", trail: ["/door/K7Q2ZP"], failed: [{ method: "GET", path: "/api/rites/door/K7Q2ZP", status: 404, at: AT }] };
    const again = blankStoredContextSecrets(old);
    expect(JSON.stringify(again)).not.toContain("K7Q2ZP");
    expect(again.path).toBe(`/door/${SECRET_MARK}`);
  });

  it("each entry in the list says which segment and why", () => {
    for (const s of SECRET_PATH_SEGMENTS) {
      expect(s.prefix.startsWith("/")).toBe(true);
      expect(s.segment).toBe(s.prefix.split("/").length);
      expect(s.why.length).toBeGreaterThan(10);
    }
  });
});

describe("the server's stamp, and reading a stored context back", () => {
  it("puts the server's version and build beside the context", () => {
    const ctx = sanitizeReportContext(good()) as ReportContext;
    const s = stampReportContext(ctx, { version: "1.4.46", build: "2026-12-04-abc1234" })!;
    expect(s.server).toEqual({ version: "1.4.46", build: "2026-12-04-abc1234" });
    expect(stampReportContext(null, { version: "x", build: "y" })).toBeNull();
    expect(readStoredContext(JSON.stringify(s))).toEqual(s);
  });

  it("reads nothing from a column that holds nothing usable", () => {
    for (const raw of [null, "", "{", "[]", JSON.stringify({ v: 2, path: "/" }), 5]) expect(readStoredContext(raw)).toBeNull();
  });
});
