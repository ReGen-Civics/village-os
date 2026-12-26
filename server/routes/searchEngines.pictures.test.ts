/**
 * A LINK PREVIEW'S PICTURE, UNDER THE VILLAGE'S OWN robots.txt (server/routes/searchEngines.ts).
 *
 * Each case takes the picture's address from the head of a served page, the way a crawler meets it, and asks the
 * robots.txt the same village serves whether it may be fetched. server/testkit/robotsRules.ts reads the file both
 * ways a crawler can: by the longest rule that matches, and by the first.
 *
 * The pages here are written by the product's own head writer over a real folder of uploads, and a role's page
 * is sent by its own route. The quest page's sender lives in server/index.ts, so its poster is held twice: here by
 * the route that serves it, and in server/quest-share.e2e.test.ts by the page the built server sends.
 */
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express, { type Request } from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const ROLES = [
  { id: "keeper", name: "Gate Keeper", aim: "Welcome whoever arrives.", whyItMatters: "", archetypes: ["guardian"], isExample: false, active: true, listed: true },
  { id: "garden", name: "Garden Steward", aim: "Food from the land.", whyItMatters: "", archetypes: [], isExample: false, active: true, listed: true },
];
vi.mock("../lib/orgChart", () => ({ listOrgRoles: async () => ROLES }));

const { namePagesAt } = await import("../lib/pageAddress");
const { sitePageMeta, spliceMeta } = await import("../lib/pageMeta");
const { shareCardLookup } = await import("../lib/shareCard");
const { deriveGetRoutes } = await import("../testkit/getRoutes");
const { mayFetch } = await import("../testkit/robotsRules");
const { register: registerRoleShare } = await import("./roleShare");
const { register } = await import("./searchEngines");

const SHELL = `<!doctype html><html><head><title>Village</title><meta property="og:title" content="Village" /></head><body><div id="root"></div></body></html>`;
const CONFIG = { project: { name: "Larksfield", tagline: "A village by the river" }, images: { hero: "/api/uploads/home.webp" } };
/** Admin, Pages, Whole site: one picture for the village, and /roles with a picture of its own. */
const CONTENT = {
  "page-site": {
    share: {
      image: "/api/uploads/site-card.webp",
      pages: [{ path: "/roles", title: "Find your role", image: "/api/uploads/roles-card.webp", description: "Real work on the land." }],
    },
  },
};

let uploadsDir = "";
const servers: Array<ReturnType<express.Express["listen"]>> = [];

beforeAll(() => {
  uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "robots-pictures-"));
  // The head asks only whether the picture is on the volume, so any bytes stand in for one.
  for (const name of ["site-card.webp", "roles-card.webp", "mark.svg", "moving.gif"]) fs.writeFileSync(path.join(uploadsDir, name), Buffer.from("a picture"));
});
afterAll(() => fs.rmSync(uploadsDir, { recursive: true, force: true }));
beforeEach(() => vi.stubEnv("FRONTEND_URL", ""));
afterEach(() => {
  vi.unstubAllEnvs();
  namePagesAt(null);
  for (const s of servers.splice(0)) s.close();
});

/**
 * A village with two roles. With no arguments it has a share picture and a page with a picture of its own.
 * A case hands in other settings to stand up a village whose picture is another kind of file.
 */
function village(config: typeof CONFIG = CONFIG, content: typeof CONTENT | null = CONTENT) {
  const origin = (req: Request) => `https://${req.headers.host}`;
  const app = express();
  register(app, { origin });
  registerRoleShare(app, {
    shell: () => SHELL,
    config: () => config,
    origin,
    content: () => content,
    send: (_req, res, html) => res.type("html").send(html),
    pool: () => ({}) as never,
    shareCard: shareCardLookup(uploadsDir),
  });
  // Every other page, sent the way server/index.ts sends one.
  app.get("/{*splat}", (req, res) => {
    const meta = sitePageMeta(req.path, origin(req), config, content, false, shareCardLookup(uploadsDir));
    res.type("html").set("Cache-Control", "no-cache").send(spliceMeta(SHELL, meta));
  });
  const server = app.listen(0);
  servers.push(server);
  const port = (server.address() as AddressInfo).port;
  const get = (route: string): Promise<string> =>
    new Promise((resolve, reject) => {
      http
        .get({ host: "127.0.0.1", port, path: route, headers: { Host: "village.example" } }, (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (c: string) => (body += c));
          res.on("end", () => resolve(body));
        })
        .on("error", reject);
    });
  /** The picture a page's head names, as the path and query a crawler would ask this host for. */
  const picture = async (page: string): Promise<string> => {
    const named = /<meta property="og:image" content="([^"]+)"/.exec(await get(page))?.[1]?.replace(/&amp;/g, "&") ?? "";
    expect(named, `${page} names a picture`).not.toBe("");
    const url = new URL(named);
    expect(url.origin, `${page} names its picture on the address asked`).toBe("https://village.example");
    return url.pathname + url.search;
  };
  return { get, picture };
}

