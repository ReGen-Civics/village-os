// @vitest-environment jsdom
/**
 * APPLY FOR A ROLE, WITHOUT AN ACCOUNT: the founding-team application (Phase A,
 * lane A1, 11 Nov 2026). The server's answers are canned here;
 * server/routes/openProposals.test.ts proves them.
 *
 *   - one role per application: named by the card's Apply link, or chosen from
 *     the open roles, never more than one
 *   - six steps with "Step N of 6", one primary act each worded as what comes
 *     next, Back keeps every word, and a draft survives leaving (never the
 *     references or files)
 *   - every check the Firefly Path made still runs: per step on Continue, all
 *     at once on Send, each gap named with the cursor taken to its field
 *   - the compensation shape is the village's data, "N%" where it set nothing,
 *     with the plain word on risk beside the footer
 *   - the sent and confirmed thresholds follow, as before
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { OPEN_AI_DRAFTS, OPEN_WORDS } from "@shared/openProposals";
import { ATTACHMENT_WORDS } from "@shared/proposalAttachments";
import { draftKey } from "@/components/fireflyPath/applyDraft";

import { SETUP, answerPlace, fillValue, paneNow, pressNext, pressOnce, sendNow, stoneNow, walk } from "@/test/proposeStones";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ user: null as null | { name: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: auth.user }) }));

import ProposeARole, { firstUnanswered } from "./ProposeARole";
import { ConfirmProposal } from "@/components/fireflyPath/Thresholds";

const GOALS = [
  { id: "g-team", text: "Build the team that can build the village" },
  { id: "g-water", text: "Water" },
];
const FORM = {
  open: true,
  village: "Test Village",
  season: { id: "s-next", name: "Season of Roots", startsOn: "2099-01-01" },
  goals: GOALS,
  roles: [
    { id: "r-gate", name: "Gate Keeper", circle: "Anchor Circle", aim: "Open the gate at dawn." },
    { id: "r-host", name: "Welcome Host", circle: "Anchor Circle", aim: "Meet every newcomer." },
  ],
  founding: SETUP,
};

/** The membership letter the form shows and aligns with (Rye's answer 8). */
const LETTER = { version: "lv-0123456789abcdef", title: "Membership agreement", body: "Dear friend, welcome home.", intent: "I align with the Membership agreement.", parts: {} };

let posted: any[] = [];
/** How each post went: its files, and the headers set by hand. */
let sentAs: Array<{ files: File[]; headers: RequestInit["headers"] }> = [];
/** The parts sent ahead of the proposal (components/openProposal/sendParts.ts): their list and file. */
let partsSent: Array<{ kind: string; file: File }> = [];

function serve(form: unknown, answer: { status: number; body: unknown } = { status: 200, body: { sent: true, message: "The server's own English words, never shown." } }) {
  posted = [];
  sentAs = [];
  partsSent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST" && String(url) === "/api/open-proposals/parts") {
        const fd = init.body as FormData;
        partsSent.push({ kind: String(fd.get("kind")), file: fd.get("part") as File });
        return new Response(JSON.stringify({ id: `up-${String(partsSent.length).padStart(32, "0")}`, size: 1 }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (init?.method === "POST") {
        const multipart = init.body instanceof FormData ? init.body : null;
        posted.push({ url, body: JSON.parse(String(multipart ? multipart.get("proposal") : init.body)) });
        sentAs.push({ files: multipart ? (multipart.getAll("files") as File[]) : [], headers: init.headers });
        return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } });
      }
      if (String(url).startsWith("/api/membership-letter")) return new Response(JSON.stringify(LETTER), { status: 200, headers: { "content-type": "application/json" } });
      if (String(url).startsWith("/api/profile/alignments")) return new Response(JSON.stringify({ alignments: [] }), { status: 200, headers: { "content-type": "application/json" } });
      return new Response(JSON.stringify(form), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
}

/** The form of a role, with everything it opens on put in: its heading is drawn a moment before, and a press in that moment is lost. */
const formOf = async (heading: string | RegExp) => {
  await screen.findByRole("heading", { level: 1, name: heading });
  await act(async () => {});
};

/** Open the proposal as a role card's Apply link does. */
const applyFor = async (id = "r-gate", form: unknown = FORM, answer?: { status: number; body: unknown }) => {
  window.history.pushState({}, "", `/propose-a-role?role=${id}`);
  serve(form, answer);
  render(<ProposeARole />);
  await formOf(/^Make a proposal: /);
};

/** About you, as the step asks it. */
const fillAbout = async () => {
  fireEvent.change(screen.getByLabelText(OPEN_WORDS.nameLabel), { target: { value: "Rowan" } });
  fireEvent.change(screen.getByLabelText(OPEN_WORDS.emailLabel), { target: { value: "rowan@example.test" } });
  fireEvent.change(screen.getByLabelText(OPEN_WORDS.whyLabel), { target: { value: "The gate is always shut." } });
  fireEvent.click(await screen.findByLabelText(/agree to the background check/i));
};
/** Everything the proposal asks before it will send. */
const completeAll = async () => {
  await fillAbout();
  fireEvent.change(screen.getByLabelText(OPEN_WORDS.aimLabel), { target: { value: "The gate opens at dawn." } });
  fillValue();
  fireEvent.change(screen.getByLabelText("Your commitment"), { target: { value: "50" } });
  fireEvent.click(await screen.findByLabelText(LETTER.intent));
  fireEvent.click(screen.getByLabelText(/confidentiality agreement before I see/));
};
const shown = () => Array.from(document.querySelectorAll<HTMLElement>("[data-stone]")).filter((s) => !s.hidden).map((s) => s.getAttribute("data-stone"));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  auth.user = null;
  window.localStorage.clear();
  window.history.pushState({}, "", "/");
});

describe("one role per application", () => {
  it("the card's Apply link opens \"Make a proposal: [role]\" with that role chosen, and nothing to tick for a second one", async () => {
    await applyFor("r-host");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(OPEN_WORDS.heading("Welcome Host"));
    expect(document.querySelector("[data-role-beside]")?.textContent).toContain("Welcome Host");
    expect(document.querySelectorAll('[data-role] input[type="checkbox"]')).toHaveLength(0);
    expect(document.querySelector("[data-role-choice]")).toBeNull();
  });

  it("with no role named, shows the open roles as one door each, and choosing one opens its application and names it in the address", async () => {
    window.history.pushState({}, "", "/propose-a-role");
    serve(FORM);
    render(<ProposeARole />);
    expect(await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.chooseHeading })).toBeTruthy();
    const doors = within(document.querySelector("[data-role-choice]") as HTMLElement).getAllByRole("button");
    expect(doors.map((d) => d.getAttribute("data-role"))).toEqual(["r-gate", "r-host"]);
    expect(document.querySelector("[data-open-proposal]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Make a proposal: Gate Keeper/ }));
    expect(await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Gate Keeper") })).toBeTruthy();
    expect(window.location.search).toBe("?role=r-gate");
    // A way back to choose a different one, which never adds a second.
    fireEvent.click(screen.getByRole("button", { name: "Make a proposal for a different role" }));
    expect(await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.chooseHeading })).toBeTruthy();
    expect(window.location.search).toBe("");
  });

  it("hiring the founding team first (Rye, 14 Nov 2026): the founding roles first, then the roles opening next with the note that the reply waits", async () => {
    window.history.pushState({}, "", "/propose-a-role");
    serve({ ...FORM, roles: [FORM.roles[0], { ...FORM.roles[1], opensLater: true }] });
    render(<ProposeARole />);
    const first = await screen.findByRole("region", { name: "Filling first: the founding team" });
    const later = screen.getByRole("region", { name: "Opening next" });
    expect(within(first).getAllByRole("button").map((d) => d.getAttribute("data-role"))).toEqual(["r-gate"]);
    expect(within(later).getAllByRole("button").map((d) => d.getAttribute("data-role"))).toEqual(["r-host"]);
    expect(later.textContent).toMatch(/it may be a while before we reply/);
    fireEvent.click(within(later).getByRole("button", { name: /Make a proposal: Welcome Host/ }));
    await formOf(OPEN_WORDS.heading("Welcome Host"));
    expect(document.querySelector("[data-opens-later]")?.textContent).toMatch(/opens after the founding team/);
  });

  it("one list and no note while every role is a founding role (control)", async () => {
    await applyFor("r-gate");
    expect(document.querySelector("[data-opens-later]")).toBeNull();
    cleanup();
    window.history.pushState({}, "", "/propose-a-role");
    serve(FORM);
    render(<ProposeARole />);
    await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.chooseHeading });
    expect(screen.queryByRole("region", { name: "Opening next" })).toBeNull();
    expect(document.querySelectorAll("[data-role-choice]")).toHaveLength(1);
  });

  it("a link naming several roles applies for the first one still offered; one no longer offered says so and offers the rest", async () => {
    window.history.pushState({}, "", "/propose-a-role?role=r-gone&role=r-host&role=r-gate");
    serve(FORM);
    render(<ProposeARole />);
    expect(await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.heading("Welcome Host") })).toBeTruthy();
    cleanup();
    window.history.pushState({}, "", "/propose-a-role?role=r-gone");
    serve(FORM);
    render(<ProposeARole />);
    expect(await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.chooseHeading })).toBeTruthy();
    expect(document.querySelector("[data-role-gone]")?.textContent).toMatch(/not open any more/);
  });

  it("sends exactly one role, the value items as the card's goals, their season goals, the ticks, the ramp-up and the commitment", async () => {
    await applyFor();
    fireEvent.click(screen.getByLabelText("Visit the land"));
    await completeAll();
    fireEvent.click(document.querySelector("[data-add-value]") as HTMLElement);
    fireEvent.change(document.getElementById("value-r-gate-1-title") as HTMLInputElement, { target: { value: "Find water" } });
    fireEvent.change(document.getElementById("value-r-gate-1-done") as HTMLInputElement, { target: { value: "the well test is back" } });
    fireEvent.change(document.getElementById("value-r-gate-1-serves") as HTMLSelectElement, { target: { value: "g-water" } });
    fireEvent.click(screen.getByLabelText(/I would like a ramp-up/));
    sendNow();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(screen.getByText("Check rowan@example.test. We sent a link to confirm it's you. Your proposal reaches us once you open it.")).toBeTruthy();
    expect(screen.queryByText(/server's own English/)).toBeNull();
    expect(posted).toHaveLength(1);
    const body = posted[0].body;
    expect(body.roles).toEqual([{ roleId: "r-gate", note: "" }]);
    expect(body.knowUs).toEqual(["Visit the land"]);
    expect(body.rampUp).toBe(true);
    expect(body.card).toMatchObject({
      roles: [
        {
          roleId: "r-gate",
          moves: [],
          firstMoon: [
            { quest: "Open the gate each dawn", doneWhen: "the gate is open by sunrise", serves: "g-team" },
            { quest: "Find water", doneWhen: "the well test is back", serves: "g-water" },
          ],
        },
      ],
      serves: [
        { goalId: "g-team", how: "Open the gate each dawn", roleId: "r-gate" },
        { goalId: "g-water", how: "Find water", roleId: "r-gate" },
      ],
      commitmentPct: 50,
      agreed: { nda: true },
      terms: { answers: {} },
    });
    expect(body.membership).toEqual({ letterVersion: LETTER.version });
    // No payment anywhere on the proposal: nothing posted names money.
    expect(JSON.stringify(body)).not.toMatch(/contribution|amount|payment|dues/i);
    // Shaping the role is optional: no suggestion written, none sent (control for the test below).
    expect(body.pieceSuggestions).toBeUndefined();
  });

  it("SHAPE THE ROLE: a suggestion written on a piece of the role card travels with the proposal (Rye, 14 Nov 2026)", async () => {
    await applyFor();
    // The box starts ticked (the lead, 19 Nov 2026).
    expect((screen.getByLabelText("Remember my answers on this device") as HTMLInputElement).checked).toBe(true);
    await completeAll();
    const shape = document.querySelector("[data-shape-the-role]") as HTMLElement;
    fireEvent.click(within(shape).getByText("Open the role card"));
    const bar = await waitFor(() => {
      const el = shape.querySelector('[data-piece-bar="purpose"]') as HTMLElement | null;
      if (!el) throw new Error("no card yet");
      return el;
    });
    // The card inside an application carries no Apply act of its own.
    expect(shape.querySelector("[data-apply-role]")).toBeNull();
    // An arrow key inside the card moves the card's piece, never the proposal's step.
    const stepBefore = shown();
    fireEvent.keyDown(shape.querySelector("[data-piece-next]") as HTMLElement, { key: "ArrowRight" });
    expect(shown()).toEqual(stepBefore);
    expect((shape.querySelector('[data-piece="purpose"]') as HTMLElement).hidden).toBe(true);
    fireEvent.keyDown(shape.querySelector("[data-role-pieces]") as HTMLElement, { key: "ArrowLeft" });
    expect((shape.querySelector('[data-piece="purpose"]') as HTMLElement).hidden).toBe(false);
    fireEvent.click(within(bar).getByText("Something's missing"));
    fireEvent.change(within(bar).getByLabelText("What is missing from this piece?"), { target: { value: "Who keeps the key when I am away." } });
    fireEvent.click(within(bar).getByText("Add to my proposal"));
    expect(within(bar).getByText("Who keeps the key when I am away.")).toBeTruthy();
    expect(within(shape).getByText("1 suggestion travels with your proposal.")).toBeTruthy();
    // The piece's chip on the rail carries a dot, and the words wait in the draft on this device (they ticked to remember).
    // The tab that holds the piece carries it (five tabs, the lead, 20 Nov 2026): Purpose sits in The role.
    expect(shape.querySelector('[data-piece-tab="role"] [data-piece-marked]')).toBeTruthy();
    expect(shape.querySelector('[data-piece-tab="deliverables"] [data-piece-marked]')).toBeNull();
    await waitFor(() => expect(Object.values({ ...window.localStorage }).join(" ")).toContain("Who keeps the key when I am away."));
    sendNow();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(posted[0].body.pieceSuggestions).toEqual([{ roleId: "r-gate", piece: "purpose", kind: "missing", text: "Who keeps the key when I am away." }]);
  });
});

