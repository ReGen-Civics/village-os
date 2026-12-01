// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import CommsLetters from "@/components/admin/comms/CommsLetters";
import JourneyOutcomes from "@/components/admin/comms/JourneyOutcomes";

/**
 * The Letters screen and the outcomes table, held to the routes they call
 * (server/routes/commsLetters.ts): History with its numbers, writing and
 * previewing a letter, one send key per preview, a refusal in words, and a
 * scheduled letter's Cancel.
 */

type Call = { url: string; method: string; body: any };

const numbers = { posted: 3, sent: 3, delivered: 2, bounced: 1, complained: 0, skipped: 1, waiting: 0, failed: 0, rehearsed: 0 };
const SENT = {
  id: "ltr_000000000000000000000001",
  subject: "The well is finished",
  preheader: null,
  bodyMd: "The water tested clean.",
  layout: "plain",
  audience: { kind: "everyone" },
  audienceLabel: "Everyone who said yes to letters",
  state: "sent",
  createdAt: "2026-10-08T09:00:00.000Z",
  scheduledFor: null,
  sentAt: "2026-10-08T09:05:00.000Z",
  recipientCount: 4,
  numbers,
};
const SCHEDULED = { ...SENT, id: "ltr_000000000000000000000002", subject: "Harvest supper", state: "scheduled", sentAt: null, scheduledFor: "2026-10-20T17:00:00.000Z", numbers: { ...numbers, posted: 0, sent: 0, delivered: 0, bounced: 0, skipped: 0 } };

const LIST = {
  letters: [SCHEDULED, SENT],
  choices: { paths: [{ id: "resident", label: "Resident" }], gatherings: [{ id: "ev-1", title: "Supper", startsAt: "2026-10-03 18:00" }] },
  limit: { perDay: 3, today: 1, minutesSinceLast: 60 },
  ready: true,
};

const PREVIEW = {
  count: 7,
  names: ["Ada", "Ben", "Cleo", "Dev", "Eli"],
  inGroup: 9,
  leftOut: 2,
  note: null,
  sampleFor: "Ada",
  subject: "Bring a cup",
  preheader: "",
  html: "<p>Bring a cup</p>",
  text: "Bring a cup",
  voice: [],
  confirmToken: "tok.sig",
  expiresAt: Date.now() + 900_000,
};

