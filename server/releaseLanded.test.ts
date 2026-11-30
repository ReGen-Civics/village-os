/**
 * scripts/release-landed.mjs: did the release reach the villages that follow it? (30 Nov 2026, after 1.4.23
 * released green and never reached the first village.) The clock, the fetch and `gh` are handed in, so the
 * whole 45-minute wait runs in no time and the issue's paths are read off the calls `gh` was given.
 *
 * Addresses here are placeholders (village.example). A real village's address lives only in the repository
 * variable, and a test asserts it never reaches a printed line, the summary or the issue.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain ESM script with no types
import * as landed from "../scripts/release-landed.mjs";

const A = "https://village.example";
const B = "https://other-village.example";

/** A clock that only moves when the watch sleeps. */
function clock() {
  let t = 0;
  const slept: number[] = [];
  return { now: () => t, sleep: async (ms: number) => { slept.push(ms); t += ms; }, slept };
}

/** A `gh` that answers the issue list and records every call. */
function fakeGh(open: Array<{ number: number; title: string }> = []) {
  const calls: string[][] = [];
  const gh = (args: string[]) => {
    calls.push(args);
    return args[0] === "issue" && args[1] === "list" ? JSON.stringify(open) : "";
  };
  return { gh, calls };
}

describe("RELEASE_WATCH, read", () => {
  it("takes label=https://address entries, by commas or new lines, keeping only the origin", () => {
    expect(landed.parseWatch(`first=${A}/some/path, second=${B}\n`)).toEqual({ villages: [{ label: "first", url: A }, { label: "second", url: B }], problems: [] });
  });

  it("refuses an entry that is not https, carries a sign-in, has no label or repeats one, naming it by position and never by its text", () => {
    const r = landed.parseWatch(`a=http://village.example, b=https://user:pw@village.example, =${A}, c=${A}, c=${B}`);
    expect(r.villages).toEqual([{ label: "c", url: A }]);
    expect(r.problems).toEqual(["entry 1 is not label=https://address", "entry 2 is not label=https://address", "entry 3 is not label=https://address", 'entry 5 repeats the label "c"']);
    expect(r.problems.join(" ")).not.toContain("village.example");
  });

  it("looks for a dispatch's version, else a stable tag's, and nothing else", () => {
    expect(landed.targetVersion({ VERSION: "1.4.23" })).toBe("1.4.23");
    expect(landed.targetVersion({ TAG: "v1.4.23" })).toBe("1.4.23");
    expect(landed.targetVersion({ TAG: "v1.4.23-rc.1" })).toBeNull();
    expect(landed.targetVersion({})).toBeNull();
  });
});

describe("the watch", () => {
  it("asks until each village serves the version, and never asks one again once it does", async () => {
    const c = clock();
    const asked: string[] = [];
    const served: Record<string, string[]> = { [A]: ["1.4.22", "1.4.22", "1.4.23"], [B]: ["1.4.23"] };
    const read = async (u: string) => { asked.push(u); return { version: served[u].shift() ?? "1.4.23", problem: null }; };
    const r = await landed.watch({ villages: [{ label: "a", url: A }, { label: "b", url: B }], version: "1.4.23", read, now: c.now, sleep: c.sleep, deadlineMs: 45 * 60_000, intervalMs: 60_000 });
    expect(r).toEqual([{ label: "a", reached: true, version: "1.4.23", problem: null }, { label: "b", reached: true, version: "1.4.23", problem: null }]);
    expect(asked).toEqual([A, B, A, A]);
    expect(c.slept).toEqual([60_000, 60_000]);
  });

  it("stops at the deadline with what the village last said, and never sleeps past it", async () => {
    const c = clock();
    const read = async () => ({ version: "1.4.22", problem: null });
    const r = await landed.watch({ villages: [{ label: "a", url: A }], version: "1.4.23", read, now: c.now, sleep: c.sleep, deadlineMs: 150_000, intervalMs: 60_000 });
    expect(r).toEqual([{ label: "a", reached: false, version: "1.4.22", problem: null }]);
    expect(c.slept).toEqual([60_000, 60_000, 30_000]);
    expect(c.now()).toBe(150_000);
  });

  it("names a failed read by its kind alone, never the message that carries the host", async () => {
    const err = Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("getaddrinfo ENOTFOUND village.example"), { code: "ENOTFOUND" }) });
    expect(await landed.readServed(A, async () => { throw err; })).toEqual({ version: null, problem: "ENOTFOUND" });
    expect(await landed.readServed(A, async () => new Response("no", { status: 503 }))).toEqual({ version: null, problem: "HTTP 503" });
    expect(await landed.readServed(A, async () => Response.json({ version: "1.4.23", build: "x" }))).toEqual({ version: "1.4.23", problem: null });
    expect(await landed.readServed(A, async () => Response.json({}))).toEqual({ version: null, problem: "no version in the answer" });
  });
});

