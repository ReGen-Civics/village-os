// @vitest-environment jsdom
/**
 * K51 point 5: the member notice's panel says why no notice can open, in place of a dead button; with nothing in the
 * way, it offers the one button.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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

  it("with nothing in the way, offers the one button", async () => {
    draw(read({}));
    await waitFor(() => expect(document.querySelector("[data-crowdpool-notice-open]")).not.toBeNull());
    expect(document.querySelector("[data-crowdpool-notice-blocked]")).toBeNull();
  });
});
