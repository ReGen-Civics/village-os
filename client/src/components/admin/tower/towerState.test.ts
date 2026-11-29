/**
 * ONE HONEST STATE FOR THE MAIL CONNECTION, and only what needs a person (design/TOWER.md 2.6, 2.7, 5.4).
 */
import { describe, expect, it } from "vitest";
import type { OverviewPayload, SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import { connectionState } from "./towerState";
import { lanternOf, towerNeeds } from "@shared/towerNeeds";

const REQUIRED = ["api-key", "domain", "sender", "delivery-reports", "postal-address", "test-email"] as const;
const settings = (over: { open?: string[]; test?: SettingsPayload["testEmail"]; paused?: boolean; lifecycle?: string; rehearsalTo?: string[] } = {}): SettingsPayload =>
  ({
    lifecycle: over.lifecycle ?? "members",
    ready: true,
    checklist: REQUIRED.map((key, n) => ({ key, n: n + 1, label: `Step ${key}`, done: !(over.open ?? []).includes(key), required: true, detail: "", fix: "" })),
    settings: { paused: !!over.paused, rehearsalTo: over.rehearsalTo ?? [] },
    key: { configured: true, source: "admin", last4: "WXYZ", setAt: null, setBy: null },
    sender: { line: "Willow Bend <hello@willow.test>", source: "admin", name: "Willow Bend", address: "hello@willow.test" },
    testEmail: over.test === undefined ? { status: "delivered", toEmail: "me@willow.test", createdAt: 1_790_000_000, delivered: true } : over.test,
    holders: [],
  }) as unknown as SettingsPayload;

describe("the connection line's state, in the design's order", () => {
  it("is exactly one state for every combination, never live while the key, the sender or the last test says otherwise", () => {
    const tests: Array<SettingsPayload["testEmail"]> = [null, { status: "sent", toEmail: "a@b.test", createdAt: 1, delivered: false }, { status: "bounced", toEmail: "a@b.test", createdAt: 1, delivered: false }, { status: "delivered", toEmail: "a@b.test", createdAt: 1, delivered: true }];
    for (const keyOpen of [false, true])
      for (const senderOpen of [false, true])
        for (const test of tests)
          for (const paused of [false, true])
            for (const lifecycle of ["off", "preview", "members", "public"]) {
              const testOpen = !test?.delivered;
              const open = [...(keyOpen ? ["api-key"] : []), ...(senderOpen ? ["sender"] : []), ...(testOpen ? ["test-email"] : [])];
              const state = connectionState(settings({ open, test, paused, lifecycle }), "the admins");
              const failed = test?.status === "bounced";
              const expected =
                keyOpen || senderOpen || (testOpen && !failed) ? "not-connected" : failed ? "test-failed" : paused ? "paused" : lifecycle === "preview" ? "rehearsing" : lifecycle === "off" ? "off-connected" : "live";
              expect(state.kind, JSON.stringify({ keyOpen, senderOpen, test: test?.status, paused, lifecycle })).toBe(expected);
              if (keyOpen || senderOpen) expect(state.kind).not.toBe("live");
            }
  });

  it("names the steps left and the rehearsal inbox", () => {
    expect(connectionState(settings({ open: ["domain", "postal-address"] }), "the admins")).toEqual({ kind: "not-connected", left: 2, names: ["Step domain", "Step postal-address"], sends: true });
    // With no key, nothing leaves, and the line may say so.
    const noKey = settings({ open: ["api-key"] });
    (noKey.key as { configured: boolean }).configured = false;
    expect(connectionState(noKey, "x")).toMatchObject({ kind: "not-connected", sends: false });
    expect(connectionState(settings({ lifecycle: "preview" }), "the admins")).toEqual({ kind: "rehearsing", to: "the admins" });
    expect(connectionState(settings({ lifecycle: "preview", rehearsalTo: ["r@willow.test"] }), "x")).toEqual({ kind: "rehearsing", to: "r@willow.test" });
    expect(connectionState(settings(), "x")).toEqual({ kind: "live", sender: "Willow Bend <hello@willow.test>", lastTest: 1_790_000_000 });
  });
});

describe("needs you, and the lantern", () => {
  const now = 1_800_000_000;
  const day = 86_400;
  const overview = (failures: Array<{ status: string; at: number }>): OverviewPayload =>
    ({ failures: failures.map((f, i) => ({ id: `m${i}`, toEmail: "a@b.test", kind: "letters", origin: "letter", subject: "S", lastError: null, ...f })) }) as unknown as OverviewPayload;

  it("never counts a bounce alone, and counts nothing older than 7 days", () => {
    expect(towerNeeds(settings(), overview([{ status: "bounced", at: now - day }]), now)).toEqual([]);
    expect(towerNeeds(settings(), overview([{ status: "failed", at: now - 8 * day }, { status: "complained", at: now - 9 * day }]), now)).toEqual([]);
  });

  it("counts failures and a spam complaint of this week, a broken connection and reports not connected, in that order", () => {
    const rows = towerNeeds(
      settings({ open: ["domain", "delivery-reports"] }),
      overview([{ status: "failed", at: now - day }, { status: "failed", at: now - 2 * day }, { status: "complained", at: now - 3 * day }, { status: "bounced", at: now - day }]),
      now,
    );
    expect(rows).toEqual([{ kind: "not-connected", left: 2, sends: true }, { kind: "failed", count: 2 }, { kind: "spam", at: now - 3 * day }, { kind: "reports-off" }]);
    expect(lanternOf(rows)).toBe(rows.length);
  });

  it("a failed test is its own row, and is not counted twice as a step left", () => {
    const rows = towerNeeds(settings({ open: ["test-email"], test: { status: "bounced", toEmail: "a@b.test", createdAt: now - day, delivered: false } }), null, now);
    expect(rows).toEqual([{ kind: "test-failed" }]);
  });

  it("with comms off, a connection not finished is not a need", () => {
    expect(towerNeeds(settings({ open: ["domain"], lifecycle: "off" }), null, now)).toEqual([]);
  });
});
