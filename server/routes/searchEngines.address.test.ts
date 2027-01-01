/**
 * A VILLAGE'S ONE ADDRESS, ON EVERY HOST IT ANSWERS ON (server/lib/pageAddress.ts).
 *
 * The real register() of server/routes/searchEngines.ts reads FRONTEND_URL as the built server does, beside a
 * page sent the way server/index.ts sends one. Each case asks over HTTP with the Host header it names, and reads
 * the four places that name a page's own address: the canonical link, og:url, the Sitemap line of robots.txt and
 * an address inside sitemap.xml.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import http from "node:http";

// The role's page reads the roster through this module, and no case here needs a database.
vi.mock("../lib/orgChart", () => ({ listOrgRoles: async () => [] }));

import { namePagesAt, pageOrigin } from "../lib/pageAddress";
import { sitePageMeta, spliceMeta } from "../lib/pageMeta";
import { rolePath } from "../../shared/roleSlug";
import { roleShareMeta } from "./roleShare";
import { register } from "./searchEngines";

const SHELL = `<!doctype html><html><head><title>Village</title><meta property="og:title" content="Village" /></head><body><div id="root"></div></body></html>`;
const CONFIG = { project: { name: "Larksfield" }, images: { hero: "/uploads/hero.webp" } };
const SITE = "https://village.example";

const servers: Array<ReturnType<express.Express["listen"]>> = [];

beforeEach(() => vi.stubEnv("FRONTEND_URL", ""));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  namePagesAt(null);
  for (const s of servers.splice(0)) s.close();
});

interface Answer {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

/**
 * A request's own address with the first value of X-Forwarded-Proto exactly as written, then the Host header, so
 * the shape a page's address is held to (server/lib/pageAddress.ts) is asked with any text. A village takes it
 * from server/lib/requestOrigin.ts, whose scheme is http or https. A request that carries no X-Forwarded-Proto reads as https here.
 */
const requestOrigin = (req: express.Request): string => {
  const proto = String(req.headers["x-forwarded-proto"] ?? "https").split(",")[0].trim();
  const host = String(req.headers.host ?? "").trim();
  return host ? `${proto}://${host}` : "";
};

/**
 * A village started with this site address, or with none. `get` asks on the host given, village.example by
 * default. The address a village's pages are named at is held once for the process, as on a real server, so a
 * case that starts a second village has finished with the first.
 */
function village(siteAddress = "") {
  vi.stubEnv("FRONTEND_URL", siteAddress);
  const lines: string[] = [];
  const app = express();
  register(app, { origin: requestOrigin, say: (line) => lines.push(line) });
  // A page, sent the way server/index.ts sends one.
  app.get("/{*splat}", (req, res) => {
    const meta = sitePageMeta(req.path, requestOrigin(req), CONFIG, null);
    res.type("html").set("Cache-Control", "no-cache").send(spliceMeta(SHELL, meta));
  });
  const server = app.listen(0);
  servers.push(server);
  const port = (server.address() as AddressInfo).port;
  const get = (path: string, host = "village.example", headers: Record<string, string> = {}): Promise<Answer> =>
    new Promise((resolve, reject) => {
      http
        .get({ host: "127.0.0.1", port, path, headers: { Host: host, ...headers } }, (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (c: string) => (body += c));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
        })
        .on("error", reject);
    });
  return { get, lines };
}

const canonical = (origin: string, path: string) => `<link rel="canonical" href="${origin}${path}" />`;
const ogUrl = (origin: string, path: string) => `<meta property="og:url" content="${origin}${path}" />`;
const sitemapEntry = (origin: string, path: string) => `<loc>${origin}${path}</loc>`;
const sitemapLine = (origin: string) => `Sitemap: ${origin}/sitemap.xml\n`;

/** The four places, read on one host, each naming `origin`. */
async function expectNamedAt(v: ReturnType<typeof village>, host: string, origin: string, headers: Record<string, string> = {}): Promise<void> {
  const page = (await v.get("/quests", host, headers)).body;
  expect(page, `the page on ${host}`).toContain(canonical(origin, "/quests"));
  expect(page, `the page on ${host}`).toContain(ogUrl(origin, "/quests"));
  expect((await v.get("/robots.txt", host, headers)).body.endsWith(sitemapLine(origin)), `robots.txt on ${host}`).toBe(true);
  expect((await v.get("/sitemap.xml", host, headers)).body, `sitemap.xml on ${host}`).toContain(sitemapEntry(origin, "/quests"));
}