describe("a role that can be shared (Rye, 14 Nov 2026)", () => {
  const SHARED = { ...FORM, roles: [{ ...FORM.roles[0], commitmentMin: 30, payCeiling: { amount: 13000, currency: "USD", per: "month" } }, FORM.roles[1]] };
  it("offers commitments from the role's minimum to 100, suggests a price from the chosen one, and negotiate goes through the popup", async () => {
    await applyFor("r-gate", SHARED);
    const pick = screen.getByLabelText("Your commitment") as HTMLSelectElement;
    expect(Array.from(pick.options).map((o) => o.value).filter(Boolean)).toEqual(["30", "40", "50", "60", "70", "80", "90", "100"]);
    await completeAll();
    expect(document.querySelector("[data-suggested-price]")?.textContent).toBe("Suggested: $6,500 a month, from your commitment of 50%.");
    expect(document.querySelector("[data-price-summary]")?.textContent).toBe("You'll take the suggested compensation.");
    fireEvent.click(document.querySelector("[data-adjust-price]") as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    // Use this price says why it is off while no amount is written (applicant journey QA).
    fireEvent.click(within(dialog).getByLabelText("Propose my own compensation"));
    fireEvent.change(dialog.querySelector("[data-price-amount]") as HTMLInputElement, { target: { value: "" } });
    expect((within(dialog).getByText("Use this amount") as HTMLButtonElement).disabled).toBe(true);
    expect(dialog.querySelector("[data-price-needs-amount]")?.textContent).toBe("Enter an amount above $0.");
    fireEvent.click(within(dialog).getByLabelText("Negotiate on the first call if chosen"));
    expect(dialog.querySelector("[data-price-needs-amount]")).toBeNull();
    fireEvent.click(within(dialog).getByText("Use this amount"));
    sendNow();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(posted[0].body.payAsk).toEqual({ kind: "negotiate" });
    expect(posted[0].body.card.commitmentPct).toBe(50);
  });
  it("a contractor may propose above the suggestion up to the 120% cap, never past it: the popup says why, says the difference, nudges about their role-card changes, and sends the reason (Rye, 14 and 15 Nov 2026)", async () => {
    await applyFor("r-gate", SHARED);
    await completeAll();
    // One suggested change to the role first, so the popup can name it.
    const shape = document.querySelector("[data-shape-the-role]") as HTMLElement;
    fireEvent.click(within(shape).getByText("Open the role card"));
    const bar = await waitFor(() => {
      const el = shape.querySelector('[data-piece-bar="purpose"]') as HTMLElement | null;
      if (!el) throw new Error("no card yet");
      return el;
    });
    fireEvent.click(within(bar).getByText("Something's missing"));
    fireEvent.change(within(bar).getByLabelText("What is missing from this piece?"), { target: { value: "A legal review each quarter." } });
    fireEvent.click(within(bar).getByText("Add to my proposal"));
    fireEvent.click(document.querySelector("[data-adjust-price]") as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("Propose my own compensation"));
    // The cap (120% of the $6,500 suggestion at 50%, $7,800) is enforced and never shown (lead, 17 Nov 2026).
    expect(dialog.querySelector("[data-price-popup-cap]")).toBeNull();
    expect(dialog.textContent).not.toContain("Proposals up to");
    expect(dialog.textContent).not.toContain("$7,800");
    // Past the cap: the popup refuses it in plain words, with no figure, and will not save it.
    fireEvent.change(dialog.querySelector("[data-price-amount]") as HTMLInputElement, { target: { value: "7801" } });
    expect(dialog.querySelector("[data-price-over-cap]")?.textContent).toBe("That's more than a proposal can ask for this role at your commitment. Choose a lower amount, or negotiate on the first call.");
    expect((within(dialog).getByText("Use this amount") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(dialog.querySelector("[data-price-amount]") as HTMLInputElement, { target: { value: "15000" } });
    expect(dialog.querySelector("[data-price-over-cap]")?.textContent).not.toContain("$");
    expect(dialog.querySelector("[data-price-above-band]")).toBeNull();
    expect((within(dialog).getByText("Use this amount") as HTMLButtonElement).disabled).toBe(true);
    // At the cap: taken.
    fireEvent.change(dialog.querySelector("[data-price-amount]") as HTMLInputElement, { target: { value: "7800" } });
    expect(dialog.querySelector("[data-price-over-cap]")).toBeNull();
    expect(dialog.querySelector("[data-price-diff]")?.textContent).toBe("+20% on the suggested compensation");
    expect(dialog.querySelector("[data-price-nudge]")?.textContent).toBe("You suggested 1 change to the role. If it changes the work, say how it changes the compensation.");
    fireEvent.change(within(dialog).getByLabelText("Why this compensation (optional)"), { target: { value: "The quarterly legal review adds work." } });
    fireEvent.click(within(dialog).getByText("Use this amount"));
    expect(document.querySelector("[data-price-summary]")?.textContent).toBe("You propose $7,800 a month (+20% on the suggestion).");
    expect(document.querySelector("[data-price-cap]")).toBeNull();
    expect((document.querySelector("[data-price-ask]") as HTMLElement).textContent).not.toContain("Proposals up to");
    sendNow();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    // Stored with the period the price was written in (QA F7): the role's ceiling period.
    expect(posted[0].body.payAsk).toEqual({ kind: "amount", monthly: 7800, per: "month", why: "The quarterly legal review adds work." });
  });
  it("taking the suggested price sends no ask at all (control)", async () => {
    await applyFor("r-gate", SHARED);
    await completeAll();
    sendNow();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(posted[0].body.payAsk).toBeUndefined();
  });
  it("THE SPLIT (the lead, 17 Nov 2026): the card's commitment and split arrive by the Apply link, both edit by hand, and the proposal sends them", async () => {
    const SPLIT = { ...FORM, roles: [{ ...SHARED.roles[0], payShape: [{ label: "Cash", pct: 60 }, { label: "Equity", pct: 40 }, { label: "Credits", pct: 0 }] }, FORM.roles[1]] };
    window.history.pushState({}, "", "/propose-a-role?role=r-gate&commitment=60&split=50.50.0");
    serve(SPLIT);
    render(<ProposeARole />);
    await formOf(/^Make a proposal: /);
    // The link's commitment lands once the role's terms settle, which can be a tick after the heading.
    await waitFor(() => expect((screen.getByLabelText("Your commitment") as HTMLSelectElement).value).toBe("60"));
    // At 60% of $13,000 the suggested price is $7,800; the card's 50/50/0 split is shown at it (the control loads lazily).
    await waitFor(() => expect((screen.getByLabelText("Cash, percent of the total") as HTMLInputElement).value).toBe("50"));
    expect((screen.getByLabelText("Cash, amount in USD") as HTMLInputElement).value).toBe("3900");
    expect(screen.getByText("You can change this split for your proposal. Type a percent or an amount.")).toBeTruthy();
    // By amount: credits $780 is 10%, the others give way in proportion.
    fireEvent.change(screen.getByLabelText("Credits, amount in USD"), { target: { value: "780" } });
    expect((screen.getByLabelText("Credits, percent of the total") as HTMLInputElement).value).toBe("10");
    // The phone's stand-in for the rail says their own split, as the rail does (production check of 1.3.25).
    await waitFor(() => expect(document.querySelector("[data-comp-shape] [data-own-splits]")?.textContent).toContain("45% Cash ($3,510), 45% Contribution tokens ($3,510), 10% Credits ($780)"));
    expect(document.querySelector("[data-comp-shape] [data-own-splits]")?.textContent).toBe(document.querySelector("[data-rewards-beside] [data-own-splits]")?.textContent);
    // The ramp-up is the applicant's own choice: nothing the link, the split or a default does ticks it (1.3.22 check).
    expect((screen.getByLabelText(/I would like a ramp-up/) as HTMLInputElement).checked).toBe(false);
    await fillAbout();
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.aimLabel), { target: { value: "The gate opens at dawn." } });
    fillValue();
    fireEvent.click(await screen.findByLabelText(LETTER.intent));
    fireEvent.click(screen.getByLabelText(/confidentiality agreement before I see/));
    // Review & submit says the split, and that they changed it.
    walk();
    expect(document.querySelector("[data-review]")?.textContent).toContain("45% Cash ($3,510), 45% Contribution tokens ($3,510), 10% Credits ($780) · changed from the village's split");
    expect(document.querySelector("[data-review]")?.textContent).toContain("Commitment: 60%");
    expect(document.querySelector("[data-review]")?.textContent).not.toContain("ramp-up");
    sendNow();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(posted[0].body.card.commitmentPct).toBe(60);
    expect(posted[0].body.paySplit).toEqual({ shares: [{ label: "Cash", pct: 45, amount: 3510 }, { label: "Equity", pct: 45, amount: 3510 }, { label: "Credits", pct: 10, amount: 780 }] });
    expect(posted[0].body.rampUp).toBeUndefined();
  });
  it("an untouched split is sent as the role's own, and a role with no split sends none (control)", async () => {
    const SPLIT = { ...FORM, roles: [{ ...SHARED.roles[0], payShape: [{ label: "Cash", pct: 60 }, { label: "Equity", pct: 40 }] }, FORM.roles[1]] };
    await applyFor("r-gate", SPLIT);
    await completeAll();
    await screen.findByLabelText("Cash, percent of the total");
    sendNow();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(posted[0].body.paySplit).toEqual({ shares: [{ label: "Cash", pct: 60, amount: 3900 }, { label: "Equity", pct: 40, amount: 2600 }] });
    cleanup();
    await applyFor("r-gate", SHARED);
    await completeAll();
    sendNow();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(posted[0].body.paySplit).toBeUndefined();
  });
  it("a role with no minimum keeps the usual choices and asks nothing about pay (control)", async () => {
    await applyFor();
    const pick = screen.getByLabelText("Your commitment") as HTMLSelectElement;
    expect(Array.from(pick.options).map((o) => o.value).filter(Boolean)[0]).toBe("10");
    expect(document.querySelector("[data-price-ask]")).toBeNull();
  });
});

describe("the six steps", () => {
  it("shows one step at a time under \"Step N of 6\", with one primary act worded as what comes next", async () => {
    await applyFor();
    expect(shown()).toEqual(["know"]);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Step 1 of 6 · Get to know us");
    const bar = document.querySelector("[data-stone-bar]") as HTMLElement;
    expect(within(bar).getByRole("button", { name: "Continue to About you" })).toBeTruthy();
    // One firefly cluster on the page, on that one act.
    expect(document.querySelectorAll("[data-open-proposal] .jw-btn.bg-notice")).toHaveLength(1);
    // The six steps in the brief's order, on the gold rule.
    const mark = document.querySelector("[data-step-mark]") as HTMLElement;
    // Each step's name as a screen reader hears it: a button's label, or the step's own words; never a name on a plain
    // span, which a screen reader does not read (applicant QA, 20 Nov 2026: the phone's steps read as nothing).
    expect(mark.querySelector("span[aria-label]")).toBeNull();
    expect(Array.from(mark.querySelectorAll("li")).map((li) => li.querySelector("button[aria-label]")?.getAttribute("aria-label") ?? li.querySelector(".sr-only")?.textContent)).toEqual([
      "Step 1: Get to know us",
      "Step 2: About you",
      "Step 3: Your value",
      "Step 4: The terms",
      "Step 5: Your first moon",
      "Step 6: Review & submit",
    ]);
    // Nothing of the game register on this page, the routes beside a role among it: there the quest route is "Offer a
    // one-off piece of work", with the same link (the lead, 23 Nov 2026).
    expect(document.body.textContent).not.toMatch(/\bquest|stone|moss/i);
    expect(document.querySelector('[data-more-roles] [data-route-door="quest"]')?.textContent).toMatch(/^Offer a one-off piece of work/);
    expect(Array.from(document.querySelectorAll("[data-more-roles] [data-route-door]")).map((a) => [a.getAttribute("data-route-door"), a.getAttribute("href")])).toEqual([
      // Start a venture goes to the venture form (the lead, 24 Nov 2026), or the new-role door on a village whose story
      // pages are off, as this one's are.
      // A visitor with the venture form off: the open ventures on /roles, never the member's new-role door (25 Nov 2026).
      ["venture", "/roles#open-ventures"],
      ["partner", "/partner"],
      ["quest", "/propose-quest"],
    ]);
    // Moon is the village's rhythm and is said here (the lead, 18 Nov 2026), and every moon wears its tip (MoonWord.tsx).
    // A step's name in the step mark, the trail beside or on Continue is a control's words, where a tip cannot sit: a control never
    // holds another. Every other moon wears it, the first moon step's heading and its line among them.
    const said = document.body.cloneNode(true) as HTMLElement;
    for (const b of Array.from(said.querySelectorAll("[data-step-mark], [data-step-trail-beside], [data-stone-bar]"))) b.remove();
    // A heading's last word runs into the next line's first in textContent ("moonWhat"), so the word ends at any
    // letter that is not lower case.
    expect((said.textContent ?? "").match(/\b[Mm]oons?(?![a-z])/g)?.length ?? 0).toBe(document.querySelectorAll(".moon > [tabindex]").length);
    expect(document.querySelector('[data-stone="first"] h2 .moon')?.textContent).toBe("moon");
  });

  it("Get to know us: each way is a link in a new tab, the warm push, and the Steward path for the completely new (Rye, 15 Nov 2026)", async () => {
    const knowUsLinks = {
      recording: "https://video.example.test/last-call",
      call: { href: "/events", next: { title: "Community Call", startsAt: "2099-01-08T17:00:00.000Z", place: null, href: "/events" } },
      tour: { href: "https://book.example.test/tour", next: { title: "Land tour", startsAt: "2099-01-10T15:00:00.000Z", place: "The gate", href: "https://book.example.test/tour" } },
      potluck: { href: null, next: null },
      stewardPath: "/steward",
    };
    await applyFor("r-gate", { ...FORM, founding: { ...SETUP, knowUsLinks } });
    const ways = document.querySelector("[data-know-us-ways]") as HTMLElement;
    expect(ways.textContent).toMatch(/Most people haven't done these yet, and that's fine\. Watching the last webinar recording is the easiest first step\./);
    const acts = within(ways.querySelector("[data-know-us-acts]") as HTMLElement).getAllByRole("link");
    expect(acts.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Watch the last webinar recording", "https://video.example.test/last-call"],
      ["Join the next webinar call", "/events"],
      ["Book a land tour", "https://book.example.test/tour"],
    ]);
    // The tour's time is converted to the viewer's zone, and a small note says so (the lead, 20 Nov 2026).
    const tourWhen = (acts[2].closest("li") as HTMLElement).querySelector("[data-know-us-when]") as HTMLElement;
    expect(tourWhen.querySelector("[data-your-time]")?.textContent).toBe("your time");
    expect(tourWhen.textContent).toMatch(/· The gate$/);
    // No potluck link and no potluck event: no act, never a dead link.
    expect(ways.textContent).not.toMatch(/potluck/);
    // Every link opens in a new tab, so the draft stays.
    for (const a of within(ways).getAllByRole("link")) expect([a.getAttribute("target"), a.getAttribute("rel")]).toEqual(["_blank", "noopener noreferrer"]);
    // No fork back to the Steward path (the lead, 24 Nov 2026): it looped back to the page the applicant had just read.
    expect(within(ways).queryByRole("link", { name: /Steward path/ })).toBeNull();
    expect(ways.querySelector("[data-know-us-fork]")).toBeNull();
  });

  it("with no links written, the push stays, no act is drawn, and no Steward path fork is drawn (control)", async () => {
    await applyFor();
    const ways = document.querySelector("[data-know-us-ways]") as HTMLElement;
    expect(ways.querySelector("[data-know-us-acts]")).toBeNull();
    expect(ways.textContent).not.toMatch(/recording/);
    expect(within(ways).queryByRole("link", { name: /Explore the Steward path first/ })).toBeNull();
  });

  it("Get to know us never locks: the note shows while a way is open, and Continue moves on with nothing ticked", async () => {
    await applyFor();
    expect(document.querySelector("[data-know-note]")?.textContent).toBe(SETUP.knowUsNote);
    for (const w of SETUP.knowUs) fireEvent.click(screen.getByLabelText(w));
    expect(document.querySelector("[data-know-note]")).toBeNull();
    fireEvent.click(screen.getByLabelText("Visit the land"));
    expect(document.querySelector("[data-know-note]")).toBeTruthy();
    pressNext();
    expect(stoneNow()).toBe("about");
    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(() => expect(document.activeElement?.id).toBe("stone-1-h"));
  });

  it("per step (M1): Continue with gaps posts nothing, lists only this step's gaps just above Continue, shows each beside its field, and each line takes the cursor to its field", async () => {
    await applyFor();
    pressNext();
    pressNext();
    expect(stoneNow()).toBe("about");
    const list = (await screen.findByText(/things to look at before you continue/)).closest("[data-problems]") as HTMLElement;
    for (const words of [OPEN_WORDS.needName, OPEN_WORDS.needEmail, OPEN_WORDS.needWhy]) expect(list.textContent).toContain(words);
    for (const words of [OPEN_WORDS.needAim, "Tick that you will align"]) expect(list.textContent).not.toContain(words);
    expect(posted).toHaveLength(0);
    // Just above Continue (the lead, 20 Nov 2026): the list is the bar's previous sibling, and the press is answered there.
    expect(list.getAttribute("data-problems-at")).toBe("button");
    expect(list.nextElementSibling?.hasAttribute("data-stone-bar")).toBe(true);
    expect(document.querySelectorAll("[data-problems]")).toHaveLength(1);
    await waitFor(() => expect(document.activeElement?.id).toBe("propose-problems"));
    expect(document.querySelector("#propose-problem-name")?.textContent).toBe(OPEN_WORDS.needName);
    expect(screen.getByLabelText(OPEN_WORDS.nameLabel).getAttribute("aria-invalid")).toBe("true");
    // Each line is a link to its own field: the email line focuses the email, the why line the why.
    const email = within(list).getByRole("link", { name: OPEN_WORDS.needEmail });
    expect(email.getAttribute("href")).toBe("#propose-email");
    fireEvent.click(email);
    await waitFor(() => expect(document.activeElement?.id).toBe("propose-email"));
    fireEvent.click(within(list).getByRole("link", { name: OPEN_WORDS.needWhy }));
    await waitFor(() => expect(document.activeElement?.id).toBe("propose-why"));
  });

  it("Your value: items can be added and removed, each must say how we will know it is done, and each is tagged to a season goal from its own choice", async () => {
    await applyFor();
    pressNext();
    await fillAbout();
    pressNext();
    expect(stoneNow()).toBe("value");
    // The goals are offered once, in each item's choice, with no list above it as well (idea 16, 20 Nov 2026).
    expect(document.querySelector("[data-season-goals]")).toBeNull();
    const choice = document.getElementById("value-r-gate-0-serves") as HTMLSelectElement;
    expect(Array.from(choice.options).slice(1).map((o) => o.textContent)).toEqual(GOALS.map((g) => g.text));
    // Paid on what we truly accomplish, said where the contract is written (steelman QA, 15 Nov 2026).
    expect(document.querySelector("[data-value-pay-follows]")?.textContent).toContain("nothing is paid until the Treasurer confirms");
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.aimLabel), { target: { value: "The gate opens at dawn." } });
    fireEvent.change(document.getElementById("value-r-gate-0-title") as HTMLInputElement, { target: { value: "Open the gate" } });
    pressNext();
    const list = (await screen.findByText(/things to look at before you continue/)).closest("[data-problems]") as HTMLElement;
    expect(list.textContent).toContain("Say how we'll know value 1 is done.");
    expect(list.textContent).toContain("Choose the season goal value 1 serves.");
    fireEvent.click(within(list).getByRole("link", { name: "Say how we'll know value 1 is done." }));
    await waitFor(() => expect(document.activeElement?.id).toBe("value-r-gate-0-done"));
    fireEvent.change(document.getElementById("value-r-gate-0-done") as HTMLInputElement, { target: { value: "at sunrise" } });
    pressNext();
    const again = document.querySelector("[data-problems]") as HTMLElement;
    fireEvent.click(within(again).getByRole("link", { name: "Choose the season goal value 1 serves." }));
    await waitFor(() => expect(document.activeElement?.id).toBe("value-r-gate-0-serves"));
    fireEvent.change(document.getElementById("value-r-gate-0-serves") as HTMLSelectElement, { target: { value: "g-team" } });
    fireEvent.click(screen.getByRole("button", { name: "Add another value item" }));
    expect(document.querySelectorAll("[data-value-item]")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Remove value 2" }));
    expect(document.querySelectorAll("[data-value-item]")).toHaveLength(1);
    pressNext();
    expect(stoneNow()).toBe("terms");
  });

  it("the final review: Send lists every gap at once in walking order, each naming its step, and each takes you to its step and field", async () => {
    await applyFor();
    await completeAll();
    walk();
    expect(stoneNow()).toBe("review");
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.whyLabel), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.aimLabel), { target: { value: "" } });
    fireEvent.click(screen.getByLabelText(/confidentiality agreement before I see/));
    fireEvent.click(screen.getByRole("button", { name: OPEN_WORDS.send }));
    const list = (await screen.findByText(/things to fix before we can send this/)).closest("[data-problems]") as HTMLElement;
    const items = Array.from(list.querySelectorAll("li")).map((li) => li.textContent ?? "");
    expect(items[0]).toBe(`About you: ${OPEN_WORDS.needWhy}`);
    expect(items[1]).toBe(`Your value: ${OPEN_WORDS.needAim}`);
    expect(items[2]).toMatch(/^Tick that you will align/);
    expect(posted).toHaveLength(0);
    await waitFor(() => expect(document.activeElement?.id).toBe("propose-problems"));
    fireEvent.click(within(list).getByRole("button", { name: `About you: ${OPEN_WORDS.needWhy}` }));
    expect(stoneNow()).toBe("about");
    await waitFor(() => expect(document.activeElement?.id).toBe("propose-why"));
    expect(screen.getByLabelText(OPEN_WORDS.whyLabel).getAttribute("aria-invalid")).toBe("true");
  });

  it("Back keeps every word, and the step circles return to any step already reached", async () => {
    await applyFor();
    pressNext();
    await fillAbout();
    pressNext();
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.aimLabel), { target: { value: "The gate opens at dawn." } });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(stoneNow()).toBe("about");
    expect((screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement).value).toBe("The gate is always shut.");
    fireEvent.click(within(document.querySelector("[data-step-mark]") as HTMLElement).getByRole("button", { name: "Step 3: Your value" }));
    expect(stoneNow()).toBe("value");
    expect((screen.getByLabelText(OPEN_WORDS.aimLabel) as HTMLInputElement).value).toBe("The gate opens at dawn.");
    // A step not reached yet is no button.
    expect(screen.queryByRole("button", { name: "Step 5: Your first moon" })).toBeNull();
  });

  it("a desk: Enter in a one-line field moves on, the arrows walk when the caret is not in a field, and a field keeps its own keys", async () => {
    await applyFor();
    const form = document.querySelector("[data-open-proposal]") as HTMLFormElement;
    fireEvent.keyDown(form, { key: "ArrowRight" });
    expect(stoneNow()).toBe("about");
    const nameBox = screen.getByLabelText(OPEN_WORDS.nameLabel);
    fireEvent.keyDown(nameBox, { key: "ArrowLeft" });
    expect(stoneNow()).toBe("about");
    await fillAbout();
    answerPlace();
    fireEvent.keyDown(screen.getByLabelText(OPEN_WORDS.whyLabel), { key: "Enter" });
    expect(stoneNow()).toBe("about");
    // About you walks its three panes first (M7), then moves on.
    fireEvent.keyDown(nameBox, { key: "Enter" });
    expect(stoneNow()).toBe("about");
    expect(paneNow()).toBe(1);
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(stoneNow()).toBe("value");
    fireEvent.keyDown(form, { key: "ArrowLeft" });
    expect(stoneNow()).toBe("about");
    expect(paneNow()).toBe(2);
    fireEvent.submit(form);
    expect(stoneNow()).toBe("value");
    fireEvent.keyDown(form, { key: "ArrowLeft" });
    fireEvent.keyDown(screen.getByLabelText(OPEN_WORDS.whyLabel), { key: "Enter", ctrlKey: true });
    expect(stoneNow()).toBe("value");
    expect(posted).toHaveLength(0);
  });

  it("a phone: a swipe left walks on, right walks back, and a swipe that starts in a field is the field's", async () => {
    await applyFor();
    const form = document.querySelector("[data-open-proposal]") as HTMLFormElement;
    const swipe = (on: Element, dx: number, dy = 0) => {
      fireEvent.touchStart(on, { touches: [{ clientX: 200, clientY: 300 }] });
      fireEvent.touchEnd(on, { changedTouches: [{ clientX: 200 + dx, clientY: 300 + dy }] });
    };
    swipe(form, -120);
    expect(stoneNow()).toBe("about");
    swipe(screen.getByLabelText(OPEN_WORDS.nameLabel), 120);
    expect(stoneNow()).toBe("about");
    swipe(form, 80, 200);
    expect(stoneNow()).toBe("about");
    swipe(form, 120);
    expect(stoneNow()).toBe("know");
  });

  it("About you offers starter phrases that begin the answer, and no example text in the field", async () => {
    await applyFor();
    pressNext();
    const why = screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement;
    expect(why.placeholder).toBe("");
    // A line over the starters says how to use them, visible at every width (no sr-only, no sm: gate).
    const hint = document.querySelector("[data-starter-hint]") as HTMLElement;
    expect(hint.textContent).toBe("Click one, then talk or type. Then click the next.");
    expect(hint.compareDocumentPosition(document.querySelector("[data-starters]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(hint.className).not.toMatch(/sr-only|hidden/);
    fireEvent.click(screen.getByRole("button", { name: "Start with: What I have built before:" }));
    fireEvent.click(screen.getByRole("button", { name: "Start with: Why now:" }));
    expect(why.value).toBe("What I have built before:\n\nWhy now: ");
  });

  it("Review & submit reads every step back with a way to change it", async () => {
    await applyFor();
    fireEvent.click(screen.getByLabelText("Visit the land"));
    await completeAll();
    walk();
    const review = document.querySelector("[data-review]") as HTMLElement;
    expect(review.textContent).toContain("1 of 3 done");
    expect(review.textContent).toContain("Rowan · The gate is always shut.");
    expect(review.textContent).toContain("1 value item. Aim: The gate opens at dawn.");
    expect(review.textContent).toContain("Commitment: 50%");
    // Each Change says what it changes (a11y sweep P2-9).
    expect(within(review).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Change Get to know us",
      "Change About you",
      "Change Your value",
      "Change The terms",
      "Change Your first moon",
    ]);
    fireEvent.click(within(review).getByRole("button", { name: "Change Your value" }));
    expect(stoneNow()).toBe("value");
  });

  it("Review & submit also reads back the price and the notes on the role, each with its own Change (applicant journey QA, 15 Nov 2026)", async () => {
    const PRICED = { ...FORM, roles: [{ ...FORM.roles[0], commitmentMin: 30, payCeiling: { amount: 13000, currency: "USD", per: "month" } }, FORM.roles[1]] };
    await applyFor("r-gate", PRICED);
    await completeAll();
    const shape = document.querySelector("[data-shape-the-role]") as HTMLElement;
    fireEvent.click(within(shape).getByText("Open the role card"));
    const bar = await waitFor(() => {
      const el = shape.querySelector('[data-piece-bar="purpose"]') as HTMLElement | null;
      if (!el) throw new Error("no card yet");
      return el;
    });
    fireEvent.click(within(bar).getByText("Something's missing"));
    fireEvent.change(within(bar).getByLabelText("What is missing from this piece?"), { target: { value: "A legal review each quarter." } });
    fireEvent.click(within(bar).getByText("Add to my proposal"));
    walk();
    const review = document.querySelector("[data-review]") as HTMLElement;
    const price = review.querySelector('[data-review-row^="x3"]') as HTMLElement;
    expect(price.textContent).toContain("Your compensation");
    expect(price.textContent).toContain("The suggested compensation, $6,500 a month");
    // No cap amount on the applicant's own review (lead, 17 Nov 2026): 120% of $6,500 is $7,800.
    expect(review.textContent).not.toContain("Proposals up to");
    expect(review.textContent).not.toContain("$7,800");
    const notes = review.querySelector('[data-review-row^="x2"]') as HTMLElement;
    expect(notes.textContent).toContain("Your notes on the role (1)");
    expect(notes.textContent).toContain("A legal review each quarter.");
    fireEvent.click(within(review).getByRole("button", { name: "Change Your compensation" }));
    expect(stoneNow()).toBe("terms");
    // Closing the price popup puts focus back on the button that opened it (a11y sweep P1-4), never the page's body.
    const adjust = document.querySelector("[data-adjust-price]") as HTMLElement;
    fireEvent.click(adjust);
    fireEvent.click(within(await screen.findByRole("dialog")).getByText("Cancel"));
    await waitFor(() => expect(document.activeElement).toBe(adjust));
  });

  it("a malformed email stops the step with words that say so, by the server's own rule (applicant journey QA, 15 Nov 2026)", async () => {
    await applyFor();
    pressNext();
    await fillAbout();
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.emailLabel), { target: { value: "rowan@example" } });
    pressNext();
    expect(stoneNow()).toBe("about");
    expect(document.querySelector("#propose-problem-email")?.textContent).toBe(OPEN_WORDS.badEmail);
    // CONTROL: the same step with a real address moves on.
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.emailLabel), { target: { value: "rowan@example.test" } });
    pressNext();
    expect(stoneNow()).not.toBe("about");
    expect(posted).toHaveLength(0);
  });
});