describe("the verdict issue", () => {
  const missed = [{ label: "a", reached: false, version: "1.4.22", problem: null }];
  const reached = [{ label: "a", reached: true, version: "1.4.23", problem: null }];

  it("OPENS one issue by its title when a village did not get there and none is open", () => {
    const g = fakeGh([{ number: 7, title: `${landed.ISSUE_TITLE} (old)` }]);
    expect(landed.reconcileIssue({ gh: g.gh, version: "1.4.23", results: missed, minutes: 45, runUrl: "" })).toBe("opened");
    const create = g.calls.find((c) => c[1] === "create")!;
    expect(create.slice(0, 4)).toEqual(["issue", "create", "--title", landed.ISSUE_TITLE]);
    expect(create[5]).toContain("**a** still serves 1.4.22, not 1.4.23.");
    expect(create[5]).toContain("closes this issue itself");
  });

  it("COMMENTS on the open one rather than opening a second", () => {
    const g = fakeGh([{ number: 12, title: landed.ISSUE_TITLE }]);
    expect(landed.reconcileIssue({ gh: g.gh, version: "1.4.24", results: missed, minutes: 45, runUrl: "" })).toBe("commented");
    expect(g.calls.map((c) => c[1])).toEqual(["list", "comment"]);
    expect(g.calls[1][2]).toBe("12");
  });

  it("CLOSES the open one when every watched village got there, and touches nothing when none is open", () => {
    const g = fakeGh([{ number: 12, title: landed.ISSUE_TITLE }]);
    expect(landed.reconcileIssue({ gh: g.gh, version: "1.4.25", results: reached, minutes: 45, runUrl: "https://run.example/1" })).toBe("closed");
    expect(g.calls[1].slice(0, 5)).toEqual(["issue", "close", "12", "--reason", "completed"]);
    const quiet = fakeGh([]);
    expect(landed.reconcileIssue({ gh: quiet.gh, version: "1.4.25", results: reached, minutes: 45, runUrl: "" })).toBe("none");
    expect(quiet.calls.map((c) => c[1])).toEqual(["list"]);
  });
});

describe("the run", () => {
  const run = async (env: Record<string, string>, served: Record<string, string>, open: Array<{ number: number; title: string }> = []) => {
    const lines: string[] = [];
    const g = fakeGh(open);
    const c = clock();
    const summaryFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "landed-")), "summary.md");
    const code = await landed.main({ GITHUB_STEP_SUMMARY: summaryFile, ...env }, {
      log: (s: string) => lines.push(s),
      gh: g.gh,
      watch: { read: async (u: string) => ({ version: served[u] ?? null, problem: served[u] ? null : "ECONNREFUSED" }), now: c.now, sleep: c.sleep },
    });
    const summary = fs.existsSync(summaryFile) ? fs.readFileSync(summaryFile, "utf8") : "";
    return { code, lines, summary, calls: g.calls };
  };

  it("with RELEASE_WATCH unset, ends green saying nothing is watched, and asks nobody", async () => {
    const r = await run({ TAG: "v1.4.23" }, {});
    expect(r.code).toBe(0);
    expect(r.lines.join("\n")).toContain("No village is watched");
    expect(r.summary).toContain("nothing watched");
    expect(r.calls).toEqual([]);
  });

  it("refuses an unreadable variable with a usage exit, naming no address", async () => {
    const r = await run({ TAG: "v1.4.23", RELEASE_WATCH: "a=http://village.example" }, {});
    expect(r.code).toBe(2);
    expect(r.lines.filter((l) => !l.startsWith("::add-mask::")).join("\n")).not.toContain("village.example");
  });

  it("is red, opens the issue and masks every address before any other line, when a village stays behind", async () => {
    const r = await run({ TAG: "v1.4.23", RELEASE_WATCH: `first-village=${A},second=${B}`, RELEASE_WATCH_MINUTES: "2" }, { [A]: "1.4.22", [B]: "1.4.23" });
    expect(r.code).toBe(1);
    expect(r.lines.slice(0, 2)).toEqual([`::add-mask::${A}`, `::add-mask::${B}`]);
    const printed = [...r.lines.filter((l) => !l.startsWith("::add-mask::")), r.summary, ...r.calls.flat()].join("\n");
    expect(printed).not.toContain("village.example");
    expect(r.calls.find((c) => c[1] === "create")?.[5]).toContain("**first-village** still serves 1.4.22, not 1.4.23.");
  });

  it("is green and closes an open issue when every watched village serves the release", async () => {
    const r = await run({ TAG: "v1.4.24", RELEASE_WATCH: `a=${A}` }, { [A]: "1.4.24" }, [{ number: 3, title: landed.ISSUE_TITLE }]);
    expect(r.code).toBe(0);
    expect(r.calls.map((c) => c[1])).toEqual(["list", "close"]);
  });

  it("expects nothing of a prerelease tag", async () => {
    const r = await run({ TAG: "v1.4.24-rc.1", RELEASE_WATCH: `a=${A}` }, {});
    expect(r.code).toBe(0);
    expect(r.calls).toEqual([]);
  });
});
