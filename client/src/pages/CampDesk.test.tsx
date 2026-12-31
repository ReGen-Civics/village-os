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
import "@/lib/pageLocation";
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

/** The page comes back in front of somebody and asks whether anything moved. The desk starts listening a moment after it is drawn, so this waits until it has asked. */
const comesBack = async () => {
  const asks = () => sent.mock.calls.filter(([, path]) => String(path).startsWith("/rev")).length;
  const before = asks();
  await waitFor(() => { document.dispatchEvent(new Event("visibilitychange")); expect(asks()).toBeGreaterThan(before); });
  await act(async () => {});
};

describe("the camp's desk", () => {
  beforeEach(async () => {
    answers = { "/desk": async () => VIEW, "/desk/private": async () => ({ people: [] }), "/rev": async () => ({ rev: 1 }) };
    sent.mockReset().mockImplementation((_method: string, path: string) => (answers[path.split("?")[0]] ?? (async () => ({})))());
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
    await comesBack();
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
    // The form leaves the page a moment before React has tidied up after it.
    await waitFor(() => expect(unsavedCount(), "leaving still asks for the other's words").toBe(1));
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
    await comesBack();
    expect(screen.getByText("Sign in again.")).toBeTruthy();
    expect(screen.getByText("In the big house")).toBeTruthy();
    expect(screen.getByText("Cook")).toBeTruthy();
    expect(document.activeElement?.textContent, "brought to the person, wherever on the desk they were").toContain("This may not have been saved.");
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
    for (let i = 0; i < 3; i++) await comesBack();
    expect(back).toHaveLength(3);
    const no = new CampRefused("Sign in again.", 401, "");
    await act(async () => back[0].no(no));
    expect(screen.getByText("Slowly")).toBeTruthy();
    await act(async () => back[1].no(no));
    expect(screen.getByText("Slowly"), "a second refusal finds no form, and must not empty the card").toBeTruthy();
    await act(async () => back[2].ok(VIEW));
    expect(screen.getByText("Slowly"), "a yes does not open the desk over the card").toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Nia|Tomas/);
    answers["/desk"] = async () => VIEW;
    ask.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "Open the desk again" }));
    expect(await screen.findByText("Walk the list")).toBeTruthy();
    expect(screen.queryByText("Slowly"), "the old words went with the person's yes").toBeNull();
    write("Where it is", "River");
    answers["/desk"] = shutOut;
    answers["/rev"] = shutOut;
    await comesBack();
    expect(await screen.findByText("River")).toBeTruthy();
    expect(screen.queryByText("Slowly"), "and do not come back on the next card").toBeNull();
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

  it("lets an older refusal go when a newer reading has been drawn", async () => {
    const back: { ok(v: unknown): void; no(e: unknown): void }[] = [];
    answers["/desk"] = () => new Promise((ok, no) => { back.push({ ok, no }); });
    answers["/rev"] = async () => ({ rev: 2 });
    for (let i = 0; i < 2; i++) await comesBack();
    await act(async () => back[1].ok(VIEW));
    await act(async () => back[0].no(new CampRefused("Sign in again.", 401, "")));
    expect(screen.getByText("Walk the list")).toBeTruthy();
  });

  it("asks as the desk, and closes when the desk is no longer this person's", async () => {
    await hears({});
    expect(sent).toHaveBeenCalledWith("GET", "/rev?desk=1");
    const no = async () => { throw new CampRefused("This desk is for the people planning the camp.", 403, "camp.deskDoor"); };
    answers["/desk"] = no;
    answers["/rev"] = no;
    await comesBack();
    await waitFor(() => expect(screen.queryByText("Walk the list")).toBeNull());
    expect(document.body.textContent).not.toMatch(/Nia|Tomas/);
  });

  it("holds the bar's buttons while a form sends itself, so Discard never says it took back what was saved", async () => {
    both();
    let land = (_: unknown) => {};
    answers["/desk/answers"] = () => new Promise((ok) => { land = ok; });
    fireEvent.submit(screen.getAllByLabelText("What we say")[0].closest("form")!);
    await waitFor(() => expect((within(bar()).getByRole("button", { name: "Discard" }) as HTMLButtonElement).disabled).toBe(true));
    await act(async () => land({}));
    await waitFor(() => expect((within(bar()).getByRole("button", { name: "Discard" }) as HTMLButtonElement).disabled).toBe(false));
  });

  it("puts a day's words on the bar, and keeps and names the day that was refused", async () => {
    write("Monday", "Arrive and rest ");
    fireEvent.click(await within(bar()).findByRole("button", { name: /1 change/ }));
    expect(document.querySelector("[data-save-bar-list]")!.textContent).toContain("The shape of the weekMondayWas: emptyNow: Arrive and rest");
    answers["/desk/days/2027-01-25"] = down;
    fireEvent.click(within(bar()).getByRole("button", { name: "Save" }));
    expect((await within(bar()).findByRole("alert")).textContent).toContain("Monday: The village did not answer.");
    expect((screen.getByLabelText("Monday") as HTMLTextAreaElement).value).toBe("Arrive and rest ");
    answers["/desk/days/2027-01-25"] = async () => ({});
    answers["/desk"] = async () => ({ ...VIEW, plan: [{ day: "2027-01-25", text: "Arrive and rest", textEs: "" }] });
    fireEvent.click(within(bar()).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(unsavedCount()).toBe(0));
    expect(sent).toHaveBeenCalledWith("PUT", "/desk/days/2027-01-25", { text: "Arrive and rest" });
  });

  it("does not save a settings form over a camp somebody else has started since", async () => {
    fireEvent.click(screen.getByText("Camp settings"));
    write("How the days work", "Slowly");
    await waitFor(() => expect(bar()).toBeTruthy());
    await hears({ id: "c2", title: "The next camp" });
    expect(await screen.findByText(/Another camp has started since you opened this/)).toBeTruthy();
    expect(bar()).toBeNull();
    expect((screen.getByLabelText("How the days work") as HTMLTextAreaElement).value).toBe("Slowly");
    expect((within(screen.getByLabelText("How the days work").closest("form")!).getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks before the browser's Back leaves unsaved words, and stays on a no", async () => {
    window.history.replaceState({}, "", "/roles");
    window.dispatchEvent(new Event("replaceState"));
    window.history.pushState({}, "", "/camp/admin");
    window.dispatchEvent(new Event("pushState"));
    const router = vi.fn();
    window.addEventListener("popstate", router);
    fireEvent.click(screen.getByText("Camp settings"));
    write("How the days work", "Slowly");
    await waitFor(() => expect(unsavedCount()).toBe(1));
    await act(async () => { window.history.back(); await new Promise((r) => setTimeout(r, 50)); });
    expect(ask).toHaveBeenCalledOnce();
    expect(router, "nobody else heard of it").not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/camp/admin");
    ask.mockReturnValueOnce(true);
    await act(async () => { window.history.back(); await new Promise((r) => setTimeout(r, 50)); });
    expect(window.location.pathname).toBe("/roles");
    expect(router).toHaveBeenCalledOnce();
    window.removeEventListener("popstate", router);
  });
});
