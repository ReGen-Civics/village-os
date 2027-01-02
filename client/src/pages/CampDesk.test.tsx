// @vitest-environment jsdom
/**
 * The camp's desk never closes a form with unsaved words in it unasked: not when the server stumbles, and not for another
 * form. And the camp's open link: a host's block on the desk, and how the guests' page takes the link from its address.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { EMPTY_DESK_WORDS, EMPTY_WORDS } from "@shared/camp";
import { CampRefused } from "@/components/camp/campApi";
import { resetUnsavedForTests, unsavedCount } from "@/lib/unsavedChanges";
import { toast } from "sonner";
import Camp from "./Camp";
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
    const PEOPLE = [guest("g1", "Gale"), guest("g2", "Finn"), guest("g3", "Ivy", { hasEmail: false }), guest("g4", "Sol", { emailed: true }), guest("g5", "Bay", { reply: "coming" }), guest("g6", "Wren", { decision: "wait" }), guest("g7", "Ash", { emailUnsure: true }), guest("g8", "Lake"), guest("g10", "Came by the link", { invited: true, invitedBy: "open-link" }), guest("g9", "Moss", { group: "core", decision: "" }), person("p1", "Nia")];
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

    const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    const ticked = () => screen.getAllByRole("checkbox").filter((x) => x.closest("[aria-labelledby=send-all-h]")).map((x) => `${(x as HTMLInputElement).checked ? "+" : "-"}${x.closest("label")!.textContent}`);
    /** What stands under the heading: the end of a run, and whom it did not reach. */
    const says = (words: string) => waitFor(() => expect(screen.getAllByRole("status").map((x) => x.textContent).join(" ")).toContain(words), { timeout: 5000 });
    const read = { again: false, subject: "Save the dates", message: "Hi {name}, come: {link}" };
    const no = (words: string, status: number, code: string) => async () => { throw new CampRefused(words, status, code); };

    it("names who it goes to, leaves out who is taken out, and sends one after another through the walk's own door", async () => {
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      const panel = screen.getByRole("region", { name: "Send the email to everyone who is ready" });
      expect(ticked()).toEqual(["+Gale", "+Finn", "+Lake", "+Moss"]);
      for (const out of ["No yes yet: Nia.", "No email on file: Ivy.", "Started and never confirmed: Ash.", "Already had it: Sol.", "Already answered, or came by the open link: Bay and Came by the link.", "Save the dates", "Hi Gale, come: (their own link)"]) expect(panel.textContent).toContain(out);
      fireEvent.click(within(panel).getByRole("checkbox", { name: "Finn" }));
      let [on, most] = [0, 0];
      for (const id of ["g1", "g8", "g9"]) answers[`/desk/people/${id}/send`] = async () => { most = Math.max(most, ++on); await new Promise((r) => setTimeout(r, 5)); on--; if (id === "g8") return no("They asked this village for no email.", 409, "camp.stopped")(); return {}; };
      const button = within(panel).getByRole("button", { name: "Send to 3 people now" });
      fireEvent.click(button);
      fireEvent.click(button);
      answers["/desk"] = async () => at(PEOPLE.map((p) => (["g1", "g9"].includes(p.id) ? { ...p, emailed: true } : p)));
      const shown = vi.fn();
      HTMLElement.prototype.scrollIntoView = shown;
      await says("Sent to 2 of 3");
      await waitFor(() => expect(shown.mock.contexts, "the result is brought into view").toContain(within(panel).getByRole("heading", { name: "Send the email to everyone who is ready" })));
      expect(mails()).toEqual(["g1", "g8", "g9"].map((id) => ["POST", `/desk/people/${id}/send`, read]));
      expect(most, "never two at once").toBe(1);
      await says("Lake: They asked this village for no email.");
    });

    it("is one run for one press: Stop says it is stopping, and what stands after it sends to nobody", async () => {
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      press("Send to 4 people now");
      press("Stop after this one");
      expect((screen.getByRole("button", { name: "Stopping" }) as HTMLButtonElement).disabled).toBe(true);
      answers["/desk"] = async () => at(PEOPLE.map((p) => (p.id === "g1" ? { ...p, emailed: true } : p)));
      await says("Sent to 1 of 4");
      await says("Not written to yet: Finn, Lake and Moss. Open this again to send to them.");
      expect(screen.queryByRole("button", { name: /^Send to \d/ })).toBeNull();
      press("Close");
      fireEvent.click(door()!);
      expect(ticked()).toEqual(["+Finn", "+Lake", "+Moss"]);
      expect(mails()).toHaveLength(1);
    });

    it("stops when another form opens over it, and when the next would fail the same way", async () => {
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      press("Send to 4 people now");
      fireEvent.click(screen.getByText("Camp settings"));
      await waitFor(() => expect(told).toHaveBeenCalledWith("Sent to 1 of 4"), { timeout: 3000 });
      expect(mails()).toHaveLength(1);
      for (const [words, status, code] of [["That's a lot of email in an hour.", 429, "camp.tooMuchMail"], ["The email has changed since you read it.", 409, "camp.emailMoved"]] as const) {
        sent.mockClear();
        answers["/desk/people/g1/send"] = no(words, status, code);
        fireEvent.click(door()!);
        press("Send to 4 people now");
        await says("Sent to 0 of 4");
        await says(`Gale: ${words}`);
        expect(mails()).toHaveLength(1);
        press("Close");
      }
    });

    it("goes on past one press that got no answer, and stops at two in a row, so the rest stay ready", async () => {
      const unsure = no("We don't know whether it went.", 409, "camp.sendUnsure");
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      answers["/desk/people/g1/send"] = answers["/desk/people/g8/send"] = unsure;
      press("Send to 4 people now");
      await says("Sent to 2 of 4");
      expect(mails(), "one alone may be another host's press").toHaveLength(4);
      cleanup();
      sent.mockClear();
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      answers["/desk/people/g2/send"] = unsure;
      answers["/desk"] = async () => at(PEOPLE.map((p) => (["g1", "g2"].includes(p.id) ? { ...p, emailUnsure: true } : p)));
      press("Send to 4 people now");
      await says("Sent to 0 of 4");
      await says("Not written to yet: Lake and Moss.");
      expect(mails()).toHaveLength(2);
    });

    it("never says it did not reach somebody it did, by a lost answer or by another host's press", async () => {
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      answers["/desk/people/g1/send"] = no("They have had this email. Press send again to send it once more.", 409, "camp.alreadySent");
      answers["/desk/people/g2/send"] = no("That did not reach the village.", 0, "");
      answers["/desk"] = async () => at(PEOPLE.map((p) => (p.id === "g1" ? { ...p, emailed: true } : p)));
      press("Send to 4 people now");
      await says("Finn: No answer came back, so we don't know.");
      expect(screen.getByRole("region", { name: "Send the email to everyone who is ready" }).textContent).not.toContain("Press send again");
      expect(mails(), "and out of reach, it goes no further").toHaveLength(2);
      cleanup();
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      answers["/desk"] = async () => at(PEOPLE.map((p) => (["g1", "g2"].includes(p.id) ? { ...p, emailed: true } : p)));
      press("Send to 4 people now");
      await says("Not written to yet: Lake and Moss.");
      expect(screen.queryByText("It did not go to:"), "the answer was lost and the email was not").toBeNull();
    });

    it("sends the email as it stood when the names were read, though another host changed it and the desk read it again", async () => {
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      answers["/desk"] = async () => ({ ...at([...PEOPLE, guest("g11", "Ona")], { rev: 2 }), desk: { ...EMPTY_DESK_WORDS, subject: "Half written", message: "Hello {link}" } });
      answers["/rev"] = async () => ({ rev: 2 });
      fireEvent(document, new Event("visibilitychange"));
      await waitFor(() => expect(ticked()).toContain("-Ona"));
      expect(screen.queryByText("Half written")).toBeNull();
      answers["/desk/people/g1/send"] = no("The email has changed since you read it.", 409, "camp.emailMoved");
      press("Send to 4 people now");
      await says("Sent to 0 of 4");
      expect(mails()).toEqual([["POST", "/desk/people/g1/send", read]]);
    });

    it("ticks nobody who joined the list after it was read, and skips somebody who answered meanwhile", async () => {
      await open(at(PEOPLE));
      fireEvent.click(door()!);
      /** The page comes back to the front, and reads the desk again because its number moved. */
      const reads = (people: object[], rev: number) => { answers["/desk"] = async () => at(people, { rev }); answers["/rev"] = async () => ({ rev }); fireEvent(document, new Event("visibilitychange")); };
      const joined = PEOPLE.map((p) => (p.id === "p1" ? guest("p1", "Nia") : p));
      reads(joined, 2);
      await waitFor(() => expect(ticked()).toEqual(["+Gale", "+Finn", "+Lake", "+Moss", "-Nia"]));
      press("Send to 4 people now");
      reads(joined.map((p) => (p.id === "g8" ? { ...p, reply: "cant" } : p)), 3);
      await says("Sent to 3 of 4");
      expect(mails().map(([, path]) => String(path).split("/")[3])).toEqual(["g1", "g2", "g9"]);
    });
  });
});

