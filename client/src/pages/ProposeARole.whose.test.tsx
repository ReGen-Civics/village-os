// @vitest-environment jsdom
/**
 * SOMEBODY'S WORDS ARE THEIRS, on a browser several people use (components/fireflyPath/unfinished.ts, useReader.ts): the
 * form offers each reader their own, says how to have the rest back, and gives a way out over words that are not theirs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OPEN_WORDS } from "@shared/openProposals";
import { IKIGAI_KEY } from "@shared/roleDiscover";
import { draftKey, toDraft, type ApplyDraft } from "@/components/fireflyPath/applyDraft";
import { SETUP, pressNext } from "@/test/proposeStones";

const auth = vi.hoisted(() => ({ now: { user: null } as { user: { name: string; email: string } | null } }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth.now }));
/** The browser's own database for files, by the names they are kept under. */
const db = vi.hoisted(() => ({ kept: new Map<string, { savedAt: number; files: File[]; photo: File | null }>() }));
vi.mock("@/components/fireflyPath/applyFiles", () => ({
  readFiles: async (key: string) => db.kept.get(key) ?? null,
  holdsFiles: async (key: string) => db.kept.has(key),
  keepFiles: async (key: string, files: File[], photo: File | null) => {
    if (files.length || photo) db.kept.set(key, { savedAt: Date.now(), files: [...files], photo });
    else db.kept.delete(key);
    return true;
  },
  forgetFiles: async (keys: string[]) => keys.forEach((k) => db.kept.delete(k)),
}));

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

