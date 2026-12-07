// @vitest-environment jsdom
/**
 * THE DESK'S THREE STONES (design/TOWER.md 2.4, 5.4): the count and the names shown before the press are the preview
 * route's own, the press is drawn only with a confirmation and calls the send route once, and the one grouped choice
 * answers the same audience today's two selects answer.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TowerPlace from "./TowerPlace";
import { audienceFrom, audienceValue } from "./deskAudience";
import type { LettersAnswer, PreviewAnswer } from "@/components/admin/comms/lettersApi";

const ID = "ltr_aaaaaaaaaaaaaaaaaaaaaaaa";
const LETTERS: LettersAnswer = {
  letters: [],
  choices: { paths: [{ id: "p-builders", label: "Builders" }], gatherings: [{ id: "ev-1", title: "Harvest supper", startsAt: "2026-11-27T18:00:00Z" }] },
  limit: { perDay: 3, today: 0, minutesSinceLast: null },
  ready: true,
};
const preview = (over: Partial<PreviewAnswer> = {}): PreviewAnswer => ({
  count: 214,
  names: ["Ada", "Bea", "Cal"],
  inGroup: 220,
  leftOut: 6,
  note: null,
  sampleFor: "Ada",
  subject: "Harvest supper",
  preheader: "",
  html: "<p>Friday at six.</p>",
  text: "Friday at six.",
  voice: [],
  confirmToken: "token-1",
  expiresAt: Date.now() + 900_000,
  ...over,
});

type Call = { url: string; method: string; body: any };
function server(answerPreview: PreviewAnswer, letters: LettersAnswer = LETTERS) {
  const calls: Call[] = [];
  const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.endsWith("/admin/comms/letters") && method === "GET") return reply(letters);
    if (url.endsWith("/admin/comms/letters") && method === "POST") return reply({ letter: { id: ID, state: "draft" } }, 201);
    if (url.endsWith(`/letters/${ID}`) && method === "PUT") return reply({ letter: { id: ID, state: "draft" } });
    if (url.endsWith("/preview")) return reply(answerPreview);
    if (url.endsWith("/send")) return reply({ state: "sent", duplicate: false, counts: { posted: 214, skipped: 3, pending: 0 }, scheduledFor: null });
    return reply({ error: "not here" }, 404);
  });
  vi.stubGlobal("fetch", fetchSpy);
  return calls;
}

async function writeAndCheck() {
  render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={() => {}} />);
  await screen.findByRole("option", { name: "Builders" });
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Harvest supper" } });
  fireEvent.change(screen.getByLabelText("The letter"), { target: { value: "Friday at six." } });
  fireEvent.click(screen.getByRole("button", { name: "Check who it reaches" }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("before the press", () => {
  it("shows the count, the names and who is left out exactly as the preview route answers them, and what cannot be undone", async () => {
    server(preview());
    await writeAndCheck();
    const reach = await screen.findByText("It goes to 214 people: Ada, Bea, Cal and 211 more.");
    expect(reach.closest("[data-tower-reach]")).not.toBeNull();
    expect(screen.getByText(/^6 more in this group are left out/)).toBeTruthy();
    expect(screen.getByText("A sent letter cannot be called back. A scheduled letter can be cancelled until its time.")).toBeTruthy();
    expect(screen.getByText("This check holds for 15 minutes. Change a word and check again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send to 214 people now" })).toBeTruthy();
  });

  it("draws no press before a check", async () => {
    server(preview());
    render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByRole("option", { name: "Builders" });
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Harvest supper" } });
    fireEvent.change(screen.getByLabelText("The letter"), { target: { value: "Friday at six." } });
    expect(screen.queryByRole("button", { name: /^Send to/ })).toBeNull();
  });

  it("draws the press only after the check, and throws the check away when a word changes", async () => {
    server(preview());
    await writeAndCheck();
    await screen.findByRole("button", { name: "Send to 214 people now" });
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Harvest supper, moved" } });
    expect(screen.queryByRole("button", { name: /^Send to/ })).toBeNull();
  });
});

describe("the press", () => {
  it("calls the existing send route once, with the check's own confirmation, however often it is pressed", async () => {
    const calls = server(preview());
    await writeAndCheck();
    const press = await screen.findByRole("button", { name: "Send to 214 people now" });
    fireEvent.click(press);
    fireEvent.click(press);
    await screen.findByText("Thanks. Sent to 214 people. 3 skipped, and Sent mail says why.");
    const sends = calls.filter((c) => c.url.endsWith(`/admin/comms/letters/${ID}/send`) && c.method === "POST");
    expect(sends).toHaveLength(1);
    expect(sends[0].body).toMatchObject({ confirmToken: "token-1", scheduledFor: null });
    expect(String(sends[0].body.idempotencyKey)).toMatch(/^send:/);
    // The desk is clear for the next letter.
    expect((screen.getByLabelText("Subject") as HTMLInputElement).value).toBe("");
  });

  it("schedules at the chosen time through the same route", async () => {
    const calls = server(preview());
    await writeAndCheck();
    await screen.findByRole("button", { name: "Send to 214 people now" });
    fireEvent.click(screen.getByLabelText("At a time"));
    fireEvent.change(screen.getByLabelText("Date and time"), { target: { value: "2030-12-05T18:00" } });
    fireEvent.click(screen.getByRole("button", { name: /^Schedule for / }));
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith("/send"))).toHaveLength(1));
    expect(calls.find((c) => c.url.endsWith("/send"))!.body.scheduledFor).toBe(new Date("2030-12-05T18:00").toISOString());
  });
});

describe("the one grouped choice", () => {
  it("answers the audience today's two selects answer, for every path and gathering", () => {
    expect(audienceFrom("members")).toEqual({ kind: "members" });
    expect(audienceFrom("everyone")).toEqual({ kind: "everyone" });
    for (const p of LETTERS.choices.paths) expect(audienceFrom(`path:${p.id}`)).toEqual({ kind: "path", pathId: p.id });
    for (const g of LETTERS.choices.gatherings) expect(audienceFrom(`gathering:${g.id}`)).toEqual({ kind: "gathering", eventId: g.id });
    for (const a of [{ kind: "members" }, { kind: "everyone" }, { kind: "path", pathId: "x:y" }, { kind: "gathering", eventId: "e1" }] as const) {
      expect(audienceFrom(audienceValue(a))).toEqual(a);
    }
    expect(audienceFrom("path:")).toBeNull();
    expect(audienceFrom("circle:c1")).toBeNull();
  });

  it("sends the chosen path to the server as the letter's audience", async () => {
    const calls = server(preview({ count: 1, names: ["Ada"], leftOut: 0 }));
    render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByRole("option", { name: "Builders" });
    fireEvent.change(screen.getByLabelText("Who it goes to"), { target: { value: "path:p-builders" } });
    fireEvent.click(screen.getByRole("button", { name: "Check who it reaches" }));
    await screen.findByText("It goes to 1 person: Ada.");
    expect(calls.find((c) => c.method === "POST" && c.url.endsWith("/admin/comms/letters"))!.body.audience).toEqual({ kind: "path", pathId: "p-builders" });
    expect(screen.getByRole("button", { name: "Send to 1 person now" })).toBeTruthy();
  });
});

/** The letters read as it answers a person who holds the applicant desk as well as the village's letters. */
const WITH_APPLICANTS: LettersAnswer = {
  ...LETTERS,
  choices: {
    ...LETTERS.choices,
    applicants: {
      roles: [{ id: "role-springs", name: "Spring Keeper", count: 2 }],
      people: [
        { ref: "op-b", name: "Ben Park", roles: ["Spring Keeper"], stage: "received" },
        { ref: "op-a", name: "Ana Rios", roles: ["Spring Keeper"], stage: "shortlisted" },
      ],
    },
  },
};

