// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { EditWordsMark } from "./EditWordsMark";

describe("the Edit words mark", () => {
  it("is a pencil on a line, drawn inline and hidden from a screen reader", () => {
    const { container } = render(<EditWordsMark className="size-5" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("aria-hidden", "true");
    const d = Array.from(svg.querySelectorAll("path")).map((p) => p.getAttribute("d"));
    expect(d).toContain("M12 20h9");
    expect(d).toContain("m15 5 3 3");
    expect(d.length).toBe(3);
  });
});