describe("the terms", () => {
  it("on a phone, says what the rail says: the village's split in one line until they have their own, the one-line footnote, and the ramp-up option (production check of 1.3.25)", async () => {
    await applyFor();
    const shape = document.querySelector("[data-comp-shape]") as HTMLElement;
    // No fixed tiles beside the split they edit above (production check of 1.3.24).
    expect(shape.querySelectorAll("[data-share-pct]")).toHaveLength(0);
    // The rail's line, word for word.
    expect(shape.querySelector("[data-split-line]")?.textContent).toBe("Default split 40/55/5. You can change it in The terms.");
    expect(shape.querySelector("[data-split-line]")?.textContent).toBe(document.querySelector("[data-rewards-beside] [data-split-line]")?.textContent);
    // The one-line footnote, and none of the village's longer note or the old sentence.
    expect(shape.querySelector("[data-at-risk]")?.textContent).toBe(SETUP.atRisk);
    expect(shape.textContent).not.toContain(SETUP.footer);
    expect(shape.textContent).not.toContain("we settle the split together");
    // Never a range, a minimum or a budget figure on this step.
    expect((document.querySelector('[data-stone="terms"]') as HTMLElement).textContent).not.toMatch(/\$|USD|per month|a month|minimum|budget/i);
    expect(screen.getByLabelText(/I would like a ramp-up/)).toBeTruthy();
  });

  it("with no shape written the village sees no tiles and no line it has not written", async () => {
    await applyFor("r-gate", { ...FORM, founding: { ...SETUP, shares: [], atRisk: "", footer: "" } });
    const shape = document.querySelector("[data-comp-shape]") as HTMLElement;
    expect(shape.querySelectorAll("[data-share-pct]")).toHaveLength(0);
    // The rail and the phone both say the onboarding line, never a placeholder split.
    expect(document.querySelector("[data-rewards-beside] [data-split-line]")?.textContent).toBe("To be decided in the onboarding process.");
    expect(shape.querySelector("[data-split-line]")?.textContent).toBe("To be decided in the onboarding process.");
    expect(shape.querySelector("[data-at-risk]")).toBeNull();
  });

  it("each setting the role has written is answered, and the answers travel with the card", async () => {
    await applyFor("r-lfs", { ...FORM, roles: [{ id: "r-lfs", name: "Lead Finance Steward", circle: "Anchor Circle", aim: "Money kept true.", terms: { words: { term: "We renew together each cycle." }, commitmentPct: 100 } }] });
    expect(screen.getByText("We renew together each cycle.")).toBeTruthy();
    expect(document.querySelector("[data-role-beside]")?.textContent).toContain("The role asks 100% of your commitment");
    await completeAll();
    for (const box of screen.getAllByLabelText("I accept")) fireEvent.click(box);
    sendNow();
    await screen.findByRole("heading", { name: "Check your email" });
    expect(posted[0].body.card.terms).toEqual({ answers: { term: { choice: "accept", note: "" }, clocks: { choice: "accept", note: "" } } });
  });
});

