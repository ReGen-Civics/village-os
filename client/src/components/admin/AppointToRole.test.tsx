// @vitest-environment jsdom
/**
 * APPOINTING SOMEBODY WHO HOLDS THE GROUP ALREADY (the lead, 23 Dec 2026): the form keeps the server's sentence, stays
 * filled, and offers the other end date as one press. The yes carries the end it was asked about, so a form left open
 * while somebody else moved it is told again instead of moving it back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { i18n } from "@lingui/core";

vi.mock("@/lib/gameApi", () => ({ useSeason: () => null }));

import { AppointToRole, type HeldUntil } from "./AppointToRole";

i18n.load("en", {});
i18n.activate("en");

const UNTIL_JANUARY: HeldUntil = { endsOn: "2030-01-03", words: "Ana already holds Garden Keepers, until 3 January 2030. Nothing has changed.", mayMove: true };
const PEOPLE = [{ id: "u-ana", name: "Ana Ortiz", handle: "ana" }, { id: "u-ben", name: "Ben Cole", handle: null }];
const GROUP = { id: "g-keepers", capabilities: [] };
let answer: boolean | HeldUntil;
const onAppoint = vi.fn(async (_who: string, _day: string, _insteadOf: HeldUntil | null): Promise<boolean | HeldUntil> => answer);

/** What nobody would hold with Ana gone; nothing for anybody else. */
const leavesEmpty = (id: string) => (id === "u-ana" ? ["seating people in roles", "opening votes"] : []);
const form = () => render(<AppointToRole role={GROUP} players={PEOPLE} onAppoint={onAppoint} leavesEmpty={leavesEmpty} />);

const who = () => screen.getByRole("combobox", { name: "Appoint a member" }) as HTMLSelectElement;
const day = () => screen.getByLabelText("Ends on (optional)") as HTMLInputElement;
const press = async (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const pick = (id: string) => fireEvent.change(who(), { target: { value: id } });
const said = () => screen.getByRole("status").textContent?.replace(/\s+/g, " ").trim();

beforeEach(() => { onAppoint.mockClear(); });
afterEach(cleanup);

describe("somebody who has a place that still runs", () => {
  it("gets the server's sentence, and the form stays filled for another date", async () => {
    answer = UNTIL_JANUARY;
    form();
    expect(said()).toBe("");
    pick("u-ana");
    await press("Appoint");
    expect(onAppoint).toHaveBeenLastCalledWith("u-ana", "", null);
    expect(said()).toBe(UNTIL_JANUARY.words);
    expect(who().value).toBe("u-ana");
    expect(screen.queryByRole("button", { name: /^Move the end/ })).toBeNull();
  });

  it("moves the end on one press, which names the day it was asked about, and then the form is clean", async () => {
    answer = UNTIL_JANUARY;
    form();
    pick("u-ana");
    fireEvent.change(day(), { target: { value: "2030-03-20" } });
    await press("Appoint");
    expect(said()).toBe(UNTIL_JANUARY.words);
    answer = true;
    await press("Move the end to 20 March 2030");
    expect(onAppoint).toHaveBeenLastCalledWith("u-ana", "2030-03-20", UNTIL_JANUARY);
    expect([who().value, day().value, said()]).toEqual(["", "", ""]);
    expect(document.activeElement, "the button is gone, so the focus goes back to the list").toBe(who());
  });

  it("is told again when somebody else moved the end meanwhile", async () => {
    answer = UNTIL_JANUARY;
    form();
    pick("u-ana");
    fireEvent.change(day(), { target: { value: "2030-03-20" } });
    await press("Appoint");
    const february: HeldUntil = { endsOn: "2030-02-01", words: "Ana already holds Garden Keepers, until 1 February 2030. Nothing has changed.", mayMove: true };
    answer = february;
    await press("Move the end to 20 March 2030");
    expect(said()).toBe(february.words);
    await press("Move the end to 20 March 2030");
    expect(onAppoint).toHaveBeenLastCalledWith("u-ana", "2030-03-20", february);
  });

  it("with no end date can be given one", async () => {
    const open: HeldUntil = { endsOn: null, words: "Ana already holds Garden Keepers, with no end date. Nothing has changed.", mayMove: true };
    answer = open;
    form();
    pick("u-ana");
    await press("Appoint");
    expect(screen.queryByRole("button", { name: /^Move the end/ })).toBeNull();
    fireEvent.change(day(), { target: { value: "2030-03-20" } });
    await press("Move the end to 20 March 2030");
    expect(onAppoint).toHaveBeenLastCalledWith("u-ana", "2030-03-20", open);
  });

  it("offers no other end to somebody who may not move it", async () => {
    answer = { ...UNTIL_JANUARY, mayMove: false };
    form();
    pick("u-ana");
    fireEvent.change(day(), { target: { value: "2030-03-20" } });
    await press("Appoint");
    expect(said()).toBe(UNTIL_JANUARY.words);
    expect(screen.queryByRole("button", { name: /^Move the end/ })).toBeNull();
  });

  it("a sooner end says first what nobody would hold from that day, as taking somebody out does", async () => {
    answer = UNTIL_JANUARY;
    form();
    pick("u-ana");
    await press("Appoint");
    fireEvent.change(day(), { target: { value: "2029-12-01" } });
    expect(said()).toBe(`${UNTIL_JANUARY.words} From that day nobody holds: seating people in roles, opening votes.`);
    fireEvent.change(day(), { target: { value: "2030-03-20" } });
    expect(said(), "a later one leaves nobody without").toBe(UNTIL_JANUARY.words);
  });

  it("another person picked takes the answer away", async () => {
    answer = UNTIL_JANUARY;
    form();
    pick("u-ana");
    await press("Appoint");
    pick("u-ben");
    expect(said()).toBe("");
  });
});

describe("an ordinary appointment", () => {
  it("is sent once, however quickly the button is pressed twice, and says so while it is on its way", async () => {
    let done: (v: boolean) => void = () => undefined;
    onAppoint.mockImplementationOnce(() => new Promise((r) => { done = r; }));
    form();
    pick("u-ben");
    await press("Appoint");
    expect(said()).toBe("Saving…");
    await press("Appoint");
    expect(onAppoint).toHaveBeenCalledTimes(1);
    await act(async () => { done(true); });
    expect([who().value, said()]).toEqual(["", ""]);
  });

  it("that failed keeps what was filled in, and can be pressed again", async () => {
    answer = false;
    form();
    pick("u-ben");
    await press("Appoint");
    await press("Appoint");
    expect(onAppoint).toHaveBeenCalledTimes(2);
    expect([who().value, said()]).toEqual(["u-ben", ""]);
  });
});