describe("the camp's open link (the lead, 31 Dec 2026)", () => {
  const LINK = "https://village.example.test/camp#join=the-secret";
  const JOINED = { ...person("p3", "Ivo"), decision: "invite", invited: true, invitedBy: "open-link", invitedAt: "2027-01-05T12:00:00Z", hasEmail: true };
  const copied = vi.fn(async () => {});
  const desk = async (view: object) => {
    answers = { "/desk": async () => ({ ...VIEW, ...view }), "/desk/private": async () => ({ people: [] }), "/rev": async () => ({ rev: 1 }) };
    sent.mockReset().mockImplementation((_method: string, path: string) => (answers[path] ?? (async () => ({})))());
    render(<I18nProvider i18n={i18n}><CampDesk /></I18nProvider>);
    await screen.findByText("Walk the list");
  };
  const block = () => screen.queryByRole("region", { name: "An open link" });
  const asked = () => sent.mock.calls.filter(([, path]) => path === "/desk/open-link").map(([m]) => m);
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2027-01-10T12:00:00Z"), toFake: ["Date"] });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copied } });
    copied.mockClear();
    said.mockClear();
  });
  afterEach(() => { cleanup(); resetUnsavedForTests(); vi.useRealTimers(); });

  it("is closed until a host opens it, says what it does, and is copied whole", async () => {
    await desk({ openLink: "" });
    expect(block()!.textContent).toContain("Whoever has it can add themselves to the guest list and read the camp's page. They prove their email with a code first, and up to 60 people can come by it.");
    expect(within(block()!).queryByRole("button", { name: "Copy the link" })).toBeNull();
    answers["/desk"] = async () => ({ ...VIEW, openLink: LINK, people: [...VIEW.people, JOINED] });
    fireEvent.click(within(block()!).getByRole("button", { name: "Open a link" }));
    await waitFor(() => expect(asked()).toEqual(["POST"]));
    fireEvent.click(await within(block()!).findByRole("button", { name: "Copy the link" }));
    await waitFor(() => expect(copied).toHaveBeenCalledWith(LINK));
    expect(within(block()!).getByText("1 person came by it.")).toBeTruthy();
  });

  it("is closed only after it is asked twice", async () => {
    await desk({ openLink: LINK });
    fireEvent.click(within(block()!).getByRole("button", { name: "Close it" }));
    expect(asked()).toEqual([]);
    fireEvent.click(within(block()!).getByRole("button", { name: "Yes, close it" }));
    await waitFor(() => expect(asked()).toEqual(["DELETE"]));
  });

  it("is not on a planner's desk, nor on the desk of a camp that is over", async () => {
    await desk({ host: false });
    expect(block()).toBeNull();
    cleanup();
    await desk({ openLink: "", startsOn: "2027-01-02", endsOn: "2027-01-06" });
    expect(block()).toBeNull();
  });

  it("marks who came by it, asks nobody to invite them, and says how to keep one out before a host removes them", async () => {
    await desk({ openLink: LINK, people: [JOINED] });
    expect(screen.getByText("Came by the open link, 5 Jan")).toBeTruthy();
    expect(screen.getByText("Invited. Waiting on their days.")).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /Personal invite sent/ })).toBeNull();
    fireEvent.click(screen.getByText("Walk the list"));
    expect(screen.getByText("Came by the open link, 5 Jan")).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /Personal invite sent/ })).toBeNull();
    fireEvent.click(await screen.findByText("Edit details"));
    fireEvent.click(within((await screen.findByLabelText("Role we are exploring")).closest("form")!).getByRole("button", { name: "Remove" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("While the open link is open, they can add themselves again. To keep them out, set their decision to No.");
  });

  it("opens the door with two fields, and takes the secret out of the address", async () => {
    sent.mockReset().mockImplementation(async (_m: string, path: string) => (path === "/door" ? { title: "Fireside Camp", line: "", inside: false, desk: false, camp: true, mail: true } : {}));
    window.history.replaceState(null, "", "/camp#join=the-secret");
    render(<I18nProvider i18n={i18n}><Camp /></I18nProvider>);
    fireEvent.change(await screen.findByLabelText("Your first name"), { target: { value: "Ivo" } });
    expect(window.location.href).not.toContain("the-secret");
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "ivo@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Send me a code" }));
    await waitFor(() => expect(sent).toHaveBeenCalledWith("POST", "/join", { key: "the-secret", name: "Ivo", email: "ivo@example.test", lang: "en" }));
    window.history.replaceState(null, "", "/");
  });
});

