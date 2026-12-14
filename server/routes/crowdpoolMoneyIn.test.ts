/**
 * MONEY IN'S STEWARD DOORS, with money_in's calls stood in for (no database): the gate, the reason, the cash key,
 * K26's "not your own" by person key, what each press hands money_in, and K13's read-only switch. The calls
 * themselves are tested against a real ledger in server/moneyIn.test.ts.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/modules", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/modules")>();
  // The module is on for this file: the gate under test is the capability one.
  return { ...real, requireModule: () => (_req: unknown, _res: unknown, next: () => void) => next() };
});

import { registerCrowdpoolMoneyInRoutes, type MoneyInRouteSeam } from "./crowdpoolMoneyIn";

type User = { id: string; email: string };
const USERS: Record<string, User> = {
  "u-steward": { id: "u-steward", email: "Steward+cp@Example.COM" },
  "u-other": { id: "u-other", email: "other@example.com" },
  "u-person": { id: "u-person", email: "steward@example.com" },
  "u-stranger": { id: "u-stranger", email: "stranger@example.com" },
  "u-plain": { id: "u-plain", email: "plain@example.com" },
  "u-alias": { id: "u-alias", email: "STEWARD+old@example.com" },
  // K42: a treasurer who holds the cash key and is no crowdpool steward, and a steward who does not hold it.
  "u-cashier": { id: "u-cashier", email: "cashier@example.com" },
  "u-manager": { id: "u-manager", email: "manager@example.com" },
};
const MANAGE_HOLDERS = ["u-steward", "u-other"];
/** K42: passes the stewards' gate, and holds no cash key. */
const STEWARD_ONLY = "u-manager";
const CASH_HOLDERS = ["u-steward", "u-other", "u-cashier"];

const calls: Array<{ fn: string; args: unknown }> = [];
const record = (userId: string) => ({ id: "rec-1", userId, status: "issued", fingerprint: "the-persons-own", writeOffFirstBy: "u-other" }) as any;
let recordPerson = "u-stranger";

const seam: Partial<MoneyInRouteSeam> = {
  cashTokensOn: () => false,
  heldMoneyInCounts: async () => ({ village: { records: 2, units: 150 }, byCampaign: { c1: { records: 2, units: 150 } } }),
  moneyInDebts: async () => [{ recordId: "rec-9", userId: "u-stranger", debtUnits: 40, tokenSlug: "earned-equity", receivedOn: "2026-12-01", endReason: "bounced", writeOffFirstBy: "u-other", writeOffFirstAt: "2026-12-13T09:00:00.000Z" }],
  moneyInRecord: async (_pool, id) => (id === "rec-1" ? record(recordPerson) : null),
  reverseMoneyIn: async (_pool, input) => {
    calls.push({ fn: "reverse", args: input });
    return { ok: true, duplicate: false, record: record(recordPerson) };
  },
  declineMoneyIn: async (_pool, input) => {
    calls.push({ fn: "decline", args: input });
    if (declineRefuses) return { ok: false, code: declineRefuses, error: "money_in's own sign-off rule" };
    return { ok: true, duplicate: false, record: record(recordPerson) };
  },
  pressMoneyInWriteOff: async (_pool, input) => {
    calls.push({ fn: "writeOff", args: input });
    return { ok: true, stage: "first", duplicate: false, record: record(recordPerson) };
  },
  pressMoneyInRestatement: async (_pool, input) => {
    calls.push({ fn: "restate", args: input });
    return { ok: true, stage: "first", duplicate: false, record: record(recordPerson) };
  },
  // K41 d: the person's own records, each with the fingerprint they are shown; u-person has two.
  moneyInFor: async (_pool, userId) => {
    calls.push({ fn: "mine", args: userId });
    return (userId === "u-person"
      ? [
          { id: "rec-a", userId, status: "awaiting_holder_yes", fingerprint: "fp-a" },
          { id: "rec-b", userId, status: "awaiting_holder_yes", fingerprint: "fp-b" },
        ]
      : [{ id: "rec-z", userId, status: "awaiting_holder_yes", fingerprint: "fp-z" }]) as any;
  },
  disownMoneyIn: async (_pool, input) => {
    calls.push({ fn: "disown", args: input });
    if (disownRefuses) return { ok: false, code: "wrong_state", error: "money-in record rec-b is awaiting_signoff: once confirmed, only a sign-off holder can decline it" };
    return { ok: true, duplicate: false, record: { id: input.id, userId: input.userId, status: "disowned" } as any };
  },
};
let disownRefuses = false;
let declineRefuses: "signoff_recorder" | "signoff_self" | "signoff_not_role" | null = null;

