// @vitest-environment jsdom
/**
 * The number on the save bar opens the list of what is waiting, a press on one goes back to its field however folded
 * away it is, and Discard asks before it throws anything away.
 */
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import SaveBar from "./SaveBar";
import { shortly } from "./SaveBarList";
import { confirmLeave, resetUnsavedForTests, setSurface, unsavedCount, useSaveSurface } from "@/lib/unsavedChanges";

const ok = async () => ({ ok: true as const });
const list = () => document.querySelector<HTMLElement>("[data-save-bar-list]");
const openList = () => fireEvent.click(screen.getByRole("button", { name: /not saved yet/ }));

/** Two fields that are reported by name, the second in a closed section, and a panel that reports only a number. */
function Page({ tab = false }: { tab?: boolean }) {
  const [name, setName] = useState("Hearth");
  const [rule, setRule] = useState("");
  const [n, setN] = useState(0);
  const [shown, setShown] = useState(!tab);
  const changes = [
    ...(name !== "Hearth" ? [{ label: "Name", was: "Hearth", now: name, at: "f-name" }] : []),
    ...(rule ? [{ label: "House rule", was: "", now: rule, at: "f-rule", open: tab ? () => setShown(true) : undefined }] : []),
  ];
  return (
    <>
      <input id="f-name" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} />
      <button type="button" onClick={() => { setRule("Shoes off"); if (tab) setShown(false); }}>Write the rule</button>
      {shown && <details data-testid="fold"><summary>More</summary><input id="f-rule" aria-label="House rule" value={rule} onChange={(e) => setRule(e.target.value)} /></details>}
      <section><input aria-label="Volume" onChange={() => setN((was) => was + 1)} /></section>
      <SaveBar count={changes.length} changes={() => changes} onSave={ok} onDiscard={() => { setName("Hearth"); setRule(""); }} what="The house" />
      <SaveBar count={n} onSave={ok} onDiscard={() => setN(0)} what="Sounds" />
    </>
  );
}

