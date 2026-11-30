// @vitest-environment jsdom
/**
 * A REFUSAL IS NOT A FAILURE TO LOAD. A reader without the mail power (a steward, say) is refused by every route the Tower
 * reads, with a 403, and used to read "didn't load. Try again." on each page. Now each page says who may read it, in the
 * sentence the desk already gives, with the door to Power groups and no retry. A read that fails any other way (a 500, a
 * network error) still says it didn't load, with its alert.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TowerPlace from "./TowerPlace";

const WHO_MAY = "Running the village's email is an appointment. Ask an admin, or ask for the power in Power groups.";

/** Every Tower read answers with this status, an error body, and nothing else. */
function everyReadAnswers(status: number) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Forbidden" }), { status })));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const VIEWS = ["connection", "week", "automatic", "record", "desk"] as const;

describe("a Tower page the server refuses this reader", () => {
  for (const status of [403, 401]) {
    it(`says who may read it on every page, with no "didn't load" and no alert, on a ${status}`, async () => {
      for (const view of VIEWS) {
        cleanup();
        everyReadAnswers(status);
        const onOpenTab = vi.fn();
        const { container } = render(<TowerPlace password="pw" view={view} onOpenTab={onOpenTab} onOpenView={() => {}} />);
        await waitFor(() => expect(container.textContent).toContain(WHO_MAY));
        // Once on the page: the connection line stays silent and the page's own body says it.
        expect(container.textContent!.split(WHO_MAY).length - 1, `${view}: the sentence is said once`).toBe(1);
        expect(container.textContent, `${view}: a refusal is not a failure`).not.toMatch(/didn't load|Try again|Reload to try again|Retry/i);
        expect(container.querySelectorAll('[role="alert"]'), `${view}: a refusal is not an alarm`).toHaveLength(0);
        // The door the desk gives with the sentence: where the power is asked for.
        fireEvent.click(screen.getByRole("button", { name: "Power groups" }));
        expect(onOpenTab).toHaveBeenCalledWith("game-roles");
      }
    });
  }
});

describe("a Tower page whose read fails some other way", () => {
  it("still says it didn't load, as an alert, and says nothing about who may read", async () => {
    const said: Record<string, RegExp> = {
      connection: /Connection didn't load/,
      week: /This week didn't load/,
      automatic: /Automatic didn't load/,
      record: /The record didn't load/,
      desk: /The desk didn't load/,
    };
    for (const view of VIEWS) {
      cleanup();
      everyReadAnswers(500);
      const { container } = render(<TowerPlace password="pw" view={view} onOpenTab={() => {}} onOpenView={() => {}} />);
      await waitFor(() => expect(container.textContent, view).toMatch(said[view]));
      expect(container.querySelectorAll('[role="alert"]').length, `${view}: a failure is an alert`).toBeGreaterThan(0);
      expect(container.textContent, `${view}: no appointment talk for a failure`).not.toContain("is an appointment");
      expect(container.querySelector("[data-tower-refused]")).toBeNull();
    }
  });

  it("treats a read that never reached the server as a failure, not a refusal", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const { container } = render(<TowerPlace password="pw" view="week" onOpenTab={() => {}} onOpenView={() => {}} />);
    await waitFor(() => expect(container.textContent).toMatch(/This week didn't load/));
    expect(container.querySelector("[data-tower-refused]")).toBeNull();
  });
});
