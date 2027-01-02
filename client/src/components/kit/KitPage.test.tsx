// @vitest-environment jsdom
/**
 * THE PAGE SKELETON (PASS-2, 28 Nov 2026): work two thirds and the side panel one third from 1280, one column below
 * with the panel as a sheet rising from a bar at the foot. The panel is a slot, drawn once. The kit costs member pages
 * nothing: its look is kit.css, imported by the kit's own files, and no kit file carries a Tailwind utility.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Suspense, createContext, lazy, useContext, useState, type ReactNode } from "react";
import { KitPage, WIDE_QUERY, useKitRailCount } from "./KitPage";

afterEach(cleanup);

const here = path.dirname(fileURLToPath(import.meta.url));
const css = fs.readFileSync(path.join(here, "kit.css"), "utf8");

const page = (extra: Partial<Parameters<typeof KitPage>[0]> = {}) => (
  <KitPage panel={<p>Find anything, then Scarlet</p>} panelName="Scarlet and Find anything" barLabel="Ask Scarlet or find anything" {...extra}>
    <h1>The Store</h1>
  </KitPage>
);

describe("KitPage", () => {
  it("writes the phone stack's height on the root while drawn, for the corner button, and takes it back (mobile audit, 7 Dec 2026)", () => {
    const { unmount } = render(page());
    expect(document.documentElement.style.getPropertyValue("--kit-stack-h")).toMatch(/^\d+px$/);
    unmount();
    expect(document.documentElement.style.getPropertyValue("--kit-stack-h")).toBe("");
  });

  it("below 1280 lifts the corner button over the foot and draws only the sheet's own close inside it (mobile audit, 7 Dec 2026)", () => {
    const below = css.slice(css.indexOf("@media (width < 80rem)"));
    expect(below).toMatch(/:root:has\(\.kit-foot > \.kit-bar\) \[data-mobile-fab\] \{ bottom: calc\(var\(--kit-stack-h/);
    expect(below).toMatch(/\.kit-panel :is\(\[data-guide-close\], \[data-testid="guide-dock-shape"\]\) \{ display: none; \}/);
  });

  it("lays the work at two thirds and the panel at one third from 1280, one column below", () => {
    const { container } = render(page());
    expect(container.querySelector("[data-kit-page]")!.classList.contains("kit-page")).toBe(true);
    expect(css).toMatch(/\.kit-page \{\s*display: grid; grid-template-columns: minmax\(0, 1fr\);/);
    expect(css).toMatch(/@media \(min-width: 80rem\) \{\s*\.kit-page \{ grid-template-columns: minmax\(0, 2fr\) minmax\(0, 1fr\);/);
    // Between 1280 and 1440 the panel keeps to 340 px, so the grounds keep the width every painting needs.
    expect(css).toMatch(/@media \(min-width: 80rem\) and \(max-width: 89\.99rem\) \{\s*\.kit-page:not\(\[data-folded\]\):not\(\[data-no-panel\]\) \{ grid-template-columns: minmax\(0, 1fr\) 21\.25rem; \}/);
    expect(screen.getByRole("heading", { name: "The Store" })).toBeTruthy();
  });

  it("draws the side panel's slot once, whatever the width", () => {
    render(page());
    expect(screen.getAllByText("Find anything, then Scarlet")).toHaveLength(1);
    expect(screen.getByRole("complementary", { name: "Scarlet and Find anything" })).toBeTruthy();
  });

  it("raises the panel as a sheet from the bar, and Escape lowers it with focus back on the bar", () => {
    const { container } = render(page({ dock: <button type="button">Save the price</button> }));
    const panel = container.querySelector("[data-kit-panel]")!;
    expect(panel.hasAttribute("data-open")).toBe(false);
    const bar = screen.getByRole("button", { name: "Ask Scarlet or find anything" });
    expect(bar.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("[data-kit-dock]")!.textContent).toBe("Save the price");
    fireEvent.click(bar);
    expect(panel.hasAttribute("data-open")).toBe(true);
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(document.activeElement?.textContent).toContain("Close Scarlet and Find anything");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(panel.hasAttribute("data-open")).toBe(false);
    expect(document.activeElement).toBe(bar);
  });

  it("lowers the sheet when a press inside it moves the page (live pass 3: Find's result was hidden under it)", async () => {
    const { navigate } = await import("wouter/use-browser-location");
    const { container } = render(page());
    const panel = container.querySelector("[data-kit-panel]")!;
    fireEvent.click(screen.getByRole("button", { name: "Ask Scarlet or find anything" }));
    expect(panel.hasAttribute("data-open")).toBe(true);
    // Find's result goes through the router, as the shell's doors do.
    act(() => navigate("/admin?place=greenhouse&view=dials"));
    expect(panel.hasAttribute("data-open")).toBe(false);
    // And Back lowers it too.
    fireEvent.click(screen.getByRole("button", { name: "Ask Scarlet or find anything" }));
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(panel.hasAttribute("data-open")).toBe(false);
    window.history.replaceState({}, "", "/");
  });

  it("folds to a thin strip with one press, and the caller keeps it", () => {
    const onFoldChange = vi.fn();
    const { container, rerender } = render(page({ onFoldChange }));
    fireEvent.click(screen.getByRole("button", { name: "Fold Scarlet and Find anything away" }));
    expect(onFoldChange).toHaveBeenCalledWith(true);
    rerender(page({ onFoldChange, folded: true }));
    expect(container.querySelector("[data-kit-page]")!.hasAttribute("data-folded")).toBe(true);
    expect(css).toMatch(/\.kit-page\[data-folded\] \{ grid-template-columns: minmax\(0, 1fr\) 3rem; \}/);
    expect(screen.getByRole("button", { name: "Open Scarlet and Find anything" })).toBeTruthy();
  });

  it("cannot fold where the caller keeps no memory of it", () => {
    render(page());
    expect(screen.queryByRole("button", { name: /Fold/ })).toBeNull();
  });

  it("puts a rail beside the reading column where the place has one", () => {
    const { container } = render(page({ rail: <nav aria-label="Ways in">Ways in</nav> }));
    expect(container.querySelector("[data-kit-rail]")).not.toBeNull();
    expect(container.querySelector("[data-kit-work]")!.hasAttribute("data-rail")).toBe(true);
  });

  it("draws the place's head first, then the rail, then the work, so a phone reads the name before the rail (mobile pass, 7 Dec 2026)", () => {
    const { container } = render(page({ head: <h2>The Store</h2>, rail: <nav aria-label="Ways in">Ways in</nav> }));
    const work = container.querySelector("[data-kit-work]")!;
    expect(work.hasAttribute("data-head")).toBe(true);
    expect(Array.from(work.children).map((c) => c.className)).toEqual(["kit-head", "kit-rail", "kit-reading"]);
    // CONTROL: no head, no head box and no head layout.
    cleanup();
    const bare = render(page({ rail: <nav aria-label="Ways in">Ways in</nav> })).container.querySelector("[data-kit-work]")!;
    expect(bare.hasAttribute("data-head")).toBe(false);
    expect(bare.querySelector("[data-kit-head]")).toBeNull();
  });

  it("a rail with a name folds behind one button under 1024, shut, and shuts again when the room changes", () => {
    const view = render(page({ head: <h2>The Hall</h2>, rail: <nav aria-label="Ways in">Ways in</nav>, railName: "Find", railOf: "hall|org-chart" }));
    const work = view.container.querySelector("[data-kit-work]")!;
    expect(work.hasAttribute("data-rail-folds")).toBe(true);
    // The button stands between the head and the rail, so the keyboard meets it before what it opens.
    expect(Array.from(work.children).map((c) => c.className)).toEqual(["kit-head", "kit-control kit-rail-toggle", "kit-rail", "kit-reading"]);
    const button = screen.getByRole("button", { name: "Find" });
    const rail = view.container.querySelector("[data-kit-rail]")!;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-controls")).toBe(rail.id);
    expect(rail.hasAttribute("data-open")).toBe(false);
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(rail.hasAttribute("data-open")).toBe(true);
    view.rerender(page({ head: <h2>The Hall</h2>, rail: <nav aria-label="Ways in">Ways in</nav>, railName: "Find", railOf: "hall|players" }));
    expect(rail.hasAttribute("data-open")).toBe(false);
    // What shows and hides is the stylesheet's, under 1024 alone: beside the work the rail is always there, with no button.
    const css = fs.readFileSync(path.join(import.meta.dirname, "kit.css"), "utf8").replace(/\r\n/g, "\n");
    expect(css, "over the display every control has").toMatch(/\n\.kit-control\.kit-rail-toggle \{ display: none; \}\n@media \(width < 64rem\) \{/);
    expect(css).toMatch(/\.kit-work\[data-rail-folds\] > \.kit-rail:not\(\[data-open\]\) \{ display: none; \}/);
  });

  it("raises its sheet by itself when the page asks, once, and never where the panel stands beside the work", () => {
    const raised = () => document.querySelector("[data-kit-panel]")!.hasAttribute("data-open");
    const view = render(page());
    expect(raised()).toBe(false);
    view.rerender(page({ panelRaised: true }));
    expect(raised()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Close Scarlet and Find anything" }));
    view.rerender(page({ panelRaised: true }));
    expect(raised()).toBe(false);
    view.unmount();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === WIDE_QUERY, media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    render(page({ panelRaised: true }));
    expect(raised()).toBe(false);
    vi.unstubAllGlobals();
  });

  it("CONTROL: a rail with no name stands open, with no button", () => {
    const { container } = render(page({ head: <h2>The Ceiba</h2>, rail: <nav aria-label="Trail">Trail</nav> }));
    expect(container.querySelector("[data-kit-work]")!.hasAttribute("data-rail-folds")).toBe(false);
    expect(container.querySelector("[data-kit-rail-toggle]")).toBeNull();
  });

  it("a folded rail's button says how many things in it wait, and nothing when none do", () => {
    const Needs = ({ n }: { n: number }) => { useKitRailCount(n); return <p>Needs</p>; };
    const view = render(page({ head: <h2>The Tower</h2>, rail: <Needs n={2} />, railName: "Needs you" }));
    expect(screen.getByRole("button", { name: /^Needs you/ }).textContent).toBe("Needs you2");
    view.rerender(page({ head: <h2>The Tower</h2>, rail: <Needs n={0} />, railName: "Needs you" }));
    expect(screen.getByRole("button", { name: /^Needs you/ }).textContent).toBe("Needs you");
  });

  it("counts what waits in a rail that a place draws from inside its own page, as the Tower does", () => {
    const Needs = ({ n }: { n: number }) => { useKitRailCount(n); return <p>Needs</p>; };
    render(
      <KitPage panel={<p>Find</p>} panelName="Find and the guide" barLabel="Find" head={<h2>The Tower</h2>} railName="Needs you" rail={<span />}>
        <KitPage panel={null} panelName="" barLabel="" rail={<Needs n={2} />}>The desk</KitPage>
      </KitPage>,
    );
    expect(screen.getByRole("button", { name: /^Needs you/ }).textContent).toBe("Needs you2");
  });

  it("from 1024 runs the rail beside both the head and the reading column, and keeps one column below", () => {
    expect(css).toMatch(/\.kit-work\[data-head\] \{ display: grid; grid-template-columns: minmax\(0, 1fr\);/);
    const wide = css.slice(css.indexOf("@media (min-width: 64rem) {\n  .kit-work[data-rail][data-head]"));
    expect(wide).toMatch(/grid-template-areas: "rail head" "rail reading";/);
  });
});

describe("KitPage inside the shell", () => {
  it("sticks under the shell's header and band, below their z-index, at every scroll position", () => {
    const wide = css.slice(css.indexOf("@media (min-width: 80rem)"));
    expect(wide).toMatch(/position: sticky; top: var\(--kit-sticky-top, 1rem\); z-index: 1;/);
    expect(wide).toMatch(/height: calc\(100dvh - max\(var\(--kit-panel-top, 1rem\), var\(--kit-sticky-top, 1rem\)\) - 1rem\);/);
  });

  it("stacks a phone's foot bottom to top: the bar, the thumb dock, then the save bar on top of the measured foot", () => {
    const heights: Record<string, number> = { "data-kit-foot": 120, "data-kit-save": 56 };
    const was = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        for (const [attr, h] of Object.entries(heights)) if (this.hasAttribute(attr)) return h;
        return 0;
      },
    });
    try {
      const { container } = render(page({ dock: <button type="button">Save the price</button>, saveBar: <button type="button">Save the hours</button> }));
      const foot = container.querySelector("[data-kit-foot]")!;
      expect(Array.from(foot.children).map((el) => (el.hasAttribute("data-kit-dock") ? "dock" : el.hasAttribute("data-kit-bar") ? "bar" : "?"))).toEqual(["dock", "bar"]);
      const root = container.querySelector("[data-kit-page]") as HTMLElement;
      expect(root.style.getPropertyValue("--kit-foot-h")).toBe("120px");
      expect(root.style.getPropertyValue("--kit-save-h")).toBe("56px");
      expect(container.querySelector("[data-kit-save]")!.textContent).toBe("Save the hours");
      expect(css).toMatch(/\.kit-save \{\s*position: fixed; left: 0; right: 0; bottom: calc\(var\(--tabbar-h, 0px\) \+ var\(--kit-foot-h, 0px\)\); z-index: 41;/);
      // The page's room under the work counts the app's tab bar too, which the foot stands on (bottom: var(--tabbar-h)):
      // at 390 the last "Needs you" card sat 16 px under "Find and the guide" without it (live pass 2, train 155).
      expect(css).toMatch(/padding-bottom: calc\(var\(--tabbar-h, 0px\) \+ var\(--kit-foot-h, 7rem\) \+ var\(--kit-save-h, 0px\) \+ 1rem\);/);
      expect(css).toMatch(/\.kit-foot \{\s*position: fixed; left: 0; right: 0; bottom: var\(--tabbar-h, 0px\);/);
    } finally {
      if (was) Object.defineProperty(HTMLElement.prototype, "offsetHeight", was);
    }
  });

  it("draws no panel, no bar and no dark box when the panel is empty, and the work takes the whole width", () => {
    const { container } = render(
      <KitPage panel={null} panelName="Scarlet and Find anything" barLabel="Ask Scarlet or find anything" onFoldChange={() => {}} folded>
        <h1>The Greenhouse</h1>
      </KitPage>,
    );
    expect(container.querySelector("[data-kit-panel]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Ask Scarlet or find anything" })).toBeNull();
    expect(container.querySelector("[data-kit-page]")!.hasAttribute("data-no-panel")).toBe(true);
    expect(container.querySelector("[data-kit-fold]")).toBeNull();
    expect(container.querySelector("[data-kit-page]")!.hasAttribute("data-folded")).toBe(false);
    expect(container.querySelector("[data-kit-foot]")!.querySelector("[data-kit-bar]")).toBeNull();
    expect(css).toMatch(/\.kit-page\[data-no-panel\] \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  });

  it("caps no width of its own", () => {
    const page = css.slice(css.indexOf(".kit-page {"), css.indexOf(".kit-work {"));
    expect(page).toMatch(/width: 100%/);
    expect(page).not.toMatch(/max-width/);
  });
});

describe("the kit's look", () => {
  it("moves only where motion is welcome", () => {
    const welcome = /@media \(prefers-reduced-motion: no-preference\) \{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g;
    const rest = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(welcome, "");
    for (const decl of rest.match(/(transition|animation)\s*:[^;]*/g) ?? []) expect(decl).toMatch(/:\s*none$/);
    expect(css).toMatch(/prefers-reduced-motion: no-preference/);
  });

  it("uses kit classes only, so no kit file adds a utility to the members' shared stylesheet", () => {
    const files = fs.readdirSync(here).filter((f) => /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f));
    expect(files.length).toBeGreaterThan(4);
    for (const file of files) {
      const source = fs.readFileSync(path.join(here, file), "utf8");
      expect(source, file).toMatch(/import "\.\/kit\.css";/);
      const literals = Array.from(source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)).map((m) => (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, " "));
      for (const token of literals.flatMap((l) => l.split(/\s+/)).filter(Boolean)) expect(token, `${file}: ${token}`).toMatch(/^kit-/);
      for (const m of Array.from(source.matchAll(/className=\{([a-z][^`"}]*)\}/g))) expect(m[1], file).toMatch(/^(level === 1 \? "kit-h1" : "kit-h2")$/);
    }
  });
});

describe("a KitPage inside a KitPage", () => {
  const inner = (extra: Partial<Parameters<typeof KitPage>[0]> = {}) => (
    <KitPage panel={<p>Inner panel</p>} panelName="Inner panel" barLabel="Inner bar" {...extra}>
      <h1>The Store</h1>
    </KitPage>
  );
  const outer = (inside: React.ReactNode, extra: Partial<Parameters<typeof KitPage>[0]> = {}) => (
    <KitPage panel={<p>The shell's panel</p>} panelName="Scarlet and Find anything" barLabel="Ask Scarlet or find anything" {...extra}>
      {inside}
    </KitPage>
  );

  it("draws exactly one frame, one panel, one bar and one save bar, and the work fills the outer's work column", () => {
    const { container } = render(outer(inner({ saveBar: <button type="button">Save the price</button> }), { saveBar: undefined }));
    expect(container.querySelectorAll("[data-kit-page]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-kit-panel]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-kit-bar]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-kit-save]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-kit-work]")).toHaveLength(1);
    expect(screen.queryByText("Inner panel")).toBeNull();
    expect(screen.queryByText("Inner bar")).toBeNull();
    expect(screen.getByText("The shell's panel")).toBeTruthy();
    // the work is a direct child of the outer's reading column: no inner grid wrapper stands between them
    const heading = screen.getByRole("heading", { name: "The Store" });
    expect(heading.parentElement!.getAttribute("data-kit-reading")).toBe("");
    expect(container.querySelector("[data-kit-save]")!.textContent).toBe("Save the price");
  });

  it("draws its rail in the outer's rail column, and the place's own rail wins over the shell's", () => {
    const first = render(outer(inner({ rail: <nav>Inner rail</nav> })));
    expect(first.container.querySelectorAll("[data-kit-rail]")).toHaveLength(1);
    expect(first.container.querySelector("[data-kit-rail]")!.textContent).toBe("Inner rail");
    expect(first.container.querySelector("[data-kit-work]")!.hasAttribute("data-rail")).toBe(true);
    first.unmount();

    const second = render(outer(inner({ rail: <nav>Inner rail</nav> }), { rail: <nav>The shell's rail</nav> }));
    expect(second.container.querySelectorAll("[data-kit-rail]")).toHaveLength(1);
    expect(second.container.querySelector("[data-kit-rail]")!.textContent).toBe("Inner rail");
    expect(screen.queryByText("The shell's rail")).toBeNull();
    second.unmount();

    // With no inner rail, the shell's rail is drawn as before.
    const third = render(outer(inner(), { rail: <nav>The shell's rail</nav> }));
    expect(third.container.querySelector("[data-kit-rail]")!.textContent).toBe("The shell's rail");
  });

  it("THE CEIBA: a place that exports no Rail still shows its frame's trail, though the shell passed a rail that draws nothing", async () => {
    // The shell's loader: a place that leaves out `Rail` gets a lazy part that draws nothing, and it is still a rail prop.
    const NoRail = lazy(async () => ({ default: (): ReactNode => null }));
    const shellRail = (
      <Suspense fallback={null}>
        <NoRail />
      </Suspense>
    );
    // The road's frame (client/src/components/road/frame.tsx): its trail on the rail, its act in the dock.
    const roadFrame = inner({ rail: <nav aria-label="The road to launch">Fourteen stones</nav>, dock: <button type="button">Host the first night</button> });
    const { container } = render(outer(roadFrame, { rail: shellRail }));
    await act(async () => {});
    expect(screen.getByRole("navigation", { name: "The road to launch" }).textContent).toBe("Fourteen stones");
    expect(container.querySelector("[data-kit-rail]")!.textContent).toBe("Fourteen stones");
    expect(container.querySelector("[data-kit-dock]")!.textContent).toBe("Host the first night");
  });

  it("keeps the contexts a place provides around its frame: the rail and dock are portals inside the place's own tree", () => {
    const Road = createContext("no road");
    const Trail = () => <nav>{useContext(Road)}</nav>;
    const Act = () => <button type="button">{useContext(Road)} act</button>;
    const { container } = render(
      outer(
        <Road.Provider value="fourteen stones">
          {inner({ rail: <Trail />, dock: <Act />, saveBar: <p>{"saved"}</p> })}
        </Road.Provider>,
      ),
    );
    expect(container.querySelector("[data-kit-rail]")!.textContent).toBe("fourteen stones");
    expect(container.querySelector("[data-kit-dock]")!.textContent).toBe("fourteen stones act");
    expect(container.querySelectorAll("[data-kit-rail]")).toHaveLength(1);
  });

  it("hands its dock up to the outer's thumb dock", () => {
    const { container } = render(outer(inner({ dock: <button type="button">Save the price</button> })));
    expect(container.querySelector("[data-kit-dock]")!.textContent).toBe("Save the price");
  });

  it("takes the handed-up slots back when the inner page unmounts", () => {
    function Host() {
      const [on, setOn] = useState(true);
      return (
        <KitPage panel={<p>The shell's panel</p>} panelName="Scarlet" barLabel="Ask">
          <button type="button" onClick={() => setOn(false)}>Leave</button>
          {on ? inner({ rail: <nav>Inner rail</nav>, saveBar: <p>Inner save</p>, dock: <p>Inner dock</p> }) : null}
        </KitPage>
      );
    }
    const { container } = render(<Host />);
    expect(container.querySelector("[data-kit-rail]")).toBeTruthy();
    expect(container.querySelector("[data-kit-save]")).toBeTruthy();
    expect(container.querySelector("[data-kit-dock]")!.textContent).toBe("Inner dock");
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(container.querySelector("[data-kit-rail]")).toBeNull();
    expect(container.querySelector("[data-kit-save]")).toBeNull();
    expect(container.querySelector("[data-kit-dock]")!.textContent).toBe("");
    expect(container.querySelector("[data-kit-work]")!.hasAttribute("data-rail")).toBe(false);
  });

  it("follows the inner page's changes, and ignores its fold and panel props", () => {
    const { container, rerender } = render(outer(inner({ saveBar: <p>One</p>, folded: true, onFoldChange: () => {} })));
    expect(container.querySelector("[data-kit-save]")!.textContent).toBe("One");
    expect(container.querySelector("[data-kit-page]")!.hasAttribute("data-folded")).toBe(false);
    expect(container.querySelector("[data-kit-fold]")).toBeNull();
    rerender(outer(inner({ saveBar: <p>Two</p> })));
    expect(container.querySelector("[data-kit-save]")!.textContent).toBe("Two");
  });
});

