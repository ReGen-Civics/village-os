// @vitest-environment jsdom
/**
 * HOW MUCH YOU GIVE, on the Your roles card (Rye, 14 Nov 2026):
 *   - one total for every role, saved as the member's word;
 *   - roles paid through one agreement are told so, and the split stays shut;
 *   - roles paid apart open the split, and a split that misses 100% cannot save;
 *   - saving sends the total and the split together, one word.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const say = vi.fn();
let now: any = null;
vi.mock("@/lib/useMyCommitment", () => ({
  useMyCommitment: () => ({ pct: now?.pct ?? null, now, history: now ? [now] : [], loaded: true, say }),
}));

import RolesCommitment from "./RolesCommitment";

const seat = (id: string, through: string | null, agreedPct: number | null = null) => ({ id, name: `Role ${id}`, heldThrough: through, agreedPct });

beforeEach(() => {
  say.mockReset();
  say.mockResolvedValue({ ok: true });
  now = { id: 1, pct: 50, fromDate: "2026-11-01", period: "season", note: null, saidAt: null, split: null };
});
afterEach(cleanup);

describe("how much you give, across your roles", () => {
  it("says roles on one agreement share one pay, and keeps the split shut", () => {
    render(<RolesCommitment seats={[seat("a", "app-1"), seat("b", "app-1")]} />);
    const split = document.querySelector("[data-commitment-split]") as HTMLDetailsElement;
    expect(split.open).toBe(false);
    expect(split.textContent).toContain("Your roles share one pay");
  });

  it("opens the split for roles paid apart, and says pay scales by it once a Treasurer confirms", () => {
    render(<RolesCommitment seats={[seat("a", "app-1"), seat("b", "app-2")]} />);
    const split = document.querySelector("[data-commitment-split]") as HTMLDetailsElement;
    expect(split.open).toBe(true);
    expect(split.textContent).toContain("each role's pay at End of Moon scales by its part here");
    expect(split.textContent).toContain("a Treasurer confirms it before anything is paid");
  });

  it("offers no split for a single role", () => {
    render(<RolesCommitment seats={[seat("a", "app-1")]} />);
    expect(document.querySelector("[data-commitment-split]")).toBeNull();
  });

  it("saves the total and the split as one word, and refuses a split that is not whole", async () => {
    render(<RolesCommitment seats={[seat("a", "app-1"), seat("b", "app-2")]} />);
    fireEvent.change(screen.getByLabelText("Role a"), { target: { value: "70" } });
    expect(screen.getByText(/The parts add up to 120%/)).toBeTruthy();
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Role b"), { target: { value: "30" } });
    expect(save.disabled).toBe(false);
    expect(screen.getByText("35% of you")).toBeTruthy();
    fireEvent.click(save);
    expect(say).toHaveBeenCalledWith({ pct: 50, period: "season", note: null, split: [{ roleId: "a", share: 70 }, { roleId: "b", share: 30 }] });
  });

  /** Accepted at 100% an hour ago and never asked here: the slider stood at 50%, the code's fallback, as if they had said it. */
  describe("before the member has said a number", () => {
    beforeEach(() => { now = null; });
    const slider = () => screen.getByLabelText("Percent you can give") as HTMLInputElement;
    const save = () => screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;

    it("starts at what was agreed, and says whose number it is until they move it", () => {
      render(<RolesCommitment seats={[seat("a", "app-1", 100)]} />);
      expect(slider().value).toBe("100");
      expect(screen.getByText("100%")).toBeTruthy();
      expect(screen.getByText("From your agreement")).toBeTruthy();
      const from = document.getElementById(slider().getAttribute("aria-describedby")!)!;
      expect(from.textContent).toBe("From your agreement");
      // It stands right under the percent it is about, before the time that percent covers.
      expect(from.compareDocumentPosition(screen.getByLabelText("The time this covers")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fireEvent.change(slider(), { target: { value: "80" } });
      expect(screen.queryByText("From your agreement")).toBeNull();
      expect(screen.getByText("80%")).toBeTruthy();
      fireEvent.click(save());
      expect(say).toHaveBeenCalledWith({ pct: 80, period: "season", note: null });
    });

    it("counts one agreement once however many roles it covers, and two agreements together", () => {
      const { unmount } = render(<RolesCommitment seats={[seat("a", "app-1", 60), seat("b", "app-1", 60)]} />);
      expect(slider().value).toBe("60");
      unmount();
      render(<RolesCommitment seats={[seat("a", "app-1", 40), seat("b", "app-2", 30)]} />);
      expect(slider().value).toBe("70");
    });

    it("says nothing has been said where no agreement names a number, and saves nothing until it is", () => {
      render(<RolesCommitment seats={[seat("a", null), seat("b", null)]} />);
      expect(screen.getByText("Not said yet")).toBeTruthy();
      expect(slider().getAttribute("aria-valuetext")).toBe("Not said yet");
      expect(document.body.textContent).not.toMatch(/\b50%|25% of you/);
      expect(save().disabled).toBe(true);
      fireEvent.change(slider(), { target: { value: "55" } });
      expect(screen.queryByText("Not said yet")).toBeNull();
      expect(screen.getByText("55%")).toBeTruthy();
      expect(save().disabled).toBe(false);
    });
  });

  it("keeps the member's own word over the agreement's once they have said one", () => {
    render(<RolesCommitment seats={[seat("a", "app-1", 100)]} />);
    expect((screen.getByLabelText("Percent you can give") as HTMLInputElement).value).toBe("50");
    expect(screen.queryByText("From your agreement")).toBeNull();
  });

  it("keeps a saved split when only the total changes", () => {
    now = { ...now, split: [{ roleId: "b", share: 20 }, { roleId: "a", share: 80 }] };
    render(<RolesCommitment seats={[seat("a", "app-1"), seat("b", "app-2")]} />);
    fireEvent.change(screen.getByLabelText("Percent you can give"), { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(say).toHaveBeenCalledWith({ pct: 60, period: "season", note: null, split: [{ roleId: "a", share: 80 }, { roleId: "b", share: 20 }] });
  });
});
