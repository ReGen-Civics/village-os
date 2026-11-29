// @vitest-environment jsdom
/** The dock dial's form shows On or Off for an old saved "1" or "0", and leaves auto as Automatic. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import DialCard from "./DialCard";
import { useGreenhouseWords } from "./greenhouseWords";
import type { DialRow } from "./dials";

const dial = (value: string): DialRow => ({
  key: "platform.admin_guide_dock",
  label: "The guide's dock in Admin",
  category: "Platform",
  type: "choice",
  value,
  default: "auto",
  choices: [
    { value: "auto", label: "Automatic: on once the village has its own AI key" },
    { value: "true", label: "On" },
    { value: "false", label: "Off" },
  ],
});

function Card({ value }: { value: string }) {
  const words = useGreenhouseWords();
  return <DialCard dial={dial(value)} draft={undefined} onDraft={vi.fn()} open onToggle={vi.fn()} path="village" words={words} />;
}
const selected = (c: HTMLElement) => (c.querySelector("select") as HTMLSelectElement).value;

afterEach(cleanup);

describe("the dock dial's form", () => {
  it('shows On for a saved "1" and Off for a saved "0"', () => {
    expect(selected(render(<Card value="1" />).container)).toBe("true");
    cleanup();
    expect(selected(render(<Card value="0" />).container)).toBe("false");
  });
  it("keeps auto as Automatic", () => {
    expect(selected(render(<Card value="auto" />).container)).toBe("auto");
  });
});
