// @vitest-environment jsdom
/**
 * WHAT A DIAL'S CARD SAYS BEFORE ANYBODY TYPES, AND THE LINK THAT OPENS IT (23 Dec 2026). The old module settings page
 * gave a dial's lowest and highest number, found a dial by the words of its choices, opened on the one a link named, and
 * warned about a threshold no vote could reach. The Greenhouse says and does the same.
 */
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MODULES } from "@shared/modules";
import { VARIABLES_BY_KEY } from "@shared/gameVariables";
import DialCard from "./DialCard";
import { findDials, type DialRow } from "./dials";
import { useGreenhouseWords } from "./greenhouseWords";
import { View } from "./panel";

const dial = (over: Partial<DialRow>): DialRow => ({ key: "org.term_days", label: "How long a role is held", category: "People", type: "number", value: "30", default: "30", isDefault: true, ...over }) as DialRow;

function Typed({ d }: { d: DialRow }) {
  const words = useGreenhouseWords();
  const [draft, setDraft] = useState<string | undefined>();
  return <DialCard dial={d} draft={draft} onDraft={(_, v) => setDraft(v)} open onToggle={vi.fn()} path="yours" words={words} />;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the range a dial takes", () => {
  it("is one line on the open card, with the unit it counts in", () => {
    const { container } = render(<Typed d={dial({ min: 1, max: 90, unit: "days" })} />);
    expect(container.querySelector("[data-dial-range]")?.textContent).toBe("From 1 to 90 days.");
    cleanup();
    expect(render(<Typed d={dial({ min: 0, max: 5 })} />).container.querySelector("[data-dial-range]")?.textContent).toBe("From 0 to 5.");
  });

  it("is left out where the dial has no such range", () => {
    expect(render(<Typed d={dial({ min: 1 })} />).container.querySelector("[data-dial-range]")).toBeNull();
    cleanup();
    expect(render(<Typed d={dial({ type: "text", value: "Hello" })} />).container.querySelector("[data-dial-range]")).toBeNull();
  });
});

describe("a vote's threshold typed too high", () => {
  it("warns about the stalemate as it is typed, and is quiet below it", () => {
    const row = VARIABLES_BY_KEY["governance.unity_pct"];
    render(<Typed d={dial({ ...row, value: String(row.default), default: String(row.default) } as Partial<DialRow>)} />);
    const field = screen.getByRole("spinbutton");
    fireEvent.change(field, { target: { value: "97" } });
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.change(field, { target: { value: "99" } });
    expect(screen.getByRole("status").textContent).toContain("stalemate");
  });
});

describe("a dial found by what it can be set to", () => {
  it("answers the words of its choices, and another dial does not", () => {
    const list = [
      dial({ key: "a.one", label: "Who may invite", type: "choice", choices: [{ value: "x", label: "Everybody on the lantern walk" }] } as Partial<DialRow>),
      dial({ key: "b.two", label: "How long a role is held" }),
    ];
    expect(findDials("lantern", list).map((d) => d.key)).toEqual(["a.one"]);
  });
});

describe("a link to one dial of a module", () => {
  it("opens that dial on the module's own page, once the dials are drawn", async () => {
    const owner = MODULES.find((m) => !m.core)!;
    const rows = ["gh.first", "gh.second"].map((key) => dial({ key, label: `The dial ${key}`, modules: [owner.id], min: 1, max: 9 } as Partial<DialRow>));
    const answers: Record<string, unknown> = {
      "/api/modules/catalog": { groups: [], builder: {}, modules: [{ ...owner, lifecycle: "members" }], viewer: { mode: "steward", launched: false, canSwitch: true, canPause: true } },
      "/api/admin/modules": { modules: [{ id: owner.id, lifecycle: "members", ready: { ok: true } }] },
      "/api/admin/variables": { categories: [{ name: "People", variables: rows }], moduleSettings: [] },
    };
    vi.stubGlobal("fetch", vi.fn(async (url: unknown) => new Response(JSON.stringify(answers[String(url).split("?")[0]] ?? {}), { status: 200 })));
    vi.stubGlobal("scrollTo", vi.fn());
    window.history.replaceState({}, "", `/admin?place=greenhouse&view=module&module=${owner.id}&setting=gh.second`);
    const { container } = render(<View view="module" params={{ module: owner.id, setting: "gh.second" }} token="tok" onOpenTab={vi.fn()} onOpenView={vi.fn()} />);
    const head = (key: string) => container.querySelector(`[data-greenhouse-dial="${key}"] > button`);
    await waitFor(() => expect(head("gh.second")?.getAttribute("aria-expanded")).toBe("true"));
    expect(head("gh.first")?.getAttribute("aria-expanded")).toBe("false");
    // Closed by hand, it stays closed: the link opens it once.
    fireEvent.click(head("gh.second")!);
    await waitFor(() => expect(head("gh.second")?.getAttribute("aria-expanded")).toBe("false"));
  });
});
