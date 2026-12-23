// @vitest-environment jsdom
/**
 * EDIT WORDS' ROOT IS FETCHED FOR THE FEW WHO MAY EDIT WORDS (23 Dec 2026). It does nothing for anybody else, so no
 * other page carries it or asks for it. What it does once it is there is EditWordsRoot.test.tsx's to hold.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const seen = vi.hoisted(() => ({ may: false, fetched: 0 }));
vi.mock("@/components/words/wordsSwitch", async (real) => ({ ...(await real<Record<string, unknown>>()), useCanEditWords: () => seen.may }));
vi.mock("@/components/words/EditWordsRoot", () => {
  seen.fetched += 1;
  return { default: () => <p data-testid="edit-words-root" /> };
});

import { EditWordsDoor } from "./App";

afterEach(() => cleanup());

describe("the door to Edit words", () => {
  it("fetches nothing until the server says this person may edit words, and then draws the root", async () => {
    const { rerender, container } = render(<EditWordsDoor />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.innerHTML).toBe("");
    expect(seen.fetched).toBe(0);
    seen.may = true;
    rerender(<EditWordsDoor />);
    expect(await screen.findByTestId("edit-words-root")).toBeTruthy();
    expect(seen.fetched).toBe(1);
  });
});
