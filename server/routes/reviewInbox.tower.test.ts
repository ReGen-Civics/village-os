/**
 * THE TOWER'S COUNT ON THE INBOX READ (`towerWaits`): the rows of shared/towerNeeds.ts on the Mail settings and Overview
 * reads, taken as the person. Refused says nothing (null); a read of theirs that failed says "failed"; comms off (an
 * Overview 404) is not a failure.
 */
import { describe, expect, it } from "vitest";
import { towerWaitsOf } from "./reviewInbox";

const NOW = 1_800_000_000;
const SETTINGS = {
  lifecycle: "members",
  checklist: [
    { key: "sender", required: true, done: false },
    { key: "delivery-reports", required: false, done: true },
  ],
  testEmail: null,
  key: { configured: true },
  sender: { line: "" },
};
const OVERVIEW = { failures: [{ status: "failed", at: NOW - 60 }, { status: "failed", at: NOW - 30 * 86_400 }] };

type Answer = { status: number; body: unknown };
const reader = (settings: Answer, overview: Answer) => {
  const asked: string[] = [];
  const read = async (path: string) => {
    asked.push(path);
    return path === "/api/admin/comms/settings" ? settings : overview;
  };
  return { read, asked };
};

describe("towerWaits", () => {
  it("counts the Tower's rows: setup not finished, and a letter that failed this week (an old one does not count)", async () => {
    const { read, asked } = reader({ status: 200, body: SETTINGS }, { status: 200, body: OVERVIEW });
    expect(await towerWaitsOf(read, NOW)).toBe(2);
    expect(asked.sort()).toEqual(["/api/admin/comms/overview", "/api/admin/comms/settings"]);
  });

  it("comms off (the Overview answers 404) still counts what the settings say", async () => {
    const { read } = reader({ status: 200, body: { ...SETTINGS, lifecycle: "off" } }, { status: 404, body: null });
    expect(await towerWaitsOf(read, NOW)).toBe(0);
  });

  it("a person refused the Mail settings is told nothing (null)", async () => {
    for (const [s, o] of [
      [{ status: 403, body: { error: "refused" } }, { status: 403, body: null }],
      [{ status: 401, body: { error: "sign in" } }, { status: 200, body: OVERVIEW }],
      [{ status: 200, body: SETTINGS }, { status: 403, body: null }],
    ] as [Answer, Answer][]) {
      expect(await towerWaitsOf(reader(s, o).read, NOW)).toBeNull();
    }
  });

  it("a read that was theirs and did not load is \"failed\", never null and never zero (the Tower is unknown, not quiet)", async () => {
    for (const [s, o] of [
      [{ status: 500, body: { error: "boom" } }, { status: 200, body: OVERVIEW }],
      [{ status: 504, body: null }, { status: 200, body: OVERVIEW }],
      [{ status: 200, body: SETTINGS }, { status: 502, body: null }],
      [{ status: 200, body: null }, { status: 200, body: OVERVIEW }],
    ] as [Answer, Answer][]) {
      expect(await towerWaitsOf(reader(s, o).read, NOW)).toBe("failed");
    }
  });
});
