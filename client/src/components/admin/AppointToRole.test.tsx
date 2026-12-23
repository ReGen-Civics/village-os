// @vitest-environment jsdom
/**
 * APPOINTING SOMEBODY WHO HOLDS THE GROUP ALREADY (the lead, 23 Dec 2026): the form says until when and that nothing
 * changed, stays filled, and offers the other end date as one press. The yes carries the end it was asked about, so a
 * form left open while somebody else moved it is told again instead of moving it back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { i18n } from "@lingui/core";

vi.mock("@/lib/gameApi", () => ({ useSeason: () => null }));

import { AppointToRole, type HeldUntil } from "./AppointToRole";

i18n.load("en", {});
i18n.activate("en");

const PEOPLE = [{ id: "u-ana", name: "Ana Ortiz", handle: "ana" }, { id: "u-ben", name: "Ben Cole", handle: null }];
const GROUP = { id: "g-keepers", holders: [{ userId: "u-ana" }], capabilities: [] };
let answer: boolean | HeldUntil;
const onAppoint = vi.fn(async (_who: string, _day: string, _insteadOf: HeldUntil | null): Promise<boolean | HeldUntil> => answer);

const who = () => screen.getByRole("combobox", { name: "Appoint a member" }) as HTMLSelectElement;
const day = () => screen.getByLabelText("Ends on (optional)") as HTMLInputElement;
const press = async (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const pick = (id: string) => fireEvent.change(who(), { target: { value: id } });
const said = () => screen.getByRole("status").textContent?.replace(/\s+/g, " ").trim();

beforeEach(() => { onAppoint.mockClear(); });
afterEach(cleanup);

describe("somebody who has a place that still runs", () => {
  it("can be picked, and the list says that they hold it now", () => {
    render(<AppointToRole role={GROUP} players={PEOPLE} onAppoint={onAppoint} />);
    expect(Array.from(who().options).map((o) => o.textContent)).toEqual(["Appoint a member…", "Ana Ortiz (@ana) · holds it now", "Ben Cole"]);
  });

  it("is said to hold it, until when, and the form stays filled for another date", async () => {
    answer = { endsOn: "2030-01-03" };
    render(<AppointToRole role={GROUP} players={PEOPLE} onAppoint={onAppoint} />);
    expect(said()).toBe("");
    pick("u-ana");
    await press("Appoint");
    expect(onAppoint).toHaveBeenLastCalledWith("u-ana", "", null);
    expect(said()).toBe("Ana Ortiz already holds this, until 3 January 2030. Nothing has changed. To change that, pick another end date.");
    expect(who().value).toBe("u-ana");
    expect(screen.queryByRole("button", { name: /^End it on/ })).toBeNull();
  });

  it("moves the end on one press, which names the day it was asked about, and then the form is clean", async () => {
    answer = { endsOn: "2030-01-03" };
    render(<AppointToRole role={GROUP} players={PEOPLE} onAppoint={onAppoint} />);
    pick("u-ana");
    fireEvent.change(day(), { target: { value: "2030-03-20" } });
    await press("Appoint");
    expect(said()).toBe("Ana Ortiz already holds this, until 3 January 2030. Nothing has changed.");
    answer = true;
    await press("End it on 20 March 2030 instead");
    expect(onAppoint).toHaveBeenLastCalledWith("u-ana", "2030-03-20", { endsOn: "2030-01-03" });
    expect([who().value, day().value, said()]).toEqual(["", "", ""]);
    expect(document.activeElement, "the button is gone, so the focus goes back to the list").toBe(who());
  });

  it("is told again when somebody else moved the end meanwhile", async () => {
    answer = { endsOn: "2030-01-03" };
    render(<AppointToRole role={GROUP} players={PEOPLE} onAppoint={onAppoint} />);
    pick("u-ana");
    fireEvent.change(day(), { target: { value: "2030-03-20" } });
    await press("Appoint");
    answer = { endsOn: "2030-02-01" };
    await press("End it on 20 March 2030 instead");
    expect(said()).toBe("Ana Ortiz already holds this, until 1 February 2030. Nothing has changed.");
    await press("End it on 20 March 2030 instead");
    expect(onAppoint).toHaveBeenLastCalledWith("u-ana", "2030-03-20", { endsOn: "2030-02-01" });
  });

  it("with no end date says so, and can be given one", async () => {
    answer = { endsOn: null };
    render(<AppointToRole role={GROUP} players={PEOPLE} onAppoint={onAppoint} />);
    pick("u-ana");
    await press("Appoint");
    expect(said()).toBe("Ana Ortiz already holds this, with no end date. Nothing has changed. To change that, pick another end date.");
    fireEvent.change(day(), { target: { value: "2030-03-20" } });
    await press("End it on 20 March 2030 instead");
    expect(onAppoint).toHaveBeenLastCalledWith("u-ana", "2030-03-20", { endsOn: null });
  });

  it("another person picked takes the answer away", async () => {
    answer = { endsOn: "2030-01-03" };
    render(<AppointToRole role={GROUP} players={PEOPLE} onAppoint={onAppoint} />);
    pick("u-ana");
    await press("Appoint");
    pick("u-ben");
    expect(said()).toBe("");
  });
});

describe("an ordinary appointment", () => {
  it("is sent once, however quickly the button is pressed twice", async () => {
    let done: (v: boolean) => void = () => undefined;
    onAppoint.mockImplementationOnce(() => new Promise((r) => { done = r; }));
    render(<AppointToRole role={GROUP} players={PEOPLE} onAppoint={onAppoint} />);
    pick("u-ben");
    await press("Appoint");
    await press("Appoint");
    expect(onAppoint).toHaveBeenCalledTimes(1);
    await act(async () => { done(true); });
    expect(who().value).toBe("");
  });

  it("that failed keeps what was filled in, and can be pressed again", async () => {
    answer = false;
    render(<AppointToRole role={GROUP} players={PEOPLE} onAppoint={onAppoint} />);
    pick("u-ben");
    await press("Appoint");
    await press("Appoint");
    expect(onAppoint).toHaveBeenCalledTimes(2);
    expect([who().value, said()]).toEqual(["u-ben", ""]);
  });
});
