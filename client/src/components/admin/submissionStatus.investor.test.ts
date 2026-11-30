/**
 * The forms desk warns BEFORE accepting an investor form that lets nobody in (the lead, 30 Nov 2026: "warn before
 * accepting an investor whose address isn't confirmed (it lets nobody in), as the Stage does").
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { i18n } from "@lingui/core";
import { putSubmissionStatus, unprovenInvestorWarning } from "./submissionStatus";

i18n.loadAndActivate({ locale: "en", messages: {} });
let puts = 0;
const confirmWith = (answer: boolean) => {
  const fn = vi.fn(() => answer);
  vi.stubGlobal("window", { confirm: fn });
  return fn;
};
beforeEach(() => {
  puts = 0;
  vi.stubGlobal("fetch", async () => {
    puts += 1;
    return new Response(JSON.stringify({ investor: { holder: null } }), { status: 200, headers: { "content-type": "application/json" } });
  });
});

const unproven = { id: "a", data: { identity: "unverified" } };
const proven = { id: "b", data: { identity: "visitor", provenEmail: "x@example.org" } };
const account = { id: "c", userId: "u1", data: {} };

describe("accepting an investor form", () => {
  it("warns for an address nobody proved, and says what it does", () => {
    expect(unprovenInvestorWarning("investor-interest", "accepted", unproven)).toMatch(/lets nobody in/);
  });
  it("says nothing when the form names somebody the server lets in, or for other forms and other moves", () => {
    expect(unprovenInvestorWarning("investor-interest", "accepted", proven)).toBeNull();
    expect(unprovenInvestorWarning("investor-interest", "accepted", account)).toBeNull();
    expect(unprovenInvestorWarning("investor-interest", "declined", unproven)).toBeNull();
    expect(unprovenInvestorWarning("work-with-us", "accepted", unproven)).toBeNull();
  });
  it("sends nothing when the admin says no to the warning", async () => {
    const ask = confirmWith(false);
    expect(await putSubmissionStatus("pw", "a", "accepted", "investor-interest", {}, unproven)).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(puts).toBe(0);
  });
  it("accepts when the admin chooses to accept anyway", async () => {
    confirmWith(true);
    expect(await putSubmissionStatus("pw", "a", "accepted", "investor-interest", {}, unproven)).toBe(true);
    expect(puts).toBe(1);
  });
  it("does not ask for a form that lets somebody in", async () => {
    const ask = confirmWith(false);
    expect(await putSubmissionStatus("pw", "b", "accepted", "investor-interest", {}, proven)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });
});
