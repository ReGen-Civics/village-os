// @vitest-environment jsdom
/**
 * THE STORE'S CAPITAL PLANS ROOM (Rye, 30 Nov 2026). Every link here is an invented example address. What it holds:
 *
 *   - a failed read says so and offers Try again, never an empty list;
 *   - a reader who may not change the list gets no Add, Change or Take out;
 *   - each link opens in a new tab with no opener, and its audience is said;
 *   - a save sends the list whole with the revision it read, and Undo puts the previous list back;
 *   - the place declares the room, and its address opens it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import CapitalPlansView from "./CapitalPlansView";
import { PLACE, storeView } from "./place";
import type { CapitalPlansAnswer } from "@shared/storeCapitalPlans";

const ANSWER: CapitalPlansAnswer = {
  revision: 3,
  mayChange: true,
  plans: [
    { id: "p1", title: "Build and carrying costs", note: "By month", url: "https://docs.example.org/one", audience: "store", updatedAt: "2026-11-28T10:00:00.000Z", updatedBy: "Ada" },
    { id: "p2", title: "Team pay", note: "", url: "https://docs.example.org/two", audience: "admins", updatedAt: "2026-11-26T10:00:00.000Z", updatedBy: "Ida" },
  ],
};

type Call = { method: string; body: any };
let calls: Call[] = [];
let answer: CapitalPlansAnswer | null = ANSWER;
let readStatus = 200;

beforeEach(() => {
  calls = [];
  answer = JSON.parse(JSON.stringify(ANSWER));
  readStatus = 200;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "PUT") {
        const body = JSON.parse(String(init?.body ?? "null"));
        calls.push({ method, body });
        const plans = body.plans.map((p: any, i: number) => ({ ...p, id: p.id ?? `new-${i}`, updatedAt: "2026-11-30T12:00:00.000Z", updatedBy: "Ada" }));
        answer = { revision: body.revision + 1, mayChange: true, plans };
        return new Response(JSON.stringify(answer), { status: 200 });
      }
      if (readStatus !== 200) return new Response(JSON.stringify({ error: "read_failed", message: "The capital plans could not be read just now." }), { status: readStatus });
      return new Response(JSON.stringify(answer), { status: 200 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("reading", () => {
  it("a failed read says so and offers Try again, never an empty list", async () => {
    readStatus = 500;
    render(<CapitalPlansView token="tok" />);
    expect(await screen.findByText("The capital plans could not be read just now.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(document.querySelector("[data-store-plans-empty]")).toBeNull();
  });

  it("each link opens in a new tab with no opener, and says who may see it", async () => {
    render(<CapitalPlansView token="tok" />);
    const link = (await screen.findByText("Build and carrying costs")).closest("a")!;
    expect(link.getAttribute("href")).toBe("https://docs.example.org/one");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(document.querySelector('[data-store-plan-audience="admins"]')?.textContent).toBe("Admins only");
  });

  it("a reader who may not change the list gets no Add, Change or Take out", async () => {
    answer = { ...ANSWER, mayChange: false, plans: [ANSWER.plans[0]] };
    render(<CapitalPlansView token="tok" />);
    await screen.findByText("Build and carrying costs");
    expect(screen.queryByRole("button", { name: "Add a plan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Take out" })).toBeNull();
  });
});

describe("saving", () => {
  it("taking a plan out sends the rest whole, with the revision it read, and Undo puts it back", async () => {
    render(<CapitalPlansView token="tok" />);
    await screen.findByText("Team pay");
    fireEvent.click(document.querySelector('[data-store-plan-out="p2"]')!);
    await screen.findByText("Taken out: Team pay.");
    expect(calls[0].body.revision).toBe(3);
    expect(calls[0].body.plans.map((p: any) => p.id)).toEqual(["p1"]);
    expect(calls[0].body.plans[0].updatedBy).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await screen.findByText("Put back as it was.");
    expect(calls[1].body.revision).toBe(4);
    expect(calls[1].body.plans.map((p: any) => p.id)).toEqual(["p1", "p2"]);
  });

  it("adding a plan sends its title, link and audience", async () => {
    render(<CapitalPlansView token="tok" />);
    await screen.findByText("Team pay");
    fireEvent.click(screen.getByRole("button", { name: "Add a plan" }));
    const form = document.querySelector("[data-store-plan-form]") as HTMLFormElement;
    const [title, note] = Array.from(form.querySelectorAll("textarea"));
    fireEvent.change(title, { target: { value: "Permit tracker" } });
    fireEvent.change(note, { target: { value: "Where each permit stands" } });
    fireEvent.change(form.querySelector('input[type="url"]')!, { target: { value: "https://docs.example.org/permits" } });
    fireEvent.click(screen.getByLabelText("Admins only"));
    fireEvent.submit(form);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body.plans[2]).toEqual({ id: undefined, title: "Permit tracker", note: "Where each permit stands", url: "https://docs.example.org/permits", audience: "admins" });
  });
});

describe("the place", () => {
  it("declares the room and opens it by its address", () => {
    expect((PLACE.views ?? []).some((v) => v.key === "plans" && !v.hidden)).toBe(true);
    expect(storeView("plans")).toBe("plans");
  });
});
