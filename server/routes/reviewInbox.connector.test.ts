/**
 * THE INBOX'S RE-READ KEEPS THE CONNECTOR'S MARK (30 Nov 2026, Rye's "Go with the rest of your suggestions").
 *
 * The deciders' list re-reads every queue as the person asking, over the loopback. A request that came through the
 * connector now re-reads each queue carrying `x-village-connector`, and a queue that carries applicant data (the
 * applicant doors' list, or the connector's own applicant rules) is not read at all until the Anchor records its
 * approval of AI agents. A person's own read is exactly as it was. No database here: the approval reads as not
 * recorded, which is the state this test needs.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applicantReadClosed, directReadFrom, register } from "./reviewInbox";
import { DEFAULT_AGENT_ADMIN_PATHS, alwaysAPerson } from "../../shared/agentAdmin";
import { INBOX_READS } from "../../shared/reviewInbox";

describe("the review inbox, read through the connector", () => {
  let server: http.Server;
  let port = 0;
  /** Every queue read that reached a route, with whether it carried the connector's mark. */
  const seen: Array<{ path: string; connector: boolean }> = [];
  /** The holder's reach this case gives the connector, built by the route's own rule. */
  let reach = { fullAccess: true, readsOpen: true };

  beforeAll(async () => {
    const app = express();
    // Every queue answers an empty 200 and records who asked; the inbox's own route is registered after them.
    app.use((req, res, next) => {
      if (req.path === "/api/admin/review/inbox") return next();
      seen.push({ path: req.path, connector: !!req.headers["x-village-connector"] });
      res.json({});
    });
    register(app, {
      authedUser: async (req: any) => (req.headers.authorization ? { id: "u-holder" } : null),
      overLimit: async () => false,
      isAdmin: async () => true,
      clientIp: () => null,
      port: () => port,
      isMember: async () => true,
      blockedDrafts: async () => new Map(),
      directRead: async () => directReadFrom(DEFAULT_AGENT_ADMIN_PATHS, "u-holder", { applicantDataOpen: false, ...reach }),
    } as any);
    server = http.createServer(app);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as { port: number }).port;
  });

  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
  });

  const inbox = async (headers: Record<string, string>) => {
    seen.length = 0;
    const res = await fetch(`http://127.0.0.1:${port}/api/admin/review/inbox`, { headers: { authorization: "Bearer person", ...headers } }); // module-review-ok: a test calling its own local server, never an outside host
    return { status: res.status, body: (await res.json()) as any };
  };

  const APPLICANT_READS = ["/api/admin/open-proposals", "/api/governance/waiting-on-me", "/api/admin/letter-drafts"];

  it("through the connector: every queue read carries the mark, and no applicant queue is read before the approval", async () => {
    reach = { fullAccess: true, readsOpen: true };
    const r = await inbox({ "x-village-connector": "1" });
    expect(r.status).toBe(200);
    expect(seen.length).toBeGreaterThan(0);
    for (const s of seen) expect(s.connector, s.path).toBe(true);
    for (const p of APPLICANT_READS) expect(seen.map((s) => s.path), p).not.toContain(p);
    // Refused, never empty: the desk's section says it was not this reader's to read.
    expect(r.body.sections.find((s: any) => s.source === "open")?.state).not.toBe("ok");
  });

  it("through the connector: a queue the connector could not read directly is never read, by its own rule", async () => {
    // Full access and reads open: still nothing the floor keeps (money, erasure, the agent accounts) is read.
    reach = { fullAccess: true, readsOpen: true };
    await inbox({ "x-village-connector": "1" });
    const read = new Set(seen.map((s) => s.path));
    const floored = INBOX_READS.map((r) => r.path).filter((p) => alwaysAPerson("GET", p, null, { applicantDataOpen: false }));
    expect(floored.length).toBeGreaterThan(0);
    for (const p of floored) expect(read.has(p), p).toBe(false);
    expect(read.has("/api/review/queue")).toBe(true);
    // The village's shipped list alone, no full access: only what that list opens.
    reach = { fullAccess: false, readsOpen: false };
    const r = await inbox({ "x-village-connector": "1" });
    const allowed = directReadFrom(DEFAULT_AGENT_ADMIN_PATHS, "u-holder", { applicantDataOpen: false, fullAccess: false, readsOpen: false });
    for (const s of seen) expect(allowed(s.path).ok, s.path).toBe(true);
    for (const p of INBOX_READS.map((x) => x.path).filter((p) => !allowed(p).ok)) expect(seen.map((s) => s.path), p).not.toContain(p);
    // Refused, never empty: no section the connector could not read says "ok".
    for (const sec of r.body.sections) if (!INBOX_READS.some((x) => x.sources.includes(sec.source) && allowed(x.path).ok)) expect(sec.state, sec.source).not.toBe("ok");
    reach = { fullAccess: true, readsOpen: true };
  });

  it("through the connector: the forms queue is read with no approval recorded, carrying the mark, and its section is ok", async () => {
    reach = { fullAccess: true, readsOpen: true };
    const r = await inbox({ "x-village-connector": "1" });
    expect(seen).toContainEqual({ path: "/api/admin/submissions", connector: true });
    expect(r.body.sections.find((s: any) => s.source === "form")?.state).toBe("ok");
    // Control: a holder whose own reach does not open the forms queue still never reads it through the inbox.
    reach = { fullAccess: false, readsOpen: false };
    const allowed = directReadFrom(DEFAULT_AGENT_ADMIN_PATHS, "u-holder", { applicantDataOpen: false, fullAccess: false, readsOpen: false });
    expect(allowed("/api/admin/submissions").ok).toBe(false);
    const narrow = await inbox({ "x-village-connector": "1" });
    expect(seen.map((s) => s.path)).not.toContain("/api/admin/submissions");
    expect(narrow.body.sections.find((s: any) => s.source === "form")?.state).not.toBe("ok");
    reach = { fullAccess: true, readsOpen: true };
  });

  it("control: a person's own read carries no mark and reads every queue, the applicant ones too", async () => {
    await inbox({});
    for (const s of seen) expect(s.connector, s.path).toBe(false);
    for (const p of APPLICANT_READS) expect(seen.map((s) => s.path), p).toContain(p);
  });

  it("names exactly the applicant reads, and opens them once the approval is recorded", async () => {
    for (const p of APPLICANT_READS) {
      expect(await applicantReadClosed(p, async () => false), p).toBe(true);
      expect(await applicantReadClosed(p, async () => true), p).toBe(false);
    }
    expect(await applicantReadClosed("/api/review/queue", async () => false)).toBe(false);
    // The forms queue is read without the approval (Rye, 30 Nov 2026: "should be able to read").
    expect(await applicantReadClosed("/api/admin/submissions", async () => false)).toBe(false);
    // An applicant's voice and comparing proposals stay closed whatever the approval says.
    expect(await applicantReadClosed("/api/admin/open-proposals/op-1/voice/n-1", async () => true)).toBe(true);
    expect(await applicantReadClosed("/api/admin/proposal-compare", async () => true)).toBe(true);
  });
});
