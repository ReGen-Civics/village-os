// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { EMPTY_DESK_WORDS, EMPTY_WORDS, type DeskView, type GuestView } from "@shared/camp";
import SaveBar from "@/components/SaveBar";
import Around from "./Around";
import SettingsForm, { BringIn } from "./desk/SettingsForm";
import YourEmail from "./YourEmail";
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
    const Probe = ({ read }: { read: { place: string; host: string } }) => { form = useFields(read); return <>{form.line("place", "Where")}{form.line("host", "Who")}</>; };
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
    expect((await within(bar).findByRole("alert")).textContent).toContain("still needs filling in");
    expect(sent).not.toHaveBeenCalled();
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
