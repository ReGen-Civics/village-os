// @vitest-environment jsdom
/**
 * NOTHING SOMEBODY WROTE IS LOST ON THE WAY TO SENDING (the ops report of 23 Dec 2026: looking at another role emptied
 * a proposal hours in the making). The rules are in components/fireflyPath/applyStart.ts:
 *   - another role starts from the unsent words, and the first role's proposal stays as it was;
 *   - a role that was only looked at never empties the page;
 *   - the newest words win over an older save, whichever way they were kept;
 *   - the open roles name every unfinished proposal, with a way back to it;
 *   - a browser that refuses to keep answers says so.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OPEN_WORDS } from "@shared/openProposals";
import { draftKey, toDraft } from "@/components/fireflyPath/applyDraft";
import { SETUP, fillValue, pressNext, stoneNow } from "@/test/proposeStones";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: null }) }));

import ProposeARole from "./ProposeARole";

const FORM = {
  open: true,
  village: "Test Village",
  season: { id: "s-next", name: "Season of Roots", startsOn: "2099-01-01" },
  goals: [{ id: "g-team", text: "Build the team that can build the village" }],
  roles: [
    { id: "r-gate", name: "Gate Keeper", circle: "Anchor Circle", aim: "Open the gate at dawn." },
    { id: "r-host", name: "Welcome Host", circle: "Anchor Circle", aim: "Meet every newcomer." },
  ],
  founding: SETUP,
};
const TOKEN = "A".repeat(20) + "b_c-" + "Z".repeat(19);

function serve(opened?: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      const u = String(url);
      if (u === "/api/application-drafts/open") return opened ? json(opened) : json({ error: "gone" }, 404);
      if (u.startsWith("/api/membership-letter")) return json({ version: "lv-1", title: "", body: "", intent: "", parts: {} });
      if (u.startsWith("/api/profile/alignments")) return json({ alignments: [] });
      return json(FORM);
    }),
  );
}
const open = async (address: string, opened?: unknown) => {
  window.history.pushState({}, "", address);
  serve(opened);
  render(<ProposeARole />);
  await screen.findByRole("heading", { level: 1 });
};
const applyFor = async (id: string) => {
  await open(`/propose-a-role?role=${id}`);
  await screen.findByRole("heading", { level: 1, name: /^Make a proposal: / });
};
const type = (label: string | RegExp, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
const value = (label: string | RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;
const itemTitle = () => (document.querySelector('[data-role-card] textarea[id$="-0-title"]') as HTMLInputElement).value;

/** Hours of work, in short. */
function write() {
  pressNext();
  type(OPEN_WORDS.nameLabel, "Rowan");
  type(OPEN_WORDS.emailLabel, "rowan@example.test");
  type(OPEN_WORDS.whyLabel, "The gate is always shut.");
  type(/Your city and country/, "San José");
  type(OPEN_WORDS.aimLabel, "The gate opens at dawn.");
  fillValue();
}
function expectTheirWords() {
  expect(value(OPEN_WORDS.nameLabel)).toBe("Rowan");
  expect(value(OPEN_WORDS.whyLabel)).toBe("The gate is always shut.");
  expect(value(/Your city and country/)).toBe("San José");
  expect(value(OPEN_WORDS.aimLabel)).toBe("The gate opens at dawn.");
  expect(itemTitle()).toBe("Open the gate each dawn");
}
const otherRole = async () => {
  while (stoneNow() !== "know") fireEvent.click(screen.getByRole("button", { name: /^Back$/ }));
  fireEvent.click(screen.getByRole("button", { name: "Make a proposal for a different role" }));
  await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.chooseHeading });
};
const draftWith = (over: Record<string, unknown>, at: Date) =>
  toDraft({ step: 1, reached: 1, knowUs: [], why: "", name: "Rowan", email: "rowan@example.test", about: { based: "", languages: "", story: "" }, selfKnowledge: "", links: [], aim: "", items: [], marks: {}, terms: { answers: {}, commitmentPct: null }, rampUp: false, practical: { timeZone: "UTC", windows: [], earliestStart: "" }, pieceSuggestions: [], ...over } as never, at);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.pushState({}, "", "/");
});

