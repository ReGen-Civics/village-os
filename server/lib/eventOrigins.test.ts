/**
 * EVERY PUBLIC PULSE LINE SAYS WHOSE IT IS, or says here why it needs not.
 *
 * The Pulse leaves out a line when its reader does not reach the line's module (the lead, 7 Dec 2026:
 * public is visitors and members, members is members only). It can only do that for a line that names its
 * module in `originModuleId`. A public `recordEvent` with no module reaches every reader, visitors
 * included, whatever its module's lifecycle. This test reads every call in server/ and fails on a public
 * one that names no module, unless:
 *   - it is a governance line (kind "governance"): the Pulse keeps those from a visitor while governance
 *     is not public (the lead, 8 Dec 2026), and a member reads them whatever its lifecycle;
 *   - or it is counted below, with the reason it is right as it stands.
 *
 * A new call: give it `originModuleId: "<its module>"`, or `audience: "admin"` if it is not news for the
 * village. Only a line that belongs to no module, or to a core one, goes on the list.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");

/** `file|kind` -> how many such calls, and why each is right without a module. Counts are exact both ways. */
const ALLOWED: Record<string, { count: number; why: string }> = {
  "server/routes/org.ts|\"org\"": { count: 6, why: "the org chart is core village identity (the lead, 7 Dec 2026, item 55)" },
  "server/routes/org.ts|\"role\"": { count: 3, why: "the org chart is core village identity (item 55)" },
  "server/routes/orgSeatings.ts|\"org\"": { count: 2, why: "the org chart is core village identity (item 55)" },
  "server/routes/carryAcross.ts|\"org\"": { count: 1, why: "the org chart is core village identity (item 55)" },
  "server/routes/valuation.ts|\"org\"": { count: 1, why: "the org chart is core village identity (item 55)" },
  "server/routes/valuation.ts|?": { count: 1, why: "a quest or an org line by the work's kind: both core" },
  "server/index.ts|\"org\"": { count: 1, why: "the org chart is core village identity (item 55)" },
  "server/lib/moonProposal.ts|\"cycle\"": { count: 2, why: "the gratitude cycle, a core module" },
  "server/lib/cycleSettlement.ts|\"cycle\"": { count: 1, why: "the gratitude cycle, a core module" },
  "server/routes/questPay.ts|\"quest\"": { count: 1, why: "quests, a core module" },
  "server/lib/agentTokens.ts|\"calendar_feed_revoked\"": { count: 2, why: "audience admin through the shared `line` this scan cannot follow" },
  "server/lib/agentTokens.ts|\"agent_key\"": { count: 1, why: "audience admin through the shared `line`" },
  "server/lib/agentTokens.ts|\"invites_withdrawn\"": { count: 1, why: "audience admin through the shared `line`" },
  "server/lib/agentTokens.ts|\"delegation_ended\"": { count: 1, why: "audience admin through the shared `line`" },
  "server/index.ts|?": { count: 1, why: "addActivity, the wrapper: its callers pass the kind, and its governance callers are kept from a visitor by kind" },
  "server/lib/modules.ts|?": { count: 1, why: "moduleActivity, the wrapper: it stamps its module (#2376)" },
  "server/routes/moonRecaps.ts|?": { count: 1, why: "the wrapper for moon recap lines, every one audience admin (lib/moonRecap.ts)" },
  "server/routes/moonReview.ts|?": { count: 1, why: "the wrapper for moon review lines, typed audience admin (lib/moonReview.ts)" },
};

function serverFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...serverFiles(rel));
    else if (e.name.endsWith(".ts") && !e.name.includes(".test.") && rel !== "server/lib/events.ts") out.push(rel);
  }
  return out;
}

/** Each public `recordEvent` call that names no module and is not a governance line, as `file|kind`. */
function unnamedPublicLines(): Map<string, number> {
  const found = new Map<string, number>();
  for (const file of serverFiles("server")) {
    const src = fs.readFileSync(path.join(ROOT, file), "utf8");
    for (const m of src.matchAll(/\brecordEvent\(/g)) {
      const lineStart = src.lastIndexOf("\n", m.index!) + 1;
      const before = src.slice(lineStart, m.index!).trim();
      if (before.startsWith("*") || before.startsWith("/*") || before.includes("//")) continue; // a comment, not a call
      let i = m.index! + m[0].length;
      for (let depth = 1; depth > 0 && i < src.length; i++) depth += src[i] === "(" ? 1 : src[i] === ")" ? -1 : 0;
      const call = src.slice(m.index!, i);
      if (/audience:\s*"admin"/.test(call) || call.includes("originModuleId")) continue;
      const kind = /kind:\s*("[^"]*")/.exec(call)?.[1] ?? "?";
      if (kind === "\"governance\"") continue;
      const key = `${file}|${kind}`;
      found.set(key, (found.get(key) ?? 0) + 1);
    }
  }
  return found;
}

describe("every public Pulse line names its module, or says here why it needs not", () => {
  const found = unnamedPublicLines();

  it("finds no unnamed public line outside the list", () => {
    const extra = [...found].filter(([k, n]) => n > (ALLOWED[k]?.count ?? 0)).map(([k, n]) => `${k} (${n}, allowed ${ALLOWED[k]?.count ?? 0})`);
    expect(extra, "give each originModuleId, or audience admin; see this file's header").toEqual([]);
  });

  it("keeps the list exact, so a line that gained its module comes off it", () => {
    const stale = Object.entries(ALLOWED).filter(([k, a]) => (found.get(k) ?? 0) < a.count).map(([k, a]) => `${k} (allowed ${a.count}, found ${found.get(k) ?? 0})`);
    expect(stale, "lower or remove these counts").toEqual([]);
  });

  it("finds the calls it reads, so a changed call shape cannot pass by finding nothing", () => {
    expect([...found.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(20);
  });
});
