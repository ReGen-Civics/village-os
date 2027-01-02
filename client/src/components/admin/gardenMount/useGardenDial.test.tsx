// @vitest-environment jsdom
/**
 * THE GARDEN'S DIAL, AS ADMIN READS IT.
 *
 * These hold that the dial is read as on only when the village's own answer says
 * so, and that only an answer is kept: a read that fails or is refused leaves the
 * device with what it was last told, or, told nothing yet, says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { ADMIN_GARDEN_DEFAULT, VARIABLES } from "@shared/gameVariables";
import { GARDEN_DIAL, GARDEN_DIAL_KEPT, chooseOldAdmin, gardenDialFrom, inGardenNow, namesGardenPlace, oldAdminChosen, oldAdminKey, useGardenDial, useInGarden, withoutGardenPlace } from "./useGardenDial";

const answer = (value: unknown, extra: Record<string, unknown> = {}) => ({
  categories: [
    { name: "Game", variables: [{ key: "quests.something", value: "true" }] },
    { name: "Platform", variables: [{ key: GARDEN_DIAL, value, default: "false", ...extra }] },
  ],
});

function serve(reply: { status: number; body: unknown } | "offline") {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(String(url));
    if (reply === "offline") throw new Error("offline");
    return { ok: reply.status >= 200 && reply.status < 300, status: reply.status, json: async () => reply.body };
  }));
  return asked;
}

function Probe({ token }: { token: string | null }) {
  return <p data-testid="dial">{useGardenDial(token) ? "garden" : "today"}</p>;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the dial itself", () => {
  it("is a platform dial that ships on (since 1.4.14, the lead's yes)", () => {
    const dial = VARIABLES.find((v) => v.key === GARDEN_DIAL);
    expect(dial).toBeTruthy();
    expect(dial?.type).toBe("boolean");
    // Its default is one constant, so the shipped state is a one-line change; since 1.4.14 it ships on.
    expect(dial?.default).toBe(ADMIN_GARDEN_DEFAULT);
    expect(ADMIN_GARDEN_DEFAULT).toBe("true");
  });

  it("is on only when the village's answer says true", () => {
    expect(gardenDialFrom(answer("true"))).toBe(true);
    expect(gardenDialFrom(answer(true))).toBe(true);
    expect(gardenDialFrom(answer("false"))).toBe(false);
    expect(gardenDialFrom(answer("yes"))).toBe(false);
    expect(gardenDialFrom(answer(undefined))).toBe(false);
    // An answer that does not carry the dial at all is not an answer about it.
    expect(gardenDialFrom({ categories: [{ variables: [{ key: "other", value: "true" }] }] })).toBeNull();
    expect(gardenDialFrom({})).toBeNull();
    expect(gardenDialFrom(null)).toBeNull();
  });
});

describe("as Admin reads it", () => {
  it("draws today's shell until the answer is known, and never asks before sign-in", async () => {
    const asked = serve({ status: 200, body: answer("true") });
    const { rerender } = render(<Probe token={null} />);
    expect(screen.getByTestId("dial").textContent).toBe("today");
    expect(asked).toEqual([]);
    rerender(<Probe token="t" />);
    expect(screen.getByTestId("dial").textContent).toBe("today");
    await waitFor(() => expect(screen.getByTestId("dial").textContent).toBe("garden"));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/\/admin\/variables$/);
  });

  it("stays on today's shell when the dial is off, missing, refused or unreachable", async () => {
    for (const reply of [{ status: 200, body: answer("false") }, { status: 200, body: {} }, { status: 403, body: { error: "forbidden" } }, { status: 500, body: {} }, "offline" as const]) {
      localStorage.clear();
      const asked = serve(reply);
      render(<Probe token="t" />);
      await waitFor(() => expect(asked).toHaveLength(1));
      await new Promise((r) => setTimeout(r, 0));
      expect(screen.getByTestId("dial").textContent).toBe("today");
      cleanup();
    }
  });

  it("opens on the garden at once on a device that last saw it on, and corrects itself if the village turned it off", async () => {
    localStorage.setItem(GARDEN_DIAL_KEPT, "1");
    serve({ status: 200, body: answer("false") });
    render(<Probe token="t" />);
    expect(screen.getByTestId("dial").textContent).toBe("garden");
    await waitFor(() => expect(screen.getByTestId("dial").textContent).toBe("today"));
    expect(localStorage.getItem(GARDEN_DIAL_KEPT)).toBe("0");
  });
});

describe("a read that does not answer says nothing about the switch", () => {
  function State() {
    const g = useInGarden("t", "u1");
    return <button type="button" data-testid="phase" onClick={g.retry}>{g.phase} {g.inGarden ? "garden" : "old"}</button>;
  }
  const phase = () => screen.getByTestId("phase").textContent;

  it("on a device that was never told, it says it is reading, then that it failed, keeps nothing, and reads again when asked", async () => {
    serve({ status: 500, body: {} });
    render(<State />);
    expect(phase()).toBe("reading old");
    await waitFor(() => expect(phase()).toBe("failed old"));
    expect(localStorage.getItem(GARDEN_DIAL_KEPT)).toBeNull();
    serve({ status: 200, body: answer("true") });
    screen.getByTestId("phase").click();
    await waitFor(() => expect(phase()).toBe("ready garden"));
  });

  it("a refused sign-in is told apart from a failed read", async () => {
    serve({ status: 401, body: { error: "sign in" } });
    render(<State />);
    await waitFor(() => expect(phase()).toBe("refused old"));
    expect(localStorage.getItem(GARDEN_DIAL_KEPT)).toBeNull();
  });

  it("a device that was told before goes on with it, either way", async () => {
    for (const [kept, shown] of [["1", "ready garden"], ["0", "ready old"]]) {
      localStorage.setItem(GARDEN_DIAL_KEPT, kept);
      const asked = serve("offline");
      render(<State />);
      expect(phase()).toBe(shown);
      await waitFor(() => expect(asked).toHaveLength(1));
      await new Promise((r) => setTimeout(r, 0));
      expect(phase()).toBe(shown);
      expect(localStorage.getItem(GARDEN_DIAL_KEPT)).toBe(kept);
      cleanup();
    }
  });

  it("a person who chose the old admin waits for nothing", async () => {
    chooseOldAdmin("u1", true);
    serve("offline");
    render(<State />);
    expect(phase()).toBe("ready old");
    await new Promise((r) => setTimeout(r, 0));
    expect(phase()).toBe("ready old");
  });
});

function Person({ token, who }: { token: string | null; who?: string }) {
  const g = useInGarden(token, who);
  return (
    <div>
      <p data-testid={`in-${who ?? "anyone"}`}>{g.inGarden ? "garden" : "old"}</p>
      <button type="button" onClick={g.seeOldAdmin}>old {who}</button>
      <button type="button" onClick={g.returnToGarden}>back {who}</button>
    </div>
  );
}

describe("is this person in the garden right now", () => {
  it("is the village's switch and this person's choice, in one rule", () => {
    expect(inGardenNow(true, false)).toBe(true);
    expect(inGardenNow(true, true)).toBe(false);
    expect(inGardenNow(false, false)).toBe(false);
    expect(inGardenNow(false, true)).toBe(false);
  });

  it("keeps each person's choice under their own key on this device", () => {
    chooseOldAdmin("u1", true);
    expect(oldAdminChosen("u1")).toBe(true);
    expect(oldAdminChosen("u2")).toBe(false);
    expect(localStorage.getItem(oldAdminKey("u1"))).toBe("1");
    chooseOldAdmin("u1", false);
    expect(oldAdminChosen("u1")).toBe(false);
  });

  it("with the switch on, a person who chose the old admin is out of the garden until they return, and nobody else is moved", async () => {
    serve({ status: 200, body: answer("true") });
    render(<><Person token="t" who="u1" /><Person token="t" who="u2" /></>);
    await waitFor(() => expect(screen.getByTestId("in-u1").textContent).toBe("garden"));
    expect(screen.getByTestId("in-u2").textContent).toBe("garden");
    screen.getByRole("button", { name: "old u1" }).click();
    await waitFor(() => expect(screen.getByTestId("in-u1").textContent).toBe("old"));
    expect(screen.getByTestId("in-u2").textContent).toBe("garden");
    screen.getByRole("button", { name: "back u1" }).click();
    await waitFor(() => expect(screen.getByTestId("in-u1").textContent).toBe("garden"));
  });

  it("with the switch off, nobody is in the garden whatever they chose", async () => {
    chooseOldAdmin("u1", false);
    serve({ status: 200, body: answer("false") });
    render(<Person token="t" who="u1" />);
    await waitFor(() => expect(localStorage.getItem(GARDEN_DIAL_KEPT)).toBe("0"));
    expect(screen.getByTestId("in-u1").textContent).toBe("old");
  });

  it("a reader the variables route refuses is never in the garden", async () => {
    const asked = serve({ status: 403, body: { error: "admin only" } });
    render(<Person token="t" who="u1" />);
    await waitFor(() => expect(asked).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId("in-u1").textContent).toBe("old");
  });
});

describe("a shared link to a garden place opens the garden (the lead, 8 Dec 2026)", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("reads a place in the address, and takes it out again for the old dashboard", () => {
    expect(namesGardenPlace("?place=gate&view=board")).toBe(true);
    expect(namesGardenPlace("?tab=submissions")).toBe(false);
    expect(namesGardenPlace("")).toBe(false);
    expect(withoutGardenPlace("?place=gate&view=board&type=contact")).toBe("?type=contact");
    expect(withoutGardenPlace("?place=gate&view=board")).toBe("");
  });

  it("brings a person who chose the old admin back to the garden when they follow a link to the applicant board", async () => {
    chooseOldAdmin("u1", true);
    window.history.replaceState(null, "", "/admin?place=gate&view=board");
    serve({ status: 200, body: answer("true") });
    render(<Person token="t" who="u1" />);
    await waitFor(() => expect(screen.getByTestId("in-u1").textContent).toBe("garden"));
    expect(oldAdminChosen("u1")).toBe(false);
  });

  it("keeps the old dashboard for a person who chose it and opens Admin with no place, and lets them leave the garden again", async () => {
    chooseOldAdmin("u1", true);
    window.history.replaceState(null, "", "/admin?tab=submissions");
    serve({ status: 200, body: answer("true") });
    const first = render(<Person token="t" who="u1" />);
    await waitFor(() => expect(localStorage.getItem(GARDEN_DIAL_KEPT)).toBe("1"));
    expect(screen.getByTestId("in-u1").textContent).toBe("old");
    first.unmount();
    // Back in the garden through a link, then out again: the place leaves the address, so a reload keeps the old dashboard.
    window.history.replaceState(null, "", "/admin?place=gate&view=board&type=contact");
    render(<Person token="t" who="u1" />);
    await waitFor(() => expect(screen.getByTestId("in-u1").textContent).toBe("garden"));
    screen.getByRole("button", { name: "old u1" }).click();
    await waitFor(() => expect(screen.getByTestId("in-u1").textContent).toBe("old"));
    expect(window.location.search).toBe("?type=contact");
    expect(oldAdminChosen("u1")).toBe(true);
  });

  it("never brings anyone into the garden while the village's switch is off", async () => {
    window.history.replaceState(null, "", "/admin?place=gate&view=board");
    serve({ status: 200, body: answer("false") });
    render(<Person token="t" who="u1" />);
    await waitFor(() => expect(localStorage.getItem(GARDEN_DIAL_KEPT)).toBe("0"));
    expect(screen.getByTestId("in-u1").textContent).toBe("old");
  });
});