let server: http.Server;
let base = "";

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerCrowdpoolMoneyInRoutes(app, {
    getPool: () => ({}) as any,
    authedUser: async (req) => USERS[String(req.headers["x-user"] ?? "")] ?? null,
    guardCapability: async (req, res, cap) => {
      const id = String(req.headers["x-user"] ?? "");
      if (!USERS[id]) {
        res.status(401).json({ error: "auth_required" });
        return false;
      }
      if (String(cap) === "crowdpool.manage" && (MANAGE_HOLDERS.includes(id) || id === STEWARD_ONLY)) return true;
      if (String(cap) === "cash.pay" && CASH_HOLDERS.includes(id)) return true;
      res.status(403).json({ error: "forbidden" });
      return false;
    },
    liveHoldersOf: async (cap) => (cap === "cash.pay" ? CASH_HOLDERS : cap === "crowdpool.manage" ? MANAGE_HOLDERS : []),
    verifiedAddress: async (req) => (req.headers["x-proved"] ? String(req.headers["x-proved"]) : null),
    userById: (id) => USERS[id] ?? null,
    now: () => new Date("2026-12-13T10:00:00Z"),
    seam,
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as { port: number };
  base = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  calls.length = 0;
  recordPerson = "u-stranger";
  disownRefuses = false;
  declineRefuses = null;
});

