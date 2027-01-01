// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { AdminSeraChip, SeraAdminHome } from "./AdminSeraLink";

afterEach(() => vi.unstubAllGlobals());

describe("Sera board link", () => {
  /** The catalog says who is looking, and the helper's status says who could answer (Sera, once she is connected). */
  const village = (mode: string, available: string[]) =>
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, json: async () => (String(url).endsWith("/admin/helper") ? { on: true, available, names: {} } : { viewer: { mode } }) })));
  const settled = async (reads: number) => { await waitFor(() => expect(fetch).toHaveBeenCalledTimes(reads)); await new Promise((r) => setTimeout(r, 10)); };

  it("shows the chip for a steward while Sera is connected", async () => {
    village("steward", ["anthropic", "sera"]);
    render(<AdminSeraChip password="tok" />);
    expect((await screen.findByRole("link", { name: "Sera board" })).getAttribute("href")).toBe("/modules/saberra");
  });

  it("offers no door to a board with nobody behind it: a steward whose village has not connected Sera sees none", async () => {
    village("steward", ["anthropic"]);
    render(<AdminSeraChip password="tok" />);
    await settled(2);
    expect(screen.queryByRole("link", { name: "Sera board" })).toBeNull();
  });

  it("shows nothing to anybody else, and does not ask about Sera for them", async () => {
    village("member", ["sera"]);
    render(<AdminSeraChip password="tok" />);
    await settled(1);
    expect(screen.queryByRole("link", { name: "Sera board" })).toBeNull();
  });

  it("points back at the board from admin", () => {
    render(<SeraAdminHome />);
    expect(screen.getByRole("link", { name: "Open the Sera board" }).getAttribute("href")).toBe("/modules/saberra");
  });
});
