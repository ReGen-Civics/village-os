// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { EMPTY_DESK_WORDS, EMPTY_RSVP, EMPTY_WORDS, LIMITS, type CampRsvp, type DeskView, type GuestView } from "@shared/camp";
import SaveBar from "@/components/SaveBar";
import Around from "./Around";
import Board from "./Board";
import CampDoorPanel from "./CampDoorPanel";
import { CampRefused, type DoorView } from "./campApi";
import ForHosts from "./desk/ForHosts";
import Practical from "./Practical";
import SettingsForm, { BringIn } from "./desk/SettingsForm";
import PersonForm from "./desk/PersonForm";
import { DeskForm } from "./desk/DeskForm";
import { unsavedCount } from "@/lib/unsavedChanges";
import YourDays from "./YourDays";
import YourEmail from "./YourEmail";
import { AskTwice, Choices, Form, useFields, Photos } from "./parts";

const sent = vi.hoisted(() => vi.fn(async () => ({ added: 39, updated: 0, filled: 0 })));
vi.mock("./campApi", async (real) => ({ ...((await real()) as object), campCall: sent, whyNot: (e: Error) => e.message }));

i18n.load("en", {});
i18n.activate("en");
const wrap = (ui: React.ReactElement) => render(<I18nProvider i18n={i18n}>{ui}</I18nProvider>);
const act = async (run: () => Promise<unknown>) => { await run(); return true; };

