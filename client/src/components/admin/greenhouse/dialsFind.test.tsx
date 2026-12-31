// @vitest-environment jsdom
/**
 * ONE "Find a dial" ON THE DIALS VIEW. The shell draws the place's Rail beside the work, and the Rail held a narrow
 * Find of its own while the Dials view drew the full-width one: two boxes, the narrow one cut off at 1440. The Rail now
 * draws nothing on the Dials view. This draws both the way the shell does and counts the fields. No pictures: the
 * Greenhouse has no screenshot harness, so the widths were not drawn here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { View, Rail } from "./panel";

const answer = {
  categories: [
    {
      name: "Governance",
      variables: [
        { key: "governance.quorum_fallback", label: "Quorum fallback", description: "What counts when too few vote.", category: "Governance", type: "boolean", default: false, value: false, isDefault: true },
        { key: "membership.vouches_required", label: "Vouches to join", description: "How many vouches joining takes.", category: "Governance", type: "number", default: 2, value: 2, isDefault: true },
      ],
    },
  ],
  moduleSettings: [],
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(answer), { status: 200 })));
});
afterEach(cleanup);

/** The shell's own arrangement: the rail's wrapper beside the view. */
function shell(view: string) {
  const open = vi.fn();
  const out = render(
    <div>
      <aside data-kit-rail="">
        <div data-garden-rail=""><Rail tab={null} view={view} onOpenTab={vi.fn()} onOpenView={open} /></div>
      </aside>
      <main><View view={view} params={{}} token="tok" onOpenTab={vi.fn()} onOpenView={open} /></main>
    </div>,
  );
  return { ...out, open };
}

describe("Find a dial on the Dials view", () => {
  it("is one field, in the view and not in the rail", async () => {
    const { container } = shell("dials");
    await waitFor(() => expect(screen.getByText("Quorum fallback")).toBeTruthy());
    expect(screen.getAllByLabelText("Find a dial")).toHaveLength(1);
    expect(container.querySelector("[data-garden-rail]")?.querySelector("textarea, input")).toBeNull();
    expect(container.querySelector("[data-garden-rail]")?.textContent).toBe("");
    expect(container.querySelector("main")?.querySelector("#gh-find")).not.toBeNull();
  });

  it("is reachable and works: typing narrows the list to the dial asked for", async () => {
    shell("dials");
    await waitFor(() => expect(screen.getByText("Quorum fallback")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Find a dial"), { target: { value: "vouches" } });
    await waitFor(() => expect(screen.queryByText("Quorum fallback")).toBeNull());
    expect(screen.getAllByText("Vouches to join").length).toBeGreaterThan(0);
  });

  it("the rail still carries its Find on a view that has none of its own", () => {
    shell("changes");
    expect(screen.getAllByLabelText("Find a dial")).toHaveLength(1);
  });
});

/** A screen of this width: matchMedia answers for the one query the hook asks. */
function screenWidth(px: number) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 479px)" ? px < 480 : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

describe("the Find box's hint fits a narrow screen", () => {
  const LONG = "A word, a key, or a question like: how many vouches admit a member?";
  afterEach(() => vi.unstubAllGlobals());

  it("is the short form at 390 and the long one at 1440, in the view", async () => {
    screenWidth(390);
    const narrow = shell("dials");
    await waitFor(() => expect(screen.getByText("Quorum fallback")).toBeTruthy());
    expect(screen.getByLabelText("Find a dial").getAttribute("placeholder")).toBe("Word or question");
    narrow.unmount();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(answer), { status: 200 })));
    screenWidth(1440);
    shell("dials");
    await waitFor(() => expect(screen.getByText("Quorum fallback")).toBeTruthy());
    expect(screen.getByLabelText("Find a dial").getAttribute("placeholder")).toBe(LONG);
  });

  it("is the short form in the rail's Find at 390", () => {
    screenWidth(390);
    shell("changes");
    expect(screen.getByLabelText("Find a dial").getAttribute("placeholder")).toBe("Word or question");
  });
});
