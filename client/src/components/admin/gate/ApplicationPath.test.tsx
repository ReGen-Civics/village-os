// @vitest-environment jsdom
/** One application's path inside the Gate (step 2): the deciders' page's body in the Gate's own frame, and never the reverse. */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const seen: Array<{ id: string; back: unknown; world: unknown; frame: string }> = [];
vi.mock("@/pages/OpenProposal", () => ({
  OpenProposalBody: ({ id, Frame, back, world }: { id: string; Frame: (p: { children: ReactNode }) => ReactNode; back?: unknown; world?: string }) => {
    seen.push({ id, back, world, frame: Frame.name });
    return <Frame><div data-testid="body">proposal {id}</div></Frame>;
  },
}));

import ApplicationPath, { opIdOf } from "./ApplicationPath";

afterEach(() => { cleanup(); seen.length = 0; });

describe("one application, inside the Gate", () => {
  it("reads the proposal's id out of the Gate's own reference", () => {
    expect(opIdOf("op-abc123")).toBe("abc123");
    for (const bad of [undefined, "", "op-", "sa-12", "abc"]) expect(opIdOf(bad)).toBeNull();
  });

  it("draws the deciders' page's body with no layout, no back link and no world of its own", () => {
    render(<ApplicationPath appRef="op-p2" onBack={() => {}} />);
    expect(screen.getByTestId("body").textContent).toBe("proposal p2");
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ id: "p2", back: null, world: "", frame: "NoLayout" });
  });

  it("has Coming in one press back", () => {
    const back = vi.fn();
    render(<ApplicationPath appRef="op-p2" onBack={back} />);
    fireEvent.click(screen.getByRole("button", { name: "Coming in" }));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("sends a member's application to its own page for now, and says an address that names none names none", () => {
    const { container, unmount } = render(<ApplicationPath appRef="sa-77" onBack={() => {}} />);
    expect(seen).toHaveLength(0);
    expect((container.querySelector("[data-gate-member-application] a") as HTMLAnchorElement).getAttribute("href")).toBe("/role-applications/77");
    unmount();
    render(<ApplicationPath appRef={undefined} onBack={() => {}} />);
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
