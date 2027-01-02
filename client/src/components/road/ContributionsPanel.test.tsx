// @vitest-environment jsdom
/**
 * The founders' list, as a founder on a phone meets it: the total and the way in are never a long
 * scroll away, what an act did is said where it was pressed and stays said, a line taken off can be
 * put back from its own place, and nothing is promised that the server refuses.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ContributionLine, FounderList } from "@shared/launchContributions";

const calls = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/gameApi", () => ({ gameFetch: calls.fetch, authToken: () => "" }));
vi.mock("@/components/form/GrowingTextField", () => ({ default: ({ value, onChange }: any) => <textarea aria-label="why" value={value} onChange={onChange} /> }));

import ContributionsPanel, { peopleTyped } from "./ContributionsPanel";

const line = (over: Partial<ContributionLine>): ContributionLine => ({
  id: "1", userId: "u-ana", name: "Ana", handle: "ana", tokenSlug: "credits", tokenName: "Credits", kind: "other",
  total: 40, given: 0, amount: 40, held: 0, reason: "Built the water line.", enteredBy: "Ren", changedBy: "", revision: 1,
  state: "before", why: null, waitingMoon: 0, waitingMint: 0, mine: false, founder: false, mintCanHelp: false,
  ...over,
});
const PEOPLE: FounderList["people"] = [
  { id: "u-ana", name: "Ana", handle: "ana", holds: { credits: 1234.5 } },
  { id: "u-bo", name: "Bo", handle: "bo", holds: {} },
];
const listOf = (lines: ContributionLine[], over: Partial<FounderList> = {}): FounderList => ({
  lines,
  revision: "r",
  summary: {
    totals: lines.length ? [{ tokenSlug: "credits", tokenName: "Credits", amount: lines.reduce((n, l) => n + l.amount, 0), people: lines.length }] : [],
    people: lines.length,
    none: false,
  },
  shut: null,
  namedIn: [],
  people: PEOPLE,
  tokens: [{ slug: "credits", name: "Credits", decimals: 2 }, { slug: "voice", name: "Voice", decimals: 2 }],
  ...over,
});
const answer = (data: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => data });

/** The village as the page meets it: `held` is the list the server would answer now, and each write goes through `write`. */
let held: ContributionLine[] = [];
let shut: FounderList["shut"] = null;
let write: (method: string, url: string, body: any) => Promise<unknown>;
const sent = (method: string) => calls.fetch.mock.calls.filter(([, i]) => i?.method === method).map(([url, i]) => ({ url: String(url), body: i.body ? JSON.parse(i.body) : undefined }));

beforeEach(() => {
  held = [];
  shut = null;
  write = () => answer({ id: "new" });
  calls.fetch.mockImplementation((url: string, init?: { method?: string; body?: string }) => {
    const method = init?.method ?? "GET";
    return method === "GET" ? answer(listOf(held, { shut })) : write(method, url, init?.body ? JSON.parse(init.body) : undefined);
  });
});
afterEach(() => {
  cleanup();
  calls.fetch.mockReset();
});
const draw = () => render(<ContributionsPanel onChanged={() => {}} />);
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const near = (at: string) => document.querySelector(`[data-near="${at}"]`);
const placesInTheList = () => Array.from(document.querySelectorAll("section > ul > li")).map((n) => n.getAttribute("data-near"));

