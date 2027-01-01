/**
 * THE ADDRESS OF A MEMBER'S PRIVATE CIRCLE CALENDAR, on a village with no FRONTEND_URL.
 *
 * The real register() of server/routes/sessionCalendar.ts, asked over HTTP. The two library calls that take the
 * origin stand in for the database behind them and hand it back: making an address, through the real feedUrl, and
 * reading the feed. server/sessionCalendar.db.test.ts holds the same doors against a real schema.
 */
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { CIRCLE_FEED_PATH, FOLLOW_KEY_API, feedUrl } from "../../shared/sessionCalendar";
import { ODD_PROTOCOLS, ORDINARY_PROTOCOLS, forwardedHeaders } from "../testkit/forwardedProtocols";

const KEY = "a".repeat(64);

vi.mock("../lib/modules", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/modules")>()),
  requireModule: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock("../lib/sessionCalendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/sessionCalendar")>()),
  makeAddress: async (_pool: unknown, _who: unknown, origin: string) => ({ ok: true, value: feedUrl(origin, KEY) }),
  feedFor: async (_pool: unknown, _key: unknown, deps: { origin(): string }) => deps.origin(),
}));

import { register } from "./sessionCalendar";

let base = "";
let close: () => void = () => {};

beforeAll(async () => {
  const app = express();
  register(app, {
    authedUser: async () => ({ id: "m-ana", tokenVersion: 0 }),
    getPool: () => ({}),
    overLimit: async () => false,
    members: { byId: async () => null },
    circlesRepo: { all: () => [] },
    clientIp: () => "203.0.113.9",
    deploymentOrigin: () => "https://first-reached.example",
    projectName: () => "Village",
  } as unknown as Parameters<typeof register>[1]);
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  close = () => void server.close();
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => close());
beforeEach(() => vi.stubEnv("FRONTEND_URL", ""));
afterEach(() => vi.unstubAllEnvs());

const madeAddress = async (headers: Record<string, string>): Promise<string> => {
  const res = await fetch(base + FOLLOW_KEY_API, { method: "POST", headers }); // module-review-ok: the test client dialling its own in-process server on localhost
  expect(res.status).toBe(200);
  return ((await res.json()) as { url: string }).url;
};
const feedAddress = async (headers: Record<string, string>): Promise<string> => {
  const res = await fetch(`${base}${CIRCLE_FEED_PATH}?key=${KEY}`, { headers }); // module-review-ok: the test client dialling its own in-process server on localhost
  expect(res.status).toBe(200);
  return res.text();
};
const own = (scheme: string) => `${scheme}://${new URL(base).host}`;

describe("a private circle calendar's address", () => {
  it.each(ORDINARY_PROTOCOLS)("an ordinary X-Forwarded-Proto, %j, gives %s and the host asked", async (header, scheme) => {
    expect(await madeAddress(forwardedHeaders(header))).toBe(`${own(scheme)}${CIRCLE_FEED_PATH}?key=${KEY}`);
    expect(await feedAddress(forwardedHeaders(header))).toBe(own(scheme));
  });

  it.each(ODD_PROTOCOLS)("an odd X-Forwarded-Proto, %j, gives %s and the host asked, and nothing of the header", async (header, scheme) => {
    expect(await madeAddress(forwardedHeaders(header))).toBe(`${own(scheme)}${CIRCLE_FEED_PATH}?key=${KEY}`);
    expect(await feedAddress(forwardedHeaders(header))).toBe(own(scheme));
  });

  it("is FRONTEND_URL when that is set, whatever the request carries", async () => {
    vi.stubEnv("FRONTEND_URL", "https://village.example/");
    expect(await madeAddress({ "x-forwarded-proto": "ftp", "x-forwarded-host": "other.example" })).toBe(`https://village.example${CIRCLE_FEED_PATH}?key=${KEY}`);
  });

  it("takes nothing from X-Forwarded-Host", async () => {
    expect(await feedAddress({ "x-forwarded-proto": "https", "x-forwarded-host": "other.example" })).toBe(own("https"));
  });
});