/** Under both ways of reading the file. */
function expectOpen(robots: string, address: string, open: boolean): void {
  expect(mayFetch(robots, address, "*", "longest"), `${address}, by the longest rule`).toBe(open);
  expect(mayFetch(robots, address, "*", "first"), `${address}, by the first rule`).toBe(open);
}

describe("a link preview's picture, under the village's robots.txt", () => {
  it("the share card an ordinary page names may be fetched", async () => {
    const v = village();
    const card = await v.picture("/visit");
    expect(card).toMatch(/^\/api\/share-card\.jpg\?v=[0-9a-f]{12}$/);
    expectOpen(await v.get("/robots.txt"), card, true);
  });

  it("a page's own card may be fetched", async () => {
    const v = village();
    const card = await v.picture("/roles");
    expect(card).toMatch(/^\/api\/share-card\.jpg\?v=[0-9a-f]{12}&page=%2Froles$/);
    expectOpen(await v.get("/robots.txt"), card, true);
  });

  it("a role's page names its own art or the village's share card, and either may be fetched", async () => {
    const v = village();
    const robots = await v.get("/robots.txt");
    const art = await v.picture("/roles/gate-keeper");
    expect(art).toMatch(/^\/images\/avatars\/guardian-[^/]+\.webp$/);
    expectOpen(robots, art, true);
    const card = await v.picture("/roles/garden-steward");
    expect(card).toMatch(/^\/api\/share-card\.jpg\?v=[0-9a-f]{12}$/);
    expectOpen(robots, card, true);
  });

  it("a quest's poster may be fetched, at every address the server serves one", async () => {
    const robots = await village().get("/robots.txt");
    const posters = deriveGetRoutes(path.resolve(__dirname, "..", "..")).routes.filter((r) => r.path.startsWith("/api/og/"));
    expect(posters.map((r) => r.path)).toContain("/api/og/quest/:id");
    for (const poster of posters) expectOpen(robots, poster.path.replace(/:\w+/g, "ex-quest-welcome"), true);
  });

  it("a picture no card is made from keeps its own address, and an upload's own address stays closed", async () => {
    // An SVG and a GIF on the volume, and a raster that is not there: the head names each by its own address.
    for (const name of ["mark.svg", "moving.gif", "not-on-the-volume.webp"]) {
      const v = village({ project: CONFIG.project, images: { hero: `/api/uploads/${name}` } }, null);
      const robots = await v.get("/robots.txt");
      for (const page of ["/visit", "/roles/garden-steward"]) {
        const own = await v.picture(page);
        expect(own, `${page} with ${name}`).toBe(`/api/uploads/${name}`);
        expectOpen(robots, own, false);
      }
    }
  });

  it("the touch icon the shell names on every page may be fetched, at the address the server serves it", async () => {
    const robots = await village().get("/robots.txt");
    const root = path.resolve(__dirname, "..", "..");
    // The shell every page is written into names it (client/index.html), so its address is read from there.
    const icon = /<link rel="apple-touch-icon" href="([^"]+)"/.exec(fs.readFileSync(path.join(root, "client", "index.html"), "utf8"))?.[1] ?? "";
    expect(icon).toBe("/api/brand/touch-icon.png");
    expect(deriveGetRoutes(root).routes.map((r) => r.path)).toContain(icon);
    expectOpen(robots, icon, true);
  });

  it("nothing else under /api/ may be fetched, an upload's own address and the rest of /api/brand/ included", async () => {
    const robots = await village().get("/robots.txt");
    for (const address of ["/api/made-up/thing", "/api/roles", "/api/game/config", "/api/uploads/site-card.webp", "/api/brand", "/api/brand/theme.css", "/api/brand/touch-icon", "/api/og", "/api/og/made-up/1", "/api/share"]) {
      expectOpen(robots, address, false);
    }
  });

  it("a public page may be fetched, and a member page and the map artifact may not", async () => {
    const robots = await village().get("/robots.txt");
    expectOpen(robots, "/quests", true);
    expectOpen(robots, "/", true);
    for (const address of ["/admin", "/profile/somebody", "/messages", "/grounds/index.html"]) expectOpen(robots, address, false);
  });

  it("the same pictures are refused by a file that only closes /api/ (control)", async () => {
    const v = village();
    const closed = "User-agent: *\nDisallow: /api/\n";
    for (const page of ["/visit", "/roles", "/roles/garden-steward"]) expectOpen(closed, await v.picture(page), false);
    expectOpen(closed, "/api/og/quest/ex-quest-welcome", false);
    expectOpen(closed, "/api/brand/touch-icon.png", false);
  });
});
