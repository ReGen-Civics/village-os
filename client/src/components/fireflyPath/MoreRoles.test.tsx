// @vitest-environment jsdom
/**
 * THE ROLES ON A SENT APPLICATION BEING CHANGED (lane C3; the lead, 8 Dec 2026: roles may change after sending). The
 * edit form offers another role in the first one's place, and adding and removing the others, unless the terms are in a
 * counter-offer: then the roles are fixed, and each role's own terms change there.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import MoreRoles, { type ExtraRole, type MoreRolesRole } from "./MoreRoles";
import { EMPTY_TERMS_STEP } from "@/components/governance/TermsEight";

afterEach(cleanup);

const ROLES: MoreRolesRole[] = [
  { id: "r-gate", name: "Gate Keeper", circle: "Anchor Circle" },
  { id: "r-seed", name: "Seed Keeper", circle: "Land Circle" },
  { id: "r-well", name: "Well Keeper", circle: "Land Circle" },
];
const extras: ExtraRole[] = [{ roleId: "r-seed", terms: EMPTY_TERMS_STEP }];

const draw = (over: { fixed?: boolean; onFirst?: (id: string) => void } = {}) =>
  render(<MoreRoles offered={ROLES} first={ROLES[0]} firstTerms={EMPTY_TERMS_STEP} extras={extras} onChange={() => undefined} max={3} problemOf={() => null} {...over} />);

describe("the roles on a sent application being changed", () => {
  it("offers another role in the first one's place, and the others can be added and removed", () => {
    const onFirst = vi.fn();
    draw({ onFirst });
    const pick = document.querySelector("[data-replace-first-pick]") as HTMLSelectElement;
    expect(pick).not.toBeNull();
    // Only roles not already applied for.
    expect(Array.from(pick.querySelectorAll("option")).map((o) => o.value)).toEqual(["", "r-well"]);
    fireEvent.change(pick, { target: { value: "r-well" } });
    expect(onFirst).toHaveBeenCalledWith("r-well");
    expect(document.querySelector('[data-remove-role="r-seed"]')).not.toBeNull();
    expect(document.querySelector("[data-add-role]")).not.toBeNull();
  });

  it("with the terms in a counter-offer, the roles are fixed: nothing to replace, add or remove", () => {
    draw({ fixed: true, onFirst: vi.fn() });
    expect(document.querySelector("[data-replace-first]")).toBeNull();
    expect(document.querySelector("[data-remove-role]")).toBeNull();
    expect(document.querySelector("[data-add-role]")).toBeNull();
    // Each role's own terms still show.
    expect(document.querySelector('[data-more-role="1"]')).not.toBeNull();
  });

  it("a first application has no first role to replace", () => {
    draw();
    expect(document.querySelector("[data-replace-first]")).toBeNull();
  });
});
