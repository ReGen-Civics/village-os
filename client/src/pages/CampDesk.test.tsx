// @vitest-environment jsdom
/** The camp's desk never closes a form with unsaved words in it unasked: not when the server stumbles, and not for another form. */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { EMPTY_DESK_WORDS, EMPTY_WORDS } from "@shared/camp";
import { CampRefused } from "@/components/camp/campApi";
import { resetUnsavedForTests, unsavedCount } from "@/lib/unsavedChanges";
import { toast } from "sonner";
import CampDesk from "./CampDesk";

const sent = vi.hoisted(() => vi.fn());
vi.mock("@/components/camp/campApi", async (real) => ({ ...((await real()) as object), campCall: sent }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: 1 }, loading: false }), useOptionalAuth: () => null }));
vi.mock("@/modules/ModuleProvider", () => ({ useModules: () => ({ loaded: true, modules: [{ id: "camp" }] }) }));
vi.mock("@/components/camp/desk/DeskHead", () => ({ default: () => null }));
vi.mock("@/components/camp/desk/ForHosts", () => ({ default: () => null }));

i18n.load("en", {});
i18n.activate("en");

const person = (id: string, name: string) => ({ id, name, greet: "", role: "", note: "", group: "first", sort: 1, seats: 1, decision: "", proposal: "", lead: "", invited: false, emailed: false, kind: false, reply: "", days: [], invitedDays: [], hasEmail: false, emailAddedAt: null, openedAt: null });
const answer = (id: string, text: string, sort: number) => ({ id, text, textEs: "", answer: "", answerEs: "", shown: false, sort });
const VIEW = { rev: 1, id: "c", title: "Camp", startsOn: "2027-01-25", endsOn: "2027-01-29", days: ["2027-01-25"], coreFrom: null, timezone: "UTC", words: EMPTY_WORDS, desk: EMPTY_DESK_WORDS, people: [person("p1", "Nia"), person("p2", "Tomas")], totals: {}, perDay: {}, runs: [], votes: {}, names: {}, me: "1", host: true, plan: [], answers: [answer("a1", "Where do we sleep?", 1), answer("a2", "What do we eat?", 2)], blocks: [], offers: [], feedback: [], harvest: [], mailReady: false, guestsCanOpen: true };
const down = async () => { throw new CampRefused("The village did not answer.", 502, ""); };

/** What each address answers. A test changes one while the desk is open. */
let answers: Record<string, () => Promise<unknown>>;
const ask = vi.fn(() => false);
const said = vi.spyOn(toast, "success");
const refused = vi.spyOn(toast, "error");
const told = vi.spyOn(toast, "message");
const bar = () => document.querySelector("[data-save-bar]") as HTMLElement;
const write = (label: string, value: string, at = 0) => fireEvent.change(screen.getAllByLabelText(label)[at], { target: { value } });
const edit = (question: string) => fireEvent.click(within(screen.getByText(question).closest("li")!).getByRole("button", { name: "Edit" }));