describe("the ramp-up is the applicant's own choice (production check, 1.3.22)", () => {
  it("starts unticked, a tap on the tile's hint does not tick it, its words and box do, and Review & submit follows", async () => {
    await applyFor();
    const box = screen.getByLabelText(/I would like a ramp-up/) as HTMLInputElement;
    expect(box.checked).toBe(false);
    // A tap on the tile around the box (as a phone does to close its keyboard) changes nothing.
    fireEvent.click(screen.getByText("For when you want a higher commitment and would like to start lower, so the change goes well for you and the work. For example, half time the first month and full time the second. Rewards follow the steps, and we agree them together."));
    fireEvent.click(document.querySelector("[data-ramp-up]") as HTMLElement);
    expect(box.checked).toBe(false);
    fireEvent.change(screen.getByLabelText("Your commitment"), { target: { value: "50" } });
    walk();
    expect(document.querySelector("[data-review]")?.textContent).toContain("Commitment: 50%");
    expect(document.querySelector("[data-review]")?.textContent).not.toContain("ramp-up");
    // CONTROL: the words tick it, and the review says so.
    fireEvent.click(screen.getByText("I would like a ramp-up"));
    expect(box.checked).toBe(true);
    expect(document.querySelector("[data-review]")?.textContent).toContain("Commitment: 50%, with a ramp-up");
  });
});

