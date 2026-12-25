// @vitest-environment jsdom
/**
 * SOMEBODY'S WORDS ARE THEIRS, on a browser several people use (components/fireflyPath/unfinished.ts, useReader.ts): the
 * form offers each reader their own, says how to have the rest back, and gives a way out over words that are not theirs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OPEN_WORDS } from "@shared/openProposals";
import { draftKey, toDraft, type ApplyDraft } from "@/components/fireflyPath/applyDraft";
import { SETUP, pressNext } from "@/test/proposeStones";

const auth = vi.hoisted(() => ({ now: { user: null } as { user: { name: string; email: string } | null } }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth.now }));

import ProposeARole from "./ProposeARole";

const FORM = {
  open: true,
  village: "Test Village",
  season: { id: "s-next", name: "Season of Roots", startsOn: "2099-01-01" },
  goals: [],
  roles: [
    { id: "r-gate", name: "Gate Keeper", circle: "Anchor Circle", aim: "Open the gate at dawn." },
    { id: "r-host", name: "Welcome Host", circle: "Anchor Circle", aim: "Meet every newcomer." },
  ],
  founding: SETUP,
};
const ANA = { name: "Ana Wren", email: "ana@example.test" };
const BEN = { name: "Ben Field", email: "ben@example.test" };
const draft = (over: Partial<ApplyDraft>) =>
  toDraft({ step: 0, reached: 2, knowUs: [], why: "Ana's own words.", name: ANA.name, email: ANA.email, about: { based: "", languages: "", story: "Ana's story" }, selfKnowledge: "", links: [], aim: "", items: [], marks: {}, terms: { answers: {}, commitmentPct: null, payAsk: null }, rampUp: false, practical: { timeZone: "", windows: [], earliestStart: "" }, pieceSuggestions: [], socials: ["https://example.test/ana"], roleName: "Gate Keeper", ...over }, new Date());
const keep = (id: string, by = "", over: Partial<ApplyDraft> = {}) => window.localStorage.setItem(draftKey(id, "", by), JSON.stringify(draft(over)));

const reload = vi.fn();
const real = window.location;
beforeEach(() => {
  auth.now = { user: null };
  reload.mockClear();
  const at = (k: string | symbol) => { const v = (real as any)[k]; return typeof v === "function" ? v.bind(real) : v; };
  Object.defineProperty(window, "location", { configurable: true, value: new Proxy({} as Location, { get: (_t, k) => (k === "reload" ? reload : at(k)) }) });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).startsWith("/api/membership-letter") ? { version: "lv-1", title: "", body: "", intent: "", parts: {} } : String(url).startsWith("/api/profile/alignments") ? { alignments: [] } : FORM), { headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(window, "location", { configurable: true, value: real });
  window.localStorage.clear();
  window.history.pushState({}, "", "/");
});

const open = async (address: string) => {
  window.history.pushState({}, "", address);
  const page = render(<ProposeARole />);
  await screen.findByRole("heading", { level: 1 });
  return page;
};
const formFor = async (id: string) => {
  const page = await open(`/propose-a-role?role=${id}`);
  await screen.findByRole("heading", { level: 1, name: /^Make a proposal: / });
  return page;
};
const value = (label: string | RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;
const page = () => document.body.textContent ?? "";
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const SIGN_IN = "Did you write here while signed in? Sign in again, and your words come back.";

describe("another person on the same browser", () => {
  it("signed in as themselves, finds their own name on a blank form, on every role, and nothing to continue", async () => {
    keep("r-gate", ANA.email);
    keep("r-host");
    auth.now = { user: BEN };
    for (const id of ["r-gate", "r-host"]) {
      await formFor(id);
      expect([value(OPEN_WORDS.nameLabel), value(OPEN_WORDS.emailLabel), value(OPEN_WORDS.whyLabel)], id).toEqual([BEN.name, BEN.email, ""]);
      expect(page()).not.toContain("Ana");
      cleanup();
    }
    await open("/propose-a-role");
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.chooseHeading });
    expect(screen.queryByRole("button", { name: /^Continue: / })).toBeNull();
    // Control: Ana signed in finds both.
    cleanup();
    auth.now = { user: ANA };
    await open("/propose-a-role");
    expect(await screen.findAllByRole("button", { name: /^Continue: / })).toHaveLength(2);
  });

  it("signed out, finds a blank form and how a person who signed in has their words back, on the form and over the open roles", async () => {
    keep("r-gate", ANA.email);
    await formFor("r-gate");
    expect([value(OPEN_WORDS.nameLabel), value(OPEN_WORDS.whyLabel)]).toEqual(["", ""]);
    expect(await screen.findByText(SIGN_IN)).toBeTruthy();
    expect(page()).not.toContain("Ana");
    cleanup();
    await open("/propose-a-role");
    expect(await screen.findByText(SIGN_IN)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Continue: / })).toBeNull();
    // Control: a browser nobody signed in on says nothing of it.
    cleanup();
    window.localStorage.clear();
    await formFor("r-gate");
    expect(page()).not.toContain(SIGN_IN);
  });

  it("signing out with the form open reads the page again", async () => {
    auth.now = { user: ANA };
    keep("r-gate", ANA.email);
    const form = await formFor("r-gate");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Ana's own words."));
    auth.now = { user: null };
    form.rerender(<ProposeARole />);
    expect(reload).toHaveBeenCalled();
  });
});

describe("a way out over words that are not theirs", () => {
  it("over words brought from another role: asked twice, then both are gone and the page is read again", async () => {
    keep("r-gate");
    await formFor("r-host");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Ana's own words."));
    // Something changed here makes it this role's own proposal too, still holding Ana's words.
    pressNext();
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.aimLabel), { target: { value: "Greet people." } });
    expect(window.localStorage.getItem(draftKey("r-host", ""))).toContain("Ana's own words.");
    fireEvent.click(await screen.findByRole("button", { name: "Not yours? Clear them." }));
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).not.toBeNull();
    press("Yes, remove the words, files and photo");
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith("apply-"))).toEqual([]);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    cleanup();
    await formFor("r-host");
    expect([value(OPEN_WORDS.nameLabel), value(OPEN_WORDS.whyLabel)]).toEqual(["", ""]);
  });

  it("on the card over the open roles: asked twice, that one goes, the others stay, and the cursor is on the line that says so", async () => {
    keep("r-gate");
    keep("r-host", "", { why: "Another day's words.", roleName: "Welcome Host" });
    await open("/propose-a-role");
    const card = (await screen.findByRole("button", { name: /Continue: Gate Keeper/ })).closest("li") as HTMLElement;
    fireEvent.click(card.querySelector("button:not([data-continue-role])") as HTMLElement);
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).not.toBeNull();
    press("Yes, remove the words, files and photo");
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toBeNull();
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Removed from this browser."));
    expect(screen.queryByRole("button", { name: /Continue: Gate Keeper/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Continue: Welcome Host/ })).toBeTruthy();
    // No role has been open on this page, so it holds nothing of theirs and need not be read again.
    expect(reload).not.toHaveBeenCalled();
  });

  it("the last one gone leaves only the line, with nothing called saved", async () => {
    keep("r-gate");
    await open("/propose-a-role");
    await screen.findByRole("button", { name: /Continue: Gate Keeper/ });
    press("Not yours, or already sent? Remove it from this browser");
    press("Yes, remove the words, files and photo");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Removed from this browser."));
    expect(page()).not.toContain("Saved on this device");
    expect(page()).not.toContain("Pick up where you left off");
  });
});

describe("one person's two proposals on one page", () => {
  it("a field left blank in the second is blank, never the first one's", async () => {
    keep("r-gate", "", { about: { based: "San José", languages: "Spanish", story: "Ana's story", wouldLive: "yes" } });
    keep("r-host", "", { why: "I greet people well.", name: "", email: "", about: { based: "", languages: "", story: "" }, socials: [], roleName: "Welcome Host" });
    await open("/propose-a-role");
    fireEvent.click(await screen.findByRole("button", { name: /Continue: Gate Keeper/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Gate Keeper") });
    expect(value(/Your city and country/)).toBe("San José");
    press("Make a proposal for a different role");
    fireEvent.click(await screen.findByRole("button", { name: /Continue: Welcome Host/ }));
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") });
    expect(value(OPEN_WORDS.whyLabel)).toBe("I greet people well.");
    expect([value(OPEN_WORDS.nameLabel), value(OPEN_WORDS.emailLabel), value(/Your city and country/), value(/Languages you work in/)]).toEqual(["", "", "", ""]);
    expect(document.body.innerHTML).not.toContain("example.test/ana");
  });
});
