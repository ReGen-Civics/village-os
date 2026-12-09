// @vitest-environment jsdom
/**
 * A REFUSED DIAL SAYS WHY BESIDE ITS FIELD (the lead, 8 Dec 2026: a role proposal's minimum of yeses above the people
 * asked is refused, and the settings page shows the refusal next to the field). The save bar says it too; the card
 * keeps the sentence until the value is typed again.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DialCards, useDials } from "./DialsView";
import { useGreenhouseWords } from "./greenhouseWords";
import type { VariablesAnswer } from "./dials";

const KEY = "org.role_proposal_min_consents";
const SAID = "Only 3 people hold the roles asked, so a round can never reach 4 yeses. Choose 3 or fewer, or ask more roles.";
const answer: VariablesAnswer = {
  categories: [{ name: "Governance", variables: [{ key: KEY, label: "The fewest yeses that consent a member's role proposal", category: "Governance", type: "integer", value: "0", default: "0", isDefault: true, ring: "open", applyTiming: "immediate", min: 0, max: 20 } as any] }],
  moduleSettings: [],
};

let save: (() => Promise<unknown>) | null = null;
function Harness() {
  const words = useGreenhouseWords();
  const state = useDials("tok");
  save = state.save;
  return <DialCards list={state.dials} state={state} words={words} launched={false} openKey={KEY} setOpenKey={() => {}} />;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a refused dial's card", () => {
  it("shows the server's sentence beside the field, and lets it go once the value is typed again", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "PUT"
        ? new Response(JSON.stringify({ error: SAID, code: "dial.minYesesAboveAskedRoles", values: { asked: 3, value: 4 } }), { status: 400 })
        : new Response(JSON.stringify(answer), { status: 200 }),
    ));
    const { container } = render(<Harness />);
    const field = await waitFor(() => {
      const el = container.querySelector(`[id="gh-dial-${KEY}-control"]`) as HTMLInputElement | null;
      expect(el).toBeTruthy();
      return el!;
    });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(field, { target: { value: "4" } });
    await act(async () => {
      await save!();
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(SAID);
    expect(alert.getAttribute("data-greenhouse-dial-refused")).toBe(KEY);
    // The refused value stays typed, so the reader sees what was refused.
    expect((container.querySelector(`[id="gh-dial-${KEY}-control"]`) as HTMLInputElement).value).toBe("4");
    fireEvent.change(container.querySelector(`[id="gh-dial-${KEY}-control"]`)!, { target: { value: "3" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
