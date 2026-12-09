/**
 * The Pulse follows each line's module (the lead, 7 Dec 2026): a visitor reads a module's lines only
 * while it is public, a member while it is members or public, an admin from preview up. A line that
 * names no module is left as it was.
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModuleLifecycle } from "../../shared/modules";

const lifecycles: Record<string, ModuleLifecycle> = {};
vi.mock("../lib/modules", async (orig) => ({
  ...(await orig<typeof import("../lib/modules")>()),
  effectiveLifecycle: (id: string) => lifecycles[id] ?? "off",
}));

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { recordEvent } from "../lib/events";
import { register } from "./pulse";

type Handler = (req: any, res: any) => Promise<unknown>;
let db: TestDb;
let pool: mysql.Pool;
let handler: Handler;

async function pulseAs(reader: "visitor" | "member" | "admin"): Promise<string[]> {
  let body: any;
  const res: any = { status: () => res, json: (b: unknown) => ((body = b), res) };
  await handler({ reader }, res);
  return (body as Array<{ text: string }>).map((e) => e.text);
}

describe.skipIf(!testDbConfigured())("GET /api/game/pulse: each line follows its module's lifecycle", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
    const app: any = { get: (_path: string, h: Handler) => void (handler = h) };
    register(app, {
      getPool: () => pool,
      authedUser: async (req: any) => (req.reader === "visitor" ? null : { id: `u-${req.reader}` }),
      isAdmin: async (req: any) => req.reader === "admin",
    } as any);
  });
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    await pool.query("DELETE FROM health_events"); // module-review-ok: the suite clears its own scratch schema between cases
    await recordEvent(pool, { kind: "rite", text: "TEST a rite line", originModuleId: "rites" }, { throwOnFailure: true });
    await recordEvent(pool, { kind: "quest", text: "TEST a line with no module" }, { throwOnFailure: true });
  });

  it("members: a visitor does not get the line, a member does", async () => {
    lifecycles.rites = "members";
    expect(await pulseAs("visitor")).not.toContain("TEST a rite line");
    expect(await pulseAs("visitor")).toContain("TEST a line with no module");
    expect(await pulseAs("member")).toContain("TEST a rite line");
  });

  it("public: a visitor gets the line", async () => {
    lifecycles.rites = "public";
    expect(await pulseAs("visitor")).toContain("TEST a rite line");
  });

  it("preview: only an admin gets the line, and off reaches nobody", async () => {
    lifecycles.rites = "preview";
    expect(await pulseAs("member")).not.toContain("TEST a rite line");
    expect(await pulseAs("admin")).toContain("TEST a rite line");
    lifecycles.rites = "off";
    expect(await pulseAs("admin")).not.toContain("TEST a rite line");
  });

  describe("governance lines are governance content (the lead, 8 Dec 2026)", () => {
    beforeEach(async () => {
      await recordEvent(pool, { kind: "governance", text: "TEST an admin acted on a power this village holds" }, { throwOnFailure: true });
    });

    it("a visitor reads them only while governance is public", async () => {
      for (const lc of ["members", "preview", "off"] as const) {
        lifecycles.governance = lc;
        expect(await pulseAs("visitor"), `governance at ${lc}`).not.toContain("TEST an admin acted on a power this village holds");
        expect(await pulseAs("visitor"), "other lines stay").toContain("TEST a line with no module");
      }
      lifecycles.governance = "public";
      expect(await pulseAs("visitor")).toContain("TEST an admin acted on a power this village holds");
    });

    it("a member and an admin read them whatever governance's lifecycle, because many are written with it off", async () => {
      lifecycles.governance = "off";
      expect(await pulseAs("member")).toContain("TEST an admin acted on a power this village holds");
      expect(await pulseAs("admin")).toContain("TEST an admin acted on a power this village holds");
    });
  });
});
