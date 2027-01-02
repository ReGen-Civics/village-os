// @vitest-environment jsdom
/**
 * YOUR MOVE AT THE GATE (the lead, 30 Nov 2026): the onboarding host sees "Your move N" in the member garden, and the
 * Gate counts. Read from the person's own waiting-on-me, only when the Gate is open to them. (The garden's other read,
 * who holds each building, is made for everybody and is usePlaceHolders.test.tsx's.)
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import MemberGarden from "./MemberGarden";

i18n.loadAndActivate({ locale: "en", messages: {} });
const MOVES = "/api/governance/waiting-on-me";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const draw = (places: Array<"gate" | "spring">) =>
  render(
    <I18nProvider i18n={i18n}>
      <MemberGarden personKey="u-host" villageName="Test Village" places={places} doors={Object.fromEntries(places.map((p) => [p, `/admin?place=${p}`]))} onSignIn={() => undefined} token="t" />
    </I18nProvider>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the member garden's Gate count", () => {
  it("says Your move N and lights the Gate with what waits on this person", async () => {
    const fetched: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      fetched.push(url);
      return url === MOVES ? json({ openProposals: [{ id: "op-1" }, { id: "op-2" }], applications: [{ id: "sa-1" }] }) : json({}, 404);
    }));
    draw(["gate"]);
    await waitFor(() => expect(screen.getByText("Your move: 3 at the Gate.")).toBeTruthy());
    expect(fetched.filter((u) => u !== "/api/garden/holders")).toEqual([MOVES]);
    expect(screen.getByRole("link", { name: /Gate, needs you/ })).toBeTruthy();
  });

  it("reads nothing when the Gate is closed to them, and says nothing new when the read fails", async () => {
    const calls = vi.fn(async (_url: string) => json({}, 500));
    vi.stubGlobal("fetch", calls);
    const askedForMoves = () => calls.mock.calls.filter(([url]) => url === MOVES).length;
    const closed = draw(["spring"]);
    expect(askedForMoves()).toBe(0);
    expect(screen.getByText("Every place of the village, open where you can act.")).toBeTruthy();
    closed.unmount();
    draw(["gate"]);
    await waitFor(() => expect(askedForMoves()).toBe(1));
    expect(screen.getByText("Every place of the village, open where you can act.")).toBeTruthy();
    expect(screen.queryByText(/Your move/)).toBeNull();
  });
});