describe("the camp's desk", () => {
  beforeEach(async () => {
    answers = { "/desk": async () => VIEW, "/desk/private": async () => ({ people: [] }), "/rev": async () => ({ rev: 1 }) };
    sent.mockReset().mockImplementation((_method: string, path: string) => (answers[path] ?? (async () => ({})))());
    for (const one of [ask, said, refused, told]) one.mockClear();
    vi.stubGlobal("confirm", ask);
    Element.prototype.scrollIntoView = vi.fn();
    render(<I18nProvider i18n={i18n}><CampDesk /></I18nProvider>);
    await screen.findByText("Walk the list");
  });
  afterEach(() => { cleanup(); resetUnsavedForTests(); vi.unstubAllGlobals(); });

  it("keeps an open form when the desk cannot be read again after another one saved", async () => {
    fireEvent.click(screen.getByText("Camp settings"));
    write("How the days work", "Slowly");
    edit("Where do we sleep?");
    write("What we say", "In the big house");
    answers["/desk"] = down;
    await act(async () => { fireEvent.submit(screen.getByLabelText("What we say").closest("form")!); });
    await waitFor(() => expect(screen.queryByLabelText("What we say")).toBeNull());
    expect((screen.getByLabelText("How the days work") as HTMLTextAreaElement).value).toBe("Slowly");
    expect(bar().textContent).toContain("1 change not saved yet");
  });

  it("names the one that did not save and keeps it, when the server goes away between two saves", async () => {
    edit("Where do we sleep?");
    edit("What do we eat?");
    write("What we say", "In the big house");
    write("What we say", "Beans", 1);
    let posts = 0;
    answers["/desk"] = down;
    answers["/desk/answers"] = async () => (++posts === 2 ? down() : {});
    fireEvent.click(await within(bar()).findByRole("button", { name: "Save all" }));
    const alert = await within(bar()).findByRole("alert");
    expect(alert.textContent).toContain("What do we eat?");
    expect(alert.textContent).toContain("The village did not answer.");
    expect(refused, "said once, in the bar").not.toHaveBeenCalled();
    expect(screen.getAllByLabelText("What we say").map((el) => (el as HTMLTextAreaElement).value)).toEqual(["Beans"]);
  });

  it("asks again when a person's details arrive after another form was opened and written in", async () => {
    let arrive = (_: unknown) => {};
    answers["/desk/private"] = () => new Promise((ok) => { arrive = ok; });
    fireEvent.click(screen.getByText("Walk the list"));
    fireEvent.click(await screen.findByText("Edit details"));
    fireEvent.click(screen.getByText("Camp settings"));
    write("How the days work", "Slowly");
    await act(async () => arrive({ people: [] }));
    expect(ask).toHaveBeenCalledOnce();
    expect((screen.getByLabelText("How the days work") as HTMLTextAreaElement).value).toBe("Slowly");
  });

  it("asks before a search closes the person being edited", async () => {
    fireEvent.click(screen.getByText("Walk the list"));
    fireEvent.click(await screen.findByText("Edit details"));
    fireEvent.change(await screen.findByLabelText("Role we are exploring"), { target: { value: "Cook" } });
    await waitFor(() => expect(bar()).toBeTruthy());
    write("Find a name or role", "T");
    expect(ask).toHaveBeenCalledOnce();
    expect((screen.getByLabelText("Role we are exploring") as HTMLInputElement).value).toBe("Cook");
  });

  const ANSWERS = VIEW.answers;
  /** The desk as another host has left it, heard of the way the page hears of it: it comes back in front and asks. */
  const hears = async (now: Partial<typeof VIEW>) => {
    answers["/desk"] = async () => ({ ...VIEW, rev: 2, ...now });
    answers["/rev"] = async () => ({ rev: 2 });
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  };

  it("does not say Saved for a question somebody removed while the one before it was sent, and keeps its words", async () => {
    edit("Where do we sleep?");
    edit("What do we eat?");
    write("What we say", "In the big house");
    write("What we say", "Beans", 1);
    let land = (_: unknown) => {};
    answers["/desk/answers"] = () => new Promise((ok) => { land = ok; });
    fireEvent.click(await within(bar()).findByRole("button", { name: "Save all" }));
    await hears({ answers: [ANSWERS[0]] });
    await act(async () => land({}));
    const alert = await within(bar()).findByRole("alert");
    expect(alert.textContent).toBe("1 change did not save.What we tell guests: What do we eat?: It was taken away before it could be saved. Your words are still in its form.");
    expect(said, "the bar speaks for all of them, so the first form says nothing of its own").not.toHaveBeenCalled();
    expect(bar().querySelector("[data-save-bar-status]")!.textContent).not.toMatch(/^Saved/);
    expect(sent.mock.calls.filter(([m]) => m === "POST"), "another host removed it, so it is not put back by itself").toHaveLength(1);
    expect((screen.getByLabelText("What we say") as HTMLTextAreaElement).value).toBe("Beans");
    answers["/desk/answers"] = async () => ({});
    fireEvent.submit(screen.getByLabelText("What we say").closest("form")!);
    await waitFor(() => expect(said, "its own Save says so itself").toHaveBeenCalledWith("Saved."));
    await waitFor(() => expect(sent).toHaveBeenCalledWith("POST", "/desk/answers", expect.objectContaining({ text: "What do we eat?", answer: "Beans", id: undefined })));
  });

  /** Write in both answers. */
  const both = () => { edit("Where do we sleep?"); edit("What do we eat?"); write("What we say", "In the big house"); write("What we say", "Beans", 1); };

  it("no longer counts a question the page has heard is gone, so Save is for the other alone", async () => {
    both();
    await within(bar()).findByText("2 changes not saved yet");
    await hears({ answers: [ANSWERS[0]] });
    expect(within(bar()).getByText("1 change not saved yet")).toBeTruthy();
    fireEvent.click(within(bar()).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getAllByLabelText("What we say")).toHaveLength(1));
    expect(sent.mock.calls.filter(([m]) => m === "POST")).toHaveLength(1);
    expect(screen.getByText(/Somebody removed this question/)).toBeTruthy();
    expect(unsavedCount(), "leaving still asks for the other's words").toBe(1);
  });

  it("offers no Save for a removed question alone, and Ctrl+S never says Saved", async () => {
    edit("What do we eat?");
    write("What we say", "Beans");
    await waitFor(() => expect(bar()).toBeTruthy());
    await hears({ answers: [ANSWERS[0]] });
    expect(bar()).toBeNull();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(sent.mock.calls.filter(([m]) => m === "POST")).toHaveLength(0);
    expect(screen.queryByText(/^Saved\.?$/)).toBeNull();
    expect((screen.getByLabelText("What we say") as HTMLTextAreaElement).value).toBe("Beans");
  });

  it("names a question the server says is gone before the page has heard, and stays until it is read", async () => {
    both();
    let posts = 0;
    answers["/desk/answers"] = async () => { if (++posts === 2) { answers["/desk"] = async () => ({ ...VIEW, rev: 2, answers: [ANSWERS[0]] }); throw new CampRefused("That one is already gone.", 404, "camp.gone"); } return {}; };
    fireEvent.click(await within(bar()).findByRole("button", { name: "Save all" }));
    expect((await within(bar()).findByRole("alert")).textContent).toContain("What do we eat?: That one is already gone.");
    expect(await screen.findByText(/Somebody removed this question/), "the desk was read again behind the refusal").toBeTruthy();
    expect(within(bar()).getByRole("alert")).toBeTruthy();
    expect(within(bar()).getByText("Not everything was saved")).toBeTruthy();
    fireEvent.click(within(bar()).getByRole("button", { name: "Close" }));
    expect(bar()).toBeNull();
  });

  it("tells a refusal before the desk has been read again", async () => {
    edit("What do we eat?");
    write("What we say", "Beans");
    answers["/desk/answers"] = down;
    answers["/desk"] = () => new Promise(() => {});
    fireEvent.click(await within(bar()).findByRole("button", { name: "Save" }));
    expect((await within(bar()).findByRole("alert")).textContent).toContain("The village did not answer.");
    expect(sent.mock.calls.filter(([, path]) => path === "/desk")).toHaveLength(2);
  });

  it("keeps the form of a person somebody removed while they were being edited", async () => {
    fireEvent.click(screen.getByText("Walk the list"));
    fireEvent.click(await screen.findByText("Edit details"));
    fireEvent.change(await screen.findByLabelText("Role we are exploring"), { target: { value: "Cook" } });
    await hears({ people: [VIEW.people[1]] });
    expect((screen.getByLabelText("Role we are exploring") as HTMLInputElement).value).toBe("Cook");
    expect(bar()).toBeTruthy();
  });

  it("takes every guest off the screen when access ends, and leaves only what this person was writing, to copy", async () => {
    answers["/desk/private"] = async () => ({ people: [{ id: "p1", email: "nia@example.test" }] });
    edit("Where do we sleep?");
    write("What we say", "In the big house");
    fireEvent.click(screen.getByText("Walk the list"));
    fireEvent.click(await screen.findByText("Edit details"));
    fireEvent.change(await screen.findByLabelText("Role we are exploring"), { target: { value: "Cook" } });
    expect(screen.getByDisplayValue("Nia")).toBeTruthy();
    answers["/desk"] = async () => { throw new CampRefused("Sign in again.", 401, ""); };
    answers["/rev"] = answers["/desk"];
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(screen.getByText("Sign in again.")).toBeTruthy();
    expect(screen.getByText("In the big house")).toBeTruthy();
    expect(screen.getByText("Cook")).toBeTruthy();
    expect(document.activeElement?.textContent, "brought to the person, wherever on the desk they were").toContain("This was not saved.");
    expect(unsavedCount(), "leaving still asks").toBe(2);
    expect(document.body.textContent).not.toMatch(/Nia|Tomas|What do we eat|example\.test/);
    expect(document.querySelectorAll("input, textarea")).toHaveLength(0);
  });

  const shutOut = async () => { throw new CampRefused("Sign in again.", 401, ""); };

  it("keeps every word on the card when access ends and Save all is pressed, each refusal reading the desk again", async () => {
    both();
    // Each refusal asks for the desk, and the page is drawn again between the two answers.
    const back: ((e: unknown) => void)[] = [];
    answers["/desk"] = () => new Promise((_, no) => { back.push(no); });
    answers["/desk/answers"] = shutOut;
    fireEvent.click(await within(bar()).findByRole("button", { name: "Save all" }));
    await waitFor(() => expect(back).toHaveLength(2));
    for (const no of back) {
      await act(async () => no(new CampRefused("Sign in again.", 401, "")));
      expect(screen.getByText("In the big house")).toBeTruthy();
    }
    expect(screen.getByText("Beans")).toBeTruthy();
  });

  it("keeps the card when readings that were already on their way come back, refused or not", async () => {
    fireEvent.click(screen.getByText("Camp settings"));
    write("How the days work", "Slowly");
    const back: { ok(v: unknown): void; no(e: unknown): void }[] = [];
    answers["/desk"] = () => new Promise((ok, no) => { back.push({ ok, no }); });
    answers["/rev"] = async () => ({ rev: 2 });
    for (let i = 0; i < 3; i++) await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(back).toHaveLength(3);
    const no = new CampRefused("Sign in again.", 401, "");
    await act(async () => back[0].no(no));
    expect(screen.getByText("Slowly")).toBeTruthy();
    await act(async () => back[1].no(no));
    expect(screen.getByText("Slowly"), "a second refusal finds no form, and must not empty the card").toBeTruthy();
    await act(async () => back[2].ok(VIEW));
    expect(screen.getByText("Slowly"), "an answer from before it closed does not open it again").toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Nia|Tomas/);
  });

  it("does not say a form was taken away when the person closed it with their yes during a Save all", async () => {
    both();
    let land = (_: unknown) => {};
    answers["/desk/answers"] = () => new Promise((ok) => { land = ok; });
    fireEvent.click(await within(bar()).findByRole("button", { name: "Save all" }));
    ask.mockReturnValueOnce(true);
    fireEvent.click(within(screen.getAllByLabelText("What we say")[1].closest("form")!).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.getAllByLabelText("What we say")).toHaveLength(1));
    await act(async () => land({}));
    await waitFor(() => expect(bar().textContent).toContain("Saved"));
    expect(within(bar()).queryByRole("alert")).toBeNull();
  });

  it("does not say a form was taken away when its own Save sent it during a Save all", async () => {
    edit("Where do we sleep?");
    edit("What do we eat?");
    write("What we say", "In the big house");
    write("What we say", "Beans", 1);
    let land = (_: unknown) => {};
    let posts = 0;
    answers["/desk/answers"] = () => (++posts === 1 ? new Promise((ok) => { land = ok; }) : Promise.resolve({}));
    fireEvent.click(await within(bar()).findByRole("button", { name: "Save all" }));
    await act(async () => { fireEvent.submit(screen.getAllByLabelText("What we say")[1].closest("form")!); });
    await waitFor(() => expect(screen.getAllByLabelText("What we say")).toHaveLength(1));
    await act(async () => land({}));
    await waitFor(() => expect(bar().textContent).toContain("Saved"));
    expect(within(bar()).queryByRole("alert")).toBeNull();
    expect(posts).toBe(2);
  });

  it("sends only what was changed about a person, and about an answer", async () => {
    edit("Where do we sleep?");
    write("What we say", "In the big house");
    fireEvent.click(await within(bar()).findByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent).toHaveBeenCalledWith("POST", "/desk/answers", { id: "a1", answer: "In the big house" }));
    fireEvent.click(screen.getByText("Walk the list"));
    fireEvent.click(await screen.findByText("Edit details"));
    fireEvent.change(await screen.findByLabelText("Role we are exploring"), { target: { value: "Cook" } });
    fireEvent.click(await within(bar()).findByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent).toHaveBeenCalledWith("PATCH", "/desk/people/p1", { role: "Cook" }));
  });

  it.each([["a button under the head", () => fireEvent.click(screen.getByText("Add a person"))], ["the walk", () => fireEvent.click(screen.getByText("Walk the list"))]])("asks before %s closes a form with unsaved words", async (_, go) => {
    fireEvent.click(screen.getByText("Camp settings"));
    write("How the days work", "Slowly");
    await waitFor(() => expect(bar()).toBeTruthy());
    go();
    expect(ask).toHaveBeenCalledOnce();
    expect((screen.getByLabelText("How the days work") as HTMLTextAreaElement).value).toBe("Slowly");
  });

  it.each([["a step", () => fireEvent.click(within(screen.getByRole("group", { name: "Steps" })).getAllByRole("button")[1])], ["the filter", () => fireEvent.change(screen.getByLabelText(/Show by role proposal/), { target: { value: "lead:" } })]])("asks before %s closes the person being edited", async (_, go) => {
    fireEvent.click(screen.getByText("Walk the list"));
    fireEvent.click(await screen.findByText("Edit details"));
    fireEvent.change(await screen.findByLabelText("Role we are exploring"), { target: { value: "Cook" } });
    await waitFor(() => expect(bar()).toBeTruthy());
    go();
    expect(ask).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Role we are exploring")).toBeTruthy();
  });

  it("holds a new question still while it is sent, and never adds it twice when a voice adds words late", async () => {
    let land = (_: unknown) => {};
    answers["/desk/answers"] = () => new Promise((ok) => { land = ok; });
    fireEvent.click(screen.getByText("Add a question"));
    write("What guests ask", "Is there wifi?");
    const form = screen.getByLabelText("What guests ask").closest("form")!;
    fireEvent.submit(form);
    await waitFor(() => expect(form.hasAttribute("inert")).toBe(true));
    write("What we say", "said late");
    await act(async () => land({}));
    expect(screen.queryByLabelText("What guests ask")).toBeNull();
    expect(sent.mock.calls.filter(([m]) => m === "POST")).toHaveLength(1);
    expect(told, "the late words are not in it, and the person hears so").toHaveBeenCalledOnce();
  });

  describe("the email to everyone who is ready (the lead, 31 Dec 2026)", () => {
    const guest = (id: string, name: string, more: object = {}) => ({ ...person(id, name), decision: "invite", hasEmail: true, ...more });
    const PEOPLE = [guest("g1", "Gale"), guest("g2", "Finn"), guest("g3", "Ivy", { hasEmail: false }), guest("g4", "Sol", { emailed: true }), guest("g5", "Bay", { reply: "coming" }), guest("g6", "Wren", { decision: "wait" }), guest("g7", "Ash", { emailUnsure: true }), guest("g8", "Lake"), guest("g9", "Moss", { group: "core", decision: "" }), person("p1", "Nia")];
    const at = (people: object[], more: object = {}) => ({ ...VIEW, people, mailReady: true, desk: { ...EMPTY_DESK_WORDS, subject: "Save the dates", message: "Hi {name}, come: {link}" }, ...more });
    const open = async (view: object) => {
      cleanup();
      answers["/desk"] = async () => view;
      render(<I18nProvider i18n={i18n}><CampDesk /></I18nProvider>);
      await screen.findByText("Walk the list");
    };
    const door = () => screen.queryByRole("button", { name: "Send the email to everyone" });
    const mails = () => sent.mock.calls.filter(([, path]) => String(path).endsWith("/send"));

    it("is there for a host with an email to send and somebody ready for it, and for nobody else", async () => {
      for (const [view, there] of [[at(PEOPLE), true], [at(PEOPLE, { host: false }), false], [at(PEOPLE, { mailReady: false }), false], [at(PEOPLE, { desk: EMPTY_DESK_WORDS }), false], [at(PEOPLE.slice(2, 7)), false]] as const) {
        await open(view);
        expect(!!door()).toBe(there);
      }
    });

    it("names who it goes to, leaves out who is taken out, and sends one after another through the walk's own door", async () => {
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      const panel = screen.getByRole("region", { name: "Send the email to everyone who is ready" });
      expect(within(panel).getAllByRole("checkbox").map((x) => x.closest("label")!.textContent)).toEqual(["Gale", "Finn", "Lake", "Moss"]);
      for (const left of ["No yes yet: Nia.", "No email on file: Ivy.", "Started and never confirmed: Ash.", "Already had it: Sol."]) expect(panel.textContent).toContain(left);
      expect(panel.textContent).toContain("Hi Gale, come: (their own link)");
      fireEvent.click(within(panel).getByRole("checkbox", { name: "Finn" }));
      let [on, most] = [0, 0];
      for (const id of ["g1", "g8", "g9"]) answers[`/desk/people/${id}/send`] = async () => { most = Math.max(most, ++on); await new Promise((r) => setTimeout(r, 5)); on--; if (id === "g8") throw new CampRefused("They asked this village for no email.", 409, "camp.stopped"); return {}; };
      const button = within(panel).getByRole("button", { name: "Send to 3 people now" });
      fireEvent.click(button);
      fireEvent.click(button);
      answers["/desk"] = async () => at(PEOPLE.map((p) => (["g1", "g9"].includes(p.id) ? { ...p, emailed: true } : p)));
      await waitFor(() => expect(within(panel).getByRole("status").textContent).toContain("Sent to 2 of 3"), { timeout: 5000 });
      expect(mails()).toEqual(["g1", "g8", "g9"].map((id) => ["POST", `/desk/people/${id}/send`, { again: false }]));
      expect(most, "never two at once").toBe(1);
      expect(within(panel).getByRole("status").textContent).toContain("Lake: They asked this village for no email.");
      expect(within(panel).getAllByRole("checkbox").map((x) => x.closest("label")!.textContent), "who has had it is gone from the list").toEqual(["Finn", "Lake"]);
    });

    it("stops when told to, when another form opens over it, and when the next would fail the same way", async () => {
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      fireEvent.click(screen.getByRole("button", { name: "Send to 4 people now" }));
      fireEvent.click(screen.getByRole("button", { name: "Stop after this one" }));
      /** The end, said under the buttons: while it runs, the count stands on the button. */
      const over = (words: string) => waitFor(() => expect(screen.getAllByRole("status").map((x) => x.textContent).join(" ")).toContain(words), { timeout: 3000 });
      await over("Sent to 1 of 4");
      expect(mails()).toHaveLength(1);

      sent.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Send to 4 people now" }));
      fireEvent.click(screen.getByText("Camp settings"));
      await waitFor(() => expect(told).toHaveBeenCalledWith("Sent to 1 of 4"), { timeout: 3000 });
      expect(mails()).toHaveLength(1);

      sent.mockClear();
      answers["/desk/people/g1/send"] = async () => { throw new CampRefused("That's a lot of email in an hour.", 429, "camp.tooMuchMail"); };
      fireEvent.click(door()!);
      fireEvent.click(screen.getByRole("button", { name: "Send to 4 people now" }));
      await over("Sent to 0 of 4");
      expect(mails()).toHaveLength(1);
      await over("Gale: That's a lot of email in an hour.");
    });
  });
});