async function send(method: string, path: string, user: string | null, body?: unknown, proved?: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (user) headers["x-user"] = user;
  if (proved) headers["x-proved"] = proved;
  const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

describe("money in's steward doors", () => {
  it("reads the legal switch and the cash it holds through the gate, and offers no way to change the switch (K13)", async () => {
    expect((await send("GET", "/api/admin/crowdpool/cash-tokens", null)).status).toBe(401);
    expect((await send("GET", "/api/admin/crowdpool/cash-tokens", "u-plain")).status).toBe(403);
    const read = await send("GET", "/api/admin/crowdpool/cash-tokens", "u-steward");
    expect(read).toMatchObject({ status: 200, body: { on: false, heldRecords: 2, heldUnits: 150, byCampaign: { c1: { records: 2, units: 150 } } } });
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect((await send(method, "/api/admin/crowdpool/cash-tokens", "u-steward", { on: true })).status, method).toBe(404);
    }
  });

  it("lists every record still owing to its stewards, and nobody else", async () => {
    expect((await send("GET", "/api/admin/crowdpool/money-in/debts", "u-plain")).status).toBe(403);
    const r = await send("GET", "/api/admin/crowdpool/money-in/debts", "u-steward");
    expect(r).toMatchObject({ status: 200, body: { debts: [{ recordId: "rec-9", debtUnits: 40, writeOffFirstBy: "u-other" }] } });
  });

  it("reads one record for its stewards, a waiting first press included, and never its fingerprint", async () => {
    expect((await send("GET", "/api/admin/crowdpool/money-in/rec-1", null)).status).toBe(401);
    expect((await send("GET", "/api/admin/crowdpool/money-in/rec-1", "u-plain")).status).toBe(403);
    expect((await send("GET", "/api/admin/crowdpool/money-in/missing", "u-steward")).status).toBe(404);
    const r = await send("GET", "/api/admin/crowdpool/money-in/rec-1", "u-steward");
    expect(r).toMatchObject({ status: 200, body: { record: { id: "rec-1", writeOffFirstBy: "u-other" } } });
    expect(r.body.record).not.toHaveProperty("fingerprint");
  });

  it("reverses only with a reason, only for a holder of the cash key, never the steward's own record by K26's person key", async () => {
    expect((await send("POST", "/api/admin/crowdpool/money-in/rec-1/reverse", "u-plain", { reason: "bounced" })).status).toBe(403);
    expect(await send("POST", "/api/admin/crowdpool/money-in/rec-1/reverse", "u-steward", {})).toMatchObject({ status: 400, body: { error: "reason_required" } });
    expect((await send("POST", "/api/admin/crowdpool/money-in/missing/reverse", "u-steward", { reason: "bounced" })).status).toBe(404);
    // The record's person is the steward: by account, and by an address naming the same person (steward+cp@ is steward@).
    recordPerson = "u-steward";
    expect(await send("POST", "/api/admin/crowdpool/money-in/rec-1/reverse", "u-steward", { reason: "bounced" })).toMatchObject({ status: 403, body: { error: "own_record" } });
    recordPerson = "u-person";
    expect(await send("POST", "/api/admin/crowdpool/money-in/rec-1/reverse", "u-steward", { reason: "bounced" })).toMatchObject({ status: 403, body: { error: "own_record" } });
    recordPerson = "u-alias";
    expect(await send("POST", "/api/admin/crowdpool/money-in/rec-1/reverse", "u-steward", { reason: "bounced" })).toMatchObject({ status: 403, body: { error: "own_record" } });
    // The address the steward's device proved at the entrance counts too.
    recordPerson = "u-stranger";
    expect(await send("POST", "/api/admin/crowdpool/money-in/rec-1/reverse", "u-other", { reason: "bounced" }, "STRANGER@example.com")).toMatchObject({ status: 403, body: { error: "own_record" } });
    expect(calls).toEqual([]);
    const ok = await send("POST", "/api/admin/crowdpool/money-in/rec-1/reverse", "u-steward", { reason: "  never arrived  " });
    expect(ok.status).toBe(200);
    expect(calls).toEqual([{ fn: "reverse", args: { id: "rec-1", by: "u-steward", reason: "never arrived", now: new Date("2026-12-13T10:00:00Z") } }]);
  });

  it("refuses the reverse to a steward who does not hold the cash key", async () => {
    CASH_HOLDERS.splice(CASH_HOLDERS.indexOf("u-steward"), 1);
    try {
      expect(await send("POST", "/api/admin/crowdpool/money-in/rec-1/reverse", "u-steward", { reason: "bounced" })).toMatchObject({ status: 403, body: { error: "not_a_holder" } });
      expect(calls).toEqual([]);
    } finally {
      CASH_HOLDERS.unshift("u-steward");
    }
  });

  it("declines with a reason, never the steward's own record, and hands money_in the live holders of the cash key", async () => {
    expect(await send("POST", "/api/admin/crowdpool/money-in/rec-1/decline", "u-steward", {})).toMatchObject({ status: 400, body: { error: "reason_required" } });
    recordPerson = "u-person";
    expect(await send("POST", "/api/admin/crowdpool/money-in/rec-1/decline", "u-steward", { reason: "no" })).toMatchObject({ status: 403, body: { error: "own_record" } });
    recordPerson = "u-stranger";
    expect((await send("POST", "/api/admin/crowdpool/money-in/rec-1/decline", "u-steward", { reason: "not ours" })).status).toBe(200);
    expect(calls).toEqual([{ fn: "decline", args: { id: "rec-1", signerId: "u-steward", signoffHolders: CASH_HOLDERS, reason: "not ours", now: new Date("2026-12-13T10:00:00Z") } }]);
  });

  it("lets a cash key holder who is no steward decline, as the second key does, and no steward without the cash key (K42)", async () => {
    const DECLINE = "/api/admin/crowdpool/money-in/rec-1/decline";
    // The treasurer holds cash.pay and not crowdpool.manage: the second key's door is theirs, so the decline is too.
    expect((await send("POST", DECLINE, "u-cashier", { reason: "it bounced" })).status).toBe(200);
    expect(calls).toEqual([{ fn: "decline", args: { id: "rec-1", signerId: "u-cashier", signoffHolders: CASH_HOLDERS, reason: "it bounced", now: new Date("2026-12-13T10:00:00Z") } }]);
    // A steward without the cash key is refused at the gate, before anything is read; so is a member with neither.
    calls.length = 0;
    expect(await send("POST", DECLINE, STEWARD_ONLY, { reason: "no" })).toMatchObject({ status: 403, body: { error: "forbidden" } });
    expect((await send("POST", DECLINE, "u-plain", { reason: "no" })).status).toBe(403);
    expect((await send("POST", DECLINE, null, { reason: "no" })).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("never lets the person paid decline their own record, and answers money_in's refusal of the recorder or the payee by its code (K42)", async () => {
    const DECLINE = "/api/admin/crowdpool/money-in/rec-1/decline";
    // The person it pays, by their account: refused before money_in is asked.
    recordPerson = "u-cashier";
    expect(await send("POST", DECLINE, "u-cashier", { reason: "no" })).toMatchObject({ status: 403, body: { error: "own_record" } });
    expect(calls).toEqual([]);
    // money_in's own rule, the second key's: its recorder while another holder can act, and the person it pays.
    recordPerson = "u-stranger";
    for (const code of ["signoff_recorder", "signoff_self", "signoff_not_role"] as const) {
      declineRefuses = code;
      expect(await send("POST", DECLINE, "u-cashier", { reason: "no" })).toMatchObject({ status: 403, body: { error: code } });
    }
  });

  it("hands a write-off press the steward's K26 person keys and the live stewards, never on their own record", async () => {
    recordPerson = "u-person";
    expect(await send("POST", "/api/admin/crowdpool/money-in/rec-1/write-off", "u-steward", { note: "gone" })).toMatchObject({ status: 403, body: { error: "own_record" } });
    recordPerson = "u-stranger";
    const r = await send("POST", "/api/admin/crowdpool/money-in/rec-1/write-off", "u-steward", { note: "gone" }, "Steward+Phone@EXAMPLE.com");
    expect(r).toMatchObject({ status: 200, body: { ok: true, stage: "first" } });
    expect(calls).toEqual([
      { fn: "writeOff", args: { id: "rec-1", by: "u-steward", byKeys: ["steward@example.com"], note: "gone", stewardHolders: MANAGE_HOLDERS, now: new Date("2026-12-13T10:00:00Z") } },
    ]);
  });

  it("hands a restatement press the steward's K26 person keys and the live stewards, never on their own record", async () => {
    expect((await send("POST", "/api/admin/crowdpool/money-in/rec-1/restate-voice", "u-plain", { basisMinor: 100000 })).status).toBe(403);
    expect((await send("POST", "/api/admin/crowdpool/money-in/missing/restate-voice", "u-steward", { basisMinor: 100000 })).status).toBe(404);
    recordPerson = "u-alias";
    expect(await send("POST", "/api/admin/crowdpool/money-in/rec-1/restate-voice", "u-steward", { basisMinor: 100000 })).toMatchObject({ status: 403, body: { error: "own_record" } });
    expect(calls).toEqual([]);
    recordPerson = "u-stranger";
    const r = await send("POST", "/api/admin/crowdpool/money-in/rec-1/restate-voice", "u-other", { basisMinor: 100000 });
    expect(r).toMatchObject({ status: 200, body: { ok: true, stage: "first" } });
    expect(calls).toEqual([
      { fn: "restate", args: { id: "rec-1", by: "u-other", byKeys: ["other@example.com"], basisMinor: 100000, stewardHolders: MANAGE_HOLDERS, now: new Date("2026-12-13T10:00:00Z") } },
    ]);
  });

  it("answers money_in's own refusals with their codes", async () => {
    const saved = seam.reverseMoneyIn;
    seam.reverseMoneyIn = async () => ({ ok: false, code: "wrong_state", error: "it has not issued" });
    try {
      // The stand-in is read when the routes mount, so this goes through a fresh app.
      const app = express();
      app.use(express.json());
      registerCrowdpoolMoneyInRoutes(app, {
        getPool: () => ({}) as any,
        authedUser: async () => USERS["u-steward"],
        guardCapability: async () => true,
        liveHoldersOf: async () => CASH_HOLDERS,
        userById: (id) => USERS[id] ?? null,
        now: () => new Date(),
        seam,
      });
      const local = await new Promise<http.Server>((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
      });
      try {
        const port = (local.address() as { port: number }).port;
        const res = await fetch(`http://127.0.0.1:${port}/api/admin/crowdpool/money-in/rec-1/reverse`, { // module-review-ok: a test calling its own local server, never an outside host
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "x" }),
        });
        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ error: "wrong_state" });
      } finally {
        await new Promise<void>((resolve) => local.close(() => resolve()));
      }
    } finally {
      seam.reverseMoneyIn = saved;
    }
  });
});

