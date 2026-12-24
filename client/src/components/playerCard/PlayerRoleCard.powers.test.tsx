// @vitest-environment jsdom
/**
 * A role's powers on the card, as a reader sees them: a power the village handed to the role is a live chip, and a role
 * that was handed none has nothing said about it. For a while it listed the powers its classes suit, under "Suited to",
 * and a new holder read six things they may not do under the name of their own role (RX-13, 23 Dec 2026).
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { PlayerRoleCardView } from "./PlayerRoleCard";
import { fixturePayload, fixtureRole } from "@/test/playerCardFixture";

afterEach(cleanup);

const SEAT = { key: "org.seat", label: "Places people in roles" };

const draw = (over: Record<string, unknown>) =>
  render(<PlayerRoleCardView data={fixturePayload(1, "self", { roles: [{ ...fixtureRole(1), ...over }] })} />);
const article = () => document.getElementById("role-r1")!;
const liveChips = () => Array.from(article().querySelectorAll('[data-role-chip="power"]')).map((c) => c.textContent);

describe("a role's powers on its card", () => {
  it("draws a handed-over power as a live chip", () => {
    draw({ powers: [SEAT] });
    expect(liveChips()).toEqual(["Places people in roles"]);
  });

  it("says nothing of powers where none was handed over", () => {
    draw({ powers: [] });
    expect(liveChips()).toEqual([]);
    expect(article().textContent).not.toMatch(/Suited to|has not handed|No powers held/);
  });
});
