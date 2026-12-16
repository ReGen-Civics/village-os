/**
 * THE CROWDPOOL PAGE'S MEMBERSHIP CALLS, with the signing stood in for (no database): who may call, the shape MEMBER's
 * page reads (client/src/components/crowdpool/api.ts MembershipRead), and that only the version on the page now is
 * signed. The signing itself is tested against a real database in server/moneyInVoice.test.ts.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/modules", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/modules")>();
  // The module is on for this file: what is under test is the member's own door.
  return { ...real, requireModule: () => (_req: unknown, _res: unknown, next: () => void) => next() };
});

import { letterSourceFrom } from "../../shared/membershipLetter";
import { currentLetter } from "../lib/membershipLetter";
import { registerCrowdpoolMembershipRoutes } from "./crowdpoolMembership";

const SOURCE = letterSourceFrom({ project: { name: "Test Village", commitmentName: "membership agreement" }, currency: { name: "Seeds" } }, null);
const LETTER = currentLetter(SOURCE);
const signedBy = new Map<string, string>();
const signings: Array<{ userId: string; version: string }> = [];

let server: http.Server;
let base = "";

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerCrowdpoolMembershipRoutes(app, {
    getPool: () => ({}) as any,
    authedUser: async (req) => (req.headers["x-user"] ? { id: String(req.headers["x-user"]) } : null),
    letterSource: () => SOURCE,
    now: () => new Date("2026-12-13T10:00:00Z"),
    signed: async (userId) => signedBy.has(userId),
    sign: async ({ userId, letter }) => {
      const duplicate = signedBy.get(userId) === letter.version;
      if (!duplicate) {
        signedBy.set(userId, letter.version);
        signings.push({ userId, version: letter.version });
      }
      return { duplicate };
    },
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  signedBy.clear();
  signings.length = 0;
});

async function send(method: string, path: string, user: string | null, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (user) headers["x-user"] = user;
  const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

describe("the crowdpool page's membership calls", () => {
  it("reads whether the member signed the current letter, with its version and page", async () => {
    expect(await send("GET", "/api/crowdpool/membership", "u-1")).toEqual({
      status: 200,
      body: { signed: false, agreement: { version: LETTER.version, url: "/love-letter" } },
    });
    signedBy.set("u-1", LETTER.version);
    expect((await send("GET", "/api/crowdpool/membership", "u-1")).body).toMatchObject({ signed: true, agreement: { version: LETTER.version } });
  });

  it("answers 401 to somebody signed out, and signs nothing", async () => {
    expect((await send("GET", "/api/crowdpool/membership", null)).status).toBe(401);
    expect(await send("POST", "/api/crowdpool/membership/sign", null, { version: LETTER.version })).toMatchObject({ status: 401, body: { error: "auth_required" } });
    expect(signings).toEqual([]);
  });

  it("signs the current letter once, and says so on the next read", async () => {
    const first = await send("POST", "/api/crowdpool/membership/sign", "u-2", { version: LETTER.version });
    expect(first).toEqual({ status: 200, body: { signed: true, agreement: { version: LETTER.version, url: "/love-letter" }, duplicate: false } });
    expect((await send("POST", "/api/crowdpool/membership/sign", "u-2", { version: LETTER.version })).body).toMatchObject({ signed: true, duplicate: true });
    expect(signings).toEqual([{ userId: "u-2", version: LETTER.version }]);
    expect((await send("GET", "/api/crowdpool/membership", "u-2")).body).toMatchObject({ signed: true });
  });

  it("refuses a signature on a letter that has changed since the page was drawn", async () => {
    const stale = "lv-0000000000000000";
    expect(stale).not.toBe(LETTER.version);
    expect(await send("POST", "/api/crowdpool/membership/sign", "u-3", { version: stale })).toEqual({
      status: 409,
      body: { error: "letter_changed", agreement: { version: LETTER.version, url: "/love-letter" } },
    });
    expect(signings).toEqual([]);
  });

  it("refuses a version that is not a letter's", async () => {
    for (const version of [undefined, "", "1", "lv-xyz", 7]) {
      expect((await send("POST", "/api/crowdpool/membership/sign", "u-4", { version })).status, String(version)).toBe(400);
    }
    expect(signings).toEqual([]);
  });
});