describe("the save bar's list of changes", () => {
  beforeEach(() => {
    // jsdom lays nothing out, and a field that is drawn nowhere is waited for.
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => { cleanup(); resetUnsavedForTests(); vi.restoreAllMocks(); });

  it("names each change with what it was and what it is now, under the part of the page it is on", async () => {
    render(<Page />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Hearth Circle" } });
    fireEvent.click(screen.getByText("Write the rule"));
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "8" } });
    await screen.findByText("3 changes not saved yet");
    expect(list()).toBeNull();
    openList();
    const rows = within(list()!).getAllByRole("button").map((b) => b.textContent);
    expect(rows).toEqual(["NameWas: HearthNow: Hearth Circle", "House ruleWas: emptyNow: Shoes off", "Sounds1 change"]);
    expect(list()!.textContent).toContain("The house");
    expect(document.activeElement, "the keyboard lands on the first change").toBe(within(list()!).getAllByRole("button")[0]);
  });

  it("goes back to a field in a closed section: the list closes, the section opens, the field has the focus", async () => {
    render(<Page />);
    fireEvent.click(screen.getByText("Write the rule"));
    openList();
    fireEvent.click(within(list()!).getByRole("button", { name: /House rule/ }));
    expect(list()).toBeNull();
    expect((screen.getByTestId("fold") as HTMLDetailsElement).open).toBe(true);
    expect(document.activeElement).toBe(document.getElementById("f-rule"));
    expect(document.getElementById("f-rule")!.scrollIntoView).toHaveBeenCalled();
  });

  it("opens the place first when its field is not drawn, and waits for it", async () => {
    render(<Page tab />);
    fireEvent.click(screen.getByText("Write the rule"));
    expect(document.getElementById("f-rule")).toBeNull();
    openList();
    fireEvent.click(within(list()!).getByRole("button", { name: /House rule/ }));
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById("f-rule")));
  });

  it("opens the disclosure and the tab a field is folded behind", () => {
    const pressed: string[] = [];
    render(
      <>
        <button aria-controls="p1" aria-expanded="false" onClick={() => pressed.push("disclosure")}>Open</button>
        <button role="tab" aria-controls="p2" aria-selected="false" onClick={() => pressed.push("tab")}>Tab</button>
        <div id="p1"><div id="p2"><input id="deep" /></div></div>
        <SaveBar count={1} changes={() => [{ label: "Deep", at: "deep" }]} onSave={ok} onDiscard={() => {}} />
      </>,
    );
    openList();
    fireEvent.click(within(list()!).getByRole("button", { name: /Deep/ }));
    expect(pressed.sort()).toEqual(["disclosure", "tab"]);
  });

  it("takes the person to where they last touched a panel that reports only a number, or near it when that is gone", async () => {
    render(<Page />);
    const volume = screen.getByLabelText("Volume");
    fireEvent.change(volume, { target: { value: "8" } });
    openList();
    fireEvent.click(within(list()!).getByRole("button", { name: /Sounds/ }));
    expect(document.activeElement).toBe(volume);
  });

  it("closes on Escape with the focus back on the number, and on a press elsewhere", async () => {
    render(<Page />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "x" } });
    openList();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(list()).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: /not saved yet/ })));
    openList();
    fireEvent.pointerDown(document.body);
    expect(list()).toBeNull();
  });

  it("closes when the keyboard leaves it, so it never shows words that have moved on", () => {
    render(<Page />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "x" } });
    openList();
    act(() => screen.getByLabelText("Name").focus());
    expect(list()).toBeNull();
  });

  it("says only that a field changed when its surface does not give the words", () => {
    render(<SaveBar count={1} changes={() => [{ label: "Reply address", at: "x" }]} onSave={ok} onDiscard={() => {}} />);
    openList();
    expect(within(list()!).getByRole("button").textContent).toBe("Reply addressChanged");
  });

  it("never says Saved for a part that left the page before its turn, and says so until it is read", async () => {
    let land = () => {};
    const second = vi.fn(ok);
    function Two() {
      const [n, setN] = useState(1);
      const [there, setThere] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setThere(false)}>Take it away</button>
          <button type="button" onClick={() => setN(1)}>Edit</button>
          <SaveBar count={n} onSave={() => new Promise((done) => { land = () => { setN(0); done({ ok: true }); }; })} onDiscard={() => {}} what="First" />
          {there ? <SaveBar count={1} onSave={second} onDiscard={() => {}} what="Second" /> : null}
        </>
      );
    }
    render(<Two />);
    fireEvent.click(screen.getByRole("button", { name: "Save all" }));
    fireEvent.click(screen.getByText("Take it away"));
    await act(async () => land());
    expect(second).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("1 change did not save.Second: It was taken away before it could be saved.");
    expect(screen.queryByText("Saved")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(document.querySelector("[data-save-bar]")).toBeNull();
    fireEvent.click(screen.getByText("Edit"));
    expect(screen.getByText("1 change not saved yet")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("answers for the parts it was drawn with, when one changed and the press came before it was drawn again", async () => {
    const [first, second] = [vi.fn(ok), vi.fn(ok)];
    render(<SaveBar count={0} onSave={ok} onDiscard={() => {}} />);
    act(() => {
      setSurface("a", { count: 1, save: first, discard: () => {}, what: "First" });
      setSurface("b", { count: 1, save: second, discard: () => {}, what: "Second" });
    });
    const save = screen.getByRole("button", { name: "Save all" });
    await act(async () => {
      // Both in one breath: the bar on the screen still says two.
      setSurface("b", { count: 1, save: second, discard: () => {}, what: "Second", guards: true });
      save.click();
    });
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    expect(screen.queryByText("Saved")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Second: It was taken away");
  });

  it("drops a refusal once what it was about is gone", async () => {
    function One() {
      const [n, setN] = useState(0);
      return <><button type="button" onClick={() => setN(1)}>Edit</button><SaveBar count={n} onSave={async () => ({ ok: false, reason: "No." })} onDiscard={() => setN(0)} /></>;
    }
    render(<One />);
    fireEvent.click(screen.getByText("Edit"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(screen.getByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    fireEvent.click(screen.getByRole("button", { name: "Throw away" }));
    fireEvent.click(screen.getByText("Edit"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("asks before Discard throws words away, and a no keeps every one", async () => {
    render(<Page />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByText("Throw away 1 change? It can't be brought back.")).toBeTruthy();
    expect(document.activeElement, "a second Enter keeps the words").toBe(screen.getByRole("button", { name: "Keep them" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep them" }));
    expect(unsavedCount()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    fireEvent.click(screen.getByRole("button", { name: "Throw away" }));
    expect(unsavedCount()).toBe(0);
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Hearth");
  });

  it("is drawn by a surface that has a bar, even when one without came first", () => {
    function Reports() { useSaveSurface({ count: 1, save: ok, discard: () => {}, what: "A form" }); return null; }
    render(<><Reports /><SaveBar count={0} onSave={ok} onDiscard={() => {}} /></>);
    expect(screen.getByText("1 change not saved yet")).toBeTruthy();
  });

  it("asks only about what is closing when it is told which", () => {
    const ask = vi.spyOn(window, "confirm").mockReturnValue(true);
    act(() => {
      setSurface("a", { count: 1, save: ok, discard: () => {}, place: "panel" });
      setSurface("b", { count: 2, save: ok, discard: () => {} });
    });
    expect(confirmLeave("elsewhere")).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    expect(confirmLeave("panel")).toBe(true);
    expect(ask).toHaveBeenCalledOnce();
    expect(unsavedCount(), "the other one still waits").toBe(2);
  });

  it("asks once for one move, however many ask and however often the bar counts itself again", async () => {
    const ask = vi.spyOn(window, "confirm").mockReturnValue(true);
    const waiting = () => setSurface("a", { count: 1, save: ok, discard: () => {} });
    act(waiting);
    act(() => {
      expect(confirmLeave()).toBe(true);
      waiting();
      expect(confirmLeave()).toBe(true);
    });
    expect(ask).toHaveBeenCalledOnce();
    await new Promise((done) => setTimeout(done, 5));
    ask.mockReturnValue(false);
    act(() => { expect(confirmLeave(), "the next move is asked about afresh").toBe(false); });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("cuts a long text to the words around the change", () => {
    const long = "The days begin with a walk to the river and breakfast under the big tree before anybody talks. ";
    const [was, now] = shortly(`${long}Then we rest.`, `${long}Then we sing.`);
    expect(was).toMatch(/^….*Then we rest\.$/);
    expect(now).toMatch(/^….*Then we sing\.$/);
    expect(shortly("", "a\n b")).toEqual(["", "a b"]);
  });
});
