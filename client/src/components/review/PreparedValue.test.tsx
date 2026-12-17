// @vitest-environment jsdom
/**
 * PREPARED FOR REVIEW: fireflies only on a value the guide prepared, with its
 * source, and on the control that accepts it (docs/DESIGN_RULE.md, Decider
 * calm, the exception of 28 Nov 2026). Plus a guard that no other place in
 * client/src sets fireflies on Accept, Consent or Yes.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { useRef } from "react";
import PreparedForReview, { isPrepared, useArriveTogether } from "./PreparedValue";

function motion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: reduce && q.includes("reduce"),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const PREPARED = { value: "1,200", source: "the finance lead" };

describe("PreparedForReview", () => {
  it("draws fireflies around a prepared value and names its source", () => {
    motion(false);
    render(
      <PreparedForReview prepared={PREPARED} target="value">
        <output>1,200</output>
      </PreparedForReview>,
    );
    expect(screen.getAllByTestId("fireflies")).toHaveLength(1);
    expect(screen.getByText("1,200").closest("[data-prepared-source]")?.getAttribute("data-prepared-source")).toBe("the finance lead");
    expect(screen.getByText(/the finance lead/)).toBeTruthy();
  });

  it("draws fireflies around the control that accepts it", () => {
    motion(false);
    render(
      <PreparedForReview prepared={PREPARED} target="accept">
        <button type="button">Accept</button>
      </PreparedForReview>,
    );
    expect(screen.getAllByTestId("fireflies")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Accept" }).closest("[data-prepared-target]")?.getAttribute("data-prepared-target")).toBe("accept");
  });

  it.each([
    ["absent", undefined],
    ["null", null],
    ["an empty value", { value: "  ", source: "Sera" }],
    ["no named source", { value: "1,200", source: "" }],
  ])("draws nothing and leaves the children alone with %s", (_name, prepared) => {
    motion(false);
    const { container } = render(
      <PreparedForReview prepared={prepared} target="accept">
        <button type="button">Accept</button>
      </PreparedForReview>,
    );
    expect(screen.queryByTestId("fireflies")).toBeNull();
    expect(container.innerHTML).toBe('<button type="button">Accept</button>');
    expect(isPrepared(prepared)).toBe(false);
  });

  it("never lights a plain Accept button rendered without the wrapper", () => {
    motion(false);
    render(<button type="button">Accept</button>);
    expect(screen.queryByTestId("fireflies")).toBeNull();
  });

  it("draws the lights still under reduced motion", () => {
    motion(true);
    render(
      <PreparedForReview prepared={PREPARED} target="value">
        <output>1,200</output>
      </PreparedForReview>,
    );
    expect(screen.getByTestId("fireflies")).toBeTruthy();
    expect(document.querySelector('[data-motion="still"]')).not.toBeNull();
    expect(document.querySelector('[data-motion="live"]')).toBeNull();
  });

  it("brings the marked control into view once, centred, and jumps under reduced motion", () => {
    motion(true);
    const scroll = vi.fn();
    (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView = scroll;
    const view = (value: string) => (
      <PreparedForReview prepared={{ value, source: "Sera" }} target="value">
        <output>{value}</output>
      </PreparedForReview>
    );
    const { rerender } = render(view("900"));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: "center", behavior: "instant" });
    rerender(view("900"));
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("does not scroll when nothing is prepared", () => {
    motion(false);
    const scroll = vi.fn();
    (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView = scroll;
    render(
      <PreparedForReview prepared={null} target="accept">
        <button type="button">Accept</button>
      </PreparedForReview>,
    );
    expect(scroll).not.toHaveBeenCalled();
  });
});

describe("arrive, block and sourceLine", () => {
  it("with arrive={false} two wrappers call no scrollIntoView, and one shared arrival scrolls once", () => {
    motion(false);
    const scroll = vi.fn();
    (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView = scroll;
    const prepared = { value: "1,200", source: "Sera" };
    function Both() {
      const ref = useRef<HTMLDivElement>(null);
      useArriveTogether(ref, prepared);
      return (
        <div ref={ref} data-testid="both">
          <PreparedForReview prepared={prepared} target="value" arrive={false}>
            <output>1,200</output>
          </PreparedForReview>
          <PreparedForReview prepared={prepared} target="accept" arrive={false}>
            <button type="button">Accept</button>
          </PreparedForReview>
        </div>
      );
    }
    render(<Both />);
    expect(screen.getAllByTestId("fireflies")).toHaveLength(2);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ block: "center", behavior: "smooth" });
    expect(scroll.mock.contexts[0]).toBe(screen.getByTestId("both"));
  });

  it("block renders the host at full width and tells the lights", () => {
    motion(false);
    render(
      <PreparedForReview prepared={PREPARED} target="value" block>
        <input aria-label="Pay" className="w-full" />
      </PreparedForReview>,
    );
    const host = document.querySelector("[data-prepared-target]") as HTMLElement;
    expect(host.className).toContain("block w-full");
    expect(host.className).not.toContain("inline-block");
    expect(document.querySelector('.nk-ff-host[data-block="true"]')).not.toBeNull();
  });

  it("is inline by default", () => {
    motion(false);
    render(
      <PreparedForReview prepared={PREPARED} target="value">
        <output>1,200</output>
      </PreparedForReview>,
    );
    expect((document.querySelector("[data-prepared-target]") as HTMLElement).className).toContain("inline-block");
    expect(document.querySelector('.nk-ff-host[data-block="false"]')).not.toBeNull();
  });

  it("sourceLine={false} leaves the line off and still needs the source", () => {
    motion(false);
    const { rerender } = render(
      <PreparedForReview prepared={PREPARED} target="value" sourceLine={false}>
        <output>1,200</output>
      </PreparedForReview>,
    );
    expect(screen.getByTestId("fireflies")).toBeTruthy();
    expect(screen.queryByText(/Prepared by/)).toBeNull();
    rerender(
      <PreparedForReview prepared={{ value: "1,200", source: "" }} target="value" sourceLine={false}>
        <output>1,200</output>
      </PreparedForReview>,
    );
    expect(screen.queryByTestId("fireflies")).toBeNull();
  });
});

// ---- The guard -------------------------------------------------------------

const SRC = join(__dirname, "..", "..");

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) sourceFiles(p, out);
    else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) out.push(p);
  }
  return out;
}

const DECIDERS = /(>\s*|["'`]\s*)(Accept|Consent|Yes)\b/;

describe("fireflies never sit on Accept, Consent or Yes except through PreparedForReview", () => {
  const files = sourceFiles(SRC);

  it("finds no other Fireflies element whose content reads Accept, Consent or Yes", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const m of Array.from(text.matchAll(/<Fireflies\b[^>]*>([\s\S]*?)<\/Fireflies>/g))) {
        if (DECIDERS.test(m[1] ?? "")) offenders.push(relative(SRC, f));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("uses the wrapper only with a prepared prop, and draws no Fireflies of its own elsewhere in review", () => {
    const loose: string[] = [];
    for (const f of files) {
      if (f.endsWith("PreparedValue.tsx")) continue;
      const text = readFileSync(f, "utf8");
      for (const m of Array.from(text.matchAll(/<PreparedForReview\b([^>]*)>/g))) {
        if (!/\bprepared=/.test(m[1] ?? "")) loose.push(relative(SRC, f));
      }
    }
    expect(loose).toEqual([]);
  });
});
