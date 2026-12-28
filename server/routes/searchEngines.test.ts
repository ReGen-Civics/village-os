/**
 * THE CRAWLER'S TWO FILES (server/routes/searchEngines.ts): robots.txt and sitemap.xml, as the module serves them.
 *
 * A bare Express app with the module registered and read over HTTP, so each case holds what leaves the
 * process: the status, the type, the cache rule and the bytes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import http from "node:http";
import { namePagesAt } from "../lib/pageAddress";
import { register, sitemapXml, standingRobots } from "./searchEngines";

const servers: Array<ReturnType<express.Express["listen"]>> = [];
// Every case here is a village with no site address, whatever the machine's own environment holds.
beforeEach(() => vi.stubEnv("FRONTEND_URL", ""));
afterEach(() => {
  vi.unstubAllEnvs();
  namePagesAt(null);
  for (const s of servers.splice(0)) s.close();
});

interface Answer {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

/** One request to a village that has only these two files. `Host` is village.example unless the case says otherwise. */
function get(path: string, headers: Record<string, string> = {}): Promise<Answer> {
  const app = express();
  register(app, { origin: (req) => `https://${req.headers.host}` });
  const server = app.listen(0);
  servers.push(server);
  const port = (server.address() as AddressInfo).port;
  return new Promise((resolve, reject) => {
    http
      .get({ host: "127.0.0.1", port, path, headers: { Host: "village.example", ...headers } }, (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      })
      .on("error", reject);
  });
}

const STANDING_ROBOTS = [
  "User-agent: *",
  "Allow: /api/share-card.jpg",
  "Allow: /api/og/quest/",
  "Allow: /api/brand/touch-icon.png",
  "Disallow: /api/",
  "Disallow: /admin",
  "Disallow: /profile",
  "Disallow: /messages",
  "Disallow: /wallet",
  "Disallow: /camp",
  "Disallow: /tokens",
  "Disallow: /set-password",
  "Disallow: /forgot-password",
  "Disallow: /verify-email",
  "Disallow: /grounds/",
  "Sitemap: https://village.example/sitemap.xml",
  "",
].join("\n");

describe("the crawler's two files", () => {
  it("serves robots.txt as text: the standing rules and one Sitemap line on the address asked", async () => {
    const res = await get("/robots.txt");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/plain/);
    expect(res.headers["cache-control"]).toBe("public, max-age=3600");
    expect(res.body).toBe(STANDING_ROBOTS);
  });

  it("serves sitemap.xml as XML with the public pages on the address asked", async () => {
    const res = await get("/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/xml/);
    expect(res.headers["cache-control"]).toBe("public, max-age=3600");
    expect(res.body.startsWith(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`)).toBe(true);
    expect(res.body).toContain("  <url><loc>https://village.example/quests</loc></url>");
    expect(res.body).not.toContain("/network</loc>");
    expect(res.body).not.toContain("/investor</loc>");
    expect(res.body.endsWith("\n</urlset>\n")).toBe(true);
    // The pages a village serves before it has switched on a story page or a module, in the file's own order.
    const listed = Array.from(res.body.matchAll(/<loc>https:\/\/village\.example([^<]*)<\/loc>/g)).map((m) => m[1]);
    expect(listed).toEqual(["/", "/gratitude", "/governance", "/circles", "/roles", "/game-mechanics", "/exit-policy", "/quests"]);
  });

  it("writes no Sitemap line for a request that carried no address", () => {
    expect(standingRobots("")).not.toContain("Sitemap:");
    expect(standingRobots("").endsWith("Disallow: /grounds/\n")).toBe(true);
  });

  it("escapes the address it writes into sitemap.xml", () => {
    expect(sitemapXml(`https://a&b"c<d>.example`)).toContain("<loc>https://a&amp;b&quot;c&lt;d&gt;.example/quests</loc>");
  });
});
