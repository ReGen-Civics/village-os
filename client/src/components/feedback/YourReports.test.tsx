// @vitest-environment jsdom
/**
 * "YOUR REPORTS" AND A REPORT'S CARD (spec 2.3): only the person's own, where each stands, the team's sentences, a
 * box to answer a question, "Is it fixed?" on a live fix, a count of others and never their words, a calm line for a
 * report that is not theirs, and a sign-in line for a visitor.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/components/voice/VoiceArea", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/lib/gameApi", () => ({ gameFetch: (url: string, init: RequestInit = {}) => fetch(url, { ...init, headers: { Authorization: "Bearer tok" } }) }));

import { ReportCard, YourReportsList, questionOpen, readMine, useMine, type MyReport } from "./YourReports";
import { SHOW_NAME_CHANGED } from "@shared/fixDeskChanges";

const base: MyReport = { id: "r1", kind: "bug", title: "The map is blank", words: "I opened the map and it was blank.", understood: null, status: "seen", workState: null, pagePath: "/map", createdAt: "2026-12-01T10:00:00Z", verdict: null, others: 0, notes: [] };
const asked: MyReport = { ...base, id: "r2", title: "Quests stuck", notes: [{ id: "n1", authorKind: "desk", body: "Which phone were you on?", createdAt: "2026-12-02T10:00:00Z" }] };
const live: MyReport = { ...base, id: "r3", title: "Button fixed", status: "done", others: 3 };

function stubFetch(mine: { status: number; body?: unknown }, posts: Record<string, number> = {}) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url === "/api/feedback/mine") return { ok: mine.status === 200, status: mine.status, json: async () => mine.body };
      const status = posts[url] ?? 200;
      return { ok: status === 200, status, json: async () => ({ ok: true }) };
    }),
  );
  return calls;
}

function Harness({ id }: { id: string | null }) {
  const { mine, reload } = useMine();
  if (!id) return <YourReportsList mine={mine} reload={reload} onOpen={() => {}} />;
  const report = mine.state === "ok" ? (mine.items.find((r) => r.id === id) ?? null) : null;
  return <ReportCard report={report} mine={mine} onBack={() => {}} onChanged={reload} />;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Your reports", () => {
  it("lists the person's own reports with a count and where each stands", async () => {
    const calls = stubFetch({ status: 200, body: { items: [base, asked] } });
    render(<Harness id={null} />);
    expect(await screen.findByRole("heading", { name: "Your reports (2)" })).toBeInTheDocument();
    expect(screen.getByText("The map is blank")).toBeInTheDocument();
    expect(screen.getByText(/The team asked you something/)).toBeInTheDocument();
    expect((calls[0].init!.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("asks a visitor to sign in", async () => {
    stubFetch({ status: 401, body: { error: "sign in" } });
    render(<Harness id={null} />);
    expect(await screen.findByText("Sign in to see the reports you sent.")).toBeInTheDocument();
  });

  it("says plainly when the list does not load, with a way to try again", async () => {
    stubFetch({ status: 500, body: {} });
    render(<Harness id={null} />);
    expect(await screen.findByText("Your reports could not be read just now.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("Your reports: the name switch and the door to the page of fixes (spec 7d)", () => {
  it("shows the switch as the server holds it, off by default, with the link to /fixes", async () => {
    stubFetch({ status: 200, body: { items: [base] } });
    render(<Harness id={null} />);
    const box = await screen.findByRole("switch", { name: "Show my name beside fixes I reported" });
    expect(box).not.toBeChecked();
    expect(screen.getByText(/Off unless you turn it on/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See what people's reports changed" })).toHaveAttribute("href", "/fixes");
    cleanup();
    stubFetch({ status: 200, body: { items: [base], showName: true } });
    render(<Harness id={null} />);
    expect(await screen.findByRole("switch", { name: "Show my name beside fixes I reported" })).toBeChecked();
  });

  it("turning it on posts { on: true } and nothing else; a refusal puts it back and says so", async () => {
    let heard = 0;
    const hear = () => void heard++;
    window.addEventListener(SHOW_NAME_CHANGED, hear);
    const calls = stubFetch({ status: 200, body: { items: [], showName: false } });
    const user = userEvent.setup();
    render(<Harness id={null} />);
    await user.click(await screen.findByRole("switch", { name: "Show my name beside fixes I reported" }));
    const post = calls.find((c) => c.url === "/api/feedback/mine/show-name")!;
    expect(post.init!.method).toBe("POST");
    expect(JSON.parse(String(post.init!.body))).toEqual({ on: true });
    expect(screen.getByRole("switch")).toBeChecked();
    // An open /fixes hears that it saved (and only a save that worked is told).
    expect(heard).toBe(1);
    cleanup();
    stubFetch({ status: 200, body: { items: [], showName: false } }, { "/api/feedback/mine/show-name": 500 });
    render(<Harness id={null} />);
    await user.click(await screen.findByRole("switch", { name: "Show my name beside fixes I reported" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(heard).toBe(1);
    window.removeEventListener(SHOW_NAME_CHANGED, hear);
  });

  it("tells a person not yet admitted that their name shows once they are a member, and still saves the choice", async () => {
    // Tested on a live village (4 Dec 2026): the switch stayed on and /fixes never showed the name, with nothing said.
    stubFetch({ status: 200, body: { items: [base], showName: true, nameCanShow: true } });
    render(<Harness id={null} />);
    expect(await screen.findByRole("switch", { name: "Show my name beside fixes I reported" })).toBeChecked();
    expect(screen.getByText(/Off unless you turn it on/)).toBeInTheDocument();
    expect(screen.queryByText(/once you are a member of the village/)).toBeNull();
    cleanup();
    const calls = stubFetch({ status: 200, body: { items: [base], showName: false, nameCanShow: false } });
    const user = userEvent.setup();
    render(<Harness id={null} />);
    const box = await screen.findByRole("switch", { name: "Show my name beside fixes I reported" });
    const hint = screen.getByText("Your first name will show on the page of fixes once you are a member of the village. Until then, your choice is kept for later.");
    expect(box).toHaveAttribute("aria-describedby", hint.id);
    expect(screen.queryByText(/Off unless you turn it on/)).toBeNull();
    await user.click(box);
    expect(JSON.parse(String(calls.find((c) => c.url === "/api/feedback/mine/show-name")!.init!.body))).toEqual({ on: true });
    expect(screen.getByRole("switch")).toBeChecked();
  });

  it("a visitor sees neither the switch nor the door", async () => {
    stubFetch({ status: 401, body: { error: "sign in" } });
    render(<Harness id={null} />);
    expect(await screen.findByText("Sign in to see the reports you sent.")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("link", { name: "See what people's reports changed" })).toBeNull();
  });
});

describe("a report's card", () => {
  it("shows a calm line, never an error, for an id that is not the person's", async () => {
    stubFetch({ status: 200, body: { items: [base] } });
    render(<Harness id="somebody-else" />);
    expect(await screen.findByText("This report is not one of yours, or it is no longer here.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("answers the team's question in a box, and posts it to the report's notes", async () => {
    const calls = stubFetch({ status: 200, body: { items: [asked] } });
    const user = userEvent.setup();
    render(<Harness id="r2" />);
    expect(await screen.findByText("Which phone were you on?")).toBeInTheDocument();
    expect(screen.getByText("The team")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Your answer"), "An old Android");
    await user.click(screen.getByRole("button", { name: /Send my answer/ }));
    const post = calls.find((c) => c.url === "/api/feedback/r2/notes")!;
    expect(JSON.parse(String(post.init!.body))).toEqual({ body: "An old Android" });
    expect(await screen.findByText("Sent. The team reads it with your report.")).toBeInTheDocument();
  });

  it("asks 'Is it fixed?' on a live fix; Yes posts fixed: true", async () => {
    const calls = stubFetch({ status: 200, body: { items: [live] } });
    const user = userEvent.setup();
    render(<Harness id="r3" />);
    expect(await screen.findByText("Is it fixed?")).toBeInTheDocument();
    expect(screen.getByText("3 others reported this too.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Yes" }));
    expect(JSON.parse(String(calls.find((c) => c.url === "/api/feedback/r3/verdict")!.init!.body))).toEqual({ fixed: true });
    expect(await screen.findByText("Thank you. Glad it works now.")).toBeInTheDocument();
  });

  it("Not yet posts fixed: false with the words, and says it goes back to the team", async () => {
    const calls = stubFetch({ status: 200, body: { items: [live] } });
    const user = userEvent.setup();
    render(<Harness id="r3" />);
    await user.type(await screen.findByLabelText("Anything to add, if you like"), "Still under the bar");
    await user.click(screen.getByRole("button", { name: "Not yet" }));
    expect(JSON.parse(String(calls.find((c) => c.url === "/api/feedback/r3/verdict")!.init!.body))).toEqual({ fixed: false, words: "Still under the bar" });
    expect(await screen.findByText("Thank you. It goes back to the team.")).toBeInTheDocument();
  });

  it("a 404 from a write is the calm line too", async () => {
    stubFetch({ status: 200, body: { items: [live] } }, { "/api/feedback/r3/verdict": 404 });
    const user = userEvent.setup();
    render(<Harness id="r3" />);
    await user.click(await screen.findByRole("button", { name: "Yes" }));
    expect(await screen.findByText("This report is not one of yours, or it is no longer here.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("no verdict question once one was given, or before the fix is live", async () => {
    stubFetch({ status: 200, body: { items: [{ ...live, verdict: "fixed" }, base] } });
    render(<Harness id="r3" />);
    expect(await screen.findByText("You said it is fixed.")).toBeInTheDocument();
    expect(screen.queryByText("Is it fixed?")).toBeNull();
    cleanup();
    render(<Harness id="r1" />);
    await waitFor(() => expect(screen.getByText("The map is blank")).toBeInTheDocument());
    expect(screen.queryByText("Is it fixed?")).toBeNull();
    expect(screen.queryByLabelText("Your answer")).toBeNull();
  });
});

describe("what they said", () => {
  it("shows the person's own words, and the read-back they confirmed when there is one", async () => {
    stubFetch({ status: 200, body: { items: [{ ...base, understood: "The map draws nothing on a phone." }] } });
    render(<Harness id="r1" />);
    expect(await screen.findByText("What you said")).toBeInTheDocument();
    expect(screen.getByText("I opened the map and it was blank.")).toBeInTheDocument();
    expect(screen.getByText("What you confirmed")).toBeInTheDocument();
    expect(screen.getByText("The map draws nothing on a phone.")).toBeInTheDocument();
  });
  it("shows no read-back when there was none", async () => {
    stubFetch({ status: 200, body: { items: [base] } });
    render(<Harness id="r1" />);
    expect(await screen.findByText("What you said")).toBeInTheDocument();
    expect(screen.queryByText("What you confirmed")).toBeNull();
  });
});

describe("readMine and questionOpen", () => {
  it("drops a row of the wrong shape and never invents a count", () => {
    expect(readMine({ items: [base, { id: 3 }, { ...base, id: "x", status: "weird" }, { ...base, id: "y", others: -2 }] })?.map((r) => [r.id, r.others])).toEqual([
      ["r1", 0],
      ["y", 0],
    ]);
    expect(readMine({ nope: 1 })).toBeNull();
  });
  it("a question is open while the team spoke last and the report is not closed", () => {
    expect(questionOpen(asked)).toBe(true);
    expect(questionOpen({ ...asked, notes: [...asked.notes, { id: "n2", authorKind: "reporter", body: "x", createdAt: "" }] })).toBe(false);
    expect(questionOpen({ ...asked, status: "declined" })).toBe(false);
  });
});
