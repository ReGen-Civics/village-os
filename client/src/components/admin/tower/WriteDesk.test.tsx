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
function server(answerPreview: PreviewAnswer) {
  const calls: Call[] = [];
  const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.endsWith("/admin/comms/letters") && method === "GET") return reply(LETTERS);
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
