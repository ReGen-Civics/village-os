// @vitest-environment jsdom
/** One application's path inside the Gate (steps 2 and 3): who it is first, the Next act right under them, then the deciders' page's body, in the Gate's own frame, and never the reverse. */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const seen: Array<{ id: string; back: unknown; bare: unknown; frame: string }> = [];
let changed: (() => void) | undefined;
vi.mock("@/pages/OpenProposal", () => ({
  OpenProposalBody: ({ id, Frame, back, bare, onChanged, underPerson }: { id: string; Frame: (p: { children: ReactNode }) => ReactNode; back?: unknown; bare?: boolean; onChanged?: () => void; underPerson?: ReactNode }) => {
    seen.push({ id, back, bare, frame: Frame.name });
    changed = onChanged;
    return <Frame><div data-testid="person">who {id} is</div>{underPerson}<div data-testid="body">proposal {id}</div></Frame>;
  },
}));
const panels: Array<{ appId: string; version: number }> = [];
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

  it("carries the applicant's whole story one press away, between the Next act and the page, with no card-only parts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith("/api/admin/gate-cards/op-p2/timeline")
          ? new Response(JSON.stringify({ timeline: { ref: "op-p2", first: null, entries: [{ at: "2026-11-25T12:00:00Z", event: "submitted", actor: "applicant", by: null }] } }), { status: 200, headers: { "Content-Type": "application/json" } })
          : new Response("{}", { status: 404 }),
      ),
    );
    try {
      const { container } = render(<ApplicationPath appRef="op-p2" />);
      const details = container.querySelector('[data-gate-story="op-p2"]') as HTMLDetailsElement;
      expect(details).toBeTruthy();
      await act(async () => {
        details.open = true;
        fireEvent(details, new Event("toggle"));
      });
      // A name taken off reads as "the applicant", never as a blank.
      await waitFor(() => expect(details.querySelector('[data-gate-story-event="submitted"]')?.textContent).toContain("the applicant sent a proposal."));
      // The page is the application and its Next act says whose move: no waiting line and no doors here.
      expect(details.querySelector("[data-gate-story-waiting]")).toBeNull();
      expect(details.querySelector("[data-gate-story-acts]")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("draws the person first, then the Next act and the rest of the deciders' page, which has no layout, no back link and no world of its own", () => {
    const { container } = render(<ApplicationPath appRef="op-p2" />);
    const order = Array.from(container.querySelectorAll("[data-testid]")).map((e) => e.getAttribute("data-testid"));
    expect(order).toEqual(["person", "panel", "body"]);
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

  it("opens a member's application on its own page by a link, and says an address that names none names none", () => {
    const { container, unmount } = render(<ApplicationPath appRef="sa-77" />);
    // The application's own id once, and the doubled form still lands on the same page.
    const doubled = render(<ApplicationPath appRef="sa-sa-77" />);
    expect(doubled.container.querySelector("[data-gate-member-application] a")?.getAttribute("href")).toBe("/role-applications/sa-77");
    doubled.unmount();
    expect(seen).toHaveLength(0);
    expect(panels).toHaveLength(0);
    expect(container.querySelector("[data-gate-member-application] a")?.getAttribute("href")).toBe("/role-applications/sa-77");
    // Its story stands on this page too, as on its card (the walk of 30 Nov 2026 found the page empty), read only when opened.
    expect(container.querySelector('[data-gate-story="sa-77"]')).not.toBeNull();
    expect(seen).toHaveLength(0);
    unmount();
    render(<ApplicationPath appRef={undefined} />);
    expect(screen.getByRole("alert").textContent).toContain("This address names no proposal.");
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
