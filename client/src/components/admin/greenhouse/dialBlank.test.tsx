// @vitest-environment jsdom
/**
 * AN EMPTY VALUE OR DEFAULT IS SAID AS "BLANK" on a dial's card (the lead, 8 Dec 2026: the card read "The platform starts
 * at ." and "Back to the platform default ()"). Nothing on the card ever says a value as nothing.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DialCards, useDials } from "./DialsView";
import { useGreenhouseWords } from "./greenhouseWords";
import type { VariablesAnswer } from "./dials";

const dial = (key: string, value: string, dflt: string) =>
  ({ key, label: key, category: "People", type: "text", value, default: dflt, isDefault: value === dflt, ring: "open", applyTiming: "immediate" }) as any;

function Harness({ answer, openKey }: { answer: VariablesAnswer; openKey: string }) {
  const words = useGreenhouseWords();
  const state = useDials("tok");
  void answer;
  return <DialCards list={state.dials} state={state} words={words} launched={false} openKey={openKey} setOpenKey={() => {}} />;
}

const serve = (variables: any[]) => {
  const answer: VariablesAnswer = { categories: [{ name: "People", variables }], moduleSettings: [] };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(answer), { status: 200 })));
  return answer;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a dial whose platform default is empty", () => {
  it("says the default is blank, in the now line and on the button back to it", async () => {
    const answer = serve([dial("org.partnerships_role", "r-1", "")]);
    const { container } = render(<Harness answer={answer} openKey="org.partnerships_role" />);
    expect(await screen.findByText("Now r-1. The platform starts with this blank.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to the platform default (blank)" })).toBeTruthy();
    expect(container.textContent).not.toContain("starts at .");
    expect(container.textContent).not.toContain("()");
  });

  it("says a dial sitting at its empty default is blank", async () => {
    const answer = serve([dial("org.partnerships_role", "", "")]);
    render(<Harness answer={answer} openKey="org.partnerships_role" />);
    expect(await screen.findByText("Now blank, the platform default.")).toBeTruthy();
  });

  it("says an emptied value is blank beside a default that is not", async () => {
    const answer = serve([dial("org.greeting", "", "Welcome")]);
    render(<Harness answer={answer} openKey="org.greeting" />);
    expect(await screen.findByText("Now blank. The platform starts at Welcome.")).toBeTruthy();
    // A default that is not empty keeps its own words on the button.
    expect(screen.getByRole("button", { name: "Back to the platform default (Welcome)" })).toBeTruthy();
  });
});