function stub(calls: Call[], opts: { sendError?: string; preview?: typeof PREVIEW & { stopped?: number }; list?: unknown } = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: any, init?: any) => {
      const u = String(url);
      const method = String(init?.method ?? "GET");
      calls.push({ url: u, method, body: init?.body ? JSON.parse(init.body) : null });
      const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
      if (u.endsWith("/admin/comms/letters") && method === "GET") return ok(opts.list ?? LIST);
      if (u.endsWith("/admin/comms/letters") && method === "POST") return ok({ letter: { id: "ltr_000000000000000000000003", state: "draft" } });
      if (u.endsWith("/ltr_000000000000000000000003") && method === "PUT") return ok({ letter: { id: "ltr_000000000000000000000003", state: "draft" } });
      if (u.endsWith("/preview")) return ok(opts.preview ?? PREVIEW);
      if (u.endsWith("/send")) {
        if (opts.sendError) return { ok: false, status: 409, json: async () => ({ error: opts.sendError }) };
        return ok({ state: "sent", duplicate: false, counts: { posted: 7, skipped: 0, pending: 0 }, scheduledFor: null });
      }
      if (u.endsWith("/cancel")) return ok({ state: "cancelled" });
      if (u.includes("/admin/comms/outcomes/")) {
        return ok({
          journeyKey: "path.resident",
          windowDays: 7,
          goals: ["resident_reserved"],
          nextStepRule: "resident_first_step_done",
          steps: [
            { stepKey: "welcome", sent: 10, delivered: 9, bounced: 1, unsubscribed: 2, rsvpd: 3, came: 2, reachedGoal: 1, tookNextStep: 4, askedNextStep: 10 },
            { stepKey: "first_step", sent: 0, delivered: 0, bounced: 0, unsubscribed: 0, rsvpd: 0, came: 0, reachedGoal: 0, tookNextStep: null, askedNextStep: 0 },
          ],
        });
      }
      return { ok: false, status: 404, json: async () => ({ error: "not here" }) };
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function writeAndPreview() {
  fireEvent.click(await screen.findByRole("button", { name: "Write a letter" }));
  fireEvent.change(screen.getByLabelText(/Subject/), { target: { value: "Bring a cup" } });
  fireEvent.change(screen.getByLabelText(/The letter/), { target: { value: "Saturday at the well." } });
  fireEvent.click(screen.getByRole("button", { name: "Preview and choose when" }));
  return screen.findByText("It goes to 7 people: Ada, Ben, Cleo, Dev, Eli and 2 more.");
}

describe("the Letters screen", () => {
  it("lists every letter with what became of it, and today's limit", async () => {
    stub([]);
    render(<CommsLetters password="pw" />);
    expect(await screen.findByText("The well is finished")).toBeTruthy();
    expect(screen.getByText(/At most 3 a day, ten minutes apart/)).toBeTruthy();
    const sent = screen.getAllByLabelText("Numbers")[0];
    expect(sent.textContent).toContain("Delivered2");
    expect(sent.textContent).toContain("Bounced1");
    expect(sent.textContent).toContain("Skipped1");
  });

  it("while mail is not set up, says so and gives the door to set it up, never a dead end", async () => {
    stub([]);
    const ready = LIST.ready;
    (LIST as { ready: boolean }).ready = false;
    try {
      render(<CommsLetters password="pw" />);
      expect(await screen.findByText(/This village cannot send email yet/)).toBeTruthy();
      expect(screen.getByRole("link", { name: "Open Comms Settings" }).getAttribute("href")).toBe("/admin?tab=comms-settings");
    } finally {
      (LIST as { ready: boolean }).ready = ready;
    }
  });

  it("saves, previews with the count and the first names, and sends with one key however often it is pressed", async () => {
    const calls: Call[] = [];
    stub(calls);
    render(<CommsLetters password="pw" />);
    await writeAndPreview();
    expect(screen.getByText(/2 more in this group are left out/)).toBeTruthy();
    const created = calls.find((c) => c.method === "POST" && c.url.endsWith("/admin/comms/letters"));
    expect(created?.body).toEqual({ subject: "Bring a cup", preheader: "", bodyMd: "Saturday at the well.", layout: "plain", audience: { kind: "members" } });
    const sample = screen.getByTitle("The letter as it arrives");
    expect(sample.getAttribute("sandbox")).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Send it now to 7" }));
    await waitFor(() => expect(screen.getByText(/Sent. 7 handed to the post office/)).toBeTruthy());
    const sends = calls.filter((c) => c.url.endsWith("/send"));
    expect(sends).toHaveLength(1);
    expect(sends[0].body).toMatchObject({ confirmToken: "tok.sig", scheduledFor: null });
    expect(String(sends[0].body.idempotencyKey)).toMatch(/^send:/);
  });

  it("draws no applicant audience for a person the read sent no applicant choices", async () => {
    stub([]);
    render(<CommsLetters password="pw" />);
    fireEvent.click(await screen.findByRole("button", { name: "Write a letter" }));
    const select = screen.getByLabelText("Audience") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["members", "everyone", "path", "gathering"]);
    expect(document.querySelector("[data-applicant-audience]")).toBeNull();
  });

  it("writes to people who proposed for chosen roles at chosen stages, and says how many of those left out stopped everything", async () => {
    const calls: Call[] = [];
    const list = {
      ...LIST,
      choices: {
        ...LIST.choices,
        applicants: {
          roles: [{ id: "role-springs", name: "Spring Keeper", count: 2 }],
          people: [
            { ref: "op-a", name: "Ana Rios", roles: ["Spring Keeper"], stage: "received" },
            { ref: "op-b", name: "Ben Park", roles: ["Spring Keeper"], stage: "accepted" },
          ],
        },
      },
    };
    stub(calls, { list, preview: { ...PREVIEW, stopped: 1 } });
    render(<CommsLetters password="pw" />);
    fireEvent.click(await screen.findByRole("button", { name: "Write a letter" }));
    fireEvent.change(screen.getByLabelText(/Subject/), { target: { value: "An evening at the springs" } });
    fireEvent.change(screen.getByLabelText(/The letter/), { target: { value: "Come on Saturday." } });
    fireEvent.change(screen.getByLabelText("Audience"), { target: { value: "applicants:roles" } });
    // Nothing chosen yet: the screen says so, and nothing is saved.
    fireEvent.click(screen.getByRole("button", { name: "Preview and choose when" }));
    expect(await screen.findByText("Choose at least one role.")).toBeTruthy();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    fireEvent.click(await screen.findByRole("button", { name: "Spring Keeper · 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Received" }));
    fireEvent.click(screen.getByRole("button", { name: "Preview and choose when" }));
    expect(await screen.findByText("Of those, 1 asked for essential mail only.")).toBeTruthy();
    const created = calls.find((c) => c.method === "POST" && c.url.endsWith("/admin/comms/letters"));
    expect(created?.body.audience).toEqual({ kind: "applicants", pick: "roles", roleIds: ["role-springs"], refs: [], stages: ["received"] });
  });

  it("chooses people by name from the proposals, listed in the order they arrived, and a search only narrows the list", async () => {
    const calls: Call[] = [];
    const list = {
      ...LIST,
      choices: {
        ...LIST.choices,
        applicants: {
          roles: [],
          people: [
            { ref: "op-b", name: "Ben Park", roles: [], stage: "received" },
            { ref: "op-a", name: "Ana Rios", roles: [], stage: "shortlisted" },
          ],
        },
      },
    };
    stub(calls, { list });
    render(<CommsLetters password="pw" />);
    fireEvent.click(await screen.findByRole("button", { name: "Write a letter" }));
    fireEvent.change(screen.getByLabelText(/Subject/), { target: { value: "An evening at the springs" } });
    fireEvent.change(screen.getByLabelText(/The letter/), { target: { value: "Come on Saturday." } });
    fireEvent.change(screen.getByLabelText("Audience"), { target: { value: "applicants:people" } });
    const listed = () => Array.from(document.querySelectorAll("[data-applicant-ref]")).map((el) => el.getAttribute("data-applicant-ref"));
    expect(listed()).toEqual(["op-b", "op-a"]);
    fireEvent.change(screen.getByLabelText("Choose people from the proposals"), { target: { value: "ana" } });
    expect(listed()).toEqual(["op-a"]);
    fireEvent.click(document.querySelector("[data-applicant-ref='op-a']") as Element);
    fireEvent.click(screen.getByRole("button", { name: "Preview and choose when" }));
    await screen.findByText(/It goes to 7 people/);
    const created = calls.find((c) => c.method === "POST" && c.url.endsWith("/admin/comms/letters"));
    expect(created?.body.audience).toEqual({ kind: "applicants", pick: "people", roleIds: [], refs: ["op-a"], stages: [] });
  });

  it("shows a refusal in words, and keeps the same key for a second try of the same preview", async () => {
    const calls: Call[] = [];
    stub(calls, { sendError: "Letters go at least 10 minutes apart. Try again in 4 minutes." });
    render(<CommsLetters password="pw" />);
    await writeAndPreview();
    fireEvent.click(screen.getByRole("button", { name: "Send it now to 7" }));
    expect(await screen.findByText("Letters go at least 10 minutes apart. Try again in 4 minutes.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send it now to 7" }));
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith("/send"))).toHaveLength(2));
    const [a, b] = calls.filter((c) => c.url.endsWith("/send"));
    expect(a.body.idempotencyKey).toBe(b.body.idempotencyKey);
  });

  it("says how people say yes when nobody in the audience has, with a link to the setting members use", async () => {
    // The Tower design's D1 (28 Nov 2026): on a new village nobody has said yes, the preview carries no
    // confirmation, no Send or Schedule is drawn, and the page used to stop at "nobody".
    stub([], { preview: { ...PREVIEW, count: 0, names: [], inGroup: 0, leftOut: 0, sampleFor: "you", confirmToken: null as unknown as string, expiresAt: null as unknown as number } });
    render(<CommsLetters password="pw" />);
    fireEvent.click(await screen.findByRole("button", { name: "Write a letter" }));
    fireEvent.change(screen.getByLabelText(/Subject/), { target: { value: "Bring a cup" } });
    fireEvent.change(screen.getByLabelText(/The letter/), { target: { value: "Saturday at the well." } });
    fireEvent.click(screen.getByRole("button", { name: "Preview and choose when" }));
    expect(await screen.findByText("Nobody in this audience has said yes to letters yet.")).toBeTruthy();
    expect(screen.getByText(/Members say yes in their own settings, under Email from the village\./)).toBeTruthy();
    expect(screen.getByText(/People without an account say yes from the email choices link/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "See where members say yes" }).getAttribute("href")).toBe("/profile/settings#notifications");
    // Nothing can be sent to nobody: the send controls stay away.
    expect(screen.queryByRole("button", { name: /^Send it now to/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Schedule it" })).toBeNull();
  });

  it("cancels a scheduled letter after asking in the page, never through the browser's own dialog", async () => {
    const calls: Call[] = [];
    stub(calls);
    const browserAsk = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<CommsLetters password="pw" />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    // The question says what goes and opens on the answer that keeps the letter; nothing is cancelled yet.
    const ask = await screen.findByRole("alertdialog");
    expect(ask.textContent).toContain("It will not go out, and you can change it and send it later.");
    expect(document.activeElement?.textContent).toBe("Keep it scheduled");
    expect(calls.some((c) => c.url.endsWith("/cancel"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancel the letter" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/ltr_000000000000000000000002/cancel"))).toBe(true));
    expect(await screen.findByText(/Cancelled. Open it to change it/)).toBeTruthy();
    expect(browserAsk).not.toHaveBeenCalled();
  });

  it("keeps the letter when the question is answered Keep it scheduled", async () => {
    const calls: Call[] = [];
    stub(calls);
    render(<CommsLetters password="pw" />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep it scheduled" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(calls.some((c) => c.url.endsWith("/cancel"))).toBe(false);
  });
});

describe("a journey's outcomes", () => {
  it("shows each step's numbers with the goal and the first step, and says when one is not measured", async () => {
    stub([]);
    render(<JourneyOutcomes password="pw" journeyKey="path.resident" labels={{ welcome: "Welcome" }} />);
    const row = (await screen.findByText("Welcome")).closest("tr")!;
    expect(Array.from(row.querySelectorAll("td")).map((td) => td.textContent)).toEqual(["Welcome", "10", "9", "1", "2", "3", "2", "4", "1"]);
    expect(screen.getByText(/The goal: their home was reserved/)).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Took the first step" })).toBeTruthy();
  });
});