describe("a named village's own address", () => {
  it("the same page on two hosts names one address: the canonical link, og:url, the Sitemap line and every sitemap address", async () => {
    const v = village(SITE);
    await expectNamedAt(v, "village.example", SITE);
    await expectNamedAt(v, "provider.example", SITE);
    expect((await v.get("/robots.txt", "provider.example")).body).not.toContain("provider.example");
    const sitemap = (await v.get("/sitemap.xml", "provider.example")).body;
    expect(sitemap).not.toContain("provider.example");
    // Every address in the file, and there is more than one.
    const listed = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
    expect(listed.length).toBeGreaterThan(1);
    expect(listed.filter((address) => !address.startsWith(`${SITE}/`))).toEqual([]);
  });

  it("leaves the share picture on the address that was asked", async () => {
    const v = village(SITE);
    await v.get("/quests");
    const page = (await v.get("/quests", "provider.example")).body;
    expect(page).toContain('<meta property="og:image" content="https://provider.example/uploads/hero.webp" />');
    expect(page).toContain(canonical(SITE, "/quests"));
  });

  it("adds no stay-away signal by host", async () => {
    const v = village(SITE);
    await v.get("/quests");
    const page = await v.get("/quests", "provider.example");
    expect(page.headers["x-robots-tag"]).toBeUndefined();
    expect(page.body).not.toContain('name="robots"');
    expect((await v.get("/robots.txt", "provider.example")).body).not.toMatch(/^Disallow: \/$/m);
  });

  it("a site address no request has arrived on changes nothing", async () => {
    const v = village(SITE);
    await expectNamedAt(v, "provider.example", "https://provider.example");
    await expectNamedAt(v, "provider.example", "https://provider.example");
  });

  it("one request on the site address is enough, whichever of the three it is", async () => {
    for (const first of ["/quests", "/robots.txt", "/sitemap.xml"]) {
      const v = village(SITE);
      expect((await v.get("/quests", "provider.example")).body, `before ${first}`).toContain(canonical("https://provider.example", "/quests"));
      await v.get(first);
      await expectNamedAt(v, "provider.example", SITE);
    }
  });

  it("a request on another host is no arrival, whatever its X-Forwarded-Proto holds", async () => {
    for (const proto of [SITE, `${SITE}/`, `${SITE}/x?`, `${SITE}/#`, `${SITE}\\`, "http://village.example/x?", "https:village.example/"]) {
      const v = village(SITE);
      for (const path of ["/quests", "/robots.txt", "/sitemap.xml"]) {
        expect((await v.get(path, "provider.example", { "X-Forwarded-Proto": proto })).status, `${path} with ${proto}`).toBe(200);
      }
      await expectNamedAt(v, "provider.example", "https://provider.example");
    }
  });

  it("a request whose Host holds more than the site address's host is no arrival", async () => {
    for (const host of ["somebody@village.example", "@village.example", "village.example/", "village.example/x", "village.example?x", "village.example#x"]) {
      const v = village(SITE);
      for (const path of ["/quests", "/robots.txt", "/sitemap.xml"]) {
        expect((await v.get(path, host)).status, `${path} on ${host}`).toBe(200);
      }
      await expectNamedAt(v, "provider.example", "https://provider.example");
    }
  });

  it("a request on the site address counts, forwarded as http or as a list of protocols", async () => {
    for (const proto of ["http", "https, http", "HTTPS"]) {
      const v = village(SITE);
      expect((await v.get("/robots.txt", "village.example", { "X-Forwarded-Proto": proto })).status, proto).toBe(200);
      await expectNamedAt(v, "provider.example", SITE);
    }
  });

  it("a role's page names the same address", () => {
    namePagesAt(SITE);
    pageOrigin(SITE);
    const role = { id: "garden", name: "Garden Steward", aim: "Food from the land.", whyItMatters: "", archetypes: [] };
    const meta = roleShareMeta(role, [role], "https://provider.example", CONFIG, null);
    const path = rolePath(role, [role]);
    expect(path.startsWith("/roles/")).toBe(true);
    expect(meta.url).toBe(`${SITE}${path}`);
    expect(meta.image.startsWith("https://provider.example/")).toBe(true);
  });

  it("a village with no site address names the address each request came in on", async () => {
    const v = village();
    await expectNamedAt(v, "village.example", "https://village.example");
    await expectNamedAt(v, "provider.example", "https://provider.example");
    await expectNamedAt(v, "village.example", "https://village.example");
    expect(v.lines).toEqual([]);
  });

  it("a malformed site address, or one with a path, changes nothing, and the server says it was passed over", async () => {
    for (const value of ["village.example/app", "http://village.example", "https://village.example/app"]) {
      const v = village(value);
      await expectNamedAt(v, "village.example", "https://village.example");
      await expectNamedAt(v, "provider.example", "https://provider.example");
      await expectNamedAt(v, "village.example", "https://village.example");
      expect(v.lines, value).toHaveLength(1);
      expect(v.lines[0], value).toContain("FRONTEND_URL was passed over");
    }
  });

  it("never takes an address from X-Forwarded-Host", async () => {
    const forwarded = { "X-Forwarded-Host": "other.example" };
    for (const siteAddress of ["", SITE]) {
      const v = village(siteAddress);
      // Each host is named as it would be with no such header: its own with no site address, the site address with one.
      await expectNamedAt(v, "village.example", "https://village.example", forwarded);
      await expectNamedAt(v, "provider.example", siteAddress || "https://provider.example", forwarded);
      for (const host of ["village.example", "provider.example"]) {
        for (const path of ["/quests", "/robots.txt", "/sitemap.xml"]) {
          expect((await v.get(path, host, forwarded)).body, `${path} on ${host}`).not.toContain("other.example");
        }
      }
    }
  });

  it("says at boot which address pages are named at, and when a request on another address is answered with it", async () => {
    const v = village(SITE);
    await v.get("/quests");
    await v.get("/quests", "provider.example");
    await v.get("/quests", "provider.example");
    expect(v.lines).toHaveLength(2);
    expect(v.lines[0]).toContain(`name ${SITE} as this village's address`);
    expect(v.lines[1]).toContain("provider.example");
    expect(v.lines[1]).toContain(SITE);
  });

  it("sends its lines to the console when it is handed no log", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubEnv("FRONTEND_URL", SITE);
    register(express(), { origin: () => "" });
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0][0])).toContain(`[page address] pages, robots.txt and sitemap.xml name ${SITE}`);
  });
});
