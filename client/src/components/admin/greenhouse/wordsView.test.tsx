// @vitest-environment jsdom
/**
 * THE GREENHOUSE'S "WORDS" VIEW (docs/EDIT_WORDS_SPEC.md 2.4): the place lists it, and the place's file only mounts
 * Edit words' list. The list itself is tested in components/words/WordsWaiting.test.tsx.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/components/words/WordsWaiting", () => ({ default: ({ variant }: { variant: string }) => <div data-testid="words-list" data-variant={variant} /> }));
vi.mock("@/components/admin/gardenMount/tabTable", () => ({ TAB_TABLE: [] }));
vi.mock("@/components/admin/adminNavGroups", () => ({ navGroups: () => [] }));

import { PLACE } from "./place";
import { viewOf, viewSearch } from "./greenhouseNav";
import GreenhousePlace from "./GreenhousePlace";

afterEach(() => cleanup());

describe("the Words view", () => {
  it("is one of the Greenhouse's own views, after Changes, and never a hidden one", () => {
    const keys = (PLACE.views ?? []).map((v) => v.key);
    expect(keys).toContain("words");
    expect(keys.indexOf("words")).toBe(keys.indexOf("changes") + 1);
    expect((PLACE.views ?? []).find((v) => v.key === "words")?.hidden).toBeFalsy();
  });

  it("is addressed like the other views", () => {
    expect(viewOf(viewSearch("words"))).toBe("words");
  });

  it("mounts the list as a view and draws nothing else of its own", async () => {
    render(<GreenhousePlace view="words" token="tok" onOpenTab={() => {}} onOpenView={() => {}} />);
    const list = await screen.findByTestId("words-list");
    expect(list.dataset.variant).toBe("view");
  });
});