describe("people who proposed for a role, at the desk (the lead, 2 Dec 2026)", () => {
  const open = async (letters: LettersAnswer, params: Record<string, string> = {}) => {
    render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={() => {}} params={params} />);
    await screen.findByRole("option", { name: "Builders" });
  };
  const write = () => {
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "An evening at the springs" } });
    fireEvent.change(screen.getByLabelText("The letter"), { target: { value: "Come on Saturday." } });
  };

  it("draws no applicant audience for a person the read sent no applicant choices", async () => {
    server(preview());
    await open(LETTERS);
    expect(screen.queryByRole("option", { name: "Everyone who proposed for a role" })).toBeNull();
    expect(document.querySelector("[data-applicant-audience]")).toBeNull();
  });

  it("writes to people who proposed for chosen roles at chosen stages, says a missing role first, and counts who stopped everything", async () => {
    const calls = server(preview({ count: 1, names: ["Ana Rios"], leftOut: 1, stopped: 1 }), WITH_APPLICANTS);
    await open(WITH_APPLICANTS);
    write();
    fireEvent.change(screen.getByLabelText("Who it goes to"), { target: { value: "applicants:roles" } });
    fireEvent.click(screen.getByRole("button", { name: "Check who it reaches" }));
    expect(await screen.findByText("Choose at least one role.")).toBeTruthy();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: "Spring Keeper · 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Shortlisted" }));
    fireEvent.click(screen.getByRole("button", { name: "Check who it reaches" }));
    await screen.findByText("It goes to 1 person: Ana Rios.");
    expect(screen.getByText("Of those, 1 asked for essential mail only.")).toBeTruthy();
    expect(calls.find((c) => c.method === "POST" && c.url.endsWith("/admin/comms/letters"))!.body.audience).toEqual({ kind: "applicants", pick: "roles", roleIds: ["role-springs"], refs: [], stages: ["shortlisted"] });
    // The press is the person's, after the count, as for every letter.
    expect(screen.getByRole("button", { name: "Send to 1 person now" })).toBeTruthy();
  });

  it("chooses people by name, in the order their proposals arrived", async () => {
    const calls = server(preview({ count: 1, names: ["Ana Rios"], leftOut: 0 }), WITH_APPLICANTS);
    await open(WITH_APPLICANTS);
    write();
    fireEvent.change(screen.getByLabelText("Who it goes to"), { target: { value: "applicants:people" } });
    const listed = () => Array.from(document.querySelectorAll("[data-applicant-ref]")).map((el) => el.getAttribute("data-applicant-ref"));
    await waitFor(() => expect(listed()).toEqual(["op-b", "op-a"]));
    fireEvent.click(document.querySelector("[data-applicant-ref='op-a']") as Element);
    fireEvent.click(screen.getByRole("button", { name: "Check who it reaches" }));
    await screen.findByText("It goes to 1 person: Ana Rios.");
    expect(calls.find((c) => c.method === "POST" && c.url.endsWith("/admin/comms/letters"))!.body.audience).toEqual({ kind: "applicants", pick: "people", roleIds: [], refs: ["op-a"], stages: [] });
  });

  it("opens a saved letter to applicants with its roles chosen, and shows it as locked to a person without the applicant desk", async () => {
    const saved = { id: ID, subject: "Springs", preheader: null, bodyMd: "Saturday.", layout: "plain", audience: { kind: "applicants", pick: "roles", roleIds: ["role-springs"], refs: [], stages: ["received", "shortlisted", "accepted", "declined"] }, audienceLabel: "People who proposed for Spring Keeper", state: "draft", createdAt: "2026-12-01T09:00:00.000Z", scheduledFor: null, sentAt: null, recipientCount: 0, numbers: null } as any;
    server(preview(), { ...WITH_APPLICANTS, letters: [saved] });
    await open(WITH_APPLICANTS, { letter: ID });
    await waitFor(() => expect((screen.getByLabelText("Who it goes to") as HTMLSelectElement).value).toBe("applicants:roles"));
    expect((await screen.findByRole("button", { name: "Spring Keeper · 2" })).getAttribute("aria-pressed")).toBe("true");
    cleanup();
    server(preview(), { ...LETTERS, letters: [saved] });
    await open(LETTERS, { letter: ID });
    await waitFor(() => expect((screen.getByLabelText("Who it goes to") as HTMLSelectElement).disabled).toBe(true));
    expect(document.querySelector("[data-tower-applicants-locked]")).not.toBeNull();
  });

  it("answers the same applicant audience the Letters room answers", () => {
    expect(audienceFrom("applicants:all")).toEqual({ kind: "applicants", pick: "all", roleIds: [], refs: [], stages: [] });
    expect(audienceFrom("applicants:roles")).toBeNull();
    expect(audienceFrom("applicants:roles", { roleIds: ["r-2", "r-1"], refs: [], stages: [] })).toEqual({ kind: "applicants", pick: "roles", roleIds: ["r-1", "r-2"], refs: [], stages: [] });
    expect(audienceValue({ kind: "applicants", pick: "people", roleIds: [], refs: ["op-a"], stages: [] })).toBe("applicants:people");
    expect(audienceFrom("applicants:best")).toBeNull();
  });
});