describe("your first moon", () => {
  it("says what the first cycle looks like, the first conversations, and asks the time zone from the browser and the earliest start", async () => {
    await applyFor();
    const step = document.querySelector('[data-stone="first"]') as HTMLElement;
    expect(step.querySelector("[data-first-cycle]")?.textContent).toContain(SETUP.firstCycle);
    expect(step.querySelector("[data-first-conversations]")?.textContent).toContain("Technical Operations: your accounts and tools");
    expect((within(step).getByLabelText("Your time zone") as HTMLInputElement).value).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(within(step).getByLabelText(/earliest you could start/)).toBeTruthy();
    expect(step.querySelector("[data-first-booking]"), "control: a role with no conversations names no first one").toBeNull();
  });

  it("draws the first moon as a path: the reshaped deliverables timeline as a step, the paid first cycle last, a line between each", async () => {
    await applyFor();
    const step = document.querySelector('[data-stone="first"]') as HTMLElement;
    const path = step.querySelector("ol[data-first-day]") as HTMLElement;
    const keys = Array.from(path.querySelectorAll("li")).map((li) => li.getAttribute("data-first-step"));
    expect(keys[keys.length - 1]).toBe("cycle");
    expect(keys[keys.length - 2]).toBe("reshape");
    expect(path.querySelector('[data-first-step="reshape"]')?.textContent).toBe(`${keys.length - 1}In your first moon, you and the circle reshape your deliverables timeline together.`);
    // One line from each step to the next, none after the last.
    expect(path.querySelectorAll("[data-first-line]")).toHaveLength(keys.length - 1);
    expect(path.querySelector('[data-first-step="cycle"] [data-first-line]')).toBeNull();
  });

  it("names the first interviewer from the role's own list, and says its booking link comes with the invitation", async () => {
    const conversations = [{ role: "Operations Role", minutes: 60 }, { role: "Hiring Role", minutes: 20 }];
    await applyFor("r-gate", { ...FORM, roles: [{ ...(FORM as any).roles[0], conversations }] });
    const step = document.querySelector('[data-stone="first"]') as HTMLElement;
    const said = step.querySelector("[data-first-booking]")?.textContent ?? "";
    expect(said).toContain("First, a conversation with Operations Role.");
    expect(said).toContain("you book it through the link in your invitation, or we write with times");
    expect(said).not.toContain("Hiring Role");
  });
});

describe("the saved draft", () => {
  it("starts ticked with the shared-device line; unticked, writes nothing, and stays unticked in this browser (the lead, 19 Nov 2026)", async () => {
    await applyFor();
    const box = () => screen.getByLabelText("Remember my answers on this device") as HTMLInputElement;
    expect(box().checked).toBe(true);
    expect(document.querySelector("[data-remember-shared]")?.textContent).toBe("On a shared device, untick it.");
    expect(box().getAttribute("aria-describedby")).toContain("propose-remember-shared");
    fireEvent.click(box());
    expect(box().checked).toBe(false);
    pressNext();
    await fillAbout();
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toBeNull();
    cleanup();
    await applyFor();
    expect(screen.queryByText(/We kept your answers from last time/)).toBeNull();
    expect((screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement).value).toBe("");
    // Their untick holds for this browser; ticking again clears the choice.
    expect(box().checked).toBe(false);
    fireEvent.click(box());
    cleanup();
    await applyFor();
    expect(box().checked).toBe(true);
  });

  it("CONTROL: left ticked, the draft is written as they type", async () => {
    await applyFor();
    pressNext();
    await fillAbout();
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toContain("The gate is always shut.");
  });

  it("keeps the words and the step across leaving and coming back, never the references, and is cleared once sent", async () => {
    await applyFor();
    // The box starts ticked (the lead, 19 Nov 2026).
    expect((screen.getByLabelText("Remember my answers on this device") as HTMLInputElement).checked).toBe(true);
    pressNext();
    await fillAbout();
    fireEvent.change(screen.getByLabelText("Reference 1: name"), { target: { value: "Ines Vargas" } });
    fireEvent.change(screen.getByLabelText("Reference 1: how you know them"), { target: { value: "We built a fence" } });
    fireEvent.change(screen.getByLabelText("Reference 1: email or phone"), { target: { value: "ines@example.org" } });
    fireEvent.change(screen.getByLabelText("Reference 2: name"), { target: { value: "Tomas Rey" } });
    fireEvent.change(screen.getByLabelText("Reference 2: how you know them"), { target: { value: "My neighbour" } });
    fireEvent.change(screen.getByLabelText("Reference 2: email or phone"), { target: { value: "tomas@example.org" } });
    pressNext();
    expect(stoneNow()).toBe("value");
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.aimLabel), { target: { value: "The gate opens at dawn." } });
    const stored = window.localStorage.getItem(draftKey("r-gate", "")) ?? "";
    expect(stored).toContain("The gate is always shut.");
    expect(stored).not.toContain("Ines Vargas");
    expect(stored).not.toContain("ines@example.org");
    expect(stored).not.toMatch(/consent|references|files/);
    cleanup();

    await applyFor();
    expect(await screen.findByText(/We kept your answers from last time/)).toBeTruthy();
    expect(stoneNow()).toBe("value");
    expect((screen.getByLabelText(OPEN_WORDS.aimLabel) as HTMLInputElement).value).toBe("The gate opens at dawn.");
    expect((screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement).value).toBe("The gate is always shut.");
    expect((screen.getByLabelText("Reference 1: name") as HTMLInputElement).value).toBe("");

    await completeAll();
    sendNow();
    await screen.findByRole("heading", { name: "Check your email" });
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toBeNull();
  });

  it("a draft for one role starts the next role's form only with a line that says whose words they are, and stays saved", async () => {
    await applyFor("r-gate");
    // The box starts ticked (the lead, 19 Nov 2026).
    expect((screen.getByLabelText("Remember my answers on this device") as HTMLInputElement).checked).toBe(true);
    pressNext();
    await fillAbout();
    cleanup();
    await applyFor("r-host");
    expect((screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement).value).toBe("The gate is always shut.");
    expect(document.querySelector("[data-unsent-brought]")?.textContent).toContain("Gate Keeper");
    expect(stoneNow()).toBe("know");
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toContain("The gate is always shut.");
  });
});

