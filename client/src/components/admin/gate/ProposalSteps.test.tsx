// @vitest-environment jsdom
/**
 * Previous, Next and All proposals for the role (the lead, 11 Dec 2026). The order is the board's: one role's cards by
 * people's votes for that role, ties by arrival (boardModel.ts neighboursOf, the board.s own functions). Controls: sort
 * by arrival alone in neighboursOf (boardModel.ts), or drop the role filter, and the first test fails; drop the disabled end, and the
 * second does.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { DeskApplication } from "./comingInModel";
import { neighboursOf } from "./boardModel";
import ProposalSteps, { boardAddress, proposalAddress, useNeighbours } from "./ProposalSteps";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const row = (id: string, day: number, roles: Array<[string, string]>): DeskApplication => ({
  id,
  name: `Person ${id}`,
  stage: { key: "review", who: "", next: "" },
  roles: roles.map(([roleId, name]) => ({ roleId, name })),
  confirmedAt: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`,
});
const CHEF: [string, string] = ["r-chef", "Chef"];
const OPS: [string, string] = ["r-ops", "Operations"];
const DESK = [row("op-a", 1, [CHEF]), row("op-b", 2, [CHEF, OPS]), row("op-c", 3, [CHEF]), row("op-d", 4, [OPS]), row("op-e", 5, [CHEF])];
// People's votes: for Chef, e is voted up, b down; for Ops, b leads.
const VOTES = { cards: { "op-e": { rank: 2, mine: null, comments: 0 }, "op-b": { rank: 0, mine: null, comments: 0, roles: { "r-chef": { rank: -1, mine: null }, "r-ops": { rank: 3, mine: null } } } } } as any;

describe("the proposals before and after this one, in the board's order", () => {
  it("one role's cards by votes for that role, ties by arrival; the role the reader came from wins", () => {
    const n = neighboursOf(DESK, VOTES, "op-a")!;
    expect(n.roleId).toBe("r-chef");
    expect(n.refs).toEqual(["op-e", "op-a", "op-c", "op-b"]);
    expect([n.index, n.prev, n.next]).toEqual([1, "op-e", "op-c"]);
    const asOps = neighboursOf(DESK, VOTES, "op-b", "r-ops")!;
    expect([asOps.roleName, asOps.refs]).toEqual(["Operations", ["op-b", "op-d"]]);
    // A role the proposal does not name is not followed: its first role is.
    expect(neighboursOf(DESK, VOTES, "op-a", "r-ops")!.roleId).toBe("r-chef");
    expect(neighboursOf(DESK, null, "op-zz")).toBeNull();
  });

  it("draws Previous, 1 of 4, Next and All proposals for the role as links; the ends are disabled, not hidden", () => {
    const open = vi.fn();
    render(<ProposalSteps n={neighboursOf(DESK, VOTES, "op-e")!} at="top" onOpenView={open} keys />);
    const prev = document.querySelector('[data-proposal-step="prev"]') as HTMLAnchorElement;
    expect(prev.getAttribute("aria-disabled")).toBe("true");
    expect(prev.getAttribute("href")).toBeNull();
    expect(screen.getByText("1 of 4")).toBeTruthy();
    const next = screen.getByRole("link", { name: "Next →" });
    expect(next.getAttribute("href")).toBe(proposalAddress("op-a", "r-chef"));
    expect(next.getAttribute("href")).toContain("role=r-chef");
    const all = screen.getByRole("link", { name: "All proposals for Chef" });
    expect(all.getAttribute("href")).toBe(boardAddress("Chef", "op-e"));
    expect(all.getAttribute("href")).toContain("rolecard=Chef");
    fireEvent.click(next);
    expect(open).toHaveBeenCalledWith("application", { id: "op-a", role: "r-chef" });
    fireEvent.click(all);
    expect(open).toHaveBeenLastCalledWith("board", { rolecard: "Chef", card: "op-e" });
  });

  it("is a row of its own, never a card's row of acts: on a phone that one is three equal columns, and the way back stood five lines tall in it", () => {
    render(<ProposalSteps n={neighboursOf(DESK, VOTES, "op-a")!} at="top" />);
    const nav = document.querySelector("[data-proposal-steps]") as HTMLElement;
    expect(nav.className).toBe("gate-steps");
    expect(Array.from(nav.children).map((x) => (x as HTMLElement).dataset.proposalStep ?? (x.hasAttribute("data-proposal-place") ? "place" : "all"))).toEqual(["prev", "place", "next", "all"]);
    // The way back takes the whole line under the three (gate.css), however long its role's name is.
    expect(nav.lastElementChild!.classList.contains("gate-steps-all")).toBe(true);
    const css = readFileSync(path.resolve(__dirname, "gate.css"), "utf8");
    expect(css).toMatch(/\.gate-steps \{ display: grid; grid-template-columns: 1fr auto 1fr;/);
    expect(css).toMatch(/\.gate-steps > \.gate-steps-all \{ grid-column: 1 \/ -1;/);
  });

  it("the arrow keys move when no field has focus, and never from inside one", () => {
    const open = vi.fn();
    render(
      <>
        <input aria-label="a field" />
        <ProposalSteps n={neighboursOf(DESK, VOTES, "op-a")!} at="top" onOpenView={open} keys />
      </>,
    );
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(open).toHaveBeenLastCalledWith("application", { id: "op-c", role: "r-chef" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(open).toHaveBeenLastCalledWith("application", { id: "op-e", role: "r-chef" });
    open.mockClear();
    (screen.getByLabelText("a field") as HTMLInputElement).focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(open).not.toHaveBeenCalled();
  });
});

/*
 * ONCE A PERSON IS DECIDED THE ROW STAYS (23 Dec 2026). "2 of 4" was read only as the page opened; read again after the
 * decision, the board no longer lists that person, and the whole row would have gone with the next one still to read.
 */