describe("a saved letter to applicants, and the drafts under the desk (the lead's audit, 2 Dec 2026)", () => {
  const letter = (over: Record<string, unknown>) => ({ subject: "Springs", preheader: null, bodyMd: "Saturday.", layout: "plain", audience: { kind: "everyone" }, audienceLabel: "Everyone who said yes to letters", state: "draft", createdAt: "2026-12-01T09:00:00.000Z", scheduledFor: null, sentAt: null, recipientCount: 0, numbers: null, ...over }) as any;

  it("a letter to applicants opened from its link saves again with its roles, never silently refused", async () => {
    const saved = letter({ id: ID, audience: { kind: "applicants", pick: "roles", roleIds: ["role-springs"], refs: [], stages: ["received", "shortlisted", "accepted", "declined"] }, audienceLabel: "People who proposed for Spring Keeper", state: "cancelled" });
    const calls = server(preview(), { ...WITH_APPLICANTS, letters: [saved] });
    render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={() => {}} params={{ letter: ID }} />);
    await waitFor(() => expect((screen.getByLabelText("Who it goes to") as HTMLSelectElement).value).toBe("applicants:roles"));
    fireEvent.click(screen.getByRole("button", { name: "Save the draft" }));
    await screen.findByText("Thanks. Your draft is saved.");
    const put = calls.find((c) => c.method === "PUT");
    expect(put?.url).toMatch(new RegExp(`/letters/${ID}$`));
    expect(put?.body.audience).toEqual({ kind: "applicants", pick: "roles", roleIds: ["role-springs"], refs: [], stages: [] });
  });

  it("lists drafts and letters taken off the schedule, newest first, never a sent or scheduled one, and Open opens it on the desk", async () => {
    const letters = [
      letter({ id: "ltr_000000000000000000000001", subject: "Older draft", createdAt: "2026-11-20T09:00:00.000Z" }),
      letter({ id: "ltr_000000000000000000000002", subject: "Newest draft", createdAt: "2026-12-01T09:00:00.000Z", audience: { kind: "applicants", pick: "people", roleIds: [], refs: ["op-a"], stages: [] }, audienceLabel: "1 person chosen from the proposals" }),
      letter({ id: "ltr_000000000000000000000003", subject: "Taken back", state: "cancelled", createdAt: "2026-11-25T09:00:00.000Z" }),
      letter({ id: "ltr_000000000000000000000004", subject: "Went out", state: "sent" }),
      letter({ id: "ltr_000000000000000000000005", subject: "Goes Friday", state: "scheduled" }),
    ];
    server(preview(), { ...LETTERS, letters });
    const opened: Array<[string, unknown]> = [];
    render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={(v, p) => opened.push([v, p])} />);
    await screen.findByRole("heading", { name: "Your drafts" });
    const rows = Array.from(document.querySelectorAll("[data-tower-draft]")).map((el) => el.getAttribute("data-tower-draft"));
    expect(rows).toEqual(["ltr_000000000000000000000002", "ltr_000000000000000000000003", "ltr_000000000000000000000001"]);
    // A letter to chosen applicants is listed by its count, never by a name.
    expect(screen.getByText(/^1 person chosen from the proposals/)).toBeTruthy();
    expect(screen.getByText(/Taken off the schedule/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open: Older draft" }));
    expect(opened).toEqual([["desk", { letter: "ltr_000000000000000000000001" }]]);
  });

  it("draws no drafts list when nothing is saved", async () => {
    server(preview(), LETTERS);
    render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByRole("option", { name: "Builders" });
    expect(document.querySelector("[data-tower-drafts]")).toBeNull();
  });
});
