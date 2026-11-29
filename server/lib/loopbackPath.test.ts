/**
 * The loopback guard refuses the agent API whatever the case of the path, and all three loopbacks ask it
 * (server/lib/loopbackPath.ts; security fix, 28 Nov 2026).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loopbackPathRefused } from "./loopbackPath";

describe("the loopback guard", () => {
  it("refuses the agent API in any case, and anything outside /api/", () => {
    for (const p of ["/api/agent/v1/me", "/api/AGENT/v1/me", "/api/Agent/v1/me", "/API/AGENT/v1/me", "/health", "/API2/x", ""]) expect(loopbackPathRefused(p), p).toBe(true);
  });

  it("lets an ordinary route through, whatever its case", () => {
    for (const p of ["/api/admin/faqs/x", "/API/admin/faqs/x", "/api/member-tasks/me/t1/done"]) expect(loopbackPathRefused(p), p).toBe(false);
  });

  it("is the one check each of the three loopbacks asks, and none keeps its own exact comparison", () => {
    for (const f of ["server/routes/agentMcp.ts", "server/routes/approvalInbox.ts", "server/routes/proposedChanges.ts"]) {
      const src = fs.readFileSync(path.join(process.cwd(), f), "utf8");
      expect(src, f).toMatch(/loopbackPathRefused\(/);
      expect(src, f).not.toMatch(/startsWith\("\/api\/agent\/"\)/);
    }
  });
});
