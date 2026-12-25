// @vitest-environment jsdom
/**
 * `/seat-applications/:id` (seat settings PR4): members only, the cards with
 * the drawer open on the application's terms, the member's words, and the
 * holder's card.
 *
 *   - a visitor gets the sign-in doors and no application is fetched;
 *   - a signed-in guest is answered 401 and reads "Members read seat
 *     applications." with no terms on the page;
 *   - a holder reads the terms, money line included, and gets "Align for the
 *     village" and "Put it to the village";
 *   - a holder who is the candidate gets "Your own terms go to the village to
 *     adopt." and no adopt button.
 *
 * The card route answers nothing drawable here, so every case below reads the
 * stacked role cards the page falls back to. The player card in proposal mode
 * is `SeatApplication.card.test.tsx`.
 */
import type { ReactNode } from "react";
import { i18n } from "@lingui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renewalQuestion, type RenewalRisk } from "@shared/renewalPay";

const ID = "sa-0011223344556677";
let signedIn: { id: string } | null = { id: "u-hal" };

vi.mock("@/components/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: signedIn }),
  useOptionalAuth: () => ({ user: signedIn }),
}));
vi.mock("@/modules/ModuleProvider", () => ({
  useModules: () => ({ loaded: true, modules: [{ id: "governance", lifecycle: "members" }] }),
  useModule: () => ({ id: "governance", lifecycle: "members" }),
  // The Gene Keys strip above the card asks this; off here, so it draws nothing.
  useModuleOn: () => false,
}));
vi.mock("@/components/modules/ModuleGate", () => ({
  default: () => <p>Module gate</p>,
  SignInDoors: ({ next }: { next?: string }) => <a href={`/login?next=${next}`}>Sign in</a>,
}));
vi.mock("@/components/natural/useReducedMotion", () => ({
  useReducedMotion: () => true,
  prefersReducedMotion: () => true,
}));
vi.mock("wouter", async (orig) => ({
  ...(await orig<typeof import("wouter")>()),
  useParams: () => ({ id: ID }),
}));

import SeatApplication from "./SeatApplication";
import { TOKEN_KEY } from "@/lib/gameApi";
import { backFromGoogle, endTrip, googleServer, leaveForGoogle, settle, standsReady } from "@/test/googleTrip";

// The page draws some words through i18n._, which needs an active locale (English is the source).
i18n.load("en", {});
i18n.activate("en");

const SERVED = {
  id: ID,
  href: `/seat-applications/${ID}`,
  status: "awaiting-holder",
  statusWords: "Waiting for a role holder",
  candidate: { id: "u-ana", name: "Ana Quillfeather" },
  seats: [
    { id: "seat-lead", name: "Lead steward", aim: "Hold the whole picture." },
    { id: "seat-platform", name: "Platform steward", aim: null },
  ],
  note: "I kept the orchard ledger last season.",
  deliverables: "Two more people can keep the ledger by the end of the season.",
  settings: { v: 1, pay: { kind: "fixed", currency: "XTS", amountMinor: 100000, per: "month" } },
  term: { endsOn: "2026-12-31", followsSeason: false, seasonId: "s-now" },
  startsOn: null,
  adoptedVia: null,
  adoptedBy: null,
  ballotId: null,
  decidedAt: null,
  createdAt: "2026-10-09T00:00:00.000Z",
  you: { isCandidate: false, mayAdopt: true, mayPutToVillage: true, mayWithdraw: false, holdsThePower: true },
};

