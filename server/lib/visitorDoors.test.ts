/**
 * VISITOR DOORS (server/lib/visitorDoors.ts): a module is open to visitors only while it is served public (the lead,
 * 7 Dec 2026, "public = visitors" versus "members"). All four lifecycles, the guard's answer, and core modules.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Pool } from "mysql2/promise";
import { loadModuleSettings } from "./modules";
import { openToVisitors, requireVisitorModule } from "./visitorDoors";

/** The module settings table as loadModuleSettings reads it, with one row: gene-keys (it requires no other module). */
const at = async (lifecycle: "off" | "preview" | "members" | "public" | null) => {
  const rows = lifecycle ? [{ module_id: "gene-keys", lifecycle, config: null, updated_at: null }] : [];
  await loadModuleSettings({ query: async () => [rows, []] } as unknown as Pool);
};

function through(moduleId: string) {
  const res: any = { statusCode: 200, body: undefined as unknown };
  res.status = vi.fn((c: number) => ((res.statusCode = c), res));
  res.json = vi.fn((b: unknown) => ((res.body = b), res));
  const next = vi.fn();
  requireVisitorModule(moduleId)({} as any, res, next);
  return { passed: next.mock.calls.length === 1, status: res.statusCode, body: res.body };
}

afterAll(async () => {
  await at(null);
});

describe("visitor doors follow the module's lifecycle", () => {
  it("opens to visitors only at public; members answers 401 as requireModule does, preview, off and no row the 404", async () => {
    for (const lc of [null, "off", "preview"] as const) {
      await at(lc);
      expect(openToVisitors("gene-keys"), String(lc)).toBe(false);
      expect(through("gene-keys"), String(lc)).toEqual({ passed: false, status: 404, body: { error: "module_disabled", module: "gene-keys" } });
    }
    await at("members");
    expect(openToVisitors("gene-keys")).toBe(false);
    expect(through("gene-keys")).toEqual({ passed: false, status: 401, body: { error: "auth_required", module: "gene-keys" } });
    await at("public");
    expect(openToVisitors("gene-keys")).toBe(true);
    expect(through("gene-keys")).toEqual({ passed: true, status: 200, body: undefined });
  });

  it("keeps a core module open to visitors whatever is stored, and an unknown module closed", async () => {
    await at(null);
    expect(openToVisitors("profiles")).toBe(true);
    expect(through("profiles").passed).toBe(true);
    expect(openToVisitors("no-such-module")).toBe(false);
    expect(through("no-such-module").status).toBe(404);
  });
});
