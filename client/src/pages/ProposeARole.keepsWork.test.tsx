// @vitest-environment jsdom
/**
 * NOTHING SOMEBODY WROTE IS LOST ON THE WAY TO SENDING. The rules are in components/fireflyPath/applyStart.ts and
 * useKeptWords.ts (whose words they are: ProposeARole.whose.test.tsx):
 *   - another role starts from the unsent words, and the first role's proposal stays as it was;
 *   - a role that was only looked at never empties the page;
 *   - the newest words win over an older save, whichever way they were kept;
 *   - the open roles name every unfinished proposal, with a way back to it;
 *   - a browser that refuses to keep answers says so, and nothing is called saved that is not.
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
    { id: "r-gate", name: "Gate Keeper", circle: "Anchor Circle", aim: "Open the gate at dawn.", commitmentMin: 30 },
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
    await waitFor(() => expect(document.querySelector("[data-unsent-brought]")?.textContent).toContain("Gate Keeper"));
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
    // And the second role is as it was left too, though all it changed was one answer.
    await otherRole();
    fireEvent.click(await screen.findByRole("button", { name: /Continue: Welcome Host/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") });
    expect(value(OPEN_WORDS.whyLabel)).toBe("I greet people well.");
    expect(value(OPEN_WORDS.nameLabel)).toBe("Rowan");
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith("apply-"))).toEqual([]);
  });

  it("a role looked at with words brought over is no proposal: it is not listed, and nothing is kept for it", async () => {
    await applyFor("r-gate");
    write();
    await otherRole();
    fireEvent.click(screen.getByRole("button", { name: /Make a proposal: Welcome Host/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") });
    pressNext();
    await otherRole();
    await screen.findByRole("button", { name: /Continue: Gate Keeper/ });
    expect(screen.queryByRole("button", { name: /Continue: Welcome Host/ })).toBeNull();
    expect(window.localStorage.getItem(draftKey("r-host", ""))).toBeNull();
  });

  it("a role looked at and left blank is not listed as unfinished", async () => {
    await applyFor("r-host");
    cleanup();
    await open("/propose-a-role");
    expect(screen.queryByRole("button", { name: /^Continue: / })).toBeNull();
  });
});

/** Whether closing the page now would ask first. */
const asksBeforeLeaving = () => {
  const leaving = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(leaving);
  return leaving.defaultPrevented;
};
const whereKept = () => document.querySelector("[data-kept-where]")?.textContent;

describe("what the page says of keeping", () => {
  it("kept in this browser: the list says so, coming back says to check the files, and leaving asks nothing", async () => {
    await applyFor("r-gate");
    write();
    expect(asksBeforeLeaving()).toBe(false);
    await otherRole();
    await screen.findByRole("button", { name: /Continue: Gate Keeper/ });
    expect(whereKept()).toBe("Saved on this device. We see a proposal only once you send it.");
    expect(asksBeforeLeaving()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Make a proposal: Welcome Host/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") });
    const note = await waitFor(() => (document.querySelector("[data-unsent-brought]") as HTMLElement).textContent);
    expect(note).toContain("That proposal is still saved as you left it.");
    expect(note).toContain("Check that your files and photo are still here.");
  });

  it("only on the open page: the list and the note say it goes, nothing is called saved, and leaving asks, on the list too", async () => {
    await applyFor("r-gate");
    expect(asksBeforeLeaving()).toBe(false);
    fireEvent.click(screen.getByLabelText("Remember my answers on this device"));
    write();
    expect(asksBeforeLeaving()).toBe(true);
    await otherRole();
    await screen.findByRole("button", { name: /Continue: Gate Keeper/ });
    expect(whereKept()).toBe("Only on this open page. It goes when you close it.");
    expect(asksBeforeLeaving()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Make a proposal: Welcome Host/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") });
    const note = await waitFor(() => (document.querySelector("[data-unsent-brought]") as HTMLElement).textContent);
    expect(note).toContain("Only on this open page. It goes when you close it.");
    expect(note).not.toMatch(/saved/);
  });
});

describe("what a role's card handed over", () => {
  const commitment = (v: string) => fireEvent.change(screen.getByLabelText("Your commitment"), { target: { value: v } });
  it("opens the form on it, stands through a reload, and gives way to what they choose since", async () => {
    await applyFor("r-gate&commitment=50");
    expect(value("Your commitment")).toBe("50");
    expect(window.location.search).toContain("commitment=50"); // nothing chosen since, so a reload finds it again
    write();
    commitment("80");
    await waitFor(() => expect(window.location.search).toBe("?role=r-gate"));
    await otherRole();
    fireEvent.click(await screen.findByRole("button", { name: /Continue: Gate Keeper/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Gate Keeper") });
    expect(value("Your commitment")).toBe("80");
  });
  it("is for that role alone", async () => {
    await applyFor("r-gate&commitment=50");
    await otherRole();
    fireEvent.click(screen.getByRole("button", { name: /Make a proposal: Welcome Host/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") });
    expect(value("Your commitment")).toBe("");
    expect(window.location.search).toBe("?role=r-host");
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
  it("puts its references in once: what they typed since is there when they come back from another role", async () => {
    await open(`/propose-a-role#resume=${TOKEN}`, server("The first draft.", new Date()));
    await waitFor(() => expect(value("Reference 1: name")).toBe("Sol Rivers"));
    type("Reference 1: name", "Luz Rivers");
    await otherRole();
    fireEvent.click(await screen.findByRole("button", { name: /Continue: Gate Keeper/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Gate Keeper") });
    expect(value("Reference 1: name")).toBe("Luz Rivers");
  });
  it("opened in another browser: the shared-device line and the way to forget show on any step, and forgetting takes the link out of the address", async () => {
    await open(`/propose-a-role#resume=${TOKEN}`, server("The first draft.", new Date()));
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("The first draft."));
    expect(stoneNow()).toBe("about");
    expect(document.querySelector("[data-remember-shared]")?.hasAttribute("hidden")).toBe(false);
    expect(document.getElementById("propose-remember-hint")?.hasAttribute("hidden")).toBe(true); // said once, on the first step
    // Only read so far, so this browser holds nothing yet. A change is kept.
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toBeNull();
    type(OPEN_WORDS.whyLabel, "The second draft.");
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toContain("The second draft.");
    expect(window.location.hash).toBe(`#resume=${TOKEN}`);
    fireEvent.click(screen.getByRole("button", { name: "Forget my answers on this device" }));
    expect(window.location.hash).toBe("");
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith("apply-"))).toEqual([]);
  });
  it("says it is the saved one, however little was written", async () => {
    await open(`/propose-a-role#resume=${TOKEN}`, server("", new Date()));
    expect(await screen.findByText("Your proposal is saved. Pick up where you left off.")).toBeTruthy();
    expect(screen.getByText("Check that your files and photo are still here.")).toBeTruthy();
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
    // They wrote it here, so it is kept, and a reload opens the form that holds it.
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toContain("The gate is always shut.");
    expect(window.location.search).not.toContain("way");
  });
});