/** The page read again, with the address it had at that moment. */
const reload = vi.fn();
/** Another address opened. */
const assign = vi.fn();
const real = window.location;
beforeEach(() => {
  auth.now = { user: null };
  reload.mockClear();
  assign.mockClear();
  const at = (k: string | symbol) => { const v = (real as any)[k]; return typeof v === "function" ? v.bind(real) : v; };
  Object.defineProperty(window, "location", { configurable: true, value: new Proxy({} as Location, { get: (_t, k) => (k === "reload" ? () => reload(real.pathname + real.search + real.hash) : k === "assign" ? assign : at(k)) }) });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).startsWith("/api/membership-letter") ? { version: "lv-1", title: "", body: "", intent: "", parts: {} } : String(url).startsWith("/api/profile/alignments") ? { alignments: [] } : FORM), { headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(window, "location", { configurable: true, value: real });
  window.localStorage.clear();
  db.kept.clear();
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
  await act(async () => {}); // the heading is drawn a moment before what the form opens on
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

  it("signing out with the form open leaves nothing of theirs on it: not on the page, not in its address, and no word or file under nobody's name", async () => {
    auth.now = { user: ANA };
    const form = await formFor("r-gate");
    const write = (why: string) => fireEvent.change(screen.getByLabelText(OPEN_WORDS.whyLabel), { target: { value: why } });
    write("Ana's own words.");
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File(["%PDF-1.7\n"], "ana-cv.pdf", { type: "application/pdf" })] } });
    const hers = draftKey("r-gate", "", ANA.email);
    await waitFor(() => expect(db.kept.get(hers)?.files).toHaveLength(1));
    window.history.replaceState({}, "", `/propose-a-role?role=r-gate#resume=${"T".repeat(43)}`); // a saved copy's private link

    auth.now = { user: null };
    form.rerender(<ProposeARole />);
    expect(screen.queryByLabelText(OPEN_WORDS.whyLabel)).toBeNull();
    expect(reload.mock.calls).toEqual([["/propose-a-role?role=r-gate"]]);
    // The page runs on until the new one has come, and keeps nothing more.
    await new Promise((r) => setTimeout(r, 60));
    const names = () => Object.keys(window.localStorage).filter((k) => k.startsWith("apply-")).sort();
    expect(names()).toEqual([hers]);
    expect(Array.from(db.kept.keys())).toEqual([hers]);

    // Whoever comes next finds a blank form, and what they write stays their own.
    cleanup();
    await formFor("r-gate");
    expect([value(OPEN_WORDS.nameLabel), value(OPEN_WORDS.whyLabel)]).toEqual(["", ""]);
    write("Somebody else's words.");
    cleanup();
    await formFor("r-gate");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Somebody else's words."));
    await new Promise((r) => setTimeout(r, 60));
    expect(page()).not.toContain("ana-cv.pdf");
    // And hers are all there when she is back.
    cleanup();
    auth.now = { user: ANA };
    await formFor("r-gate");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Ana's own words."));
    await waitFor(() => expect(page()).toContain("ana-cv.pdf"));
  });

  it("begun signed out and only opened again once signed in, it is theirs from then on, and nobody's when they sign out", async () => {
    keep("r-gate"); // Ana's words and address, written before we knew her
    auth.now = { user: ANA };
    const form = await formFor("r-gate");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Ana's own words."));
    auth.now = { user: null };
    form.rerender(<ProposeARole />);
    cleanup();
    await formFor("r-gate");
    expect([value(OPEN_WORDS.nameLabel), value(OPEN_WORDS.whyLabel)]).toEqual(["", ""]);
    expect(await screen.findByText(SIGN_IN)).toBeTruthy();
    cleanup();
    auth.now = { user: ANA };
    await formFor("r-gate");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Ana's own words."));
  });

  it("answers ticked on the role draft board fill Why you for the one who ticked them, and for nobody after they sign out; they stay in the browser", async () => {
    const answers = JSON.stringify({ answers: { love: "growing food", good: "", needs: "", pays: "" }, carry: true });
    window.localStorage.setItem(IKIGAI_KEY, answers);
    const whyFor = async (user: typeof ANA | null) => {
      cleanup();
      auth.now = { user };
      const form = await formFor("r-gate");
      await new Promise((r) => setTimeout(r, 30));
      return { form, why: value(OPEN_WORDS.whyLabel) };
    };
    const hers = await whyFor(ANA);
    expect(hers.why).toContain("growing food");
    auth.now = { user: null };
    hers.form.rerender(<ProposeARole />);
    expect((await whyFor(null)).why).toBe("");
    expect((await whyFor(BEN)).why).toBe("");
    expect((await whyFor(ANA)).why).toContain("growing food");
    expect(window.localStorage.getItem(IKIGAI_KEY)).toBe(answers);
  });

  it("the line that says to sign in goes with the words it is about: not for ones past their thirty days", async () => {
    keep("r-gate", ANA.email, {});
    const old = JSON.parse(window.localStorage.getItem(draftKey("r-gate", "", ANA.email)) as string);
    window.localStorage.setItem(draftKey("r-gate", "", ANA.email), JSON.stringify({ ...old, savedAt: new Date(Date.now() - 31 * 86_400_000).toISOString() }));
    await formFor("r-gate");
    await new Promise((r) => setTimeout(r, 60));
    expect(page()).not.toContain(SIGN_IN);
    // And they leave the browser, not only the page.
    await waitFor(() => expect(window.localStorage.getItem(draftKey("r-gate", "", ANA.email))).toBeNull());
  });

  it("forgetting on this device takes the reader's own words and files, and leaves the other person's", async () => {
    keep("r-gate", ANA.email);
    keep("r-host", BEN.email, { why: "Ben's own words.", name: BEN.name, email: BEN.email });
    const [hers, his] = [draftKey("r-gate", "", ANA.email), draftKey("r-host", "", BEN.email)];
    for (const k of [hers, his]) db.kept.set(k, { savedAt: Date.now(), files: [new File(["x"], "cv.pdf")], photo: null });
    auth.now = { user: BEN };
    await formFor("r-host");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Ben's own words."));
    press("Forget my answers on this device");
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith("apply-draft"))).toEqual([hers]);
    await waitFor(() => expect(Array.from(db.kept.keys())).toEqual([hers]));
  });
});

