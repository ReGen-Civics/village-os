/** When a part is in use, how it stands, and when the module may go live. */
import { describe, expect, it } from "vitest";
import { VARIABLES_BY_KEY } from "./gameVariables";
import { hyphaReadiness, partInUse, partState, type HyphaPart } from "./hyphaParts";

const quiet: HyphaPart[] = [
  { id: "tokens", choice: "village", needs: [] },
  { id: "decisions", choice: "village", needs: [] },
  { id: "people", choice: "off", needs: [] },
  { id: "books", choice: "off", needs: [] },
  { id: "signals", choice: "off", needs: [] },
  { id: "automatic", choice: "people", needs: [] },
];
const having = (...over: HyphaPart[]) => quiet.map((p) => over.find((o) => o.id === p.id) ?? p);
const none = { address: false, contract: false };

describe("how a part stands", () => {
  it("nothing is in use until somebody picks", () => {
    expect(quiet.filter(partInUse)).toEqual([]);
    expect(quiet.map((p) => partState(p, { moduleOn: true, open: true }))).toEqual(Array(6).fill("unused"));
  });
  it("a chosen part waits, is ready, or works, and works only while the module is on", () => {
    expect(partState({ id: "tokens", choice: "both", needs: ["live"] }, { moduleOn: true, open: true })).toBe("waiting");
    expect(partState({ id: "tokens", choice: "both", needs: [] }, { moduleOn: false, open: false })).toBe("ready");
    expect(partState({ id: "tokens", choice: "hypha", needs: [] }, { moduleOn: true, open: true })).toBe("working");
    expect(partState({ id: "automatic", choice: "automatic", needs: [] }, { moduleOn: true, open: true })).toBe("working");
  });
  it("in a preview only the books work", () => {
    const at = { moduleOn: true, open: false };
    for (const p of [{ id: "tokens", choice: "hypha", needs: [] }, { id: "decisions", choice: "both", needs: [] }, { id: "signals", choice: "on", needs: [] }, { id: "people", choice: "on", needs: [] }] satisfies HyphaPart[]) {
      expect(partState(p, at), p.id).toBe("preview");
    }
    expect(partState({ id: "books", choice: "on", needs: [] }, at)).toBe("working");
  });
});

describe("what ships", () => {
  it("makes a new token for both places, holds nothing else anywhere but here, and lets nothing cross", () => {
    const ships = (key: string) => VARIABLES_BY_KEY[key].default;
    expect(ships("hypha.tokens_home")).toBe("both");
    expect(["hypha.bridge_mode", "hypha.decisions_home", "hypha.seal", "hypha.signals", "hypha.delivery"].map(ships)).toEqual(["off", "village", "off", "off", "people"]);
    expect(ships("hypha.home_notice_days")).toBe("3");
  });
});

describe("may the module go live", () => {
  it("no while nothing is chosen, and it asks for the choice", () => {
    expect(hyphaReadiness(quiet, none)).toEqual({ ready: false, missing: "choice" });
    expect(hyphaReadiness(quiet, { address: true, contract: false })).toEqual({ ready: false, missing: "choice" });
  });
  it("yes as before, for a village that set up the readings", () => {
    expect(hyphaReadiness(quiet, { address: true, contract: true })).toEqual({ ready: true, missing: null });
    expect(hyphaReadiness(quiet, { address: false, contract: true }).ready).toBe(false);
  });
  it("yes for one chosen part that needs no space, and no token contract is asked for", () => {
    expect(hyphaReadiness(having({ id: "books", choice: "on", needs: [] }), none).ready).toBe(true);
    expect(hyphaReadiness(having({ id: "people", choice: "on", needs: [] }), none).ready).toBe(true);
  });
  it("names what is missing first, in the order a person does it", () => {
    expect(hyphaReadiness(having({ id: "decisions", choice: "both", needs: ["address", "number"] }), none)).toEqual({ ready: false, missing: "address" });
    expect(hyphaReadiness(having({ id: "tokens", choice: "both", needs: ["number", "link", "live"] }), none)).toEqual({ ready: false, missing: "number" });
    expect(hyphaReadiness(having({ id: "signals", choice: "on", needs: ["key"] }), none)).toEqual({ ready: false, missing: "key" });
  });
  it("work that only happens once the module is on never holds it back", () => {
    expect(hyphaReadiness(having({ id: "tokens", choice: "both", needs: ["link", "live"] }), none).ready).toBe(true);
  });
  it("a part that is on by itself is nobody's choice, so it makes nothing ready", () => {
    expect(hyphaReadiness(having({ id: "decisions", choice: "both", needs: ["address"] }, { id: "people", choice: "on", byItself: true, needs: [] }), none)).toEqual({ ready: false, missing: "address" });
  });
});
