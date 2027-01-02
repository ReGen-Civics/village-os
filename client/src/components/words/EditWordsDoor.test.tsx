// @vitest-environment jsdom
/**
 * THE DOOR TO EDIT WORDS (23 Dec 2026): fetched for the few who may edit words, and the shortcut works from the moment the
 * server has said so, before anything has been fetched. What the root does once it is there is EditWordsRoot.test.tsx's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const seen = vi.hoisted(() => ({ may: false, fetched: 0, arrive: () => {}, arrived: Promise.resolve() as Promise<void> }));
vi.mock("./wordsSwitch", async (real) => ({ ...(await real<Record<string, unknown>>()), useCanEditWords: () => seen.may }));
vi.mock("./EditWordsRoot", async () => {
  seen.fetched += 1;
  await seen.arrived;
  const { useEditing } = await import("./wordsSwitch");
  return { default: () => <p data-testid="root">{useEditing() ? "on" : "off"}</p> };
});

import EditWordsDoor from "./EditWordsDoor";
import { forgetWordsSwitch } from "./wordsSwitch";

const press = () => fireEvent.keyDown(window, { code: "KeyE", key: "E", ctrlKey: true, shiftKey: true });
const settled = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));

beforeEach(() => forgetWordsSwitch());
afterEach(() => cleanup());

describe("the door to Edit words", () => {
  it("fetches nothing and hears no shortcut until the server says so; then the first press counts, even before the root is here", async () => {
    seen.arrived = new Promise<void>((r) => (seen.arrive = r));
    const { rerender, container } = render(<EditWordsDoor />);
    press();
    await settled();
    expect(container.innerHTML).toBe("");
    expect(seen.fetched).toBe(0);

    seen.may = true;
    rerender(<EditWordsDoor />);
    press();
    await settled();
    expect(seen.fetched).toBe(1);
    expect(screen.queryByTestId("root")).toBeNull();
    seen.arrive();
    expect((await screen.findByTestId("root")).textContent).toBe("on");

    act(() => void press());
    expect(screen.getByTestId("root").textContent).toBe("off");
  });
});