describe("reaching the total and the way in", () => {
  it("has both above the list, and again under a long one", async () => {
    held = Array.from({ length: 20 }, (_, i) => line({ id: `l${i}`, name: `Person ${i}` }));
    draw();
    const ways = await screen.findAllByRole("button", { name: "Add a person" });
    expect(ways).toHaveLength(2);
    expect(screen.getAllByText("Total for 20 people: 800 Credits")).toHaveLength(2);
    const lines = document.querySelectorAll("section > ul > li");
    expect(ways[0].compareDocumentPosition(lines[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ways[1].compareDocumentPosition(lines[19]) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    // A press at the end opens the form there, where the thumb is.
    fireEvent.click(ways[1]);
    expect(near("end")!.querySelector("form")).toBeTruthy();
    expect(near("top")!.querySelector("form")).toBeNull();
    // While it is open no other button can take a half-written line away.
    expect(screen.queryByRole("button", { name: /^(Take off|Change):/ })).toBeNull();
  });

  it("says who will see each name and amount before the first button, whatever the vote is doing", async () => {
    const who = "In the launch vote, everyone who can vote in this village sees each person's name and what they receive. Only that person and the founding members can read why.";
    draw();
    const said = await screen.findByText(who);
    expect(said.compareDocumentPosition(screen.getByRole("button", { name: "Add a person" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const code of ["open", "landing", "carried"] as const) {
      cleanup();
      held = [line({})];
      shut = { code, ballotId: "bal" };
      draw();
      expect(await screen.findAllByText(who), code).toHaveLength(1);
      // And nothing may say that a line is read by that person and the founders alone.
      expect(document.body.textContent).not.toMatch(/reads their own line/);
    }
  });

  it("has them once on a short list", async () => {
    held = [line({})];
    draw();
    expect(await screen.findAllByRole("button", { name: "Add a person" })).toHaveLength(1);
  });

  it("says how many lines its last button saves, and offers an empty sheet while there are none", async () => {
    held = [line({}), line({ id: "2", name: "Bo" })];
    const { unmount } = draw();
    expect(await screen.findByRole("button", { name: "Save all 2 lines as a sheet" })).toBeTruthy();
    unmount();
    held = [];
    draw();
    expect(await screen.findByRole("button", { name: "Save an empty sheet to fill in" })).toBeTruthy();
  });

  it("says what somebody holds only where they hold something", async () => {
    held = [line({ held: 1234.5 }), line({ id: "2", name: "Bo" })];
    draw();
    await screen.findByText("Their wallet holds 1,234.5 Credits now. Added by Ren.");
    expect(near("2")!.textContent).not.toMatch(/wallet/);
  });
});

describe("adding a person", () => {
  it("says what they hold and what will be sent, keeps the token for the next one, and puts the hand back on the way in", async () => {
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Add a person" }));
    type("Who", "ana");
    expect(screen.getByText("Their wallet holds 1,234.5 Credits now.")).toBeTruthy();
    fireEvent.change(document.querySelector("select")!, { target: { value: "voice" } });
    type("What they gave, in this token", "1250,50");
    type("Already given to them for it", "0,5");
    expect(screen.getByText("The launch will send 1,250 Voice.")).toBeTruthy();
    type("why", "Built the water line.");
    held = [line({ id: "new", tokenSlug: "voice", tokenName: "Voice", amount: 1250 })];
    fireEvent.click(screen.getByRole("button", { name: "Add to the list" }));
    // Named and counted as it was saved, whatever way the name was typed.
    expect(await screen.findByText("Ana is on the list with 1,250 Voice.")).toBeTruthy();
    expect(sent("POST")[0].body).toMatchObject({ userId: "u-ana", tokenSlug: "voice", total: "1250,50", given: "0,5", kind: "other", reason: "Built the water line." });
    const again = screen.getByRole("button", { name: "Add a person" });
    await waitFor(() => expect(document.activeElement).toBe(again));
    fireEvent.click(again);
    expect(document.querySelector("select")!.value).toBe("voice");
  });

  it("promises no amount the server would refuse, and none with a computer's crumbs in it", async () => {
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Add a person" }));
    const says = () => screen.queryByText(/^The launch will send/)?.textContent ?? "";
    type("What they gave, in this token", "1.250");
    expect(says()).toBe("");
    type("What they gave, in this token", "0.3");
    type("Already given to them for it", "0.1");
    expect(says()).toBe("The launch will send 0.2 Credits.");
    type("Already given to them for it", "0.3");
    expect(says()).toBe("");
  });

  it("points at the line somebody already has, and says that both are sent only where a second one can stand", async () => {
    held = [line({})];
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Add a person" }));
    type("Who", "ana");
    expect(screen.getByText("Ana already has a line: 40 Credits.")).toBeTruthy();
    expect(screen.queryByText("Both lines will be sent.")).toBeNull();
    fireEvent.click(screen.getByLabelText("This was money, given in cash"));
    expect(screen.getByText("Both lines will be sent.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change that line" }));
    expect(near("1")!.querySelector("form")).toBeTruthy();
    expect(near("top")!.querySelector("form")).toBeNull();
  });

  it("points at the one of the same kind where somebody has two", async () => {
    held = [line({}), line({ id: "2", kind: "cash", amount: 7 })];
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Add a person" }));
    type("Who", "ana");
    fireEvent.click(screen.getByLabelText("This was money, given in cash"));
    expect(screen.getByText("Ana already has a line: 7 Credits.")).toBeTruthy();
  });

  it("says beside the name that nobody has it, when the box is left and when it is sent, and sends nothing", async () => {
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Add a person" }));
    const who = screen.getByLabelText("Who");
    type("Who", "Lucia");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.blur(who);
    expect(screen.getByRole("alert").textContent).toMatch(/Somebody who is not on it has no account here yet, or has left/);
    type("Who", "bo");
    expect(screen.queryByRole("alert")).toBeNull();
    type("Who", "");
    fireEvent.click(screen.getByRole("button", { name: "Add to the list" }));
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(document.activeElement).toBe(who);
    expect(sent("POST")).toEqual([]);
  });

  it("keeps a spoken reason one line long", async () => {
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Add a person" }));
    type("why", "Dug the well,\n  and lined it.");
    expect((screen.getByLabelText("why") as HTMLTextAreaElement).value).toBe("Dug the well, and lined it.");
  });

  it("never guesses between two members of one name", async () => {
    const [a, b, bo] = [{ name: "Ana Solano", handle: "" }, { name: "Ana Solano", handle: "" }, { name: "Bo", handle: "bo" }];
    expect(peopleTyped([a, b, bo], "Ana Solano")).toEqual([a, b]);
    expect(peopleTyped([a, b, bo], "@BO")).toEqual([bo]);
    expect(peopleTyped([a, b, bo], "Bo (@bo)")).toEqual([bo]);
    expect(peopleTyped([a, b, bo], "An")).toEqual([]);
    // Nobody is meant by an @ on its own, not even the one member without a handle.
    expect(peopleTyped([a], "@")).toEqual([]);
    // On the page: nothing is sent, and the way out is said.
    calls.fetch.mockImplementation(() => answer(listOf([], { people: [{ ...PEOPLE[0], handle: "" }, { ...PEOPLE[1], name: "Ana", handle: "" }] })));
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Add a person" }));
    type("Who", "Ana");
    fireEvent.click(screen.getByRole("button", { name: "Add to the list" }));
    expect(screen.getByRole("alert").textContent).toMatch(/More than one member has that name\. Name this one by their email, in a sheet/);
    expect(document.body.textContent).not.toMatch(/wallet holds/);
    expect(sent("POST")).toEqual([]);
  });
});

describe("what an act did is said where it was pressed, and stays said", () => {
  it("leaves the undo in the line's own place, and puts the line back as it was", async () => {
    held = [line({ id: "a", name: "Ana" }), line({ id: "b", userId: "u-bo", name: "Bo", given: 5, amount: 35, kind: "cash" }), line({ id: "c", name: "Cy" })];
    const whole = held;
    write = (method) => {
      held = method === "DELETE" ? [whole[0], whole[2]] : [whole[0], line({ ...whole[1], id: "b2" }), whole[2]];
      return answer({ id: "b2" });
    };
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Take off: Bo" }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    await waitFor(() => expect(document.activeElement).toBe(undo));
    await waitFor(() => expect(placesInTheList()).toEqual(["a", "undo", "c"]));
    expect(screen.getByText("Taken off: Bo, 35 Credits.")).toBeTruthy();
    fireEvent.click(undo);
    expect(await screen.findByText("Bo is on the list with 35 Credits.")).toBeTruthy();
    expect(sent("POST")[0].body).toMatchObject({ userId: "u-bo", tokenSlug: "credits", total: "40", given: "5", kind: "cash", reason: "Built the water line." });
    expect(placesInTheList()).toEqual(["a", "b2", "c"]);
  });

  it("takes a double tap as one, on Take off and on Undo", async () => {
    const whole = [line({ id: "a" }), line({ id: "b", userId: "u-bo", name: "Bo" })];
    held = whole;
    write = (method) => {
      // What the village answers the second tap: the line it names is gone, or is there again.
      if ((method === "DELETE") !== held.some((l) => l.id === "b")) return answer({ code: "launch.contributionsChanged" }, 409);
      held = method === "DELETE" ? [whole[0]] : whole;
      return answer({ id: "b" });
    };
    draw();
    const off = await screen.findByRole("button", { name: "Take off: Bo" });
    fireEvent.click(off);
    fireEvent.click(off);
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(sent("DELETE")).toHaveLength(1);
    fireEvent.click(undo);
    fireEvent.click(undo);
    expect(await screen.findByText("Bo is on the list with 40 Credits.")).toBeTruthy();
    expect(sent("POST")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
    // The guard is for that one press: the line can be taken off again.
    fireEvent.click(screen.getByRole("button", { name: "Take off: Bo" }));
    expect(await screen.findByRole("button", { name: "Undo" })).toBeTruthy();
  });

  it("keeps saying why a line could not be taken off, after the list was read again", async () => {
    held = [line({ id: "a" })];
    write = () => answer({ code: "launch.contributionsChanged", error: "Somebody else changed the list." }, 409);
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Take off: Ana" }));
    const said = await screen.findByText("Somebody else changed the list. Read it again before you save.");
    await waitFor(() => expect(calls.fetch.mock.calls.filter(([, i]) => i?.method === "GET").length).toBeGreaterThan(1));
    await new Promise((done) => setTimeout(done, 20));
    expect(document.contains(said)).toBe(true);
    expect(said.closest("[data-near]")?.getAttribute("data-near")).toBe("a");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("saves over what the founder can now see, when somebody else changed the line first", async () => {
    held = [line({ id: "a", revision: 1 })];
    write = (_m, _u, body) => {
      held = [line({ id: "a", revision: 2, total: 55, amount: 55 })];
      return body.revision === 2 ? answer({ id: "a" }) : answer({ code: "launch.contributionsChanged" }, 409);
    };
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Change: Ana" }));
    fireEvent.click(screen.getByRole("button", { name: "Save the change" }));
    await screen.findByText("Somebody else changed the list. Read it again before you save.");
    // The line above the form now reads as the other founder left it.
    await waitFor(() => expect(within(near("a") as HTMLElement).getByText("55 Credits")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Save the change" }));
    expect(await screen.findByText("Ana is on the list with 40 Credits.")).toBeTruthy();
    expect(sent("PUT").map((c) => c.body.revision)).toEqual([1, 2]);
  });

  it("says that the line is gone when somebody else took it off under an open form", async () => {
    held = [line({ id: "a" })];
    write = () => {
      held = [];
      return answer({ code: "launch.contributionsChanged" }, 409);
    };
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Change: Ana" }));
    fireEvent.click(screen.getByRole("button", { name: "Save the change" }));
    await waitFor(() => expect(document.querySelector("form")).toBeNull());
    expect(near("top")!.textContent).toMatch(/Somebody else changed the list\. Read it again before you save\./);
  });

  it("brings the whole place back into sight, not the button alone, which would come to rest under the pinned header", async () => {
    const seen: Array<string | null> = [];
    const was = Element.prototype.scrollIntoView;
    // A browser of today answers a scroll with a promise, which an effect must never hand on: the page broke on Cancel.
    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.getAttribute("data-near") ?? this.tagName);
      return Promise.resolve() as unknown as void;
    };
    try {
      held = [line({ id: "a" })];
      draw();
      fireEvent.click(await screen.findByRole("button", { name: "Add a person" }));
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(seen).toEqual(["FORM", "top"]));
      expect(screen.getByRole("button", { name: "Add a person" })).toBeTruthy();
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });

  it("offers to read the list again when it could not be read", async () => {
    calls.fetch.mockImplementationOnce(() => Promise.reject(new Error("offline")));
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Read the list again" }));
    expect(await screen.findByText("Nobody is on the list.")).toBeTruthy();
  });
});

describe("a list that cannot change", () => {
  it("offers no way to change it while the vote is open, and says how to", async () => {
    held = [line({})];
    shut = { code: "open", ballotId: "bal-1" };
    draw();
    expect(await screen.findByText(/The launch vote is open with this list, so it cannot change/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Add a person|Take off|Change/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Read the vote" }).getAttribute("href")).toBe("/decisions/bal-1");
  });

  it("counts what has arrived once the vote carried, and offers a mint only where one can help", async () => {
    held = [
      line({ id: "a", state: "sent" }),
      line({ id: "b", name: "Bo", state: "held", why: "token", mintCanHelp: true }),
      line({ id: "c", name: "Cy", state: "held", why: "left" }),
      line({ id: "d", name: "Di", state: "sending", why: "equity" }),
    ];
    shut = { code: "carried", ballotId: "bal-1" };
    draw();
    expect(await screen.findByText("Every line must read Sent. 1 of 4 do.")).toBeTruthy();
    const at = (id: string) => near(id)!.textContent!;
    expect(at("b")).toMatch(/Could not be sent: this token changed after the vote\..*a steward or the Treasury role can send it with a mint request/);
    expect(at("c")).toMatch(/Could not be sent: they had left the village\./);
    expect(at("c")).not.toMatch(/mint request/);
    expect(at("d")).toMatch(/It is sent once the village has written what this token is a share of/);
    // "Balances show after the launch" is over once the launch is.
    expect(document.body.textContent).not.toMatch(/After the launch, balances/);
  });
});

describe("reading in a sheet", () => {
  const choose = (text: string) => fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [{ text: async () => text }] } });

  it("names a refused row by the number a spreadsheet shows, says first what counts less as given, and reads a changed list again", async () => {
    held = [line({})];
    const preview = (revision: string) => ({
      dryRun: true, revision, added: 1, changed: 1, unchanged: 0,
      rows: [
        { row: 1, userId: "u-ana", name: "Ana", handle: "ana", tokenName: "Credits", kind: "other", before: 100, after: 100, send: 100, sendBefore: 95, givenDown: true, change: "change" },
        { row: 2, userId: "u-bo", name: "Bo", handle: "bo", tokenName: "Credits", kind: "other", before: null, after: 12, send: 12, sendBefore: null, givenDown: false, change: "add" },
      ],
      refused: [{ row: 3, cell: "member", reason: "launch.contributionsNoSuchMember", message: "No member matches that name." }],
    });
    let round = 0;
    write = (_m, _u, body) => (body.dryRun === false ? (body.revision === "r2" ? answer({}) : answer({ code: "launch.contributionsChanged" }, 409)) : answer(preview(`r${++round}`)));
    draw();
    await screen.findByText("Read in a sheet");
    // The empty third line counts in a spreadsheet, so the name nobody knows stands beside a 5 there.
    choose("member,token,amount,given\nana,credits,100,0\nbo,credits,12,\n\nnobody,credits,1,\n");
    expect(await screen.findByText("Row 5 (nobody): No member matches that name.")).toBeTruthy();
    const said = Array.from(document.querySelectorAll("details li")).map((n) => n.textContent);
    expect(said[0]).toMatch(/Ana@ana100 Credits.*On the list now: 95 Credits\..*so more would be sent/);
    expect(said[1]).toMatch(/Bo@bo12 Credits.*A new line\./);
    // What is left out stands beside the button that leaves it out.
    expect(said[2]).toMatch(/^Row 5/);
    expect(screen.getByText("1 line to add. 1 line to change. 1 row could not be read.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save 2 lines to the list" }));
    expect(await screen.findByText(/so the sheet was read again/)).toBeTruthy();
    await waitFor(() => expect((screen.getByRole("button", { name: "Save 2 lines to the list" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Save 2 lines to the list" }));
    expect(await screen.findByText("2 lines saved.")).toBeTruthy();
  });

  it("reads a mended, shorter sheet after one with a row it could not read", async () => {
    const refused = (row: number) => ({ dryRun: true, revision: "r", added: 0, changed: 0, unchanged: 0, rows: [], refused: [{ row, cell: "member", reason: "launch.contributionsNoSuchMember", message: "" }] });
    let answered = () => {};
    write = (_m, _u, body) => (body.rows.length === 2 ? answer(refused(2)) : new Promise((done) => (answered = () => done(answer(refused(1))))));
    draw();
    await screen.findByText("Read in a sheet");
    choose("member,token,amount\nana,credits,1\nnobody,credits,1\n");
    expect(await screen.findByText("Row 3 (nobody): No member matches that name.")).toBeTruthy();
    choose("member,token,amount\nnobody,credits,1\n");
    // The village has not answered yet: the last sheet's rows are gone, and the page still stands.
    await waitFor(() => expect(sent("POST")).toHaveLength(2));
    expect(screen.queryByText(/^Row 3/)).toBeNull();
    answered();
    expect(await screen.findByText("Row 2 (nobody): No member matches that name.")).toBeTruthy();
  });

  it("says in one sentence that a file is no sheet of this list, and asks the village nothing", async () => {
    draw();
    await screen.findByText("Read in a sheet");
    for (const text of ["PK\u0003\u0004\u0000,\u0001\n\u0002\n", "nombre;cantidad\nana;5\n"]) {
      choose(text);
      expect((await screen.findByRole("alert")).textContent).toMatch(/That file was not read\. It has to be a CSV file whose first row names the columns: member, token/);
    }
    expect(sent("POST")).toEqual([]);
  });

  it("offers nothing to press where a sheet would change nothing", async () => {
    write = () => answer({ dryRun: true, revision: "r", added: 0, changed: 0, unchanged: 0, rows: [], refused: [{ row: 1, cell: "member", reason: "launch.contributionsNoSuchMember", message: "" }] });
    draw();
    await screen.findByText("Read in a sheet");
    choose("member,token,amount\nnobody,credits,1\n");
    expect(await screen.findByText("1 row could not be read.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /to the list$/ })).toBeNull();
  });
});
