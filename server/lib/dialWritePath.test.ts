/**
 * THE READ AND THE WRITE NEVER DISAGREE (design GREENHOUSE.md, 2.8 and Q2).
 *
 * `dialWritePath` is what `GET /api/admin/variables` sends as each dial's `path`, and it is the function `writeDial`
 * calls for every refusal that does not depend on the value. This test holds the claim end to end: for every dial in
 * the registry and every kind of reader, the path the read would show equals what a write by that same reader does,
 * with the dial's own default as the value (a value every dial accepts).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ started: false, floors: new Set<string>(), writes: [] as string[] }));
vi.mock("./gameStart", () => ({ readGameStart: async () => ({ started: state.started }) }));
vi.mock("./villageFloors", () => ({ floorDialRefusal: async (_pool: unknown, key: string) => (state.floors.has(key) ? "The village sets this floor by its vote." : null) }));
vi.mock("./variables", () => ({
  setVariable: async (_pool: unknown, key: string, value: string) => {
    state.writes.push(key);
    return { ok: true, value, previous: value };
  },
  // A dial the role proposal check reads beside the one written (./minYesCheck.ts): blank, so no minimum is set here.
  stringVar: () => "",
}));

import { VARIABLES_BY_KEY } from "../../shared/gameVariables";
import { asRead, dialWritePath, pathNeedsStart, readDialPaths, writeDial, type DialWriteDeps } from "./dialWrite";
import type { CapabilityVerdict } from "./appDeps";

type Reader = { name: string; verdict: CapabilityVerdict };
const READERS: Reader[] = [
  { name: "an admin", verdict: { ok: true, source: "admin", reachedPast: false } as unknown as CapabilityVerdict },
  { name: "a holder of dial.set", verdict: { ok: true, source: "role", reachedPast: false } as unknown as CapabilityVerdict },
  { name: "a founder who broke the glass", verdict: { ok: true, source: "override", reachedPast: true } as unknown as CapabilityVerdict },
  { name: "someone refused", verdict: { ok: false, source: "none", reachedPast: false, message: "auth_required" } as unknown as CapabilityVerdict },
];

const deps = (verdict: CapabilityVerdict): DialWriteDeps => ({
  mayAct: async () => verdict,
  overrideRefusal: () => null,
  authedUser: async () => ({ id: "u1" }),
  adminActor: () => ({ id: "u1" }),
  getPool: () => ({}) as never,
  recordMechanicsChange: async () => {},
  addActivity: async () => {},
  checkVoiceSecret: () => ({ ok: true }),
});

const keys = Object.keys(VARIABLES_BY_KEY);

beforeEach(() => {
  state.writes = [];
  state.floors = new Set();
});

describe("the path the list shows is what the write does", () => {
  for (const started of [false, true]) {
    for (const reader of READERS) {
      it(`for every dial, ${reader.name}, Game ${started ? "started" : "not started"}`, async () => {
        state.started = started;
        // One dial with a village floor, so that refusal is exercised too.
        state.floors = new Set([keys[0]]);
        for (const key of keys) {
          const def = VARIABLES_BY_KEY[key];
          const facts = { verdict: reader.verdict, floorRefusal: state.floors.has(key) ? "The village sets this floor by its vote." : null, started: pathNeedsStart(key) ? started : false };
          const { path } = dialWritePath(facts, key);
          state.writes = [];
          const answer = await writeDial(deps(reader.verdict), {} as never, key, def.default);
          const wrote = state.writes.includes(key);
          if (path === "yours" || path === "yours-until-launch") {
            // A path that says "yours" must not be refused by anything but the value itself.
            if (!wrote) expect(answer.status, `${key}: ${JSON.stringify(answer.body)}`).toBe(400);
          } else {
            expect(wrote, `${key} was written though the path says ${path}`).toBe(false);
            if (path === "held") expect([401, 409], key).toContain(answer.status);
            if (path === "deployment") expect(answer.status, key).toBe(403);
            if (path === "village") expect(answer.status, key).toBe(409);
          }
          if (path === "yours-until-launch") expect(started, key).toBe(false);
        }
      });
    }
  }

  it("names the dials that bind the village at launch before the start, and the village's after it", () => {
    const closing = keys.filter((k) => dialWritePath({ verdict: READERS[0].verdict, floorRefusal: null, started: false }, k).path === "yours-until-launch");
    expect(closing.length).toBeGreaterThan(0);
    for (const k of closing) expect(dialWritePath({ verdict: READERS[0].verdict, floorRefusal: null, started: true }, k).path, k).toBe("village");
  });
});

describe("a read never asks for the override (second reader on #1958)", () => {
  it("the variables list asks the gate with no override, whatever the GET carried", async () => {
    const seen: Array<{ header: unknown; bodyOverride: unknown; auth: unknown }> = [];
    const mayAct = vi.fn(async (r: { headers: Record<string, unknown>; body?: Record<string, unknown> }) => {
      seen.push({ header: r.headers["x-capability-override"], bodyOverride: r.body?.override, auth: r.headers.authorization });
      return READERS[0].verdict;
    });
    const req = { headers: { "x-capability-override": "true", authorization: "Bearer t" }, body: { override: true } };
    await readDialPaths({ mayAct: mayAct as never, getPool: () => ({}) as never }, req as never, keys.slice(0, 3));
    expect(mayAct).toHaveBeenCalledTimes(1);
    expect(seen[0]).toEqual({ header: undefined, bodyOverride: undefined, auth: "Bearer t" });
    // The request itself is left as it came.
    expect(req.headers["x-capability-override"]).toBe("true");
    expect(req.body.override).toBe(true);
  });

  it("asRead keeps the person: every other header, and what the request inherits", () => {
    const base = { headers: { cookie: "s=1", "x-capability-override": "true" }, body: undefined, ip: "127.0.0.1" };
    const r = asRead(base as never) as unknown as typeof base;
    expect(r.headers).toEqual({ cookie: "s=1" });
    expect(r.ip).toBe("127.0.0.1");
  });
});

describe("the order of refusals: the value before the launch lock", () => {
  it("no value on a dial the launch locks, after the start, answers 400 and not 409", async () => {
    state.started = true;
    const locked = keys.filter((k) => dialWritePath({ verdict: READERS[0].verdict, floorRefusal: null, started: false }, k).path === "yours-until-launch");
    expect(locked.length).toBeGreaterThan(0);
    for (const key of locked) {
      for (const raw of [undefined, null]) {
        const answer = await writeDial(deps(READERS[0].verdict), {} as never, key, raw);
        expect(answer.status, `${key} with ${String(raw)}`).toBe(400);
      }
      // With a value the same dial is the village's after the start.
      const withValue = await writeDial(deps(READERS[0].verdict), {} as never, key, VARIABLES_BY_KEY[key].default);
      expect(withValue.status, key).toBe(409);
    }
  });
});