describe("what the form kept from the Firefly Path", () => {
  it("membership at application: the letter is there to read, aligning sends its version, and a signed-in member already aligned is asked nothing", async () => {
    await applyFor();
    const ask = await waitFor(() => {
      const el = document.querySelector('[data-membership="ask"]');
      if (!el) throw new Error("no membership block yet");
      return el as HTMLElement;
    });
    expect(within(ask).getByText(/Read the Membership agreement/)).toBeTruthy();
    expect(within(ask).getByText(/No payment is asked/)).toBeTruthy();
    expect(screen.queryByLabelText(/Love Letter/)).toBeNull();
    cleanup();

    auth.user = { name: "Gil Moss", email: "gil@example.test" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
        if (String(url).startsWith("/api/membership-letter")) return json(LETTER);
        if (String(url).startsWith("/api/profile/alignments")) return json({ alignments: [{ kind: "membership", state: "in-force" }] });
        return json(FORM);
      }),
    );
    render(<ProposeARole />);
    expect(await screen.findByText(/already aligned with the village's membership letter/)).toBeTruthy();
    expect(screen.queryByLabelText(LETTER.intent)).toBeNull();
  });

  it("links and files: a link is sent with its label, a file goes ahead as a part and the proposal names it, and the data promise is on the form", async () => {
    await applyFor();
    expect(document.querySelector("[data-attachments-promise]")?.textContent).toBe(ATTACHMENT_WORDS.promise);
    fireEvent.change(screen.getByLabelText("Link 1: what it is"), { target: { value: "Gates I built" } });
    fireEvent.change(screen.getByLabelText("Link 1: web address"), { target: { value: "https://gates.example.org/rowan" } });
    const pdf = new File(["%PDF-1.7"], "portfolio.pdf", { type: "application/pdf" });
    fireEvent.change(document.querySelector('[data-attachments] input[type="file"]') as HTMLInputElement, { target: { files: [pdf] } });
    await completeAll();
    sendNow();
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0].body.links).toEqual([{ label: "Gates I built", url: "https://gates.example.org/rowan" }]);
    // The file went first, in a request of its own (the host's five-minute body limit), and the proposal names it.
    expect(partsSent.map((p) => [p.kind, p.file.name])).toEqual([["files", "portfolio.pdf"]]);
    expect(posted[0].body.parts).toEqual({ files: [`up-${"1".padStart(32, "0")}`], voice: [], clips: [], photo: [] });
    expect(sentAs[0]).toEqual({ files: [], headers: { "Content-Type": "application/json" } });
  });

  it("without files the proposal goes as JSON, and blank link rows are not sent", async () => {
    await applyFor();
    await completeAll();
    sendNow();
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(sentAs[0]).toEqual({ files: [], headers: { "Content-Type": "application/json" } });
    expect(posted[0].body).not.toHaveProperty("links");
  });

  it("a server refusal on a field lands on that field's step, marks it, and nothing is lost", async () => {
    await applyFor("r-gate", FORM, { status: 400, body: { error: OPEN_WORDS.needWhy, field: "why" } });
    await completeAll();
    sendNow();
    expect((await screen.findByRole("alert")).textContent).toContain(OPEN_WORDS.needWhy);
    expect(stoneNow()).toBe("about");
    expect(screen.getByLabelText(OPEN_WORDS.whyLabel).getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByLabelText(OPEN_WORDS.nameLabel) as HTMLInputElement).value).toBe("Rowan");
  });

  it("a refusal for too many tries stays on Review & submit in the server's own words, and nothing is lost", async () => {
    await applyFor("r-gate", FORM, { status: 429, body: { error: OPEN_WORDS.tooMany } });
    await completeAll();
    sendNow();
    expect((await screen.findByRole("alert")).textContent).toContain(OPEN_WORDS.tooMany);
    expect(stoneNow()).toBe("review");
    // It names no answer, so it is words, never a link that leads nowhere (applicant QA, 20 Nov 2026).
    const list = document.querySelector("[data-problems]") as HTMLElement;
    expect(list.querySelector("[data-problem-plain]")?.textContent).toBe(OPEN_WORDS.tooMany);
    expect(list.querySelector("li button")).toBeNull();
    expect((screen.getByLabelText(OPEN_WORDS.nameLabel) as HTMLInputElement).value).toBe("Rowan");
  });

  it("the first unanswered field: an unpicked choice, an empty line or list, and an optional note passed over", () => {
    const box = document.createElement("div");
    box.innerHTML = `
      <input type="radio" name="a" checked><input type="radio" name="a">
      <textarea id="note"></textarea>
      <input type="checkbox" id="tick">
      <input id="filled" value="here">
      <select id="pick"><option value="">Choose</option><option value="10">10%</option></select>
      <input id="later">`;
    expect(firstUnanswered(box)?.id).toBe("pick");
    (box.querySelector("#pick") as HTMLSelectElement).value = "10";
    expect(firstUnanswered(box)?.id).toBe("later");
  });

  it("holds the floating compass back, says an AI may draft replies in the confirmation email's words, and hides the honeypot", async () => {
    await applyFor();
    expect(document.querySelector("form[data-hides-fab]")).toBeTruthy();
    expect(document.querySelector("[data-ai-drafts]")?.textContent).toBe(OPEN_AI_DRAFTS);
    const hp = document.querySelector('input[name="hp"]') as HTMLInputElement;
    expect(hp.tabIndex).toBe(-1);
    expect(hp.closest('[aria-hidden="true"]')).toBeTruthy();
  });

  it("a guest who is signed in finds their name and address filled in, and is not told they need no account", async () => {
    auth.user = { name: "Gil Moss", email: "gil@example.test" };
    await applyFor();
    const name = screen.getByLabelText(OPEN_WORDS.nameLabel) as HTMLInputElement;
    await waitFor(() => expect(name.value).toBe("Gil Moss"));
    expect((screen.getByLabelText(OPEN_WORDS.emailLabel) as HTMLInputElement).value).toBe("gil@example.test");
    expect(document.body.textContent).not.toContain("no account needed");
    expect(document.body.textContent).toContain("Your name and email come from your account");
  });

  it("QA2-05: names no internal cycle under the title, even when the village's applications run by the moon", async () => {
    await applyFor("r-gate", { ...FORM, season: { id: "s-now", name: "Season of Seeds", startsOn: "2000-01-01" }, term: { kind: "moon", startsOn: "2026-11-09", endsOn: "2026-12-08" } });
    expect(document.querySelector("[data-term-days]")).toBeNull();
    expect(document.querySelector("header")?.textContent).not.toMatch(/9 November 2026|8 December 2026|This application is for the cycle/);
  });

  it("QA2-14: the village's note shows under the title while it is set, and nothing shows while it is empty", async () => {
    await applyFor("r-gate", { ...FORM, founding: { ...SETUP, updatedNote: "We updated this proposal on 14 November. Your saved answers are still here." } });
    const note = document.querySelector("[data-updated-note]");
    expect(note?.textContent).toBe("We updated this proposal on 14 November. Your saved answers are still here.");
    // Under the title: the note sits in the page header with the heading.
    expect(note?.closest("header")?.querySelector("h1")).toBeTruthy();
    cleanup();
    await applyFor("r-gate");
    expect(document.querySelector("[data-updated-note]")).toBeNull();
  });

  it("closed: says so, and shows no form", async () => {
    serve({ open: false, message: OPEN_WORDS.closed });
    render(<ProposeARole />);
    expect(await screen.findByText(OPEN_WORDS.closed)).toBeTruthy();
    expect(document.querySelector("[data-open-proposal]")).toBeNull();
  });

  it("no next season: says so, and shows no form", async () => {
    await applyFor("r-gate", { ...FORM, season: null });
    expect(screen.getByText(OPEN_WORDS.noSeason)).toBeTruthy();
    expect(document.querySelector("[data-open-proposal]")).toBeNull();
  });
});

