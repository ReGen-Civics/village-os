// @vitest-environment jsdom
/** The camp's desk never closes a form with unsaved words in it unasked: not when the server stumbles, and not for another form. */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { EMPTY_DESK_WORDS, EMPTY_WORDS } from "@shared/camp";
import { CampRefused } from "@/components/camp/campApi";
import { resetUnsavedForTests } from "@/lib/unsavedChanges";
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
const bar = () => document.querySelector("[data-save-bar]") as HTMLElement;
const write = (label: string, value: string, at = 0) => fireEvent.change(screen.getAllByLabelText(label)[at], { target: { value } });
const edit = (question: string) => fireEvent.click(within(screen.getByText(question).closest("li")!).getByRole("button", { name: "Edit" }));

describe("the camp's desk", () => {
  beforeEach(async () => {
    answers = { "/desk": async () => VIEW, "/desk/private": async () => ({ people: [] }), "/rev": async () => ({ rev: 1 }) };
    sent.mockReset().mockImplementation((_method: string, path: string) => (answers[path] ?? (async () => ({})))());
    ask.mockClear();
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
});