describe("after a decision, the row still offers the people beside them", () => {
  /** The page as it hands the row what it reads (ApplicationPath.tsx): `version` moves after every press. */
  function Page({ at, version, open }: { at: string; version: number; open?: (view: string, params?: Readonly<Record<string, string>>) => void }) {
    return <ProposalSteps n={useNeighbours(at, "r-chef", version)} at="top" onOpenView={open} />;
  }
  let desk: DeskApplication[] | null;
  const serve = () => {
    desk = DESK;
    const reads: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      reads.push(url);
      const body = url === "/api/admin/open-proposals" ? (desk ? { proposals: desk } : null) : url === "/api/admin/gate-cards" ? VOTES : null;
      return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 500, headers: { "Content-Type": "application/json" } });
    }));
    return reads;
  };
  const step = (which: "prev" | "next") => document.querySelector(`[data-proposal-step="${which}"]`) as HTMLAnchorElement;
  const place = () => document.querySelector("[data-proposal-place]")?.textContent ?? null;
  const to = (which: "prev" | "next") => /id=([^&]+)/.exec(step(which)?.getAttribute("href") ?? "")?.[1] ?? null;
  // The board's order for Chef: op-e, op-a, op-c, op-b.
  const decide = async (r: ReturnType<typeof render>, at: string, gone: string[]) => {
    desk = DESK.filter((d) => !gone.includes(d.id));
    await act(async () => {
      r.rerender(<Page at={at} version={1} />);
    });
  };

  it("somebody in the middle of four: both neighbours stay, and only '2 of 4' goes", async () => {
    serve();
    const r = render(<Page at="op-a" version={0} />);
    await waitFor(() => expect(place()).toBe("2 of 4"));
    await decide(r, "op-a", ["op-a"]);
    await waitFor(() => expect(place()).toBeNull());
    expect([to("prev"), to("next")]).toEqual(["op-e", "op-c"]);
    expect(screen.getByRole("link", { name: "All proposals for Chef" })).toBeTruthy();
  });

  it("the last of them: only Previous stands", async () => {
    serve();
    const r = render(<Page at="op-b" version={0} />);
    await waitFor(() => expect(place()).toBe("4 of 4"));
    await decide(r, "op-b", ["op-b"]);
    await waitFor(() => expect(place()).toBeNull());
    expect(to("prev")).toBe("op-c");
    expect(step("next").getAttribute("aria-disabled")).toBe("true");
  });

  it("a neighbour decided too is passed over for the nearest one still on the board", async () => {
    serve();
    const r = render(<Page at="op-a" version={0} />);
    await waitFor(() => expect(place()).toBe("2 of 4"));
    await decide(r, "op-a", ["op-a", "op-c"]);
    await waitFor(() => expect(place()).toBeNull());
    expect([to("prev"), to("next")]).toEqual(["op-e", "op-b"]);
  });

  it("control: an act that decides nothing reads the place again, and a read that fails keeps the row as it was", async () => {
    const reads = serve();
    const r = render(<Page at="op-a" version={0} />);
    await waitFor(() => expect(place()).toBe("2 of 4"));
    // Somebody ahead of them was decided by another person meanwhile: the number follows.
    await decide(r, "op-a", ["op-e"]);
    await waitFor(() => expect(place()).toBe("1 of 3"));
    desk = null;
    const before = reads.length;
    await act(async () => {
      r.rerender(<Page at="op-a" version={2} />);
    });
    await waitFor(() => expect(reads.length).toBe(before + 2));
    expect(place()).toBe("1 of 3");
    // Somebody else's page starts with no row, never the last person's.
    desk = DESK;
    r.rerender(<Page at="op-b" version={2} />);
    expect(document.querySelector("[data-proposal-steps]")).toBeNull();
    await waitFor(() => expect(place()).toBe("4 of 4"));
  });
});