describe("the sent threshold", () => {
  const sendAs = async (address: string, replyMoons?: number, form: unknown = FORM) => {
    await applyFor("r-gate", form, { status: 200, body: { sent: true, message: OPEN_WORDS.sent(address), ...(replyMoons ? { replyMoons } : {}) } });
    await completeAll();
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.emailLabel), { target: { value: address } });
    sendNow();
    await screen.findByRole("heading", { name: "Check your email" });
  };

  it("offers the inbox for a provider we know, dated next steps, and quiet doors while you wait (no game words)", async () => {
    await sendAs("rowan@gmail.com", 7);
    expect(screen.getByRole("link", { name: "Open Gmail" }).getAttribute("href")).toBe("https://mail.google.com/");
    const steps = document.querySelector("[data-dated-steps]") as HTMLElement;
    expect(steps.querySelectorAll("li")).toHaveLength(2);
    expect(steps.textContent).toMatch(/Open the link in that email by /);
    expect(steps.textContent).toMatch(/Our review: we read every proposal, and write to you by /);
    const panel = document.querySelector("[data-wait-doors]") as HTMLElement;
    const doors = within(panel).getAllByRole("link").filter((a) => !a.closest("[data-wait-routes]")).map((a) => a.getAttribute("href"));
    expect(doors).toEqual(["/roles", "/love-letter"]);
    // One "While you wait" panel, the other ways to build inside it (QA, 23 Nov 2026), with no second reply promise.
    expect(document.querySelectorAll("[data-wait-doors]")).toHaveLength(1);
    expect(Array.from(panel.querySelectorAll("[data-wait-routes] [data-route-door]")).map((a) => a.getAttribute("data-route-door"))).toEqual(["venture", "partner", "quest"]);
    expect(document.querySelector("[data-route-promise]")).toBeNull();
    expect(document.querySelector('[data-threshold="sent"] [data-met="false"]')).toBeTruthy();
  });

  it("an application for a role that opens after the founding team is told the reply waits, and is given no reply date (Rye, 14 Nov 2026)", async () => {
    await applyFor("r-gate", FORM, { status: 200, body: { sent: true, message: OPEN_WORDS.sent("rowan@gmail.com"), replyMoons: null, afterFounding: true } });
    await completeAll();
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.emailLabel), { target: { value: "rowan@gmail.com" } });
    sendNow();
    await screen.findByRole("heading", { name: "Check your email" });
    expect(document.querySelector("[data-after-founding]")?.textContent).toMatch(/founding team first/);
    expect(document.querySelector("[data-dated-steps]")?.textContent ?? "").not.toMatch(/write to you by /);
  });

  it("COMING SOON (the lead, 19 Nov 2026): a card's Apply link opens the role's waitlist in place of the form, and a kept draft is left alone", async () => {
    const soon = { ...FORM, roles: [{ ...FORM.roles[0], comingSoon: true, opensLater: true }, FORM.roles[1]] };
    const kept = JSON.stringify({ v: 1, why: "Kept from before" });
    window.localStorage.setItem(draftKey("r-gate", ""), kept);
    window.history.pushState({}, "", "/propose-a-role?role=r-gate");
    serve(soon);
    render(<ProposeARole />);
    expect(await screen.findByRole("heading", { level: 1, name: "Gate Keeper is not open yet" })).toBeTruthy();
    const wait = document.querySelector('[data-role-not-open] [data-waitlist-role="r-gate"]') as HTMLAnchorElement;
    expect(wait.getAttribute("href")).toBe("/roles#waitlist-r-gate");
    expect(wait.textContent).toContain("Join the waitlist for Gate Keeper");
    // Buttons, as on the Upcoming roles cards (the lead, 23 Nov 2026): the waitlist edged, Apply early in the accent, 44px.
    expect(wait.className).toContain("min-h-11");
    expect(wait.className).not.toContain("underline");
    const early = document.querySelector('[data-role-not-open] [data-apply-early="r-gate"]') as HTMLElement;
    expect(early.className).toContain("border-notice/70");
    expect(early.className).toContain("min-h-11");
    // No form, and the draft this device kept is exactly as it was.
    expect(document.querySelector("[data-open-proposal]")).toBeNull();
    expect(window.localStorage.getItem(draftKey("r-gate", ""))).toBe(kept);
    // Another open role is one press away.
    fireEvent.click(screen.getByRole("button", { name: "Make a proposal for a different role" }));
    expect(await screen.findByRole("heading", { level: 1, name: OPEN_WORDS.chooseHeading })).toBeTruthy();
  });

  it("FUTURE VENTURE: the form and its confirmation say what holding one means and the pitch's five parts", async () => {
    const venture = { ...FORM, roles: [{ ...FORM.roles[0], futureVenture: true, opensLater: true }, FORM.roles[1]] };
    await applyFor("r-gate", venture, { status: 200, body: { sent: true, message: OPEN_WORDS.sent("rowan@gmail.com"), replyMoons: null, afterFounding: true } });
    await waitFor(() => expect(document.querySelectorAll("[data-venture-note] li")).toHaveLength(5));
    expect(document.querySelector("[data-coming-soon-note]")).toBeNull();
    expect(document.querySelector("[data-opens-later]")).toBeNull();
    await completeAll();
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.emailLabel), { target: { value: "rowan@gmail.com" } });
    sendNow();
    await screen.findByRole("heading", { name: "Check your email" });
    await waitFor(() => expect(document.querySelectorAll('[data-threshold="sent"] [data-venture-note] li')).toHaveLength(5));
  });

  it("names the role's conversations in order after sending", async () => {
    const conversations = [
      { role: "Operations Steward", minutes: 60 },
      { role: "CRM & Hiring Coordination Steward", minutes: 30 },
      { role: "Visionary Channel", minutes: 30, finalApproval: true },
    ];
    await sendAs("rowan@example.test", undefined, { ...FORM, roles: [{ ...FORM.roles[0], conversations }] });
    const items = Array.from((document.querySelector("[data-next-for-roles]") as HTMLElement).querySelectorAll("li")).map((li) => li.textContent);
    expect(items).toEqual(["60 minutes with Operations Steward", "30 minutes with CRM & Hiring Coordination Steward", "30 minutes with Visionary Channel, the final conversation"]);
  });

  it("no inbox button for a domain we do not know, and Fix the address goes back to the address with every answer kept", async () => {
    await sendAs("rowan@example.test");
    expect(document.querySelector("[data-inbox-link]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Not rowan@example.test? Fix the address" }));
    expect(stoneNow()).toBe("about");
    await waitFor(() => expect(document.activeElement?.id).toBe("propose-email"));
    expect((screen.getByLabelText(OPEN_WORDS.whyLabel) as HTMLTextAreaElement).value).toBe("The gate is always shut.");
  });
});

describe("kept, though our confirmation email failed (Rye, 14 Nov 2026)", () => {
  it("says we have it in honest words, offers the status page shown once, and asks nobody to check their email", async () => {
    const address = "rowan@gmail.com";
    await applyFor("r-gate", FORM, { status: 200, body: { sent: true, kept: true, email: address, message: OPEN_WORDS.keptNotSent(address), statusPath: "/application-status/op-1?token=s3cret" } });
    await completeAll();
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.emailLabel), { target: { value: address } });
    sendNow();
    expect(await screen.findByRole("heading", { name: "We have your proposal" })).toBeTruthy();
    expect(screen.getByText(OPEN_WORDS.keptNotSent(address))).toBeTruthy();
    expect(screen.getByRole("link", { name: /Follow your proposal/ }).getAttribute("href")).toBe("/application-status/op-1?token=s3cret");
    expect(document.querySelector('[data-threshold="kept"]')).toBeTruthy();
    // Nothing to open in an inbox, and no "check your email".
    expect(screen.queryByRole("heading", { name: "Check your email" })).toBeNull();
    expect(document.querySelector("[data-inbox-link]")).toBeNull();
  });

  it("a status path that is not the applicant's own page is not offered", async () => {
    await applyFor("r-gate", FORM, { status: 200, body: { sent: true, kept: true, statusPath: "https://elsewhere.example/x" } });
    await completeAll();
    sendNow();
    await screen.findByRole("heading", { name: "We have your proposal" });
    expect(document.querySelector("[data-status-link]")).toBeNull();
  });
});

