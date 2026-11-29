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
}));

import { VARIABLES_BY_KEY } from "../../shared/gameVariables";
import { dialWritePath, pathNeedsStart, writeDial, type DialWriteDeps } from "./dialWrite";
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