describe("words written here before we knew the reader", () => {
  const SHOW = "Show what was written";
  const own = draftKey("r-gate", "", ANA.email);
  const before = (over: Partial<ApplyDraft> = {}) => keep("r-gate", "", { why: "Begun before signing in.", name: "", email: "", roleName: "Gate Keeper", ...over });

  it("are shown when asked for, and the one pressed is theirs from then on, files and all", async () => {
    before({ attached: ["plan.pdf"] });
    db.kept.set(draftKey("r-gate", ""), { savedAt: Date.now(), files: [new File(["x"], "plan.pdf")], photo: null });
    auth.now = { user: ANA };
    await formFor("r-host");
    expect(value(OPEN_WORDS.whyLabel)).toBe("");
    fireEvent.click(await screen.findByRole("button", { name: SHOW }));
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Written here before you signed in"));
    press(/^Continue: Gate Keeper/);
    await waitFor(() => expect(assign.mock.calls).toEqual([["/propose-a-role?role=r-gate&early=1"]]));
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith("apply-draft"))).toEqual([own]);
    cleanup();
    await formFor("r-gate");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Begun before signing in."));
    await waitFor(() => expect(page()).toContain("plan.pdf"));
    expect(screen.queryByRole("button", { name: SHOW })).toBeNull();
  });

  it("ask before they take the place of newer words of the reader's own", async () => {
    before();
    keep("r-gate", ANA.email, { why: "Newer words." });
    auth.now = { user: ANA };
    await open("/propose-a-role");
    fireEvent.click(await screen.findByRole("button", { name: SHOW }));
    const ask = "Continue this one, in place of your newer words for this role";
    press(ask);
    press("No, keep them");
    expect(window.localStorage.getItem(own)).toContain("Newer words.");
    press(ask);
    press("Yes, continue this one");
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(window.localStorage.getItem(own)).toContain("Begun before signing in.");
  });

  it("say so when this browser would not keep them under the reader's name, and stay where they are", async () => {
    before();
    auth.now = { user: ANA };
    await formFor("r-host");
    fireEvent.click(await screen.findByRole("button", { name: SHOW }));
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    press(/^Continue: Gate Keeper/);
    expect((await screen.findByRole("alert")).textContent).toBe("That did not open. Please try again.");
    full.mockRestore();
    expect(assign).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toContain("Begun before signing in.");
  });

  it("are not offered when they bear the address of somebody else known here, nor to anybody signed out as such", async () => {
    before({ email: BEN.email });
    keep("r-host", BEN.email, { email: BEN.email });
    auth.now = { user: ANA };
    await formFor("r-gate");
    await new Promise((r) => setTimeout(r, 60));
    expect(screen.queryByRole("button", { name: SHOW })).toBeNull();
    cleanup();
    window.localStorage.clear();
    before();
    auth.now = { user: null };
    await formFor("r-host");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Begun before signing in."));
    expect(screen.queryByRole("button", { name: SHOW })).toBeNull();
  });
});

describe("a way out over words that are not theirs", () => {
  it("over words brought from another role: both presses name the proposal that goes, then it is gone and the page is read again", async () => {
    keep("r-gate");
    await formFor("r-host");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Ana's own words."));
    // Something changed here makes it this role's own proposal too, still holding Ana's words.
    pressNext();
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.aimLabel), { target: { value: "Greet people." } });
    expect(window.localStorage.getItem(draftKey("r-host", ""))).toContain("Ana's own words.");
    fireEvent.click(await screen.findByRole("button", { name: "Not yours? Remove the proposal for Gate Keeper from this browser" }));
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).not.toBeNull();
    press("Yes, remove the proposal for Gate Keeper and empty this page");
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith("apply-"))).toEqual([]);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    cleanup();
    await formFor("r-host");
    expect([value(OPEN_WORDS.nameLabel), value(OPEN_WORDS.whyLabel)]).toEqual(["", ""]);
  });

  it("a reader we know, on words brought from their own other proposal, is not offered to remove it", async () => {
    keep("r-gate", ANA.email);
    auth.now = { user: ANA };
    await formFor("r-host");
    await waitFor(() => expect(value(OPEN_WORDS.whyLabel)).toBe("Ana's own words."));
    expect(await screen.findByText(/That proposal is still saved as you left it/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Not yours/ })).toBeNull();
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
