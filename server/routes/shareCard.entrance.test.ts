/**
 * A link preview reaches its picture through the visitor entrance (1 Dec 2026: a link to /roles posted on
 * LinkedIn drew a grey placeholder, because GET /api/share-card.jpg answered a crawler 401 entrance_required).
 *
 * The real entrance middleware stands in front of the real share-card route with the entrance on and nobody
 * signed in or entered, as a crawler arrives. Every picture address the page tags can name must answer, and the
 * entrance must still refuse an ordinary gated read in the same app, so a pass here is not an entrance switched off.
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { entranceMiddleware } from "../lib/entrance";
import { clearShareCards, shareCardLookup } from "../lib/shareCard";
import { metaTags, sitePageMeta, SHARE_CARD_PATH } from "../lib/pageMeta";
import { apiBehindEntrance } from "../../shared/entrance";
import { register } from "./shareCard";

const CRAWLER = { "User-Agent": "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)" };
let uploadsDir = "";
let server: http.Server;
let base = "";
const picture = "/api/uploads/hero-share.webp";

beforeAll(async () => {
  uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), "share-card-entrance-"));
  const sharp = (await import("sharp")).default;
  fs.writeFileSync(path.join(uploadsDir, "hero-share.webp"), await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 30, g: 70, b: 60 } } }).webp().toBuffer());
  clearShareCards();
  const app = express();
  app.use(entranceMiddleware({ boolVar: (k) => k === "entrance.required", authedUser: async () => null }, async () => false));
  register(app, { uploadsDir, picture: () => picture, origin: () => base, limitState: async () => "under", clientIp: () => "203.0.113.9" });
  // An ordinary gated read in the same app, to show the entrance is on.
  app.get("/api/roles", (_req, res) => res.json({ roles: [] }));
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("the test server did not report a port");
  base = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(uploadsDir, { recursive: true, force: true });
});

const get = (p: string) => fetch(p.startsWith("http") ? p : `${base}${p}`, { headers: CRAWLER, redirect: "manual" }); // module-review-ok: the test's own server on 127.0.0.1, no outbound call

describe("a link preview's picture, through the entrance", () => {
  it("the entrance is on here: an ordinary read is refused to a visitor who has not entered", async () => {
    const res = await get("/api/roles");
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("entrance_required");
  });

  it("the share card a page's og:image names answers a signed-out crawler with the picture", async () => {
    const meta = sitePageMeta("/roles", base, { project: { name: "Willow", tagline: "A village" }, images: { hero: picture } }, null, false, shareCardLookup(uploadsDir));
    const tags = metaTags(meta);
    const image = /<meta property="og:image" content="([^"]+)"/.exec(tags)?.[1]?.replace(/&amp;/g, "&");
    expect(image).toContain(SHARE_CARD_PATH);
    const res = await get(image!);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
  });

  it("every picture address a preview can name is outside the entrance", () => {
    // The card, an upload named directly (a picture with no card), a quest's own card, and the icons the shell
    // declares in client/index.html. A new picture route a preview names belongs on this list and in OPEN_EXACT.
    const fromShell = Array.from(fs.readFileSync(path.join(__dirname, "../../client/index.html"), "utf8").matchAll(/<link[^>]+rel="(?:icon|apple-touch-icon|shortcut icon)"[^>]+href="([^"]+)"/g)).map((m) => m[1]);
    const addresses = [SHARE_CARD_PATH, picture, "/api/og/quest/q1", ...fromShell.filter((h) => h.startsWith("/api/"))];
    expect(addresses.length).toBeGreaterThanOrEqual(4);
    expect(addresses.filter((a) => apiBehindEntrance(a.split("?")[0]))).toEqual([]);
  });
});
