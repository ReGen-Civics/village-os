// @vitest-environment jsdom
/** The kit's one text box import: a plain box at body size until the text box standard's component lands. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { KitComposer, KitTextBox } from "./textBox";
import ChatComposer from "@/components/chat/ChatComposer";

afterEach(cleanup);

const here = path.dirname(fileURLToPath(import.meta.url));

describe("kit/textBox", () => {
  it("hands out a plain box that writes at body size, never smaller", () => {
    render(<KitTextBox aria-label="Why this role" defaultValue="" />);
    expect(screen.getByRole("textbox", { name: "Why this role" }).classList.contains("kit-field")).toBe(true);
    const css = fs.readFileSync(path.join(here, "kit.css"), "utf8");
    expect(css).toMatch(/\.kit-field \{[^}]*font-size: 1rem;/);
  });

  it("hands out the app's one chat composer", () => {
    expect(KitComposer).toBe(ChatComposer);
  });
});
