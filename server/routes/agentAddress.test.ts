/**
 * THE ADDRESS A VILLAGE GIVES AN AGENT (ownAddress, server/lib/requestOrigin.ts), with no database: FRONTEND_URL as
 * it is written when a village sets one, or else the address the request came in on, whose scheme is the shared
 * reading's (server/lib/requestScheme.ts).
 *
 *   the connector   asked over HTTP: the sign-in address its 401 hands out, and which pages it answers
 *   the other three the agent sign-in, the Your agent panel's setup and the map brief, read off their source, because
 *                   each stands behind a whole village or its database
 */
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ownAddress } from "../lib/requestOrigin";
import { ODD_PROTOCOLS, ORDINARY_PROTOCOLS, forwardedHeaders } from "../testkit/forwardedProtocols";
import { register as registerAgentMcpRoutes } from "./agentMcp";

let base = "";
let close: () => void = () => {};

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.get("/own", (req, res) => { res.type("text/plain").send(ownAddress(req)); });
  const deps = {
    // Nobody's token opens anything here, so a page the connector answers reads 401 and one it turns away reads 403.
    resolveAgent: async (_req: express.Request, res: express.Response) => { res.status(401).json({ error: "invalid_token" }); return null; },
    getPool: () => { throw new Error("no database in this test"); },
    confirmSecret: "a-secret-for-this-test-only-0123456789", // module-review-ok: a throwaway value for a stand-in server
    villageName: () => "Example Village",
    port: () => 0,
  };
  registerAgentMcpRoutes(app, deps as unknown as Parameters<typeof registerAgentMcpRoutes>[1]);
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  close = () => void server.close();
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => close());
beforeEach(() => vi.stubEnv("FRONTEND_URL", ""));
afterEach(() => vi.unstubAllEnvs());

const CASES = [...ORDINARY_PROTOCOLS, ...ODD_PROTOCOLS];
const own = (scheme: string) => `${scheme}://${new URL(base).host}`;
const ask = async (headers: Record<string, string>) => (await fetch(`${base}/own`, { headers })).text(); // module-review-ok: the test client dialling its own in-process server
const connector = (headers: Record<string, string>) => // module-review-ok: the test client dialling its own in-process server
  fetch(`${base}/api/agent/v1/mcp`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) });
const metadata = (origin: string) => `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`;

describe("ownAddress", () => {
  it.each(CASES)("with no FRONTEND_URL and X-Forwarded-Proto %j: %s and the host asked", async (header, scheme) => {
    expect(await ask(forwardedHeaders(header))).toBe(own(scheme));
  });

  it("is FRONTEND_URL as it is written, without a closing slash, whatever the request says", async () => {
    for (const [set, said] of [["https://village.example.org", "https://village.example.org"], ["https://village.example.org/", "https://village.example.org"], ["http://village.example.org:8080", "http://village.example.org:8080"]]) {
      vi.stubEnv("FRONTEND_URL", set);
      for (const [header] of CASES) expect(await ask(forwardedHeaders(header)), `${set} ${header}`).toBe(said);
    }
  });
});

describe("the connector", () => {
  it.each(CASES)("hands out its sign-in address at the address asked, X-Forwarded-Proto %j: %s", async (header, scheme) => {
    const r = await connector(forwardedHeaders(header));
    expect([r.status, r.headers.get("www-authenticate")]).toEqual([401, metadata(own(scheme))]);
  });

  it("hands it out at FRONTEND_URL when a village sets one", async () => {
    vi.stubEnv("FRONTEND_URL", "https://village.example.org/");
    expect((await connector({ "x-forwarded-proto": "https" })).headers.get("www-authenticate")).toBe(metadata("https://village.example.org"));
  });

  it("answers its own site's page at the scheme the visitor came by, and turns another site's away", async () => {
    const asked = new URL(base).host;
    expect((await connector({ "x-forwarded-proto": "https", origin: `https://${asked}` })).status).toBe(401);
    expect((await connector({ origin: `http://${asked}` })).status).toBe(401);
    for (const origin of ["https://other.example", `https://${asked}.other.example`]) expect((await connector({ "x-forwarded-proto": "https", origin })).status, origin).toBe(403);
  });

  it("with FRONTEND_URL set, answers a page there and a page at the address the connection names, and no other", async () => {
    vi.stubEnv("FRONTEND_URL", "https://village.example.org");
    const asked = new URL(base).host;
    const status = async (origin: string) => (await connector({ "x-forwarded-proto": "https", origin })).status;
    expect(await status("https://village.example.org")).toBe(401);
    expect(await status(`http://${asked}`)).toBe(401);
    expect(await status(`https://${asked}`)).toBe(403);
    expect(await status("https://other.example")).toBe(403);
  });
});

describe("the three places read off their source", () => {
  const read = (file: string) => fs.readFileSync(path.join(__dirname, "..", file), "utf8").replace(/\r\n/g, "\n");

  it("the agent sign-in takes ownAddress as its origin", () => {
    expect(/registerAgentOAuthRoutes\(app, \{[\s\S]*?\n {4}\}\);/.exec(read("index.ts"))?.[0] ?? "").toContain("\n      origin: ownAddress,\n");
  });

  it("the Your agent panel's setup answers with ownAddress", () => {
    expect(/app\.get\("\/api\/agent\/setup"[\s\S]*?openapiUrl/.exec(read("index.ts"))?.[0] ?? "").toContain("const origin = ownAddress(req);");
  });

  it("the map brief and its review link are written at ownAddress", () => {
    const map = read("routes/agentMap.ts");
    expect(map).toContain("const origin = ownAddress(req);");
    expect(map).toContain("reviewUrl: `${ownAddress(req)}/map`");
    expect(map).not.toMatch(/req\.protocol|x-forwarded/i);
  });
});
