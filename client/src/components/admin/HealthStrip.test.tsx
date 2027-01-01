// @vitest-environment jsdom
/**
 * THE CONNECTIONS, ABOVE A ROOM: one line while something that worked has stopped, and nothing when all is well or when a
 * service was simply never connected (the coordinator, 23 Dec 2026). At the Fire's home and at setup, every connection with
 * its word, as before.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import HealthStrip from "./HealthStrip";

const card = (module: string, verdict: string) => ({ module, health: [{ verdict }] });
let reads = 0;
const serve = (cards: unknown[]) => {
  reads = 0;
  vi.stubGlobal("fetch", vi.fn(async () => { reads += 1; return new Response(JSON.stringify({ cards }), { status: 200 }); }));
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the one line above a room", () => {
  it("says how many broke, and opens the connections", async () => {
    serve([card("email", "failing"), card("payments", "working")]);
    const open = vi.fn();
    render(<HealthStrip password="tok" full={false} onOpen={open} />);
    const line = await screen.findByRole("button", { name: "1 connection needs you." });
    expect(line.getAttribute("data-broken-connections")).toBe("1");
    fireEvent.click(line);
    expect(open).toHaveBeenCalledWith("integrations");
  });

  it("is not there when nothing broke, nor for a service nobody connected", async () => {
    for (const cards of [[], ["email", "payments", "events", "saberra"].map((m) => card(m, "working")), [card("email", "unproven")]]) {
      serve(cards);
      const { container } = render(<HealthStrip password="tok" full={false} onOpen={vi.fn()} />);
      await waitFor(() => expect(reads).toBe(1));
      await new Promise((r) => setTimeout(r, 20));
      expect(container.innerHTML).toBe("");
      cleanup();
    }
  });

  it("CONTROL: with every connection drawn, the same broken one says so in its own word", async () => {
    serve([card("email", "failing")]);
    render(<HealthStrip password="tok" onOpen={vi.fn()} />);
    expect((await screen.findByRole("button", { name: /Email/ })).textContent).toContain("Broken right now");
    expect(screen.getByRole("list", { name: "Connections" })).toBeTruthy();
  });
});
