// @vitest-environment jsdom
/** The kit's one text box import: a plain box at body size until the text box standard's component lands. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { KitComposer, KitTextBox } from "./index";
import ChatComposer from "@/components/chat/ChatComposer";

afterEach(cleanup);

describe("kit/textBox", () => {
  it("hands out a plain box that writes at body size, never smaller", () => {
    render(<KitTextBox aria-label="Why this role" defaultValue="" />);
    const cls = screen.getByRole("textbox", { name: "Why this role" }).className.split(/\s+/);
    expect(cls).toContain("text-base");
    expect(cls.some((c) => /(^|:)text-(xs|sm)$/.test(c))).toBe(false);
  });

  it("hands out the app's one chat composer", () => {
    expect(KitComposer).toBe(ChatComposer);
  });
});