describe("the camp's forms", () => {
  it("takes in a pasted camp file whole, however long it is", async () => {
    wrap(<BringIn act={act} onDone={() => {}} />);
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(box.getAttribute("maxlength"), "a limit here cuts the file short and the village refuses it").toBeNull();
    const file = JSON.stringify({ people: "x".repeat(20_000) });
    fireEvent.change(box, { target: { value: file } });
    fireEvent.click(screen.getByRole("button", { name: "Bring them in" }));
    await waitFor(() => expect(sent).toHaveBeenCalledWith("POST", "/desk/import", { list: file }));
    expect(await screen.findByText(/39 people added/)).toBeTruthy();
  });

  it("puts Save in view from the first change in a long desk form, says when it is saved, and asks before words are lost", async () => {
    const view = { title: "Camp", startsOn: "2027-01-25", endsOn: "2027-01-29", coreFrom: null, words: EMPTY_WORDS, desk: EMPTY_DESK_WORDS } as unknown as DeskView;
    const closed = vi.fn();
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    function Page() {
      const [open, setOpen] = useState(true);
      return <><SaveBar count={0} onSave={async () => ({ ok: true })} onDiscard={() => {}} />{open ? <SettingsForm view={view} act={act} onDone={() => { closed(); setOpen(false); }} /> : null}</>;
    }
    sent.mockClear();
    wrap(<Page />);
    const bar = () => document.querySelector("[data-save-bar]") as HTMLElement | null;
    expect(bar(), "nothing to save yet").toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "How the days work" }), { target: { value: "Hello, beautiful humans!" } });
    await waitFor(() => expect(bar()?.textContent).toContain("1 change not saved yet"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(ask).toHaveBeenCalledOnce();
    expect(closed, "they said no, so the words stay").not.toHaveBeenCalled();
    fireEvent.click(within(bar()!).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(closed).toHaveBeenCalledOnce());
    expect(sent).toHaveBeenCalledWith("PUT", "/desk/settings", expect.objectContaining({ words: expect.objectContaining({ about: "Hello, beautiful humans!" }) }));
    await waitFor(() => expect(bar()?.textContent, "the form has closed, and the bar still says so").toContain("Saved"));
    ask.mockRestore();
  });

  it("lists the desk's changes by their field, in the words of the form, and goes back to one", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    const view = { title: "Camp", startsOn: "2027-01-25", endsOn: "2027-01-29", coreFrom: null, words: EMPTY_WORDS, desk: EMPTY_DESK_WORDS } as unknown as DeskView;
    wrap(<><SaveBar count={0} onSave={async () => ({ ok: true })} onDiscard={() => {}} /><SettingsForm view={view} act={act} onDone={() => {}} /></>);
    fireEvent.change(screen.getByLabelText("Last day"), { target: { value: "2027-01-30" } });
    fireEvent.change(screen.getByLabelText("Where it is"), { target: { value: "The river house" } });
    fireEvent.click(await screen.findByRole("button", { name: "2 changes not saved yet" }));
    const rows = within(document.querySelector("[data-save-bar-list]") as HTMLElement).getAllByRole("button");
    expect(rows.map((r) => r.textContent)).toEqual(["Last dayWas: Friday 29 JanuaryNow: Saturday 30 January", "Where it isWas: emptyNow: The river house"]);
    fireEvent.click(rows[1]);
    expect(document.activeElement).toBe(screen.getByLabelText("Where it is"));
    vi.restoreAllMocks();
  });

  it("counts only this person's changes when somebody else saves while the form is open", () => {
    let form: ReturnType<typeof useFields<{ place: string; host: string }>>;
    const Probe = ({ read }: { read: { place: string; host: string } }) => { form = useFields(read, () => true); return <>{form.line("place", "Where")}{form.line("host", "Who")}</>; };
    const page = wrap(<Probe read={{ place: "River", host: "Nia" }} />);
    fireEvent.change(screen.getByLabelText("Where"), { target: { value: "Hill" } });
    page.rerender(<I18nProvider i18n={i18n}><Probe read={{ place: "Lake", host: "Tomas" }} /></I18nProvider>);
    expect(form!.f, "their new words are taken up, and what was typed here is kept").toEqual({ place: "Hill", host: "Tomas" });
    expect(form!.changes()).toEqual([expect.objectContaining({ label: "Where", was: "Lake", now: "Hill" })]);
  });

  it("tells the bar why a form could not be saved, and does not send it", async () => {
    sent.mockClear();
    const view = { title: "Camp", startsOn: "2027-01-25", endsOn: "2027-01-29", coreFrom: null, words: EMPTY_WORDS, desk: EMPTY_DESK_WORDS } as unknown as DeskView;
    wrap(<><SaveBar count={0} onSave={async () => ({ ok: true })} onDiscard={() => {}} /><SettingsForm view={view} act={act} onDone={() => {}} /></>);
    fireEvent.change(screen.getByLabelText("Its name"), { target: { value: "" } });
    const bar = await waitFor(() => { const el = document.querySelector("[data-save-bar]") as HTMLElement; expect(el).toBeTruthy(); return el; });
    fireEvent.click(within(bar).getByRole("button", { name: "Save" }));
    expect((await within(bar).findByRole("alert")).textContent).toBe("Look at this first: Its name");
    expect(sent).not.toHaveBeenCalled();
  });

  const DESK = { title: "Camp", startsOn: "2027-01-25", endsOn: "2027-01-29", coreFrom: null, words: EMPTY_WORDS, desk: EMPTY_DESK_WORDS, host: true, days: ["2027-01-25"], people: [] } as unknown as DeskView;
  const Bar = () => <SaveBar count={0} onSave={async () => ({ ok: true })} onDiscard={() => {}} />;
  const theBar = () => document.querySelector("[data-save-bar]") as HTMLElement | null;
  const slow = () => { let land = () => {}; sent.mockImplementationOnce(() => new Promise((ok) => { land = () => ok({ added: 0, updated: 0, filled: 0 }); })); return () => land(); };

  it("sends only what this person changed, so another host's words are never put back", async () => {
    sent.mockClear();
    wrap(<><Bar /><SettingsForm view={{ ...DESK, words: { ...EMPTY_WORDS, about: "Theirs" } }} act={act} onDone={() => {}} /></>);
    fireEvent.change(screen.getByRole("textbox", { name: "Where it is" }), { target: { value: "River" } });
    fireEvent.click(await within(theBar()!).findByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent).toHaveBeenCalledWith("PUT", "/desk/settings", { words: { place: "River" }, desk: {} }));
  });

  it("names an address, a contact and a note about a person in the list, and never quotes them", async () => {
    const person = { id: "p1", name: "Nia", role: "", group: "first", seats: 1, greet: "", note: "", invitedDays: [] } as unknown as Parameters<typeof PersonForm>[0]["person"];
    wrap(<><Bar /><PersonForm view={DESK} person={person} email="nia@example.test" act={act} onDone={() => {}} /><SettingsForm view={DESK} act={act} onDone={() => {}} /></>);
    for (const [name, value] of [["Email", "new@example.test"], ["Note", "Private words"], ["Who to call or write to", "555 0100"], ["Where replies go", "inbox@example.test"], ["Role we are exploring", "Cook"]] as const)
      fireEvent.change(screen.getAllByLabelText(name, { exact: true })[0], { target: { value } });
    fireEvent.click(await screen.findByRole("button", { name: "5 changes not saved yet" }));
    const list = document.querySelector("[data-save-bar-list]")!.textContent!;
    expect(list).toContain("Now: Cook");
    for (const name of ["Email", "Note", "Who to call or write to", "Where replies go"]) expect(list).toContain(`${name}Changed`);
    expect(list).not.toMatch(/example\.test|Private words|555/);
  });

  it("quotes nothing for a form that never said its fields may be shown", () => {
    let form!: ReturnType<typeof useFields<{ key: string }>>;
    const Probe = () => { form = useFields({ key: "" }); return form.line("key", "Key"); };
    wrap(<Probe />);
    fireEvent.change(screen.getByLabelText("Key"), { target: { value: "hush" } });
    expect(JSON.stringify(form.changes())).not.toContain("hush");
    expect(form.changes()).toHaveLength(1);
  });

  it("offers no Save for a form that starts or adds something, and still asks before its words go", async () => {
    sent.mockClear();
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    const closed = vi.fn();
    const page = wrap(<><Bar /><SettingsForm act={act} onDone={closed} /></>);
    fireEvent.change(screen.getByLabelText("Its name"), { target: { value: "Next camp" } });
    await waitFor(() => expect(unsavedCount()).toBe(1));
    expect(theBar()).toBeNull();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(ask).toHaveBeenCalledOnce();
    expect(closed).not.toHaveBeenCalled();
    expect(sent).not.toHaveBeenCalled();
    page.unmount();
    wrap(<><Bar /><BringIn act={act} onDone={closed} /></>);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Nia, nia@example.test" } });
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    expect(ask, "a pasted list asks too").toHaveBeenCalledTimes(2);
    ask.mockRestore();
  });

  it("sends once when the bar's Save and the form's own are both pressed", async () => {
    sent.mockClear();
    const land = slow();
    const done = vi.fn();
    wrap(<><Bar /><SettingsForm view={DESK} act={act} onDone={done} /></>);
    const own = screen.getByRole("button", { name: "Save" });
    fireEvent.change(screen.getByRole("textbox", { name: "Where it is" }), { target: { value: "River" } });
    fireEvent.click(await within(await waitFor(() => { expect(theBar()).toBeTruthy(); return theBar()!; })).findByRole("button", { name: "Save" }));
    fireEvent.submit(own.closest("form")!);
    land();
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledOnce();
  });

  it("keeps the form when somebody writes on while it is sent, and sends the last of two forms as it then stands", async () => {
    sent.mockClear();
    const closed: string[] = [];
    function One({ id }: { id: string }) {
      const fields = useFields({ words: "" });
      return <DeskForm fields={[fields]} what={id} act={act} go={() => sent(...([id, fields.f.words] as unknown as []))} onDone={() => closed.push(id)}>{fields.line("words", id)}</DeskForm>;
    }
    const land = slow();
    wrap(<><Bar /><One id="first" /><One id="second" /></>);
    const type = (id: string, value: string) => fireEvent.change(screen.getByRole("textbox", { name: id }), { target: { value } });
    type("first", "River");
    type("second", "Hill");
    fireEvent.click(await screen.findByRole("button", { name: "Save all" }));
    type("first", "River house");
    type("second", "Hill top");
    land();
    await waitFor(() => expect(closed).toEqual(["second"]));
    expect(await screen.findByText("The rest is saved.")).toBeTruthy();
    expect(sent.mock.calls).toEqual([["first", "River"], ["second", "Hill top"]]);
  });

  it("lists a day whose year is still being typed", async () => {
    wrap(<><Bar /><SettingsForm view={DESK} act={act} onDone={() => {}} /></>);
    fireEvent.change(screen.getByLabelText("Last day"), { target: { value: "20277-01-29" } });
    fireEvent.click(await screen.findByRole("button", { name: "1 change not saved yet" }));
    expect(document.querySelector("[data-save-bar-list]")!.textContent).toContain("Last day");
  });

  it("holds a field to its own limit, keeps a number a number, and marks the Spanish", () => {
    let held: unknown;
    const Probe = () => {
      const { f, line, box } = useFields({ title: "", titleEs: "", seats: 0 });
      held = f;
      return <>{line("title", "Name")}{line("titleEs", "Name in Spanish")}{box("seats", "Places", "number")}</>;
    };
    wrap(<Probe />);
    expect(screen.getByLabelText("Name").getAttribute("maxlength")).toBe("140");
    expect(screen.getByLabelText("Name in Spanish").getAttribute("lang")).toBe("es");
    expect((screen.getByLabelText("Places") as HTMLInputElement).value, "a nought reads as empty").toBe("");
    fireEvent.change(screen.getByLabelText("Places"), { target: { value: "3" } });
    expect(held).toEqual({ title: "", titleEs: "", seats: 3 });
  });

  it("says who is coming only when the village sends a number, and a number with no names is no empty card", () => {
    const view = (confirmed: number, guests: { name: string; days: string[] }[]) => ({ reach: { whatsapp: "", emails: [], call: "" }, words: { contact: "Nia" }, confirmed, guests }) as unknown as GuestView;
    const page = wrap(<Around view={view(0, [])} />);
    expect(screen.queryByText("Who's coming")).toBeNull();
    expect(screen.getByText("Talk to a person")).toBeTruthy();
    page.unmount();
    wrap(<Around view={view(8, [])} />);
    expect(screen.getByText("Who's coming")).toBeTruthy();
    expect(screen.getByText("8 people so far")).toBeTruthy();
    expect(screen.queryByText(/Nobody/)).toBeNull();
  });

  it("asks for the whole camp first, in one press, and for days from whoever can't make it all", async () => {
    const days = ["2027-01-25", "2027-01-26", "2027-01-27"];
    const view = (rsvp: object, mineDays = days) => ({ title: "Camp", days, mineDays, coreFrom: null, plan: [], perDay: {}, runs: [], pictures: [], words: { place: "" }, me: { name: "Tara", rsvp: { reply: "", days: [], shareName: false, forHosts: "", ...rsvp } } }) as unknown as GuestView;
    sent.mockClear();
    const page = wrap(<YourDays view={view({})} act={act} />);
    expect(screen.getByRole("heading", { name: "Can you join us for the whole camp, Tara?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yes, the whole camp" }));
    await waitFor(() => expect(sent).toHaveBeenCalledWith("PUT", "/me/rsvp", { days, reply: "coming", shareName: false }));
    page.unmount();
    const some = wrap(<YourDays view={view({})} act={act} />);
    fireEvent.click(screen.getByRole("button", { name: /Tuesday/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save my days" }));
    await waitFor(() => expect(sent).toHaveBeenLastCalledWith("PUT", "/me/rsvp", { days: [days[1]], reply: "coming", shareName: false }));
    some.unmount();
    const whole = wrap(<YourDays view={view({ reply: "coming", days })} act={act} />);
    expect(screen.getByRole("heading", { name: "You're in for the whole camp, Tara." })).toBeTruthy();
    whole.unmount();
    wrap(<YourDays view={view({}, days.slice(1))} act={act} />);
    expect(screen.queryByRole("button", { name: "Yes, the whole camp" }), "somebody asked for some days is asked for those").toBeNull();
  });

  it("puts a guest's saved days in Google or Apple Calendar in one press, each run of days on its own (the lead, 31 Dec 2026)", () => {
    const days = ["2027-01-25", "2027-01-26", "2027-01-27", "2027-01-28", "2027-01-29"];
    const view = (mine: string[], reply = "coming", address = "/api/camp/calendar.ics?k=x") => ({ title: "Camp", days, mineDays: days, coreFrom: null, plan: [], perDay: {}, runs: [], pictures: [], words: { place: "By the river" }, me: { name: "Tara", calendar: address, rsvp: { reply, days: mine, shareName: false, forHosts: "" } } }) as unknown as GuestView;
    const page = wrap(<YourDays view={view(days)} act={act} />);
    const google = screen.getByRole("link", { name: "Google Calendar" }) as HTMLAnchorElement;
    expect(new URL(google.href).searchParams.get("dates")).toBe("20270125/20270130");
    expect([google.target, google.rel]).toEqual(["_blank", "noopener noreferrer"]);
    const apple = screen.getByRole("link", { name: "Apple Calendar" });
    expect([apple.getAttribute("href"), apple.hasAttribute("download")], "opened, never saved as a file").toEqual(["/api/camp/calendar.ics?k=x", false]);
    const other = screen.getByRole("link", { name: "Another calendar" });
    expect([other.getAttribute("download"), decodeURIComponent(other.getAttribute("href")!)]).toEqual(["camp.ics", expect.stringMatching(/^data:text\/calendar;charset=utf-8,BEGIN:VCALENDAR[\s\S]*DTSTART;VALUE=DATE:20270125/)]);
    fireEvent.click(screen.getByRole("button", { name: /Tuesday/ }));
    expect(screen.queryByRole("link", { name: "Google Calendar" }), "not while a change waits to be saved").toBeNull();
    page.unmount();
    const apart = wrap(<YourDays view={view([days[0], days[1], days[4]])} act={act} />);
    expect(screen.getAllByRole("link", { name: /^Google Calendar, / }).map((x) => new URL((x as HTMLAnchorElement).href).searchParams.get("dates"))).toEqual(["20270125/20270127", "20270129/20270130"]);
    apart.unmount();
    const inside = wrap(<YourDays view={view([days[0]], "coming", "")} act={act} />);
    const kept = screen.getByRole("link", { name: "Apple Calendar" });
    expect([kept.getAttribute("href")!.slice(0, 18), kept.getAttribute("download")], "with no address, the file made here").toEqual(["data:text/calendar", "camp.ics"]);
    inside.unmount();
    wrap(<YourDays view={view([], "")} act={act} />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("takes a few hours from somebody who can't give a whole day, as words for the hosts and no day of theirs (the lead, 31 Dec 2026)", async () => {
    const days = ["2027-01-25", "2027-01-26"];
    const view = (rsvp: Partial<CampRsvp> = {}) => ({ title: "Camp", days, mineDays: days, coreFrom: null, plan: [], perDay: {}, runs: [], pictures: [], words: { place: "" }, me: { name: "Tara", calendar: "", rsvp: { ...EMPTY_RSVP, ...rsvp } } }) as unknown as GuestView;
    const line = "Can only come for a few hours? Tell us which, and we'll plan around you.";
    sent.mockClear();
    const page = wrap(<YourDays view={view()} act={act} />);
    expect(screen.queryByRole("textbox"), "one quiet line until it is pressed").toBeNull();
    fireEvent.click(screen.getByRole("button", { name: line }));
    const field = screen.getByRole("textbox", { name: line });
    expect(document.activeElement).toBe(field);
    expect((screen.getByRole("button", { name: "Tell the hosts" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: "Tuesday from 9 to 12" } });
    fireEvent.click(screen.getByRole("button", { name: "Tell the hosts" }));
    await waitFor(() => expect(sent.mock.calls).toEqual([["PUT", "/me/rsvp", { moreForHosts: "Only for a few hours: Tuesday from 9 to 12" }]]));
    expect((await screen.findByText("Saved. The hosts can see it now.")).getAttribute("role")).toBe("status");
    expect(screen.queryByRole("textbox")).toBeNull();
    page.unmount();
    const no = wrap(<YourDays view={view({ reply: "cant" })} act={act} />);
    expect(screen.queryByRole("button", { name: line }), "they have said they can't").toBeNull();
    no.unmount();
    // What fits under the words already there is all the field takes, so nothing is cut that was said to be saved.
    const full = wrap(<YourDays view={view({ forHosts: "x".repeat(LIMITS.text - 100) })} act={act} />);
    fireEvent.click(screen.getByRole("button", { name: line }));
    expect(Number(screen.getByRole("textbox").getAttribute("maxlength")) + "Only for a few hours: ".length + 1).toBe(100);
    full.unmount();
    wrap(<YourDays view={view({ forHosts: "x".repeat(LIMITS.text) })} act={act} />);
    expect(screen.queryByRole("button", { name: line })).toBeNull();
  });

  it("keeps what a guest is typing for the hosts when the days card adds a line, and keeps the line in the next save", async () => {
    const view = (rsvp: Partial<CampRsvp>) => ({ me: { rsvp: { ...EMPTY_RSVP, reply: "coming", ...rsvp } } }) as unknown as GuestView;
    const words = () => screen.getByLabelText("Anything else for the hosts") as HTMLTextAreaElement;
    const food = () => screen.getByLabelText("Food we should know about") as HTMLTextAreaElement;
    sent.mockClear();
    const page = wrap(<Practical view={view({ forHosts: "I snore" })} act={act} />);
    const reads = (rsvp: Partial<CampRsvp>) => page.rerender(<I18nProvider i18n={i18n}><Practical view={view(rsvp)} act={act} /></I18nProvider>);
    fireEvent.click(screen.getByRole("button", { name: /Sleeping, food/ }));
    reads({ forHosts: "I snore\nOnly for a few hours: Friday" });
    expect(words().value, "nothing typed here: the page shows what is saved").toBe("I snore\nOnly for a few hours: Friday");
    fireEvent.change(words(), { target: { value: "I snore loudly" } });
    fireEvent.change(food(), { target: { value: "No nuts" } });
    reads({ forHosts: "I snore\nOnly for a few hours: Friday\nAnd Monday" });
    expect([words().value, food().value]).toEqual(["I snore loudly\nAnd Monday", "No nuts"]);
    fireEvent.change(food(), { target: { value: "No nuts  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save for the hosts" }));
    await waitFor(() => expect(sent).toHaveBeenCalledWith("PUT", "/me/rsvp", expect.objectContaining({ forHosts: "I snore loudly\nAnd Monday" })));
    reads({ forHosts: "I snore loudly\nAnd Monday", food: "No nuts" });
    await waitFor(() => expect(screen.queryByText("Not saved yet."), "its own answers come back as the village kept them").toBeNull());
  });

  it("shows the hosts the words of somebody who chose no day, and counts them nowhere", async () => {
    const row = (id: string, forHosts: string) => ({ ...EMPTY_RSVP, id, email: "", forHosts, food: "SECRET FOOD" });
    sent.mockImplementationOnce(async () => ({ people: [row("p1", "Only for a few hours: Friday"), row("p2", "")] }) as never);
    const person = (id: string, name: string) => ({ id, name, group: "first", decision: "invite", reply: "", seats: 1, days: [] });
    wrap(<ForHosts view={{ title: "Camp", rev: 1, days: ["2027-01-25"], people: [person("p1", "Hal"), person("p2", "Nia")], blocks: [], offers: [], harvest: [] } as unknown as DeskView} />);
    expect(await screen.findByText("Hal: Only for a few hours: Friday")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/SECRET FOOD|Nia/);
    expect(screen.getByRole("region", { name: "For the hosts" }).textContent).toContain("Mon 0");
  });

  describe("the door, for somebody with the camp's open link (the lead, 31 Dec 2026)", () => {
    const DOOR = { title: "Fireside Camp", line: "", inside: false, desk: false, camp: true, mail: true } as DoorView;
    function Door({ link, onIn = () => {} }: { link: string; onIn?: () => void }) {
      const [notice, setNotice] = useState("");
      return <CampDoorPanel door={DOOR} link={link} notice={notice} onNotice={setNotice} signedIn={false} onIn={onIn} />;
    }
    const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

    it("asks a first name and an email, says what happens, and sends both again with the code", async () => {
      sent.mockReset().mockImplementation(async () => ({ ok: true }) as never);
      const onIn = vi.fn();
      wrap(<Door link="the-secret" onIn={onIn} />);
      expect(screen.getByText("We'll email you a code. Type it here, and you're on the guest list and the camp opens. Only the hosts see your email.")).toBeTruthy();
      const send = screen.getByRole("button", { name: "Send me a code" }) as HTMLButtonElement;
      type("Your email", "ivo@example.test");
      expect(send.disabled, "a name is needed").toBe(true);
      type("Your first name", "Ivo");
      fireEvent.click(send);
      const code = await screen.findByLabelText("Your 6-digit code");
      expect(sent.mock.calls).toEqual([["POST", "/join", { key: "the-secret", name: "Ivo", email: "ivo@example.test", lang: "en" }]]);
      expect(screen.getByText("If ivo@example.test can come in by this link, an email with a code is on its way."), "it says of nobody whether they are on the list").toBeTruthy();
      expect(document.body.textContent).not.toContain("the-secret");
      fireEvent.change(code, { target: { value: "123 456" } });
      fireEvent.click(screen.getByRole("button", { name: "Open the camp" }));
      await waitFor(() => expect(onIn).toHaveBeenCalledOnce());
      expect(sent).toHaveBeenLastCalledWith("POST", "/code/check", { code: "123 456", name: "Ivo", email: "ivo@example.test" });
    });

    it("goes back to the ordinary door when a host has closed the link, with the email still there", async () => {
      sent.mockReset().mockImplementation((async (_m: string, path: string) => { if (path === "/join") throw new CampRefused("That link is closed now.", 401, "camp.joinClosed"); return { ok: true }; }) as never);
      wrap(<Door link="the-secret" />);
      type("Your first name", "Ivo");
      type("Your email", "ivo@example.test");
      fireEvent.click(screen.getByRole("button", { name: "Send me a code" }));
      expect((await screen.findByRole("alert")).textContent).toBe("That link is closed now.");
      expect(screen.queryByLabelText("Your first name")).toBeNull();
      expect((screen.getByLabelText("The email you were invited at") as HTMLInputElement).value).toBe("ivo@example.test");
      fireEvent.click(screen.getByRole("button", { name: "Send me my way in" }));
      await waitFor(() => expect(sent).toHaveBeenLastCalledWith("POST", "/code", { email: "ivo@example.test", lang: "en" }));
    });

    it("is the door it always was without one", async () => {
      sent.mockReset().mockImplementation(async () => ({ ok: true }) as never);
      wrap(<Door link="" />);
      expect(screen.queryByLabelText("Your first name")).toBeNull();
      type("The email you were invited at", "gale@example.test");
      fireEvent.click(screen.getByRole("button", { name: "Send me my way in" }));
      type(await screen.findByLabelText("Your 6-digit code").then(() => "Your 6-digit code"), "123456");
      fireEvent.click(screen.getByRole("button", { name: "Open the camp" }));
      await waitFor(() => expect(sent).toHaveBeenLastCalledWith("POST", "/code/check", { code: "123456" }));
    });
  });

  it("adds a guest's own email in two steps: the address, then the code sent to it", async () => {
    sent.mockClear();
    wrap(<YourEmail next act={act} />);
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "tara@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Send me a code" }));
    const code = await screen.findByLabelText("Your 6-digit code");
    expect(sent).toHaveBeenCalledWith("POST", "/me/address", { email: "tara@example.test", lang: "en" });
    expect(screen.getByText("We sent a code to tara@example.test.")).toBeTruthy();
    fireEvent.change(code, { target: { value: "123 456" } });
    fireEvent.click(screen.getByRole("button", { name: "Add my email" }));
    await waitFor(() => expect(sent).toHaveBeenCalledWith("POST", "/me/address/check", { email: "tara@example.test", code: "123 456" }));
  });

  it("begins an offer in one of three ways, each with a name to change and a word of help, or with nothing", async () => {
    sent.mockClear();
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const view = { offers: [], blocks: [], onList: true, host: false } as unknown as GuestView;
    const page = wrap(<Board view={view} act={act} />);
    const begin = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    const title = () => screen.getByLabelText("Give it a name") as HTMLInputElement;
    for (const [name, hint] of [["Morning movement", /mornings/], ["Team building or connection", /know each other better/], ["Workshop or wisdom share", /Something you learned/]] as const) {
      begin(name);
      expect(title().value).toBe(name);
      expect(document.getElementById(title().getAttribute("aria-describedby")!)?.textContent).toMatch(hint);
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    }
    begin("Something else");
    expect([title().value, title().getAttribute("aria-describedby")]).toEqual(["", null]);
    expect((screen.getByRole("button", { name: "Put it on the board" }) as HTMLButtonElement).disabled).toBe(true);
    const ask = screen.getByRole("button", { name: "I'd love somebody to offer this" });
    clock.mockReturnValue(1300);
    fireEvent.click(ask);
    expect(ask.getAttribute("aria-pressed"), "the second half of a double click lands here, and chooses nothing").toBe("false");
    clock.mockReturnValue(1700);
    fireEvent.click(ask);
    fireEvent.change(title(), { target: { value: "Bread by the fire" } });
    fireEvent.click(screen.getByRole("button", { name: "Put it on the board" }));
    await waitFor(() => expect(sent).toHaveBeenLastCalledWith("POST", "/offers", { title: "Bread by the fire", text: "", minutes: 0, needs: "", kind: "ask", forBlock: null }));
    begin("Morning movement");
    const board = () => (screen.getByRole("button", { name: "Put it on the board" }) as HTMLButtonElement).disabled;
    expect(board(), "a second Enter puts nothing on the board").toBe(true);
    fireEvent.change(screen.getByLabelText("A few words about it"), { target: { value: "Slow stretching" } });
    expect(board(), "its name with a few words is an offer").toBe(false);
    fireEvent.change(title(), { target: { value: "Morning movement: a slow walk" } });
    fireEvent.click(screen.getByRole("button", { name: "Put it on the board" }));
    await waitFor(() => expect(sent).toHaveBeenLastCalledWith("POST", "/offers", expect.objectContaining({ title: "Morning movement: a slow walk", kind: "offer" })));
    page.unmount();
    wrap(<Board view={{ ...view, onList: false }} act={act} />);
    expect(screen.queryByRole("button", { name: "Morning movement" }), "a host who is not on the list has nothing of their own to offer").toBeNull();
    clock.mockRestore();
  });

  it("draws a day's pictures over what each shows, and takes away one that can't be loaded with its words (the lead, 31 Dec 2026)", () => {
    const all = [{ day: "2027-01-25", url: "https://example.test/a.webp", alt: "Walk the land", altEs: "Caminar" }, { day: "2027-01-25", url: "/uploads/b.webp", alt: "", altEs: "" }, { day: "", url: "https://example.test/tent.webp", alt: "The tent", altEs: "" }];
    const page = wrap(<Photos all={all} day="2027-01-25" />);
    const imgs = () => Array.from(document.querySelectorAll("img"));
    expect(imgs().map((x) => [x.getAttribute("src"), x.getAttribute("loading"), x.getAttribute("referrerpolicy")])).toEqual([["https://example.test/a.webp", "lazy", "no-referrer"], ["/uploads/b.webp", "lazy", "no-referrer"]]);
    expect(document.body.textContent).toContain("Walk the land");
    fireEvent.error(imgs()[0]!);
    expect(imgs()).toHaveLength(1);
    expect(document.body.textContent).not.toContain("Walk the land");
    page.unmount();
    wrap(<Photos all={all} day="2027-01-26" />);
    expect(document.querySelector("ul"), "a day with none has no empty row").toBeNull();
  });

  it("takes a double press on a choice as one, and lets go of the choice on a later press", () => {
    const clock = vi.spyOn(performance, "now");
    const picked = vi.fn();
    function Ask({ clears }: { clears?: boolean }) {
      const [value, setValue] = useState<"" | "tent" | "place">("");
      return <Choices clears={clears} label="Sleeping" value={value} onPick={(v) => { picked(v); setValue(v); }} options={[["tent", "A tent"], ["place", "A place"]]} />;
    }
    const page = wrap(<Ask clears />);
    const press = (name: string, at: number) => { clock.mockReturnValue(at); fireEvent.click(screen.getByRole("button", { name })); return screen.getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent).join(); };
    expect(press("A tent", 5000)).toBe("A tent");
    expect(press("A tent", 5250), "the second half of a double click").toBe("A tent");
    expect(press("A place", 5400), "another choice is taken at once").toBe("A place");
    expect(press("A tent", 5500)).toBe("A tent");
    expect(press("A tent", 6101), "a later press lets it go").toBe("");
    expect(press("A tent", 6300), "and letting go is one press too").toBe("");
    page.unmount();
    wrap(<Ask />);
    picked.mockClear();
    expect([press("A tent", 9000), press("A tent", 9900)], "a choice that must stay stays").toEqual(["A tent", "A tent"]);
    clock.mockRestore();
  });

  it("asks once more before an act, puts the focus on the way back, and stays put when a save is refused", async () => {
    const go = vi.fn();
    const done = vi.fn();
    wrap(<><AskTwice ask="Remove it?" yes="Yes, remove" onYes={go}>Remove</AskTwice><Form act={async () => false} go={async () => {}} onDone={done}><p>Words</p></Form></>);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(go).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Keep it" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, remove" }));
    expect(go).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false));
    expect(done).not.toHaveBeenCalled();
  });

  it("opens WhatsApp and the guest's own mail with a button each, and draws neither when its field is empty (the lead, 31 Dec 2026)", () => {
    const view = (reach: object, contact = "Nia holds the camp") => ({ title: "Fire & Camp", words: { contact }, reach: { whatsapp: "", emails: [], call: "", ...reach }, confirmed: 0, guests: [] }) as unknown as GuestView;
    const links = () => screen.queryAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
    for (const [reach, there] of [
      [{ whatsapp: "+000 0000 0000", emails: ["camp@village.example", "hosts@village.example"] }, [["Write on WhatsApp: +000 0000 0000", "https://wa.me/00000000000?text=Fire%20%26%20Camp%3A%20"], ["Write an email", "mailto:camp@village.example,hosts@village.example?subject=Fire%20%26%20Camp"]]],
      [{ emails: ["camp@village.example"] }, [["Write an email", "mailto:camp@village.example?subject=Fire%20%26%20Camp"]]],
      [{ call: "+000 0000 0000" }, [["Call +000 0000 0000", "tel:+00000000000"]]],
      [{}, []],
    ] as const) {
      const page = wrap(<Around view={view(reach)} />);
      expect(links()).toEqual(there);
      page.unmount();
    }
    wrap(<Around view={view({}, "")} />);
    expect(screen.queryByText("Talk to a person"), "nobody to talk to, and no empty panel").toBeNull();
  });
});