describe("looking at another role", () => {
  it("a role only looked at before never empties the page", async () => {
    await applyFor("r-host"); // looked at, nothing written
    cleanup();
    await applyFor("r-gate");
    write();
    await otherRole();
    fireEvent.click(screen.getByRole("button", { name: /Make a proposal: Welcome Host/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") });
    expectTheirWords();
  });

  it("opened from its own card on another page, the next role starts from the unsent words and says whose they are; the first stays saved", async () => {
    await applyFor("r-gate");
    write();
    fireEvent.change(screen.getByLabelText("Your commitment"), { target: { value: "50" } });
    const first = window.localStorage.getItem(draftKey("r-gate", ""));
    cleanup();
    await applyFor("r-host");
    expectTheirWords();
    expect(value("Your commitment")).toBe("");
    expect(document.querySelector("[data-unsent-brought]")?.textContent).toContain("Gate Keeper");
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toBe(first);
  });

  it("coming back to the first role finds it as it was left, on the step it was left on", async () => {
    await applyFor("r-gate");
    write();
    fireEvent.change(screen.getByLabelText("Your commitment"), { target: { value: "50" } });
    await otherRole();
    // The open roles name the unfinished one, with the way back.
    const back = await screen.findByRole("button", { name: /Continue: Gate Keeper/ });
    fireEvent.click(back);
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Gate Keeper") });
    expectTheirWords();
    expect(value("Your commitment")).toBe("50");
  });

  it("with nothing kept on the device, the page itself still holds both", async () => {
    await applyFor("r-gate");
    fireEvent.click(screen.getByLabelText("Remember my answers on this device"));
    write();
    await otherRole();
    fireEvent.click(screen.getByRole("button", { name: /Make a proposal: Welcome Host/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") });
    pressNext();
    type(OPEN_WORDS.whyLabel, "I greet people well.");
    await otherRole();
    fireEvent.click(await screen.findByRole("button", { name: /Continue: Gate Keeper/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Gate Keeper") });
    expectTheirWords();
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith("apply-"))).toEqual([]);
  });

  it("a role looked at and left blank is not listed as unfinished", async () => {
    await applyFor("r-host");
    cleanup();
    await open("/propose-a-role");
    expect(screen.queryByRole("button", { name: /^Continue: / })).toBeNull();
  });
});

describe("a resume link", () => {
  const server = (why: string, at: Date) => ({ roleId: "r-gate", link: null, step: 1, savedAt: at.toISOString(), draft: { ...draftWith({ why }, at), server: { references: [{ name: "Sol Rivers", how: "Neighbour", contact: "sol@example.test" }], consent: true, agreed: { nda: true }, early: false } }, files: [] });
  it("never puts an older save over newer words this device kept, and still brings the references", async () => {
    window.localStorage.setItem(draftKey("r-gate", ""), JSON.stringify(draftWith({ why: "Two more hours of work." }, new Date())));
    await open(`/propose-a-role#resume=${TOKEN}`, server("The first draft.", new Date(Date.now() - 2 * 60 * 60_000)));
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Two more hours of work."));
    expect(value("Reference 1: name")).toBe("Sol Rivers");
  });
  it("lets them choose another role afterwards, and never pulls them back", async () => {
    await open(`/propose-a-role#resume=${TOKEN}`, server("The first draft.", new Date()));
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("The first draft."));
    await otherRole();
    fireEvent.click(screen.getByRole("button", { name: /Make a proposal: Welcome Host/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") })).toBeTruthy();
    expect(value(OPEN_WORDS.whyLabel)).toBe("The first draft.");
  });
  it("wins when it is the newer one", async () => {
    window.localStorage.setItem(draftKey("r-gate", ""), JSON.stringify(draftWith({ why: "An old draft." }, new Date(Date.now() - 2 * 60 * 60_000))));
    await open(`/propose-a-role#resume=${TOKEN}`, server("Written on my laptop.", new Date()));
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Written on my laptop."));
  });
});

describe("a browser that will not keep the answers", () => {
  it("says so, and points at the save that does", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await applyFor("r-gate");
    write();
    expect((await screen.findByText(/This browser isn't keeping your answers/)).textContent).toMatch(/Save and finish later/);
  });
});

describe("the short way in", () => {
  it("takes what they typed there on to the full proposal", async () => {
    await open("/propose-a-role?way=talk");
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Rowan" } });
    fireEvent.change(document.getElementById("talk-email")!, { target: { value: "rowan@example.test" } });
    fireEvent.change(document.getElementById("talk-why")!, { target: { value: "The gate is always shut." } });
    fireEvent.click(screen.getByLabelText(/Gate Keeper/));
    fireEvent.click(screen.getByRole("button", { name: "Fill in the full proposal instead" }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Gate Keeper") });
    pressNext();
    expect(value(OPEN_WORDS.nameLabel)).toBe("Rowan");
    expect(value(OPEN_WORDS.whyLabel)).toBe("The gate is always shut.");
  });
});
