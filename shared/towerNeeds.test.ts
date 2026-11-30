/**
 * THE TOWER'S "NEEDS YOU" (shared/towerNeeds.ts): only what needs a person, from plain facts and a clock handed in, so
 * the client's rail and a server count give the same answer.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lanternOf, mailGoes, testFailed, towerNeeds, type TowerNeedsSettings } from "./towerNeeds";

const NOW = 1_800_000_000;
const DAY = 86_400;
const REQUIRED = ["api-key", "domain", "sender", "delivery-reports", "postal-address", "test-email"];
const settings = (open: string[] = [], over: Partial<TowerNeedsSettings> = {}): TowerNeedsSettings => ({
  lifecycle: "members",
  checklist: REQUIRED.map((key) => ({ key, required: true, done: !open.includes(key) })),
  testEmail: { status: "delivered", delivered: true },
  key: { configured: true },
  sender: { line: "Willow <hello@willow.test>" },
  ...over,
});
const failures = (f: Array<{ status: string; at: number }>) => ({ failures: f });

describe("needs you", () => {
  it("never counts a bounce alone, and counts nothing older than 7 days", () => {
    expect(towerNeeds(settings(), failures([{ status: "bounced", at: NOW - DAY }]), NOW)).toEqual([]);
    expect(towerNeeds(settings(), failures([{ status: "failed", at: NOW - 8 * DAY }, { status: "complained", at: NOW - 9 * DAY }]), NOW)).toEqual([]);
  });

  it("counts a broken connection, failures and a spam complaint of this week, and reports not connected, in that order", () => {
    const rows = towerNeeds(
      settings(["domain", "delivery-reports"]),
      failures([{ status: "failed", at: NOW - DAY }, { status: "failed", at: NOW - 2 * DAY }, { status: "complained", at: NOW - 3 * DAY }, { status: "bounced", at: NOW - DAY }]),
      NOW,
    );
    expect(rows).toEqual([{ kind: "not-connected", left: 2, sends: true }, { kind: "failed", count: 2 }, { kind: "spam", at: NOW - 3 * DAY }, { kind: "reports-off" }]);
    expect(lanternOf(rows)).toBe(4);
  });

  it("a failed test is its own row, never counted twice as a step left", () => {
    expect(towerNeeds(settings(["test-email"], { testEmail: { status: "bounced", delivered: false } }), null, NOW)).toEqual([{ kind: "test-failed" }]);
    expect(testFailed({ testEmail: { status: "sent", delivered: false } })).toBe(false);
  });

  it("with comms off a setup not finished is not a need, and an unread input claims nothing", () => {
    expect(towerNeeds(settings(["domain"], { lifecycle: "off" }), null, NOW)).toEqual([]);
    expect(towerNeeds(null, null, NOW)).toEqual([]);
  });

  it("says whether mail goes out meanwhile, from the key and the sender only", () => {
    expect(towerNeeds(settings(["domain"], { key: { configured: false } }), null, NOW)).toEqual([{ kind: "not-connected", left: 1, sends: false }]);
    expect(mailGoes({ key: { configured: true }, sender: { line: "" } })).toBe(false);
  });

  it("is pure: it imports nothing and reads no clock of its own", () => {
    const text = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "towerNeeds.ts"), "utf8");
    expect(text).not.toMatch(/^\s*import\s/m);
    expect(text).not.toMatch(/Date\.now|new Date\(/);
  });
});