describe("once the email has gone, and who has no address for it", () => {
  const SEND = "Send the email to everyone";
  const HAD = "Who has had the email";
  const guest = (id: string, name: string, more: object = {}) => ({ ...person(id, name), decision: "invite", hasEmail: true, emailed: true, ...more });
  const bare = (id: string, name: string, more: object = {}) => guest(id, name, { hasEmail: false, emailed: false, ...more });
  const FINN = bare("n2", "Finn");
  const IVY = bare("n3", "Ivy");
  /** Everybody with an address has had it. Finn and Ivy have a yes and no address, and each of the others has a reason not to be asked for one. */
  const AFTER = [guest("n1", "Gale"), FINN, IVY, bare("n4", "Bay", { reply: "coming" }), bare("n5", "Lake", { emailed: true }), bare("n6", "Ash", { emailUnsure: true }), bare("n7", "Moss", { invited: true, invitedBy: "open-link" }), bare("n8", "Wren", { decision: "wait" }), bare("n9", "Sol", { decision: "" })];
  const at = (people: object[], more: object = {}) => ({ ...VIEW, people, mailReady: true, desk: { ...EMPTY_DESK_WORDS, subject: "Save the dates", message: "Hi {name}, come: {link}" }, ...more });
  const open = async (view: object) => {
    cleanup();
    answers["/desk"] = async () => view;
    render(<I18nProvider i18n={i18n}><CampDesk /></I18nProvider>);
    await screen.findByText("Walk the list");
  };
  const button = (name: string) => screen.queryByRole("button", { name });
  const doors = () => [SEND, HAD].filter(button);
  const line = () => screen.queryByRole("group", { name: "No email address yet:" });
  const asked = () => within(line()!).getAllByRole("button").map((x) => x.textContent);
  const HINT = "Press a name to add one. Once it is saved, they join the email.";
  beforeEach(() => {
    answers = { "/desk/private": async () => ({ people: [{ id: "n1", email: "gale@example.test" }, { id: "n3", email: "" }] }), "/rev": async () => ({ rev: 1 }) };
    sent.mockReset().mockImplementation((_method: string, path: string) => (answers[path] ?? (async () => ({})))());
    ask.mockClear();
    vi.stubGlobal("confirm", ask);
  });
  afterEach(() => { cleanup(); resetUnsavedForTests(); vi.unstubAllGlobals(); });

  it("keeps the email's door for a host while somebody has a yes, by one of its two names", async () => {
    for (const [view, name] of [
      [at([...AFTER, guest("n10", "Ona", { emailed: false })]), [SEND]],
      [at(AFTER), [HAD]],
      [at([FINN]), [HAD]],
      [at(AFTER.slice(7)), []],
      [at([]), []],
      [at(AFTER, { host: false }), []],
      [at(AFTER, { mailReady: false }), []],
      [at(AFTER, { desk: { ...EMPTY_DESK_WORDS, message: "Hi" } }), []],
      [at(AFTER, { desk: { ...EMPTY_DESK_WORDS, subject: "Hi" } }), []],
    ] as const) {
      await open(view);
      expect(doors()).toEqual(name);
    }
  });

  it("opens the same panel once everybody has had it, which says who did and who was left out, and sends to nobody", async () => {
    await open(at(AFTER));
    fireEvent.click(button(HAD)!);
    const panel = screen.getByRole("region", { name: "Send the email to everyone who is ready" });
    for (const words of ["Everyone with a yes and an email address has had it.", "Already had it: Gale and Lake.", "No email on file: Finn and Ivy.", "Started and never confirmed: Ash."]) expect(panel.textContent).toContain(words);
    expect(within(panel).queryByRole("button", { name: /^Send to/ })).toBeNull();
    expect(button(HAD)!.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(button(HAD)!);
    expect(screen.queryByRole("region", { name: "Send the email to everyone who is ready" })).toBeNull();
  });

  it("names on the desk itself who has a yes and no address, and nobody who needs none", async () => {
    await open(at(AFTER));
    expect(asked()).toEqual(["Finn", "Ivy"]);
    expect(line()!.textContent).toContain(HINT);
    await open(at(AFTER, { mailReady: false }));
    expect(asked(), "an address is worth having before the email can go").toEqual(["Finn", "Ivy"]);
    expect(line()!.textContent, "and nothing says they join an email that can't be sent").not.toContain(HINT);
  });

  it("has no such line when nobody is missing one, nor for a planner who is not a host", async () => {
    await open(at(AFTER.filter((p) => p !== FINN && p !== IVY)));
    expect(line()).toBeNull();
    await open(at(AFTER, { host: false }));
    expect(line()).toBeNull();
  });

  it("opens the details of the person whose name is pressed, and asks first when another form has unsaved words", async () => {
    await open(at(AFTER));
    fireEvent.click(screen.getByText("Camp settings"));
    write("How the days work", "Slowly");
    await waitFor(() => expect(bar()).toBeTruthy());
    const press = () => act(async () => { fireEvent.click(within(line()!).getByRole("button", { name: "Ivy" })); });
    await press();
    expect(ask).toHaveBeenCalledOnce();
    expect((screen.getByLabelText("How the days work") as HTMLTextAreaElement).value).toBe("Slowly");
    ask.mockReturnValueOnce(true);
    await press();
    expect(ask, "one yes is enough").toHaveBeenCalledTimes(2);
    expect(screen.getByRole("heading", { name: "Edit details" })).toBeTruthy();
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Ivy");
    await act(async () => { fireEvent.click(within(line()!).getByRole("button", { name: "Finn" })); });
    expect((screen.getByLabelText("Name") as HTMLInputElement).value, "and from there the next one's").toBe("Finn");
  });

  it("brings the send back with only them on it, once an address is saved", async () => {
    await open(at(AFTER));
    await act(async () => { fireEvent.click(within(line()!).getByRole("button", { name: "Ivy" })); });
    write("Email", "ivy@example.test");
    answers["/desk"] = async () => at(AFTER.map((p) => (p === IVY ? { ...p, hasEmail: true } : p)));
    fireEvent.submit(screen.getByLabelText("Email").closest("form")!);
    await waitFor(() => expect(doors()).toEqual([SEND]));
    expect(sent).toHaveBeenCalledWith("PATCH", "/desk/people/n3", { email: "ivy@example.test" });
    expect(asked()).toEqual(["Finn"]);
    fireEvent.click(button(SEND)!);
    const panel = screen.getByRole("region", { name: "Send the email to everyone who is ready" });
    expect(within(panel).getAllByRole("checkbox").map((x) => [x.closest("label")!.textContent, (x as HTMLInputElement).checked])).toEqual([["Ivy", true]]);
    expect(within(panel).getByRole("button", { name: "Send to 1 person now" })).toBeTruthy();
    expect(sent.mock.calls.filter(([, path]) => String(path).endsWith("/send")), "opening it sends nothing").toEqual([]);
  });
});