const ORG = {
  roles: [
    { id: "seat-lead", name: "Lead steward", seats: 1, holderCount: 0, holders: [], state: "open" },
    { id: "seat-platform", name: "Platform steward", seats: 1, holderCount: 0, holders: [], state: "open" },
  ],
  circles: [],
  people: true,
  village: null,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let answer: () => Response;
const asked: string[] = [];
/** What each decision was sent with, and what the village answers it. */
const decided: Array<Record<string, unknown>> = [];
let decide: (body: Record<string, unknown>) => Response;

/** Somebody who holds the role now, and whose invoice for this moon is not in (shared/renewalPay.ts). */
const RENEWAL: RenewalRisk = {
  name: "Ana", roles: ["Lead steward"], only: true, endsOn: "2037-03-23", today: true, vote: false,
  moon: { firstDay: "2037-03-08", lastDay: "2037-04-06", running: true }, days: 15, dueOn: "2037-04-04", acceptBy: "2037-04-07",
};

beforeEach(() => {
  signedIn = { id: "u-hal" };
  asked.length = 0;
  decided.length = 0;
  decide = () => json({ status: "adopted" });
  answer = () => json({ application: SERVED });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      asked.push(`${init?.method ?? "GET"} ${url}`);
      if (url === `/api/governance/role-applications/${ID}`) return answer();
      if (url === "/api/org") return json(ORG);
      if (url === "/api/seat-presets") return json({ presets: [] });
      if (/\/(adopt|put-to-village)$/.test(url)) {
        const body = JSON.parse(init?.body ?? "{}");
        decided.push(body);
        return decide(body);
      }
      return json({});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("who reads an application", () => {
  it("a visitor gets the sign-in doors, and nothing is fetched", () => {
    signedIn = null;
    render(<SeatApplication />);
    expect(screen.getByText("Members read role proposals.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toContain(`/role-applications/${ID}`);
    expect(asked.filter((a) => a.includes("role-applications"))).toEqual([]);
  });

  it("a guest answered 401 reads the members line and no terms", async () => {
    signedIn = { id: "u-guest" };
    answer = () => json({ error: "auth_required", message: "Members read role proposals." }, 401);
    render(<SeatApplication />);
    expect(await screen.findByText("Members read role proposals.")).toBeTruthy();
    expect(screen.queryByText(/Recorded here/)).toBeNull();
    expect(screen.queryByText(/orchard ledger/)).toBeNull();
  });
});

describe("a member reading one", () => {
  it("shows every seat, the terms with the money line, and the member's words", async () => {
    render(<SeatApplication />);
    expect(await screen.findByRole("heading", { name: "Ana Quillfeather proposes to hold Lead steward and Platform steward" })).toBeTruthy();
    expect(screen.getByText("Waiting for a role holder")).toBeTruthy();
    expect(await screen.findAllByText("Recorded here. Paid outside the platform.")).not.toHaveLength(0);
    expect(screen.getByText("I kept the orchard ledger last season.")).toBeTruthy();
    // The civil day in words, never raw ISO (red team U6), and from when: with no first day named, the day it is accepted.
    expect(screen.getByText("Until 31 December 2026. From the day they are accepted.")).toBeTruthy();
  });

  it("says the first day it named, and stops saying when it would begin once it is accepted", async () => {
    answer = () => json({ application: { ...SERVED, startsOn: "2026-12-01" } });
    render(<SeatApplication />);
    expect(await screen.findByText("Until 31 December 2026. From 1 December 2026 at the earliest.")).toBeTruthy();
    cleanup();
    answer = () => json({ application: { ...SERVED, status: "adopted", statusWords: "Accepted" } });
    render(<SeatApplication />);
    expect(await screen.findByText("Until 31 December 2026.")).toBeTruthy();
  });

  it("says that its terms follow earlier ones when they amend nothing, and amend them when they do", async () => {
    const alignment = { textId: "at-0000000000000001", title: "The terms for Lead steward", body: "Words.", version: 1, seatNames: ["Lead steward"], href: null, state: "pending", why: null, sealed: false, money: false, parties: [], you: null, contentHash: null, createdAt: null };
    answer = () => json({ application: { ...SERVED, supersedesId: "sa-00000000000000aa", alignment } });
    render(<SeatApplication />);
    expect(await screen.findByText(/These terms follow earlier ones\./)).toBeTruthy();
    expect(screen.queryByText(/These terms amend earlier ones/)).toBeNull();
    cleanup();
    answer = () => json({ application: { ...SERVED, supersedesId: "sa-00000000000000aa", alignment: { ...alignment, version: 2 } } });
    render(<SeatApplication />);
    expect(await screen.findByText(/These terms amend earlier ones/)).toBeTruthy();
  });

  it("A PACKAGE OF SEATS DRAWS ONE DRAWER, and live seats read as they stand, never Proposed (red team U11)", async () => {
    render(<SeatApplication />);
    await screen.findByRole("heading", { name: "Ana Quillfeather proposes to hold Lead steward and Platform steward" });
    // Both live cards drawn (the village's seats have loaded), then the drawers counted.
    await waitFor(() => expect(document.querySelectorAll("[data-power-card]").length).toBe(2));
    expect(document.querySelectorAll("[data-seat-terms]").length).toBe(1);
    expect(document.querySelector("[data-package-terms]")).not.toBeNull();
    expect(screen.getByText("One set of terms covers every role above.")).toBeTruthy();
    expect(screen.queryByText("Proposed")).toBeNull();
  });

  it("CONTROL: one seat keeps its drawer in the card's tray, with no package line", async () => {
    answer = () => json({ application: { ...SERVED, seats: [SERVED.seats[0]] } });
    render(<SeatApplication />);
    await screen.findByRole("heading", { name: "Ana Quillfeather proposes to hold Lead steward" });
    await waitFor(() => expect(document.querySelectorAll("[data-power-card]").length).toBe(1));
    expect(document.querySelectorAll("[data-seat-terms]").length).toBe(1);
    expect(document.querySelector("[data-package-terms]")).toBeNull();
  });

  it("gives a holder both doors, and adopting reads the application again", async () => {
    render(<SeatApplication />);
    const align = await screen.findByRole("button", { name: "Align for the village" });
    expect(screen.getByRole("button", { name: "Put it to the village" })).toBeTruthy();
    fireEvent.click(align);
    await waitFor(() => expect(asked).toContain(`POST /api/governance/role-applications/${ID}/adopt`));
    await waitFor(() => expect(asked.filter((a) => a === `GET /api/governance/role-applications/${ID}`)).toHaveLength(2));
  });

  it("SOMEBODY WHO HOLDS THE ROLE NOW: the press asks once, where it was; Wait changes nothing, Accept anyway goes on (23 Dec 2026)", async () => {
    render(<SeatApplication />);
    const align = await screen.findByRole("button", { name: "Align for the village" });
    decide = (body) => (body.confirmRenewal ? json({ status: "adopted" }) : json({ error: "renewal_leaves_days_off", message: renewalQuestion(RENEWAL), renewal: RENEWAL }, 409));
    fireEvent.click(align);
    const question = await waitFor(() => document.querySelector<HTMLElement>("[data-renewal-ask]") ?? Promise.reject(new Error("no question yet")));
    expect(question.textContent).toContain("so the 15 days before today would not be on it. Wait until that invoice is in and approved (due by 4 April), then accept by 7 April");
    expect(document.activeElement).toBe(question);
    // The answer that costs nothing is the plain one.
    expect(screen.getByRole("button", { name: "Wait" }).className).toMatch(/\bbg-notice\b/);

    fireEvent.click(screen.getByRole("button", { name: "Wait" }));
    await waitFor(() => expect(document.querySelector("[data-renewal-ask]")).toBeNull());
    expect([decided, screen.queryByRole("alert")]).toEqual([[{}], null]);

    await waitFor(() => expect((align as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(align);
    fireEvent.click(await screen.findByRole("button", { name: "Accept anyway" }));
    await waitFor(() => expect(decided).toEqual([{}, {}, { confirmRenewal: true }]));
    await waitFor(() => expect(asked.filter((a) => a === `GET /api/governance/role-applications/${ID}`)).toHaveLength(2));
  });

  it("says when it is safe under whose move it is, word for word as their row in Tasks, only while the press would ask", async () => {
    answer = () => json({ application: { ...SERVED, renewal: RENEWAL } });
    render(<SeatApplication />);
    const line = await waitFor(() => document.querySelector<HTMLElement>("[data-renewal-line]") ?? Promise.reject(new Error("no line yet")));
    expect(line.textContent).toBe("Ana holds this role now. Wait until Ana's invoice is in and approved (due by 4 April), then accept by 7 April.");
    expect(line.previousElementSibling?.hasAttribute("data-whose-move")).toBe(true);
    // Sent and not approved yet (24 Dec 2026): the approval is what is waited for, and the press asks in those words.
    cleanup();
    const sent = { ...RENEWAL, sent: true };
    answer = () => json({ application: { ...SERVED, renewal: sent } });
    decide = () => json({ error: "renewal_leaves_days_off", message: renewalQuestion(sent), renewal: sent }, 409);
    render(<SeatApplication />);
    await waitFor(() => expect(document.querySelector("[data-renewal-line]")?.textContent).toBe("Ana holds this role now. Wait until Ana's invoice is approved, then accept by 7 April."));
    fireEvent.click(screen.getByRole("button", { name: "Align for the village" }));
    expect((await screen.findByText(/^Ana holds this role now\. Ana's invoice for this moon is sent and not approved yet\./)).textContent).toBe(renewalQuestion(sent));
    // CONTROL: nothing would be asked, and the page says whose move it is alone.
    cleanup();
    answer = () => json({ application: SERVED });
    render(<SeatApplication />);
    await screen.findByRole("button", { name: "Align for the village" });
    expect(document.querySelector("[data-whose-move]")?.textContent).toContain("Yours: read it, then accept the proposal");
    expect(document.querySelector("[data-renewal-line]")).toBeNull();
  });

  it("before a vote the same question names the vote", async () => {
    render(<SeatApplication />);
    const put = await screen.findByRole("button", { name: "Put it to the village" });
    const vote = { ...RENEWAL, today: false, vote: true, endsOn: "2037-04-02" };
    decide = (body) => (body.confirmRenewal ? json({ status: "voting" }) : json({ error: "renewal_leaves_days_off", message: renewalQuestion(vote), renewal: vote }, 409));
    fireEvent.click(put);
    expect((await screen.findByText(/If the village says yes, the present agreement ends on 2 April at the earliest/)).textContent).toMatch(/Wait until that invoice is in and approved \(due by 4 April\)\.$/);
    fireEvent.click(screen.getByRole("button", { name: "Put it to the village anyway" }));
    await waitFor(() => expect(decided).toEqual([{}, { confirmRenewal: true }]));
  });

  it("pressing the other button while the question stands asks about that one, and Wait gives both buttons back", async () => {
    render(<SeatApplication />);
    const align = (await screen.findByRole("button", { name: "Align for the village" })) as HTMLButtonElement;
    const put = screen.getByRole("button", { name: "Put it to the village" }) as HTMLButtonElement;
    const vote = { ...RENEWAL, today: false, vote: true, endsOn: "2037-04-02" };
    // The answers come in the order of the presses: about today first, then about the vote.
    const risks = [RENEWAL, vote];
    decide = () => {
      const renewal = risks.shift()!;
      return json({ error: "renewal_leaves_days_off", message: renewalQuestion(renewal), renewal }, 409);
    };
    fireEvent.click(align);
    await screen.findByRole("button", { name: "Accept anyway" });
    fireEvent.click(put);
    await screen.findByRole("button", { name: "Put it to the village anyway" });
    expect(document.querySelectorAll("[data-renewal-ask]")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Wait" }));
    await waitFor(() => expect([align.disabled, put.disabled, document.querySelector("[data-renewal-ask]")]).toEqual([false, false, null]));
    expect(decided).toEqual([{}, {}]);
  });

  it("tells a holder who is the candidate that their own terms go to the village, with no adopt button", async () => {
    answer = () =>
      json({ application: { ...SERVED, you: { isCandidate: true, mayAdopt: false, mayPutToVillage: true, mayWithdraw: true, holdsThePower: true } } });
    render(<SeatApplication />);
    expect(await screen.findByText("Your own terms go to the village to adopt.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Align for the village" })).toBeNull();
    expect(screen.getByRole("button", { name: "Withdraw my proposal" })).toBeTruthy();
  });

  it("asks once before withdrawing, and withdraws only on the yes (red team U1)", async () => {
    answer = () =>
      json({ application: { ...SERVED, you: { isCandidate: true, mayAdopt: false, mayPutToVillage: false, mayWithdraw: true, holdsThePower: false } } });
    render(<SeatApplication />);
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw my proposal" }));
    // The references are their own piece, loaded after the page: they have asked once before anything is pressed.
    const references = () => asked.filter((a) => a.endsWith("/references/mine")).length;
    await waitFor(() => expect(references()).toBe(1));
    expect(asked.some((a) => a.endsWith("/withdraw"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(asked.some((a) => a.endsWith("/withdraw"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Withdraw my proposal" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, withdraw it" }));
    await waitFor(() => expect(asked).toContain(`POST /api/governance/role-applications/${ID}/withdraw`));
    // The references a first role is asked for are read again too, so a withdrawn one stops asking (23 Dec 2026).
    await waitFor(() => expect(references()).toBe(2));
  });

  it("says a carried vote is carried and keeps the link to it (red team U1)", async () => {
    answer = () =>
      json({ application: { ...SERVED, status: "voting", statusWords: "Carried, lands on 12 November 2029", carried: true, ballotId: "bal-1", you: { isCandidate: true, mayAdopt: false, mayPutToVillage: false, mayWithdraw: false, holdsThePower: false } } });
    render(<SeatApplication />);
    expect(await screen.findByText("Carried, lands on 12 November 2029.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Read the vote" }).getAttribute("href")).toBe("/governance/decisions/bal-1");
    expect(screen.queryByRole("button", { name: "Withdraw my proposal" })).toBeNull();
  });

  it("CONTROL: a member who holds no power gets neither door", async () => {
    answer = () =>
      json({ application: { ...SERVED, you: { isCandidate: false, mayAdopt: false, mayPutToVillage: false, mayWithdraw: false, holdsThePower: false } } });
    render(<SeatApplication />);
    await screen.findByText("I kept the orchard ledger last season.");
    expect(screen.queryByRole("button", { name: "Align for the village" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Put it to the village" })).toBeNull();
  });
});

describe("the words every party aligns with (PR5)", () => {
  const HASH = "c".repeat(64);
  const ALIGNMENT = {
    textId: "at-00112233445566aa",
    title: "Terms for Lead steward and Platform steward",
    body: "Terms for Lead steward and Platform steward\n\nTHE SEATS\n  Lead steward\n  Platform steward\n",
    version: 1,
    seatNames: ["Lead steward", "Platform steward"],
    href: `/seat-applications/${ID}`,
    state: "pending",
    why: "Waiting for every party to align.",
    sealed: false,
    money: true,
    parties: [
      { partyKey: "user:u-ana", label: "Ana Quillfeather", capacity: "individually", required: true, aligned: false, at: null, method: null },
      { partyKey: "village", label: "The village", capacity: "for the village", required: true, aligned: true, at: "2026-10-09T10:00:00.000Z", method: "holder" },
    ],
    you: { partyKey: "user:u-ana", aligned: false, alignedAt: null, mayAlign: true },
    contentHash: HASH,
    createdAt: "2026-10-09T00:00:00.000Z",
  };
  const posted: Array<{ url: string; body: any }> = [];
  let alignAnswers: Response[] = [];

  beforeEach(() => {
    signedIn = { id: "u-ana" };
    posted.length = 0;
    alignAnswers = [];
    answer = () =>
      json({ application: { ...SERVED, alignment: ALIGNMENT, you: { isCandidate: true, mayAdopt: false, mayPutToVillage: false, mayWithdraw: false, holdsThePower: false } } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
        asked.push(`${init?.method ?? "GET"} ${url}`);
        if (init?.method === "POST") posted.push({ url, body: JSON.parse(init.body ?? "{}") });
        if (url === `/api/governance/role-applications/${ID}`) return answer();
        if (url === "/api/org") return json(ORG);
        if (url === "/api/seat-presets") return json({ presets: [] });
        if (url === "/api/auth/confirm-methods") return json({ confirmWith: "password" });
        if (url === "/api/profile/alignments/confirm") return json({ success: true, fresh: true, freshUntil: null, confirmWith: "password" });
        if (url === "/api/profile/alignments") return alignAnswers.shift() ?? json({ success: true, alignment: null }, 201);
        return json({});
      }),
    );
  });

  it("shows the exact stored words and a chip per party, with one Align and one plain sentence", async () => {
    render(<SeatApplication />);
    const words = await screen.findByText((_, el) => el?.getAttribute("data-alignment-words") === "" && el.textContent === ALIGNMENT.body);
    expect(words).toBeTruthy();
    expect(screen.getAllByText("Ana Quillfeather, not yet").length).toBeGreaterThan(0);
    expect(screen.getAllByText("The village, aligned").length).toBeGreaterThan(0);
    expect(screen.getByText("I align with these terms for Lead steward and Platform steward.")).toBeTruthy();
    // No hash and no version beside the button, and never "sign".
    expect(document.body.textContent).not.toContain(HASH);
    expect(document.body.textContent).not.toMatch(/\bsign(ed|ature)?\b/i);
    fireEvent.click(screen.getByRole("button", { name: "Align" }));
    await waitFor(() => expect(posted.find((p) => p.url === "/api/profile/alignments")?.body).toEqual({ textId: ALIGNMENT.textId, contentHash: HASH }));
  });

  it("MONEY: a re-confirm demand opens the confirmation in place, and confirming aligns without a second click on Align", async () => {
    alignAnswers = [json({ error: "reconfirm_required", message: "These terms carry money, so the village asks you to confirm it is you before you align." }, 403)];
    render(<SeatApplication />);
    fireEvent.click(await screen.findByRole("button", { name: "Align" }));
    expect(await screen.findByText("These terms carry money, so the village asks you to confirm it is you before you align.")).toBeTruthy();
    fireEvent.change(await screen.findByPlaceholderText("Your password"), { target: { value: "right horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm it is you" }));
    await waitFor(() => expect(posted.find((p) => p.url === "/api/profile/alignments/confirm")?.body).toEqual({ password: "right horse battery" }));
    await waitFor(() => expect(posted.filter((p) => p.url === "/api/profile/alignments")).toHaveLength(2));
  });

  it("once in force, the drawer and the card carry the Aligned stamp beside both chips", async () => {
    answer = () =>
      json({
        application: {
          ...SERVED,
          status: "adopted",
          alignment: {
            ...ALIGNMENT,
            state: "in-force",
            why: null,
            sealed: true,
            parties: ALIGNMENT.parties.map((p) => ({ ...p, aligned: true, at: "2026-10-09T10:00:00.000Z" })),
            you: { partyKey: "user:u-ana", aligned: true, alignedAt: "2026-10-09T10:00:00.000Z", mayAlign: false },
          },
          you: { isCandidate: true, mayAdopt: false, mayPutToVillage: false, mayWithdraw: false, holdsThePower: false },
        },
      });
    render(<SeatApplication />);
    await screen.findByText("You aligned on 9 Oct 2026");
    // One stamp in the package's one drawer tray and one on the card (red team U11: one drawer, not one per seat).
    // The drawer draws once the player card has answered (PR 3), so it is waited for.
    await waitFor(() => expect(document.querySelectorAll("[data-aligned-stamp]").length).toBe(2));
    expect(screen.getAllByText("Ana Quillfeather, aligned").length).toBe(2);
    expect(screen.queryByRole("button", { name: "Align" })).toBeNull();
  });
});

/** jsdom lays nothing out, so this holds the two halves together; the way to the card was walked in a browser. */
it("the deciding column that stays put on a laptop also scrolls inside itself, so its last card can be reached", async () => {
  render(<SeatApplication />);
  await screen.findByRole("button", { name: "Align for the village" });
  const side = document.querySelector("[data-the-round-side]")!.className;
  for (const half of ["lg:sticky", "lg:overflow-y-auto", "lg:max-h-"]) expect(side).toContain(half);
});

describe("a steward who signs in with Google aligns a paid proposal for the village", () => {
  const LABEL = "Align for the village";
  const CONFIRM = "POST /api/profile/alignments/confirm";
  const ADOPT = `POST /api/governance/role-applications/${ID}/adopt`;
  const PAGE = `/role-applications/${ID}#sa-holder-card`;
  let server: ReturnType<typeof googleServer>;
  let adopted: number;
  /** What the application is served with beside the usual. */
  let beside: object;

  beforeEach(() => {
    adopted = 0;
    beside = {};
    server = googleServer();
    // How this member is asked to confirm is read only for somebody signed in.
    localStorage.setItem(TOKEN_KEY, "a-steward");
    window.history.replaceState(null, "", PAGE);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
        const answered = await server.answer(url, init);
        if (answered) return answered;
        if (url === `/api/governance/role-applications/${ID}`) {
          return json({ application: adopted ? { ...SERVED, status: "adopted", you: { ...SERVED.you, mayAdopt: false, mayPutToVillage: false } } : { ...SERVED, ...beside } });
        }
        if (url === "/api/org") return json(ORG);
        if (url === "/api/seat-presets") return json({ presets: [] });
        if (url.endsWith("/adopt")) {
          return server.guarded(() => {
            adopted++;
            return json({ status: "adopted" });
          });
        }
        return json({});
      }),
    );
  });
  afterEach(() => {
    endTrip();
    localStorage.removeItem(TOKEN_KEY);
    window.history.replaceState(null, "", "/");
  });

  const outToGoogle = async () => {
    render(<SeatApplication />);
    fireEvent.click(await screen.findByRole("button", { name: LABEL }));
    await leaveForGoogle();
    cleanup();
    server.sent.length = 0;
  };

  it("comes back to the proposal, where the button is the one press left, and that press adopts it once", async () => {
    await outToGoogle();
    server.cookie = true;
    expect(backFromGoogle("yes")).toBe(PAGE);
    // Drawn twice, as a reload draws it: ready both times, and nothing accepted.
    for (let i = 0; i < 2; i++) {
      cleanup();
      render(<SeatApplication />);
      await standsReady(LABEL);
      await settle();
      expect(screen.getByText("It's you. One press left.")).toBeTruthy();
      expect([adopted, server.sent]).toEqual([0, []]);
    }
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    await waitFor(() => expect(adopted).toBe(1));
    expect(server.sent).toEqual([CONFIRM, ADOPT]);
    // And back at the proposal after it: adopted, with nothing to press.
    cleanup();
    render(<SeatApplication />);
    await screen.findAllByText("Waiting for a role holder");
    await settle();
    expect(screen.queryByRole("button", { name: LABEL })).toBeNull();
    expect(adopted).toBe(1);
  });

  it("comes back to somebody who holds the role now: it is you, and no last press is promised, because a question follows it", async () => {
    beside = { renewal: RENEWAL };
    await outToGoogle();
    server.cookie = true;
    expect(backFromGoogle("yes")).toBe(PAGE);
    render(<SeatApplication />);
    await standsReady(LABEL);
    expect(screen.getByText("It's you.")).toBeTruthy();
    expect(screen.queryByText(/One press left/)).toBeNull();
  });

  it("says so at the proposal when Google did not confirm, with the button still there", async () => {
    await outToGoogle();
    expect(backFromGoogle("cancelled")).toBe(PAGE);
    render(<SeatApplication />);
    expect((await screen.findByRole("alert")).textContent).toBe("The Google confirmation was cancelled. Nothing has changed.");
    expect((screen.getByRole("button", { name: LABEL }) as HTMLButtonElement).disabled).toBe(false);
    expect(await screen.findByRole("link", { name: "Confirm with Google" })).toBeTruthy();
    expect([adopted, server.sent]).toEqual([0, []]);
  });
});
