// @vitest-environment jsdom
/** The button that copies an instruction for a steward's own assistant. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import HandToClaude from "./HandToClaude";

const A = "0x" + "a1".repeat(20);
const values = { kind: "airdrop" as const, title: "River, moves 3 to 3", text: "One person.", token: A, lines: [{ address: A, amount: "3" }] };
const clipboard = (write: (s: string) => Promise<void>) => Object.defineProperty(navigator, "clipboard", { value: { writeText: write }, configurable: true });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("HandToClaude", () => {
  it("reads the village's own space, and copies what it shows", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ moduleOn: true, open: true, spaceSlug: "river", parts: [] }) })));
    const write = vi.fn(async () => {});
    clipboard(write);
    render(<HandToClaude {...values} />);
    await waitFor(() => expect(screen.getByText(/"spaceSlug": "river"/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Hand this to your Claude" }));
    await screen.findByText(/^Copied\./);
    expect(write).toHaveBeenCalledWith(screen.getByText(/"spaceSlug": "river"/).textContent);
  });

  it("asks nobody for the space when it was handed one", () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    render(<HandToClaude {...values} spaceSlug="lake" />);
    expect(screen.getByText(/"spaceSlug": "lake"/)).toBeInTheDocument();
    expect(fetched).not.toHaveBeenCalled();
  });

  it("opens the words when the browser will not copy", async () => {
    clipboard(async () => { throw new Error("no"); });
    const { container } = render(<HandToClaude {...values} spaceSlug="lake" />);
    fireEvent.click(screen.getByRole("button", { name: "Hand this to your Claude" }));
    await screen.findByText(/Copying was blocked/);
    expect(container.querySelector("details")!.open).toBe(true);
  });

  it("draws nothing when there is nothing Hypha would take", () => {
    const { container } = render(<HandToClaude {...values} token="" spaceSlug="lake" />);
    expect(container).toBeEmptyDOMElement();
  });
});
