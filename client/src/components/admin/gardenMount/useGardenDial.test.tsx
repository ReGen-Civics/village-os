// @vitest-environment jsdom
/**
 * THE GARDEN'S DIAL, AS ADMIN READS IT.
 *
 * `platform.admin_garden` ships off, and with it off Admin is exactly as it is
 * today. These hold that the dial is read as on only when the village's own
 * answer says so: unknown, missing, refused and unreachable are all off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { VARIABLES } from "@shared/gameVariables";
import { GARDEN_DIAL, GARDEN_DIAL_KEPT, gardenDialFrom, useGardenDial } from "./useGardenDial";

const answer = (value: unknown, extra: Record<string, unknown> = {}) => ({
  categories: [
    { name: "Game", variables: [{ key: "quests.something", value: "true" }] },
    { name: "Platform", variables: [{ key: GARDEN_DIAL, value, default: "false", ...extra }] },
  ],
});

function serve(reply: { status: number; body: unknown } | "offline") {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    if (reply === "offline") throw new Error("offline");
    return { ok: reply.status >= 200 && reply.status < 300, status: reply.status, json: async () => reply.body };
  }));
  return asked;
}

function Probe({ token }: { token: string | null }) {
  return <p data-testid="dial">{useGardenDial(token) ? "garden" : "today"}</p>;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the dial itself", () => {
  it("is a platform dial that ships off", () => {
    const dial = VARIABLES.find((v) => v.key === GARDEN_DIAL);
    expect(dial).toBeTruthy();
    expect(dial?.type).toBe("boolean");
    expect(dial?.default).toBe("false");
  });

  it("is on only when the village's answer says true", () => {
    expect(gardenDialFrom(answer("true"))).toBe(true);
    expect(gardenDialFrom(answer(true))).toBe(true);
    expect(gardenDialFrom(answer("false"))).toBe(false);
    expect(gardenDialFrom(answer("yes"))).toBe(false);
    expect(gardenDialFrom(answer(undefined))).toBe(false);
    // An answer that does not carry the dial at all is not an answer about it.
    expect(gardenDialFrom({ categories: [{ variables: [{ key: "other", value: "true" }] }] })).toBeNull();
    expect(gardenDialFrom({})).toBeNull();
    expect(gardenDialFrom(null)).toBeNull();
  });
});

describe("as Admin reads it", () => {
  it("draws today's shell until the answer is known, and never asks before sign-in", async () => {
    const asked = serve({ status: 200, body: answer("true") });
    const { rerender } = render(<Probe token={null} />);
    expect(screen.getByTestId("dial").textContent).toBe("today");
    expect(asked).toEqual([]);
    rerender(<Probe token="t" />);
    expect(screen.getByTestId("dial").textContent).toBe("today");
    await waitFor(() => expect(screen.getByTestId("dial").textContent).toBe("garden"));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/\/admin\/variables$/);
  });

  it("stays on today's shell when the dial is off, missing, refused or unreachable", async () => {
    for (const reply of [{ status: 200, body: answer("false") }, { status: 200, body: {} }, { status: 403, body: { error: "forbidden" } }, { status: 500, body: {} }, "offline" as const]) {
      localStorage.clear();
      const asked = serve(reply);
      render(<Probe token="t" />);
      await waitFor(() => expect(asked).toHaveLength(1));
      await new Promise((r) => setTimeout(r, 0));
      expect(screen.getByTestId("dial").textContent).toBe("today");
      cleanup();
    }
  });

  it("opens on the garden at once on a device that last saw it on, and corrects itself if the village turned it off", async () => {
    localStorage.setItem(GARDEN_DIAL_KEPT, "1");
    serve({ status: 200, body: answer("false") });
    render(<Probe token="t" />);
    expect(screen.getByTestId("dial").textContent).toBe("garden");
    await waitFor(() => expect(screen.getByTestId("dial").textContent).toBe("today"));
    expect(localStorage.getItem(GARDEN_DIAL_KEPT)).toBe("0");
  });
});
