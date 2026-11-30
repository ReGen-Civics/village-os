/**
 * GET /api/admin/players carries the stage floor as a read (shared/stageFloor.ts; Rye's no. 4 on the Gate's Q24,
 * flag only). Over real HTTP against the players routes with an in-memory member store: each row names the power
 * groups that person holds below the group's floor, directly or through a seat, and nothing else changes.
 */
import http from "node:http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The roster also reads who holds an org-chart role, from the database; this suite stands that read in.
vi.mock("../repos/pathLadders", () => ({ roleHoldersNow: async () => new Set<string>() }));

import { register } from "./players";

describe("the roster's stage floor read", () => {
  let server: http.Server;
  let base = "";
  const people = [
    { id: "low", name: "Low Rung", email: "low@example.test", role: "member" },
    { id: "seated", name: "Seat Holder", email: "seat@example.test", role: "member" },
    { id: "high", name: "High Rung", email: "high@example.test", role: "member" },
  ];
  const STAGE: Record<string, string> = { low: "guest", seated: "guest", high: "contributor" };

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    register(app, {
      isAdmin: async () => true,
      authedUser: async () => ({ id: "admin-1", role: "admin" }),
      members: { all: async () => people, byId: async (id: string) => people.find((p) => p.id === id) ?? null } as any,
      claimsRepo: { consentedCounts: async () => new Map() } as any,
      computeStage: (u: any) => STAGE[u.id] ?? "visitor",
      trainingCompletions: async () => new Map(),
      paidByVillage: async () => new Set<string>(),
      hasMembership: () => false,
      stageOf: async () => "visitor",
      recordStageEvent: async () => {},
      getPool: () => ({}) as any,
      lapseContext: () => ({}) as any,
      adminGroupsFor: () => [],
      powerFloors: () => ({
        groups: [{ id: "treasury", name: "Treasury", minStage: "member" }, { id: "open", name: "Open", minStage: null }],
        holdings: [
          { roleId: "treasury", userId: "low" },
          { roleId: "treasury", userId: "seated", viaOrgRoleId: "seat-keeper" },
          { roleId: "treasury", userId: "high" },
          { roleId: "open", userId: "low" },
        ],
      }),
    } as any);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("the test server did not report a port");
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  });

  it("names each group a person holds below its floor, directly or through a seat, and nobody else", async () => {
    const res = await fetch(`${base}/api/admin/players`); // module-review-ok: this suite's own loopback server, not an outbound call
    expect(res.status).toBe(200);
    const rows = (await res.json()) as any[];
    const by = new Map(rows.map((r) => [r.id, r]));
    expect(by.get("low").belowFloor).toEqual([{ roleId: "treasury", roleName: "Treasury", minStage: "member", stage: "guest", viaOrgRoleId: null }]);
    expect(by.get("seated").belowFloor).toEqual([{ roleId: "treasury", roleName: "Treasury", minStage: "member", stage: "guest", viaOrgRoleId: "seat-keeper" }]);
    expect(by.get("high").belowFloor, "control: at or above the floor").toEqual([]);
    expect(by.get("low").stageComputed, "the stage itself is unchanged").toBe("guest");
  });
});
