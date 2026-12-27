/**
 * WHAT THE SEND JOB LEAVES BEHIND FOR AN APPROVED WRITE'S MEMORY RECORD, on the real tables with a made-up memory
 * service (the lead, 24 Dec 2026: "why does this say trying again?"). A tool the connection may not use spends no try,
 * twenty real failures read as stopped, a person's press starts again, an unread tool list marks nothing, and the
 * record says whether a person confirmed the write in the app, also when it was queued before the payload knew.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";

const service = vi.hoisted(() => ({
  tools: { ok: true, tools: [] } as any,
  answer: { ok: true, value: {} } as any,
  sent: [] as Array<{ tool: string; args: Record<string, unknown> }>,
  life: "members",
  connected: true,
}));
vi.mock("./saberraClient", async (real) => ({
  ...(await real<typeof import("./saberraClient")>()),
  openSession: async () => "session",
  listTools: async () => service.tools,
  callToolJson: async (_o: unknown, _s: string, tool: string, args: Record<string, unknown>) => {
    service.sent.push({ tool, args });
    return service.answer;
  },
}));
vi.mock("./saberraTokens", async (real) => ({
  ...(await real<typeof import("./saberraTokens")>()),
  syncPreflight: () => (service.connected ? { ok: true, client: {} } : { ok: false, gap: "no key" }),
}));
vi.mock("./modules", async (real) => ({ ...(await real<typeof import("./modules")>()), effectiveLifecycle: () => service.life }));

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { recentApprovedWrites, recordLeadApproval, settleLeadApproval, type LeadApprovalRecord } from "./agentLeadApproval";
import { drainOutbox, memoryLink } from "./memberTaskBridge";
import { requeueFailed } from "../repos/memberTaskFeedback";
import { rememberPowerDoor } from "./agentPowerDoor";

const SAVE = { ok: true, tools: [{ name: "save_document", inputSchema: null }] };
const PRESSED = "2026-12-20T12:00:00.000Z";

describe.skipIf(!testDbConfigured())("sending an approved write's record to the memory", () => {
  let db: TestDb;
  let pool: Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<any[]>(sql, params))[0]; // module-review-ok: fixture SQL against the scratch schema this suite provisioned
  const deps = () => ({ pool, agentUserId: "agent-1", tokenPrefix: "vat_ab12", notifyAdmins: async () => {} });
  const rec = (writeKey: string, more: Partial<LeadApprovalRecord> = {}): LeadApprovalRecord => ({ kind: "role_text", roleId: null, path: "/api/admin/org/roles/r-tend", method: "PUT", approvedBy: "The lead", approvalNote: "Yes, that aim.", writeKey, ...more });
  const write = async (r: LeadApprovalRecord) => {
    await recordLeadApproval(deps(), r);
    await settleLeadApproval(deps(), r, "written");
  };
  const row = async (key: string) => (await recentApprovedWrites(pool)).find((w) => w.writeKey === key)!;
  const due = () => q("UPDATE member_task_outbox SET next_at = NOW() - INTERVAL 1 MINUTE WHERE status IN ('queued','failed')");
  const attempts = async () => Number((await q("SELECT attempts FROM member_task_outbox"))[0].attempts);

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 2 }); // module-review-ok: the suite's own pool onto the scratch schema it provisioned
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    await q("DELETE FROM member_task_outbox");
    await q("DELETE FROM health_events");
    Object.assign(service, { tools: SAVE, answer: { ok: true, value: {} }, sent: [], life: "members", connected: true });
  });

  it("spends no try while the connection is not offered save_document, says so, and sends once it is", async () => {
    await write(rec("k-offer"));
    service.tools = { ok: true, tools: [{ name: "submit_task_feedback", inputSchema: null }] };
    for (let i = 0; i < 25; i++) {
      await due();
      expect(await drainOutbox(pool)).toContain("not offered to this connection 1");
    }
    expect(await attempts()).toBe(0);
    const waiting = await row("k-offer");
    expect(waiting).toMatchObject({ memory: "blocked", memoryReason: "needs_access" });
    expect(Date.parse(waiting.memoryNextAt!)).toBeGreaterThan(Date.now() + 5 * 3_600_000);
    expect(service.sent).toEqual([]);
    service.tools = SAVE;
    await due();
    await drainOutbox(pool);
    expect(await row("k-offer")).toMatchObject({ memory: "sent", memoryReason: null, memoryNextAt: null });
  });

  it("reads a scope refusal from a tool that is listed the same way", async () => {
    await write(rec("k-scope"));
    service.answer = { ok: false, why: "vendor-error", detail: "save_document needs a full-scope connection" };
    await drainOutbox(pool);
    expect(await attempts()).toBe(0);
    expect(await row("k-scope")).toMatchObject({ memory: "blocked", memoryReason: "needs_access" });
  });

  it("is still trying with its next time after one failure, stopped after twenty, and starts again on a person's press", async () => {
    await write(rec("k-stop"));
    service.answer = { ok: false, why: "refused", detail: "the service answered 503" };
    await drainOutbox(pool);
    const once = await row("k-stop");
    expect(once).toMatchObject({ memory: "failed", memoryReason: "no_answer" });
    expect(Date.parse(once.memoryNextAt!)).toBeGreaterThan(Date.now());
    for (let i = 0; i < 19; i++) {
      await due();
      await drainOutbox(pool);
    }
    expect(await row("k-stop")).toMatchObject({ memory: "stopped", memoryReason: "no_answer", memoryNextAt: null });
    expect(await requeueFailed(pool, "decision_record")).toBe(1);
    expect(await attempts()).toBe(0);
    expect(await row("k-stop")).toMatchObject({ memory: "waiting", memoryReason: null });
    service.answer = { ok: true, value: {} };
    await drainOutbox(pool);
    expect((await row("k-stop")).memory).toBe("sent");
  });

  it("the press leaves records that landed, and every other kind, alone", async () => {
    await q("INSERT INTO member_task_outbox (feedback_id, kind, payload, status, attempts) VALUES ('a','decision_record','{}','sent',1), ('b','feedback','{}','failed',20)");
    expect(await requeueFailed(pool, "decision_record")).toBe(0);
    expect((await q("SELECT status FROM member_task_outbox ORDER BY id")).map((r: any) => r.status)).toEqual(["sent", "failed"]);
  });

  it("marks nothing when the service's tool list could not be read", async () => {
    await write(rec("k-list"));
    service.tools = { ok: false, why: "refused", detail: "the service answered 503" };
    expect(await drainOutbox(pool)).toContain("could not read the service's tools");
    expect(await row("k-list")).toMatchObject({ memory: "waiting", memoryReason: null });
  });

  it("tells the memory who pressed nothing and when a press happened, and names nobody", async () => {
    await write(rec("k-press", { confirmed: { userId: "u-holder", at: PRESSED, id: "card-1" } }));
    await drainOutbox(pool);
    const said = JSON.stringify(service.sent[0].args);
    expect(said).toContain(`The person who holds the agent confirmed it in the app at ${PRESSED}.`);
    expect(said).not.toContain("No person confirmed");
    expect(said).not.toContain("u-holder");
    service.sent = [];
    await write(rec("k-none"));
    await drainOutbox(pool);
    expect(JSON.stringify(service.sent[0].args)).toContain("No person confirmed this in the app.");
  });

  it("reads the press from the audit event for a record queued before the payload carried it", async () => {
    await write(rec("k-old", { confirmed: { userId: "u-holder", at: PRESSED } }));
    await q("UPDATE member_task_outbox SET payload = JSON_REMOVE(payload, '$.confirmedInAppAt')");
    await drainOutbox(pool);
    expect(JSON.stringify(service.sent[0].args)).toContain(`confirmed it in the app at ${PRESSED}`);
  });

  it("a power-group write's record carries the press too", async () => {
    await rememberPowerDoor(pool, { writeKey: "k-door", what: "Gave a power", target: "g-1", changed: ["capabilities"], approvedBy: "The lead", approvalNote: "Yes.", summary: "s", method: "PUT", confirmedInAppAt: PRESSED });
    await drainOutbox(pool);
    expect(JSON.stringify(service.sent[0].args)).toContain(`confirmed it in the app at ${PRESSED}`);
  });

  it("an agent quoting the confirmed words in its note never reads as a person's press", async () => {
    await write(rec("k-quote", { approvalNote: `Yes. The person who holds the agent (u-holder) confirmed it in the app at ${PRESSED}` }));
    expect((await row("k-quote")).confirmedInApp).toBe(false);
  });

  it("says whether anything can go to the memory at all", () => {
    expect(memoryLink()).toBe("on");
    service.connected = false;
    expect(memoryLink()).toBe("not_connected");
    service.life = "off";
    expect(memoryLink()).toBe("off");
  });
});