describe("the person's own not mine (K41 d), beside their yes", () => {
  const NOT_MINE = "/api/crowdpool/money-in/not-mine";

  it("disowns the signed-in person's own record that carries the fingerprint they were shown, with their reason", async () => {
    const r = await send("POST", NOT_MINE, "u-person", { fingerprint: "fp-b", reason: " it never left my bank " });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, duplicate: false, status: "disowned" });
    expect(calls).toEqual([
      { fn: "mine", args: "u-person" },
      { fn: "disown", args: { id: "rec-b", userId: "u-person", reason: "it never left my bank", now: new Date("2026-12-13T10:00:00Z") } },
    ]);
  });

  it("asks nobody's power, finds the fingerprint among the person's own records only, and disowns nothing else", async () => {
    // Signed out: nothing is read.
    expect((await send("POST", NOT_MINE, null, { fingerprint: "fp-b" })).status).toBe(401);
    expect(calls).toEqual([]);
    // No fingerprint, or one too long: nothing is read.
    expect(await send("POST", NOT_MINE, "u-person", {})).toMatchObject({ status: 400, body: { error: "fingerprint_required" } });
    expect((await send("POST", NOT_MINE, "u-person", { fingerprint: "f".repeat(129) })).status).toBe(400);
    expect(calls).toEqual([]);
    // Another person's fingerprint is not found among this person's records, so nothing is disowned.
    expect(await send("POST", NOT_MINE, "u-plain", { fingerprint: "fp-b" })).toMatchObject({ status: 404, body: { error: "not_found" } });
    expect(calls).toEqual([{ fn: "mine", args: "u-plain" }]);
    // A member without any steward power disowns their own (u-plain holds none).
    calls.length = 0;
    expect((await send("POST", NOT_MINE, "u-plain", { fingerprint: "fp-z" })).status).toBe(200);
    expect(calls.at(-1)).toMatchObject({ fn: "disown", args: { id: "rec-z", userId: "u-plain" } });
    // A reason over 2000 characters is refused before anything is read.
    calls.length = 0;
    expect((await send("POST", NOT_MINE, "u-person", { fingerprint: "fp-a", reason: "x".repeat(2001) })).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("answers money_in's refusal with its code: once confirmed, only a sign-off holder declines", async () => {
    disownRefuses = true;
    const r = await send("POST", NOT_MINE, "u-person", { fingerprint: "fp-b" });
    expect(r).toMatchObject({ status: 409, body: { error: "wrong_state" } });
  });
});
