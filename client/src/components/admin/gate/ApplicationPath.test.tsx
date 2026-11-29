// @vitest-environment jsdom
/** One application's path inside the Gate (steps 2 and 3): the Next act panel above the deciders' page's body, in the Gate's own frame, and never the reverse. */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const seen: Array<{ id: string; back: unknown; bare: unknown; frame: string }> = [];
let changed: (() => void) | undefined;
vi.mock("@/pages/OpenProposal", () => ({
  OpenProposalBody: ({ id, Frame, back, bare, onChanged }: { id: string; Frame: (p: { children: ReactNode }) => ReactNode; back?: unknown; bare?: boolean; onChanged?: () => void }) => {
    seen.push({ id, back, bare, frame: Frame.name });
    changed = onChanged;
    return <Frame><div data-testid="body">proposal {id}</div></Frame>;
  },
}));
const panels: Array<{ appId: string; version: number }> = [];
vi.mock("@/components/admin/gardenOutside/OutsidePageView", () => ({ OutsidePageView: ({ page }: { page?: string }) => <div data-testid="outside">outside {page}</div> }));
vi.mock("./NextAct", () => ({
  default: ({ appId, version }: { appId: string; version: number }) => {
    panels.push({ appId, version });
    return <div data-testid="panel">panel {appId} v{version}</div>;
  },
}));

import ApplicationPath, { opIdOf } from "./ApplicationPath";

afterEach(() => { cleanup(); seen.length = 0; panels.length = 0; changed = undefined; });

describe("one application, inside the Gate", () => {
  it("reads the proposal's own id out of the address, and still reads the doubled form step 2 first sent", () => {
    expect(opIdOf("op-abc123")).toBe("op-abc123");
    expect(opIdOf("op-op-abc123")).toBe("op-abc123");
    for (const bad of [undefined, "", "op-", "op-op-", "sa-12", "abc"]) expect(opIdOf(bad)).toBeNull();
  });

  it("draws the Next act panel above the deciders' page's body, which has no layout, no back link and no world of its own", () => {
    const { container } = render(<ApplicationPath appRef="op-p2" />);
    const order = Array.from(container.querySelectorAll("[data-testid]")).map((e) => e.getAttribute("data-testid"));
    expect(order).toEqual(["panel", "body"]);
    expect(seen[0]).toMatchObject({ id: "op-p2", back: null, bare: true, frame: "NoLayout" });
    expect(panels[0]).toEqual({ appId: "op-p2", version: 0 });
  });

  it("has no Coming in button of its own: the place's row already has one", () => {
    render(<ApplicationPath appRef="op-p2" />);
    expect(screen.queryByRole("button", { name: "Coming in" })).toBeNull();
  });

  it("makes the panel read again each time the page below has changed", () => {
    render(<ApplicationPath appRef="op-p2" />);
    act(() => changed?.());
    expect(panels[panels.length - 1]).toEqual({ appId: "op-p2", version: 1 });
    act(() => changed?.());
    expect(panels[panels.length - 1].version).toBe(2);
  });

  it("draws a member's application as its own page inside the Gate, and says an address that names none names none", () => {
    const { container, unmount } = render(<ApplicationPath appRef="sa-77" />);
    // The application's own id once, and the doubled form still lands on the same page.
    const doubled = render(<ApplicationPath appRef="sa-sa-77" />);
    expect(doubled.container.querySelector("[data-testid=outside]")?.textContent).toBe("outside /role-applications/sa-77");
    doubled.unmount();
    expect(seen).toHaveLength(0);
    expect(panels).toHaveLength(0);
    expect(container.querySelector("[data-gate-member-application] [data-testid=outside]")?.textContent).toBe("outside /role-applications/sa-77");
    unmount();
    render(<ApplicationPath appRef={undefined} />);
    expect(screen.getByRole("alert").textContent).toContain("This address names no application.");
    expect(seen).toHaveLength(0);
  });
});

describe("the deciders' page never imports the Gate", () => {
  const read = (p: string) => readFileSync(path.resolve(__dirname, "../../..", p), "utf8");
  it("holds for the page and the pieces it draws, which a member route opens", () => {
    for (const file of ["pages/OpenProposal.tsx", "components/openProposal/Walkthrough.tsx", "components/review/ReviewPanel.tsx"]) {
      const src = read(file);
      expect(src, file).not.toMatch(/from\s+["']@\/components\/admin\//);
      expect(src, file).not.toMatch(/from\s+["'][^"']*\/admin\/gate/);
    }
  });
});