describe("the confirmation link", () => {
  it("confirms, and says it is with us", async () => {
    window.history.pushState({}, "", "/propose-a-role/confirm?token=abc");
    serve({}, { status: 200, body: { confirmed: true, message: OPEN_WORDS.confirmed } });
    render(<ConfirmProposal />);
    expect(await screen.findByRole("heading", { name: "Confirmed" })).toBeTruthy();
    expect(screen.getByText(/Your proposal is with us now/)).toBeTruthy();
    expect(document.body.textContent?.match(/Confirmed/g)).toHaveLength(1);
    await waitFor(() => expect(document.querySelector('[data-met="true"]')).toBeTruthy());
    await waitFor(() => expect(posted[0]).toEqual({ url: "/api/open-proposals/confirm", body: { token: "abc" } }));
  });

  it("shows the private status link the confirmation hands back, and only a status address", async () => {
    window.history.pushState({}, "", "/propose-a-role/confirm?token=abc");
    serve({}, { status: 200, body: { confirmed: true, message: OPEN_WORDS.confirmed, statusPath: "/application-status/op-1?token=s3cret" } });
    render(<ConfirmProposal />);
    const link = await screen.findByRole("link", { name: "Follow your proposal" });
    expect(link.getAttribute("href")).toBe("/application-status/op-1?token=s3cret");
    cleanup();
    serve({}, { status: 200, body: { confirmed: true, message: OPEN_WORDS.confirmed, statusPath: "https://elsewhere.example/x" } });
    render(<ConfirmProposal />);
    await screen.findByRole("heading", { name: "Confirmed" });
    expect(screen.queryByRole("link", { name: "Follow your proposal" })).toBeNull();
  });

  it("draws the steps after submit when the confirm route carries them (lane A2's one list), in order", async () => {
    window.history.pushState({}, "", "/propose-a-role/confirm?token=abc");
    const steps = [
      { key: "received", name: "Received", when: "Today" },
      { key: "review", name: "Our review", when: "Within 7 days" },
    ];
    serve({}, { status: 200, body: { confirmed: true, message: OPEN_WORDS.confirmed, steps } });
    render(<ConfirmProposal />);
    await screen.findByRole("heading", { name: "Confirmed" });
    const items = Array.from(document.querySelectorAll("[data-step-after]")).map((li) => li.getAttribute("data-step-after"));
    expect(items).toEqual(["received", "review"]);
    // Where they stand: the proposal is here, and our review is now (each name and its line apart: fireflyPath/confirmLink.test.tsx).
    expect(document.querySelector('[aria-current="step"]')?.getAttribute("data-step-after")).toBe("review");
    expect(document.querySelector('[aria-current="step"]')?.textContent).toMatch(/Our review.*Within 7 days/);
  });

  it("a bare address with no token sends nothing, says the link is not usable, and offers to apply again", async () => {
    window.history.pushState({}, "", "/propose-a-role/confirm");
    serve({}, { status: 400, body: { error: "should not be asked" } });
    render(<ConfirmProposal />);
    expect(await screen.findByText(/That link has run out or was already used/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Make a proposal again" }).getAttribute("href")).toBe("/propose-a-role");
    expect(posted.filter((p) => p.url === "/api/open-proposals/confirm")).toEqual([]);
  });

  it("a link that ran out says so, and offers to apply again", async () => {
    window.history.pushState({}, "", "/propose-a-role/confirm?token=old");
    serve({}, { status: 410, body: { error: OPEN_WORDS.confirmGone } });
    render(<ConfirmProposal />);
    expect(await screen.findByText(OPEN_WORDS.confirmGone)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Make a proposal again" }).getAttribute("href")).toBe("/propose-a-role");
  });
});

describe("on a phone with the keyboard up (M2, batch 158)", () => {
  it("keeps one bar at the bottom: the tab bar steps out while the proposal is open", async () => {
    await applyFor();
    expect(document.querySelector("form[data-open-proposal]")?.hasAttribute("data-hides-tabbar-phone")).toBe(true);
  });

  it("lifts the step bar above the keyboard, and lets it down when the keyboard closes", async () => {
    class FakeViewport extends EventTarget {
      height = 800;
      offsetTop = 0;
    }
    const vv = new FakeViewport();
    vi.stubGlobal("visualViewport", vv);
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    await applyFor();
    const bar = document.querySelector("[data-stone-bar]") as HTMLElement;
    expect(bar.getAttribute("data-keyboard")).toBeNull();
    expect(bar.className).toContain("bottom-[calc(var(--stone-kb,0px)");
    vv.height = 460;
    vv.dispatchEvent(new Event("resize"));
    await waitFor(() => expect(bar.getAttribute("data-keyboard")).toBe("open"));
    expect(bar.style.getPropertyValue("--stone-kb")).toBe("340px");
    vv.height = 800;
    vv.dispatchEvent(new Event("resize"));
    await waitFor(() => expect(bar.getAttribute("data-keyboard")).toBeNull());
  });
});

describe("the review step's words (batch 158)", () => {
  it("no longer says the line the lead deleted: \"Aligning is the village's way of signing\"", async () => {
    await applyFor();
    await completeAll();
    walk();
    expect(stoneNow()).toBe("review");
    await screen.findByLabelText(LETTER.intent);
    expect(document.body.textContent).toContain("It takes effect once you confirm your address");
    expect(document.body.textContent).not.toMatch(/way of signing/);
  });
});

/*
 * DESIGN G2 (the go-live design pass, 12 Nov 2026): the desk's three columns (D-06) and About you in
 * three short panes (M7). jsdom draws every class, so the desk-only and phone-only parts are found by
 * their markers and their `lg:` classes; the rendered page is checked in the rehearsal at 390 and 1280.
 */
describe("design G2: the desk and the panes", () => {
  const LFS = { ...FORM, roles: [{ id: "r-lfs", name: "Lead Finance Steward", circle: "Anchor Circle", aim: "Money kept true.", terms: { words: { term: "We renew together each cycle.", allowance: "A small allowance for tools." }, commitmentPct: 100 } }] };

  it("D-06: the path stands in its own column on a desk, a passed step marked with a check and a way back", async () => {
    await applyFor();
    pressNext();
    await fillAbout();
    pressNext();
    expect(stoneNow()).toBe("value");
    const trail = document.querySelector("[data-step-trail]") as HTMLElement;
    expect(trail.closest("aside")?.className).toContain("lg:block");
    const states = Array.from(trail.querySelectorAll("li")).map((li) => li.getAttribute("data-trail-state"));
    expect(states).toEqual(["passed", "passed", "here", "ahead", "ahead", "ahead"]);
    expect(trail.querySelector('[data-trail-state="passed"] svg')).not.toBeNull();
    fireEvent.click(within(trail).getByRole("button", { name: "Step 1: Get to know us" }));
    expect(stoneNow()).toBe("know");
    // The phone's stepper is the one inside the card, and it steps aside on a desk.
    expect((document.querySelector("[data-step-mark]") as HTMLElement).parentElement?.className).toContain("lg:hidden");
  });

  it("D-06: the bar rests at the card's foot on a desk, names Enter, and the arrow-keys sentence is gone", async () => {
    await applyFor();
    const bar = document.querySelector("[data-stone-bar]") as HTMLElement;
    expect(bar.className).toContain("lg:static");
    expect(bar.querySelector("[data-enter-hint]")?.textContent).toBe("Enterto continue");
    expect(document.body.textContent).not.toMatch(/arrow keys/i);
  });

  it("D-06: the rail holds the role and how rewards work, beside every step", async () => {
    await applyFor();
    const rail = document.querySelector("[data-rewards-beside]") as HTMLElement;
    expect(rail.closest("aside")).toBe(document.querySelector("[data-role-beside]")?.closest("aside"));
    expect(rail.textContent).toContain("How compensation works");
    // No fixed tiles beside the split they edit (production check of 1.3.24): the village's default in one line.
    expect(rail.querySelectorAll("dd")).toHaveLength(0);
    expect(rail.querySelector("[data-split-line]")?.textContent).toBe("Default split 40/55/5. You can change it in The terms.");
    // On the terms step the shape the phone reads steps aside on a desk.
    expect((document.querySelector("[data-comp-shape]") as HTMLElement).parentElement?.className).toContain("lg:hidden");
    // Off The terms the box is folded to its heading, so it does not repeat open beside every step (the roles lane, 19 Nov 2026).
    expect(rail.tagName).toBe("DETAILS");
    expect(rail.hasAttribute("open")).toBe(false);
  });

  it("D-06: each written term is one row with a two-part I accept / Let's talk control", async () => {
    await applyFor("r-lfs", LFS);
    const term = document.querySelector('[data-term="term"]') as HTMLElement;
    expect(term.className).toContain("sm:grid-cols-[6rem_minmax(0,1fr)_auto]");
    expect(term.className).not.toContain("bg-muted");
    // The terms step is not stood on yet, so its parts are found with hidden ones included.
    const group = within(term).getByRole("radiogroup", { name: "Term", hidden: true });
    const halves = within(group).getAllByRole("radio", { hidden: true });
    expect(halves).toHaveLength(2);
    expect(halves.map((r) => r.closest("label")?.textContent)).toEqual(["I accept", "Let's talk"]);
    fireEvent.click(within(group).getByLabelText("Let's talk"));
    expect(screen.getByLabelText("What you would like to talk about: Term")).toBeTruthy();
  });

  it("M7: About you is three short panes, one at a time, and Continue walks them before the next step", async () => {
    await applyFor();
    pressOnce();
    expect(stoneNow()).toBe("about");
    const panes = () => Array.from(document.querySelectorAll<HTMLElement>("[data-about-pane]")).map((p) => !p.hidden);
    expect(panes()).toEqual([true, false, false]);
    expect(within(document.querySelector("[data-stone-bar]") as HTMLElement).getByRole("button", { name: "Continue to Your story" })).toBeTruthy();
    // The first pane holds you until its own fields are answered, and asks nothing of the later panes yet.
    pressOnce();
    expect(paneNow()).toBe(0);
    expect(document.querySelector("[data-problems]")?.textContent).not.toMatch(/background check/);
    await fillAbout();
    pressOnce();
    expect(panes()).toEqual([false, true, false]);
    expect(screen.getByLabelText("Your Human Design, Gene Keys, or other ways of working we should know about (optional)").closest("[data-about-pane]")?.getAttribute("data-about-pane")).toBe("1");
    pressOnce();
    expect(panes()).toEqual([false, false, true]);
    expect(document.querySelector("[data-references]")?.closest("[data-about-pane]")?.getAttribute("data-about-pane")).toBe("2");
    expect(document.querySelector('[data-about-panes] [aria-current="step"]')?.textContent).toBe("3 Who can speak for you");
    // Back walks the panes too, then Continue leaves the step from the last one.
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(paneNow()).toBe(1);
    pressOnce();
    pressOnce();
    expect(stoneNow()).toBe("value");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(stoneNow()).toBe("about");
    expect(paneNow()).toBe(2);
  });

  it("M7: walking on, a gap in a later pane holds you on that pane", async () => {
    await applyFor();
    await completeAll();
    fireEvent.click(await screen.findByLabelText(/agree to the background check/i));
    walk();
    expect(stoneNow()).toBe("about");
    expect(paneNow()).toBe(2);
  });
});

describe("a form that would not load (performance QA sweep, resilience P2-6)", () => {
  it("a 500 says the page did not load, with a way to ask again, never \"Not open right now\"", async () => {
    let tries = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).startsWith("/api/open-proposals/form")) {
          tries += 1;
          if (tries === 1) return new Response(JSON.stringify({ error: "boom" }), { status: 500, headers: { "content-type": "application/json" } });
          return new Response(JSON.stringify(FORM), { status: 200, headers: { "content-type": "application/json" } });
        }
        if (String(url).startsWith("/api/membership-letter")) return new Response(JSON.stringify(LETTER), { status: 200, headers: { "content-type": "application/json" } });
        return new Response(JSON.stringify({ alignments: [] }), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    window.history.pushState({}, "", "/propose-a-role?role=r-gate");
    render(<ProposeARole />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/didn't load/);
    expect(screen.queryByText("Not open right now")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await formOf(/^Make a proposal: /);
    expect(tries).toBe(2);
  });

  it("a village that closed it still says so (control)", async () => {
    serve({ open: false, message: "Closed until spring." });
    window.history.pushState({}, "", "/propose-a-role");
    render(<ProposeARole />);
    expect(await screen.findByText("Not open right now")).toBeTruthy();
    expect(screen.getByText("Closed until spring.")).toBeTruthy();
  });
});

describe("the journey's end names the profile (ops, 7 Dec 2026), where the profile shows it (23 Dec 2026)", () => {
  it("before the address is confirmed no profile shows the proposal, so the sent threshold names only the email", async () => {
    await applyFor("r-gate", FORM, { status: 200, body: { sent: true, message: OPEN_WORDS.sent("rowan@gmail.com") } });
    await completeAll();
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.emailLabel), { target: { value: "rowan@gmail.com" } });
    sendNow();
    await screen.findByRole("heading", { name: "Check your email" });
    expect(document.querySelector("[data-follow-in-profile]")).toBeNull();
  });

  it("the confirmed threshold links a member to their own profile, when the server says it is there", async () => {
    auth.user = { name: "Rowan", email: "rowan@example.test" };
    window.history.pushState({}, "", "/propose-a-role/confirm?token=abc");
    serve({}, { status: 200, body: { confirmed: true, message: OPEN_WORDS.confirmed, statusPath: "/application-status/op-1?token=s3cret", inProfile: true } });
    render(<ConfirmProposal />);
    await screen.findByRole("heading", { name: "Confirmed" });
    expect(within(document.querySelector("[data-follow-in-profile]") as HTMLElement).getByRole("link", { name: /Open your profile/ }).getAttribute("href")).toBe("/profile");
  });
});

describe("a visitor who came in through the portal (7 Dec 2026)", () => {
  it("finds the name and the address they confirmed there already filled in, and can change them", async () => {
    const { forgetEntranceStatusRead } = await import("@/lib/entranceStatus");
    forgetEntranceStatusRead();
    document.cookie = "vos_gate=1; path=/"; // the server's hint on every page while an entrance is kept
    window.history.pushState({}, "", "/propose-a-role?role=r-gate");
    serve(FORM);
    const base = (globalThis.fetch as unknown as (u: string, i?: RequestInit) => Promise<Response>);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url) === "/api/entrance") return json({ required: true, entered: true, verifiedVisitor: true });
      if (String(url) === "/api/visitor/me") return json({ profile: { name: "Rowan Field", email: "rowan@gmail.com" } });
      return base(url, init);
    }));
    render(<ProposeARole />);
    await formOf(/^Make a proposal: /);
    await waitFor(() => expect((screen.getByLabelText(OPEN_WORDS.nameLabel) as HTMLInputElement).value).toBe("Rowan Field"));
    expect((screen.getByLabelText(OPEN_WORDS.emailLabel) as HTMLInputElement).value).toBe("rowan@gmail.com");
    fireEvent.change(screen.getByLabelText(OPEN_WORDS.emailLabel), { target: { value: "rowan@example.test" } });
    expect((screen.getByLabelText(OPEN_WORDS.emailLabel) as HTMLInputElement).value).toBe("rowan@example.test");
    document.cookie = "vos_gate=; path=/; max-age=0";
    forgetEntranceStatusRead();
  });
});
