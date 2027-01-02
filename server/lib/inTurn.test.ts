/**
 * ONE AFTER ANOTHER (server/lib/inTurn.ts), and that every door a person answers a gathering through takes its turn.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { inTurn, turnsHeld } from "./inTurn";

/** A run that ends when it is told to. */
function held<T>(log: string[], name: string) {
  let end!: (value: T) => void;
  let fail!: (e: Error) => void;
  const ended = new Promise<T>((yes, no) => { end = yes; fail = no; });
  return { run: () => { log.push(name); return ended; }, end, fail };
}
const settled = () => new Promise((r) => setImmediate(r));

describe("inTurn", () => {
  it("runs at once when nothing with the key is under way, and keeps the order the calls came in", async () => {
    const log: string[] = [];
    const [a, b, c] = ["a", "b", "c"].map((name) => held<string>(log, name));
    const first = inTurn("k", a.run);
    const second = inTurn("k", b.run);
    const third = inTurn("k", c.run);
    expect(log).toEqual(["a"]);
    await settled();
    expect(log).toEqual(["a"]);
    a.end("A");
    expect(await first).toBe("A");
    await settled();
    expect(log).toEqual(["a", "b"]);
    b.end("B");
    expect(await second).toBe("B");
    await settled();
    expect(log).toEqual(["a", "b", "c"]);
    c.end("C");
    expect(await third).toBe("C");
  });

  it("a run that fails is heard by its own caller, and the next one runs", async () => {
    const log: string[] = [];
    const a = held<string>(log, "a");
    const first = inTurn("k", a.run);
    const second = inTurn("k", async () => "B");
    a.fail(new Error("dropped"));
    await expect(first).rejects.toThrow("dropped");
    expect(await second).toBe("B");
  });

  it("another key does not wait, and a key is forgotten once nothing is under way", async () => {
    const log: string[] = [];
    const a = held<string>(log, "a");
    const first = inTurn("one", a.run);
    expect(await inTurn("two", async () => "two")).toBe("two");
    a.end("A");
    await first;
    await settled();
    expect(turnsHeld()).toBe(0);
  });
});

describe("the doors", () => {
  const files = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [path.join(dir, e.name)] : []));
  /** What a file imports from a module, as the file names it there: "rsvpInTurn as rsvp" is "rsvpInTurn". */
  const taken = (from: string): Array<[string, string]> =>
    files("server").flatMap((file) =>
      Array.from(fs.readFileSync(file, "utf8").matchAll(new RegExp(`import \\{([^}]*)\\} from "[^"]*/${from}"`, "g"))).flatMap((m) =>
        m[1].split(",").map((name): [string, string] => [path.basename(file), name.trim().split(/\s+as\s+/)[0]]).filter(([, name]) => name)));

  it.each([
    ["answers", "gatherings", "rsvp", ["guests.ts", "index.ts", "rsvpDraftPrice.ts"]],
    ["takes an answer back", "gatherings", "withdrawRsvp", ["cantMakeIt.ts", "guests.ts", "index.ts"]],
    ["joins the line", "calendarCommunity", "joinWaitlist", ["guests.ts", "index.ts"]],
    ["leaves the line", "calendarCommunity", "leaveWaitlist", ["guests.ts", "index.ts"]],
  ])("every one of them %s in turn", (_what, from, raw, doors) => {
    const names = taken(from);
    expect(names.filter(([, name]) => name === raw)).toEqual([]);
    expect(names.filter(([, name]) => name === `${raw}InTurn`).map(([file]) => file).sort()).toEqual(doors);
  });

  it("and each names what it takes from the two modules, so the list above is all of them", () => {
    const whole = /(?:import\(\s*|import \* as \w+ from |export (?:\*|\{[^}]*\}) from |require\(\s*)["'][^"']*\/(?:gatherings|calendarCommunity)["']/;
    expect(files("server").filter((file) => whole.test(fs.readFileSync(file, "utf8")))).toEqual([]);
  });
});
