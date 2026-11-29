// @vitest-environment jsdom
/**
 * /admin/mint says which changes wait for the next moon (the Admin Garden overseer's Greenhouse design, C2, 28 Nov
 * 2026). A rule change is queued for the next cycle (`queueRuleChange`, server/lib/economy.ts); a dial on this page
 * is written through `PUT /api/admin/variables/:key`, which stores it at once (server/lib/dialWrite.ts). The lede
 * used to say every change here waits for the moon, which was untrue of the dials drawn under it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ loading: false, user: { id: "u1", role: "admin" } }) }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "t" }));

import Mint from "./Mint";

const view = {
  cycleKey: "c1",
  moon: { ordinal: null, standing: "unanchored", cycleNumber: 1, startsAt: "2026-11-09T00:00:00Z", endsAt: "2026-12-09T00:00:00Z" },
  rules: [],
  supply: [],
  settlementPreview: { seats: 0, duesPayers: 0, mints: [] },
};
const dial = { key: "economy.voice_claim_threshold", label: "Voice threshold", description: "How much voice a claim takes.", type: "integer", value: "10", default: "10", isDefault: true, min: 0, max: 100 };

function serve() {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const body = url.startsWith("/api/admin/economy")
      ? view
      : url.startsWith("/api/admin/variables")
        ? { categories: [{ name: "The Mint", variables: [dial] }] }
        : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Mint's lede", () => {
  it("says a change to what the village pays waits for the moon, and the dials below change at once", async () => {
    serve();
    render(<Mint />);
    await screen.findByText("When voice can be claimed");
    const lede = screen.getByText(/What this village pays for, and what it has issued\./).textContent ?? "";
    expect(lede).not.toMatch(/Every change here/);
    expect(lede).toContain("A change to what it pays takes effect at the next moon");
    expect(lede).toContain("The dials under When voice can be claimed change at once.");
    // The dials' own line agrees with the lede: a founder's change lands straight away.
    expect(document.body.textContent).toContain("A change you make here takes effect straight away");
  });
});
