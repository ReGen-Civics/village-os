// @vitest-environment jsdom
/**
 * K51 point 5: the member notice's panel says why no notice can open, in place of a dead button; with nothing in the
 * way, it offers the one button.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderHook } from "@testing-library/react";
import CrowdpoolNoticePanel from "./CrowdpoolNoticePanel";
import { useCrowdpoolWords } from "./CrowdpoolWords";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const read = (over: Record<string, unknown>) => ({ needed: true, notice: null, lots: [], lotId: null, words: { title: "Stop Sam from answering their own offer?", doc: "The words." }, wordsHash: "h", rule: { rollSize: 3, turnoutPct: 20 }, canOpen: true, blocked: null, ...over });
const draw = (body: unknown) => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
  const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
  render(<CrowdpoolNoticePanel token="tok" offerId="co-1" w={w} zone="UTC" reload={() => {}} />);
};

describe("the member notice's panel", () => {
  it("says why no notice can open, for each reason, and shows no button", async () => {
    for (const [blocked, words] of [
      ["NO_LOT_IN_REACH", "none of the lots this offer asks for can be given to it"],
      ["STOPPED", "a village vote stopped you, this offer, or somebody it names"],
      ["VOTE_STILL_COUNTS", "a member vote on this offer, or about you, still runs"],
      ["NOBODY_CAN_VOTE", "nobody who is not named on the offer can vote"],
    ] as const) {
      draw(read({ canOpen: false, blocked }));
      const line = await screen.findByText((_, el) => el?.getAttribute("data-crowdpool-notice-blocked") === blocked);
      expect(line.textContent, blocked).toContain(words);
      expect(document.querySelector("[data-crowdpool-notice-open]"), blocked).toBeNull();
      cleanup();
    }
  });

  it("K52 point 5: a notice that ended while members were told says so, and the room reads the offer again", async () => {
    const ended = { error: "NOTICE_ENDED", notice: { id: "cn-1", state: "ended" } };
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: { method?: string }) => (init?.method === "POST" ? new Response(JSON.stringify(ended), { status: 409 }) : new Response(JSON.stringify(read({})), { status: 200 }))));
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const reload = vi.fn();
    render(<CrowdpoolNoticePanel token="tok" offerId="co-1" w={w} zone="UTC" reload={reload} />);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-notice-open]")).not.toBeNull());
    fireEvent.click(document.querySelector("[data-crowdpool-notice-open]")!);
    await screen.findByText(/The notice ended while members were being told/);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("with nothing in the way, offers the one button", async () => {
    draw(read({}));
    await waitFor(() => expect(document.querySelector("[data-crowdpool-notice-open]")).not.toBeNull());
    expect(document.querySelector("[data-crowdpool-notice-blocked]")).toBeNull();
  });
});
