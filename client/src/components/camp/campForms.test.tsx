// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import type { GuestView } from "@shared/camp";
import Around from "./Around";
import { BringIn } from "./desk/SettingsForm";
import YourEmail from "./YourEmail";
import YourDays from "./YourDays";
import { AskTwice, Form, useFields } from "./parts";

const sent = vi.hoisted(() => vi.fn(async () => ({ added: 39, updated: 0, filled: 0 })));
vi.mock("./campApi", () => ({ campCall: sent }));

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
    const view = (confirmed: number, guests: { name: string; days: string[] }[]) => ({ words: { contact: "Nia" }, confirmed, guests }) as unknown as GuestView;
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
    const view = (rsvp: object, mineDays = days) => ({ title: "Camp", days, mineDays, coreFrom: null, plan: [], perDay: {}, runs: [], words: { place: "" }, me: { name: "Tara", rsvp: { reply: "", days: [], shareName: false, ...rsvp } } }) as unknown as GuestView;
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
    const view = (mine: string[], reply = "coming", address = "/api/camp/calendar.ics?k=x") => ({ title: "Camp", days, mineDays: days, coreFrom: null, plan: [], perDay: {}, runs: [], words: { place: "By the river" }, me: { name: "Tara", calendar: address, rsvp: { reply, days: mine, shareName: false } } }) as unknown as GuestView;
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
});
