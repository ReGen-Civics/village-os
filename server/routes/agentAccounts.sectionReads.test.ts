/**
 * THE AGENTS SECTION READS NOTHING NEW (design/AGENTS.md 6, "An agent account reads nothing new").
 *
 * The admin's Agents section (client/src/components/admin/nest/) calls only the GETs in its SECTION_READS. This holds
 * two things about them, with no server change behind the section:
 *
 *   1. every one is a route the server already registers, by its literal path, so the section added no read;
 *   2. the agent routes among them answer an agent account exactly as they do today: the approvals read refuses it by
 *      name (`person_only`), the admin reads answer an admin agent account as they answer any admin, and every one
 *      refuses an account that is not an admin. So nothing reaches an agent through the section that it could not
 *      read before, and the one read it is refused stays refused.
 *
 * No database: the pool answers the few queries these handlers make, in their own shapes.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { register } from "./agentAccounts";
import { SECTION_READS } from "../../client/src/components/admin/nest/agentReads";

const PERSON = "u-person";
const AGENT = "u-agent";
const MEMBER = "u-member";
const ADMINS = new Set([PERSON, AGENT]);

function fakePool() {
  return {
    async query(sql: string, args: unknown[] = []) {
      if (/SELECT `is_agent` FROM `users` WHERE `id` = \?/.test(sql)) return [[{ is_agent: args[0] === AGENT ? 1 : null }], []];
      if (/^UPDATE `member_task_outbox`/.test(sql)) return [{ affectedRows: 2 }, []];
      if (/FROM `users` WHERE `is_agent` = 1/.test(sql)) return [[{ id: AGENT, name: "Helper Agent" }], []];
      return [[], []];
    },
  };
}

describe("the Agents section's reads", () => {
  it("are routes the server already registers", () => {
    const root = path.resolve(__dirname, "..");
    const files = [path.join(root, "index.ts"), ...fs.readdirSync(__dirname).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => path.join(__dirname, f))];
    const source = files.map((f) => fs.readFileSync(f, "utf8")).join("\n");
    for (const read of SECTION_READS) expect(source, read).toContain(`app.get("${read}"`);
  });

  describe("answered to each kind of account as today", () => {
    let server: http.Server;
    let base = "";
    beforeAll(async () => {
      const pool = fakePool();
      const authedUser = async (req: any) => {
        const id = String(req.headers.authorization ?? "").replace("Bearer ", "");
        return id ? { id, name: id } : null;
      };
      const app = express();
      app.use(express.json());
      register(app, { authedUser, getPool: () => pool as any, isAdmin: async (req: any) => ADMINS.has(String((await authedUser(req))?.id ?? "")) } as any);
      server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    });
    afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

    const get = async (route: string, who: string) => {
      const res = await fetch(`${base}${route}`, { headers: { authorization: `Bearer ${who}` } }); // module-review-ok: this suite's own loopback server
      return { status: res.status, body: await res.json().catch(() => null) };
    };

    const AGENT_ROUTES = ["/api/admin/agent-actions", "/api/admin/agent-approvals", "/api/admin/agent-accounts", "/api/admin/agent-admin-paths", "/api/admin/agent-accounts/full-access"] as const;

    it("refuses every one to an account that is not an admin", async () => {
      for (const r of AGENT_ROUTES) expect((await get(r, MEMBER)).status, r).toBe(401);
    });

    it("refuses an agent account the approved writes by name, and answers it the admin reads it already had", async () => {
      const approvals = await get("/api/admin/agent-approvals", AGENT);
      expect(approvals.status).toBe(403);
      expect(approvals.body).toMatchObject({ error: "person_only" });
      expect((await get("/api/admin/agent-actions", AGENT)).status).toBe(200);
      expect((await get("/api/admin/agent-accounts", AGENT)).status).toBe(200);
    });

    it("lets only a person who is an admin ask for the memory records again", async () => {
      const press = async (who: string, headers: Record<string, string> = {}) => {
        const res = await fetch(`${base}/api/admin/agent-approvals/retry`, { method: "POST", headers: { authorization: `Bearer ${who}`, ...headers } }); // module-review-ok: this suite's own loopback server
        return { status: res.status, body: await res.json() };
      };
      expect((await press(MEMBER)).status).toBe(401);
      expect((await press(AGENT)).body).toMatchObject({ error: "person_only" });
      expect(await press(PERSON)).toEqual({ status: 200, body: { queued: 2 } });
    });

    it("answers a person who is an admin", async () => {
      expect((await get("/api/admin/agent-approvals", PERSON)).status).toBe(200);
      expect((await get("/api/admin/agent-actions", PERSON)).body).toEqual({ actions: [] });
      expect((await get("/api/admin/agent-accounts", PERSON)).body).toEqual({ agents: [AGENT], stops: [] });
    });
  });
});
