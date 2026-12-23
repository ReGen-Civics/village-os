/**
 * The page says the entrance stands in front of it (server/lib/entrance.ts, `withEntranceHint`): two attributes on
 * `<html>`, written only for a request that stands outside a kept entrance, on a page behind it.
 */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { describe, expect, it } from "vitest";
import { ENTRANCE_HELD_ATTR, ENTRANCE_HELD_SIZES_ATTR, ENTRANCE_HELD_SRCSET_ATTR, ENTRANCE_HINT_ATTR, ENTRANCE_HINT_OUTSIDE, ENTRANCE_PASS_HEADER, ENTRANCE_POSTER_ATTR, ENTRY_COOKIE, EVENT_PASS_COOKIE, pageBehindEntrance } from "../../shared/entrance";
import { register } from "../routes/entrance";
import { spliceHeroPreload } from "./pageMeta";
import { withEntranceHint } from "./entrance";

const SHELL = '<!doctype html>\n<html lang="en" class="dark">\n<head><title>x</title></head><body><div id="root"></div></body></html>';
const outside = { required: true, path: "/roles", hasEntry: false, poster: "https://media.example.test/still.webp" };
const HINT = `${ENTRANCE_HINT_ATTR}="${ENTRANCE_HINT_OUTSIDE}"`;

describe("withEntranceHint", () => {
  it("writes the hint and the still image on <html>, and keeps what was there", () => {
    const out = withEntranceHint(SHELL, outside);
    expect(out).toContain(`<html lang="en" class="dark" ${HINT} ${ENTRANCE_POSTER_ATTR}="https://media.example.test/still.webp">`);
    expect(out.replace(/<html[^>]*>/, "")).toBe(SHELL.replace(/<html[^>]*>/, ""));
  });

  it("writes nothing while the village keeps no entrance", () => {
    expect(withEntranceHint(SHELL, { ...outside, required: false })).toBe(SHELL);
  });

  it("writes nothing for a request that carries an entry", () => {
    expect(withEntranceHint(SHELL, { ...outside, hasEntry: true })).toBe(SHELL);
  });

  it("writes nothing on a page in front of the entrance", () => {
    // The control: the path used above is behind it, and this one is not.
    expect(pageBehindEntrance("/roles")).toBe(true);
    expect(pageBehindEntrance("/login")).toBe(false);
    expect(withEntranceHint(SHELL, { ...outside, path: "/login" })).toBe(SHELL);
  });

  it("leaves the image out when the village has none, or its address is not https", () => {
    for (const poster of [null, undefined, "", "http://media.example.test/still.webp", "javascript:alert(1)"]) {
      const out = withEntranceHint(SHELL, { ...outside, poster });
      expect(out).toContain(HINT);
      expect(out).not.toContain(ENTRANCE_POSTER_ATTR);
    }
  });

  it("escapes an address, so no attribute or tag can be closed from a dial", () => {
    const out = withEntranceHint(SHELL, { ...outside, poster: 'https://media.example.test/a"><script>x</script>&b' });
    const tag = /<html[^>]*>/.exec(out)![0];
    expect(tag).toContain("&quot;&gt;&lt;script&gt;x&lt;/script&gt;&amp;b");
    expect(out.match(/<script/g)).toBeNull();
  });

  it("does not write it twice", () => {
    const once = withEntranceHint(SHELL, outside);
    expect(withEntranceHint(once, outside)).toBe(once);
  });

  it("finds the <html> of the real shell", () => {
    const real = fs.readFileSync(path.resolve(__dirname, "../../client/index.html"), "utf8");
    const out = withEntranceHint(real, outside);
    expect(out).not.toBe(real);
    expect(out.match(new RegExp(HINT, "g"))).toHaveLength(1);
    expect(/<html[^>]*>/.exec(out)![0]).toContain(HINT);
  });
  describe("the page's own picture", () => {
    // The real writer's own link, so a change to its shape fails here.
    const withPicture = spliceHeroPreload(SHELL, "/api/uploads/hero.webp?a=1&b=2", "/api/uploads/hero.webp?w=480 480w, /api/uploads/hero.webp?w=800 800w");

    it("is taken out of the page for a request that stands outside, and kept on <html> with its three values", () => {
      expect(withPicture).toContain('<link rel="preload" as="image"');
      const out = withEntranceHint(withPicture, { ...outside, path: "/" });
      expect(out).not.toContain('<link rel="preload" as="image"');
      expect(out).toContain(`${ENTRANCE_HELD_ATTR}="/api/uploads/hero.webp?a=1&amp;b=2"`);
      expect(out).toContain(`${ENTRANCE_HELD_SRCSET_ATTR}="/api/uploads/hero.webp?w=480 480w, /api/uploads/hero.webp?w=800 800w"`);
      expect(out).toContain(`${ENTRANCE_HELD_SIZES_ATTR}="100vw"`);
      // Nothing else in the page moved.
      expect(out.replace(/<html[^>]*>/, "")).toBe(SHELL.replace(/<html[^>]*>/, ""));
    });

    it("stays in the page for a request that carries an entry, and while the village keeps no entrance", () => {
      expect(withEntranceHint(withPicture, { ...outside, path: "/", hasEntry: true })).toBe(withPicture);
      expect(withEntranceHint(withPicture, { ...outside, path: "/", required: false })).toBe(withPicture);
    });

    it("keeps a picture with no srcset by its address alone", () => {
      const out = withEntranceHint(spliceHeroPreload(SHELL, "https://cdn.example.test/hero.webp"), { ...outside, path: "/" });
      expect(out).toContain(`${ENTRANCE_HELD_ATTR}="https://cdn.example.test/hero.webp"`);
      expect(out).not.toContain(ENTRANCE_HELD_SRCSET_ATTR);
      expect(out).not.toContain('<link rel="preload" as="image"');
    });

    it("writes no held attribute for a page with no picture of its own", () => {
      expect(withEntranceHint(SHELL, outside)).not.toContain(ENTRANCE_HELD_ATTR);
    });
  });
});

describe("who the route says stands outside", () => {
  const PASS = "a-long-value-that-opens-only-this-test"; // module-review-ok: a test fixture, never a real pass
  const dials: Record<string, string> = {};
  const entrance = register(express(), {
    boolVar: (k: string) => k === "entrance.required",
    stringVar: (k: string) => dials[k] ?? "",
    numberVar: () => 0,
    passToken: () => PASS,
    secret: "a-test-secret-for-this-file-only", // module-review-ok: a test fixture key
    mail: { ready: () => false },
    accounts: { byEmail: async () => null },
  } as never);
  const sent = (headers: Record<string, string>, at = "/roles") => entrance.shellHint(SHELL, { path: at, headers, query: {} } as never);

  it("a visitor with nothing in hand", () => {
    expect(sent({})).toContain(HINT);
    expect(sent({}, "/login")).toBe(SHELL);
  });

  it("nobody who has entered, holds a gathering's pass, or carries our own automation's pass", () => {
    expect(sent({ cookie: `${ENTRY_COOKIE}=x` })).toBe(SHELL);
    expect(sent({ cookie: `${EVENT_PASS_COOKIE}=x` })).toBe(SHELL);
    expect(sent({ [ENTRANCE_PASS_HEADER]: PASS })).toBe(SHELL);
    // Another value is a visitor like any other.
    expect(sent({ [ENTRANCE_PASS_HEADER]: `${PASS}-not` })).toContain(HINT);
  });
});
