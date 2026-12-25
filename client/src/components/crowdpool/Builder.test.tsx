// @vitest-environment jsdom
/**
 * THE OFFER BUILDER (MEMBER-2 to MEMBER-5): the category first, the lot rule before the picker, three ranked lots at
 * most, the role in percent and years with its value from the contract, the gap in money, every unmet rule as a
 * sentence, Send locked and naming the rule, the cash-only door with two doors of one size, and a household's
 * subtotals. Each figure asserted here is recomputed with the contract's own function and compared to the DOM.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { checkOffer, lotMinimumMinor, needsValuation, offerValue, roleValueMinor, shortlistCheck, type CashPart, type GoodsPart, type OfferCheck, type RolePart } from "@shared/crowdpool";
import { fixtureCampaign, FIXTURE_ROLES, CAT_A } from "./api.fixtures";
import { offerBody, type CampaignRead, type CrowdpoolRole, type OfferDraft } from "./api";
import Builder from "./Builder";
import { DOOR_SIZE } from "./Cofounder";
import { moneyMinor } from "./format";
import { MAKER_REF, addHolder, addPart, asContractOffer, chooseCategory as chooseCategoryOf, emptyDraft, newRolePart, rankLot, setSeatKind } from "./offerDraft";
import { EUR, role } from "@shared/crowdpool/__fixtures__/campaign";
import { OFFER_WORDS_MAX } from "@shared/crowdpoolRoutes";

vi.mock("@/components/roleCard/ValueCallout", () => ({ default: () => <div data-testid="value-callout" /> }));
vi.mock("wouter", () => ({
  Link: ({ children, href, ...rest }: { children: React.ReactNode; href?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null }));

afterEach(cleanup);

let last: OfferDraft | null = null;
function Harness({ read, start, serverCheck = null, roles = FIXTURE_ROLES }: { read: CampaignRead; start?: OfferDraft; serverCheck?: OfferCheck | null; roles?: CrowdpoolRole[] }) {
  const [draft, setDraft] = useState<OfferDraft>(start ?? emptyDraft(read.settings));
  last = draft;
  // A fixed day, never the clock: the check refuses a payment date already past (v1.2.2), so the real date would make
  // these tests change answer as time goes by.
  return <Builder read={read} roles={roles} draft={draft} onChange={setDraft} saveState="idle" onRetrySave={() => undefined} onSend={() => undefined} sending={false} serverRefusals={[]} serverRoute={null} serverCheck={serverCheck} today={TODAY} />;
}

const TODAY = "2026-12-12";
const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const qa = (sel: string) => Array.from(document.querySelectorAll(sel)) as HTMLElement[];

/** Walk 3 W12: a new role part starts with no role chosen, so a test adds one and picks the first role, as a person would. */
function addRole(roleId: string = FIXTURE_ROLES[0].roleId) {
  fireEvent.click(q("[data-add-role]") as HTMLElement);
  const picks = Array.from(document.querySelectorAll("[data-role-pick]")) as HTMLSelectElement[];
  fireEvent.change(picks[picks.length - 1] as HTMLSelectElement, { target: { value: roleId } });
}
const read = fixtureCampaign({ settings: { maxYears: 7 } });

function chooseCategory(id: string) {
  const radio = q(`[data-category-option="${id}"] input`) as HTMLInputElement;
  fireEvent.click(radio);
}

describe("the place comes first (research REC-07, REC-15, REC-16; R27)", () => {
  it("the first field is the lot category, and it shows each category's minimum", () => {
    render(<Harness read={read} />);
    const first = q("[data-builder] input, [data-builder] select") as HTMLInputElement;
    expect(first.closest("[data-category-option]")).not.toBeNull();
    expect(q('[data-category-option="cat-b"] [data-category-minimum]')?.textContent).toContain(moneyMinor(read.settings.categories[1].minimumMinor, "EUR"));
  });

  it("shows how lots are given out before the picker", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    const rule = q("[data-lot-rule]") as HTMLElement;
    const picker = q("[data-lot-picker]") as HTMLElement;
    expect(rule.textContent).toContain("first come, first served");
    expect(rule.compareDocumentPosition(picker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("ranks up to three lots and then locks the picker, saying why", () => {
    const big = fixtureCampaign({ offers: [], settings: { lots: [...read.settings.lots, { id: "a4", label: "A4", categoryId: CAT_A, minimumMinor: null, placeRef: null, source: "hand", confirmed: true }] } });
    render(<Harness read={big} />);
    chooseCategory(CAT_A);
    for (const id of ["a1", "a2", "a3"]) fireEvent.click(q(`[data-pick-lot="${id}"] button`) as HTMLElement);
    expect(qa("[data-ranked-lot]").map((e) => e.dataset.rankedLot)).toEqual(["a1", "a2", "a3"]);
    expect((q('[data-pick-lot="a4"] button') as HTMLButtonElement).disabled).toBe(true);
    expect(q("[data-rank-full]")).not.toBeNull();
  });
});

describe("each lot's own price in the builder (walk 2, W9 and W10)", () => {
  const cats = read.settings.categories;
  const a3 = read.settings.lots.find((l) => l.id === "a3")!;
  const catA = moneyMinor(cats[0].minimumMinor, "EUR");
  const ownA3 = moneyMinor(lotMinimumMinor(a3, cats)!, "EUR");

  it("says \"from\" before the minimum of a category whose lots ask more, and \"minimum\" before the rest", () => {
    render(<Harness read={read} />);
    expect(lotMinimumMinor(a3, cats)).toBeGreaterThan(cats[0].minimumMinor);
    expect(q(`[data-category-option="${CAT_A}"] [data-category-minimum]`)?.textContent).toBe(`from ${catA}`);
    expect(q('[data-category-option="cat-b"] [data-category-minimum]')?.textContent).toBe(`minimum ${moneyMinor(cats[1].minimumMinor, "EUR")}`);
    // The radio is named by the category and the same words (walk W4).
    expect(screen.getByRole("radio", { name: `${cats[0].label} from ${catA}` })).toBeTruthy();
  });

  it("shows a lot's own price beside its name in the picker and in the ranking, and none for a lot at its category's", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    expect(q('[data-pick-lot="a3"] [data-lot-own-minimum]')?.textContent).toBe(`priced on its own at ${ownA3}`);
    expect(q('[data-pick-lot="a1"] [data-lot-own-minimum]')).toBeNull();
    fireEvent.click(q('[data-pick-lot="a3"] button') as HTMLElement);
    fireEvent.click(q('[data-pick-lot="a1"] button') as HTMLElement);
    expect(q('[data-ranked-lot="a3"] [data-lot-own-minimum]')?.textContent).toBe(`priced on its own at ${ownA3}`);
    expect(q('[data-ranked-lot="a1"] [data-lot-own-minimum]')).toBeNull();
  });

  it("names the lot's own minimum when the offer reaches the category's and not that lot's", () => {
    const between = Math.round((cats[0].minimumMinor + lotMinimumMinor(a3, cats)!) / 2);
    const start = rankLot(rankLot(addPart(chooseCategoryOf(emptyDraft(read.settings), CAT_A), { id: "cash-1", kind: "cash", amountMinor: between, years: 1, instalments: [{ dueOn: "2027-01-01", amountMinor: between }] }), "a1"), "a3");
    // The contract decides which lots are out of reach; the page names the figure it measured against.
    expect(checkOffer(asContractOffer(start), read.settings, read.table, TODAY).preferredLotsOutOfReach).toEqual(["a3"]);
    render(<Harness read={read} start={start} />);
    expect(q('[data-ranked-lot="a3"] [data-lot-out-of-reach]')?.textContent).toBe(`Your offer does not reach this lot's own minimum of ${ownA3} yet.`);
    expect(q('[data-ranked-lot="a1"] [data-lot-out-of-reach]')).toBeNull();
  });

  it("names the category's minimum for a lot that asks it, when the offer reaches neither", () => {
    const start = rankLot(rankLot(chooseCategoryOf(emptyDraft(read.settings), CAT_A), "a1"), "a3");
    expect(checkOffer(asContractOffer(start), read.settings, read.table, TODAY).preferredLotsOutOfReach).toEqual(["a1", "a3"]);
    render(<Harness read={read} start={start} />);
    expect(q('[data-ranked-lot="a1"] [data-lot-out-of-reach]')?.textContent).toBe(`Your offer does not reach this lot's minimum of ${catA} yet.`);
    expect(q('[data-ranked-lot="a3"] [data-lot-out-of-reach]')?.textContent).toBe(`Your offer does not reach this lot's own minimum of ${ownA3} yet.`);
  });
});

describe("the role (R8, R20; research REC-06, REC-14)", () => {
  it("takes a commitment in percent and years from 1 to the most, never hours, and shows the contract's value", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    addRole();
    const block = q("[data-role-block]") as HTMLElement;
    const labels = Array.from(block.querySelectorAll("label")).map((l) => l.textContent ?? "");
    expect(labels.some((l) => /hour/i.test(l))).toBe(false);
    expect(block.querySelector("[data-commitment-input]")).not.toBeNull();
    const years = Array.from((q("[data-role-years]") as HTMLSelectElement).options).map((o) => Number(o.value));
    expect(years).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const part = last!.parts[0] as RolePart;
    expect(q("[data-role-value]")?.dataset.roleValue).toBe(String(roleValueMinor(part, "EUR")));
    expect(q("[data-role-value]")?.textContent).toContain(moneyMinor(roleValueMinor(part, "EUR") as number, "EUR"));
  });

  it("changing the years changes the value to the contract's figure", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    addRole();
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "2" } });
    const part = last!.parts[0] as RolePart;
    expect(part.years).toBe(2);
    expect(q("[data-role-value]")?.dataset.roleValue).toBe(String(roleValueMinor(part, "EUR")));
  });
});

describe("the running total and the rules (research REC-13, REC-20, REC-22)", () => {
  it("shows the minimum first, then the total and the gap in money from checkOffer", () => {
    render(<Harness read={read} />);
    chooseCategory("cat-b");
    addRole();
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "1" } });
    const c = checkOffer(last!, read.settings, read.table);
    expect(c.gapMinor).toBeGreaterThan(0);
    expect(q("[data-total-minimum]")?.dataset.totalMinimum).toBe(String(c.needValueMinor));
    expect(q("[data-total]")?.dataset.total).toBe(String(c.valueMinor));
    expect(q("[data-gap]")?.dataset.gap).toBe(String(c.gapMinor));
    expect(q("[data-gap]")?.textContent).toContain(moneyMinor(c.gapMinor, "EUR"));
    expect(q('[data-refusal="VALUE_BELOW_MINIMUM"]')?.textContent).toContain(moneyMinor(c.gapMinor, "EUR"));
  });

  it("locks Send and names the rule while anything is unmet", () => {
    render(<Harness read={read} />);
    chooseCategory("cat-b");
    const send = q("[data-send]") as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(q("[data-send-locked]")?.textContent).toContain("Send opens once this is done:");
    expect(send.getAttribute("aria-describedby")).toBe(q("[data-send-locked]")?.id);
  });

  it("opens Send when every rule is met, and says once that an offer over the minimum is welcome", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    addRole();
    const c = checkOffer(asContractOffer(last!), read.settings, read.table, TODAY);
    expect(c.ok).toBe(true);
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false);
    expect(qa("[data-over-minimum]")).toHaveLength(1);
    expect(q("[data-refusals]")).toBeNull();
  });

  it("a cash-only offer shows the investor door and Add a role at one size, in no error colour", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    fireEvent.click(q('[data-add-part="cash"]') as HTMLElement);
    fireEvent.change(q('[data-part-kind="cash"] input') as HTMLInputElement, { target: { value: "60000" } });
    const door = q("[data-cash-only-door]") as HTMLElement;
    expect(door.textContent).toContain("Every co-founder brings a role.");
    // Above the lot's minimum, and still not sendable: the welcome line waits for an offer that can be sent.
    expect(checkOffer(last!, read.settings, read.table).gapMinor).toBe(0);
    expect(q("[data-over-minimum]")).toBeNull();
    const add = door.querySelector("[data-cash-only-add-role]") as HTMLElement;
    const invest = door.querySelector("[data-investor-door]") as HTMLElement;
    for (const cls of DOOR_SIZE.split(" ")) {
      expect(add.className.split(" ")).toContain(cls);
      expect(invest.className.split(" ")).toContain(cls);
    }
    expect(door.innerHTML).not.toMatch(/destructive|red-/);
    fireEvent.click(add);
    expect(q("[data-role-block]")).not.toBeNull();
    expect(q("[data-cash-only-door]")).toBeNull();
  });
});

describe("a household (R9, research REC-17)", () => {
  it("shows a subtotal per member and refuses Send with no role in it", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    fireEvent.click(q('[data-seat-kind="household"] input') as HTMLElement);
    fireEvent.change(screen.getByLabelText("Add a person"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByText("Add"));
    fireEvent.click(q('[data-add-part="equipment"]') as HTMLElement);
    fireEvent.change(q('[data-part-kind="equipment"] input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "90000" } });
    expect(q('[data-refusal="NO_ROLE"]')).not.toBeNull();
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(true);
    addRole();
    expect(qa("[data-member-subtotal]").map((e) => e.dataset.memberSubtotal)).toEqual(["self", "h2", "together"]);
    expect(q('[data-refusal="NO_ROLE"]')).toBeNull();
  });
});

describe("a household's parts under each member (research REC-17, contract v1.2)", () => {
  it("puts each part under the member who brings it, and the rest under all of them together", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    fireEvent.click(q('[data-seat-kind="household"] input') as HTMLElement);
    fireEvent.change(screen.getByLabelText("Add a person"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByText("Add"));
    addRole();
    fireEvent.click(q('[data-add-part="cash"]') as HTMLElement);
    fireEvent.change(q('[data-part-kind="cash"] input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "20000" } });
    fireEvent.change(q('[data-part-kind="cash"] [data-brought-by] select') as HTMLSelectElement, { target: { value: "h2" } });
    fireEvent.click(q('[data-add-part="equipment"]') as HTMLElement);
    fireEvent.change(q('[data-part-kind="equipment"] input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "5000" } });
    const d = last!;
    const sam = d.parts.filter((p) => p.holderRef === "h2");
    expect(sam.map((p) => p.kind)).toEqual(["cash"]);
    const value = (parts: typeof d.parts) => moneyMinor(offerValue({ parts }, read.settings, read.table).valueMinor, "EUR");
    expect(q('[data-member-subtotal="h2"] [data-member-value]')?.textContent).toBe(value(sam));
    expect(q('[data-member-subtotal="self"] [data-member-value]')?.textContent).toBe(value(d.parts.filter((p) => p.holderRef === "self")));
    expect(q('[data-member-subtotal="together"] [data-member-value]')?.textContent).toBe(value(d.parts.filter((p) => p.kind !== "role" && !p.holderRef)));
    // K19 (v1.2.5): the stated equipment awaits a steward's valuation, said under its subtotal; Sam's cash counts at face.
    expect(q('[data-member-subtotal="together"] [data-member-awaiting]')?.textContent).toBe(`${moneyMinor(500_000, "EUR")} awaiting valuation`);
    expect(q('[data-member-subtotal="h2"] [data-member-awaiting]')).toBeNull();
  });
});

describe("the village's token already held (R25)", () => {
  it("counts toward the minimum by the contract's own figure, and can lift an offer over it", () => {
    const withRate = fixtureCampaign({ settings: { maxYears: 7 }, table: { tokensPerUnit: 1 }, withSettings: true });
    const base = emptyDraft(withRate.settings);
    const start = { ...base, place: { kind: "lot" as const, categoryId: CAT_A, preferredLotIds: [], assignedLotId: null }, parts: [role({ id: "r9", years: 1, commitmentPct: 30 })] };
    const short = checkOffer(start, withRate.settings, withRate.table);
    expect(short.gapMinor).toBeGreaterThan(0);
    // Whole tokens (decimals 0), one per whole euro at this rate: enough to cover the gap.
    const units = Math.ceil(short.gapMinor / 100);
    render(<Harness read={withRate} start={{ ...start, heldUnits: [{ holderRef: "self", units, decimals: 0 }] }} />);
    const c = checkOffer(last!, withRate.settings, withRate.table);
    expect(c.heldMinor).toBeGreaterThanOrEqual(short.gapMinor);
    expect(q("[data-held]")?.dataset.held).toBe(String(c.heldMinor));
    expect(q("[data-held]")?.textContent).toContain(moneyMinor(c.heldMinor, "EUR"));
    expect(q('[data-refusal="VALUE_BELOW_MINIMUM"]')).toBeNull();
  });

  it("prices them at a fractional rate as the contract does: 2 tokens per 3 euros (v1.2.4)", () => {
    const withRate = fixtureCampaign({ settings: { maxYears: 7 }, table: { tokensPerUnit: { numerator: 2, denominator: 3 } }, withSettings: true });
    const start = { ...emptyDraft(withRate.settings), place: { kind: "lot" as const, categoryId: CAT_A, preferredLotIds: [], assignedLotId: null }, parts: [role({ id: "r9", years: 1, commitmentPct: 30 })] };
    // 200 whole tokens at 2 per 3 euros are worth 300 euros.
    render(<Harness read={withRate} start={{ ...start, heldUnits: [{ holderRef: "self", units: 200, decimals: 0 }] }} />);
    expect(q("[data-held]")?.dataset.held).toBe("30000");
    expect(q("[data-held]")?.textContent).toContain(moneyMinor(30_000, "EUR"));
  });
});

describe("cash with no role on a partner's offer (K7, R40)", () => {
  it("refuses it and opens the investor door with the contract's words", () => {
    render(<Harness read={read} />);
    fireEvent.click(q("[data-partner-toggle] input") as HTMLElement);
    fireEvent.click(q('[data-add-part="equipment"]') as HTMLElement);
    fireEvent.change(q('[data-part-kind="equipment"] input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "5000" } });
    expect(q("[data-cash-only-door]")).toBeNull();
    fireEvent.click(q('[data-add-part="cash"]') as HTMLElement);
    fireEvent.change(q('[data-part-kind="cash"] input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "1000" } });
    expect(checkOffer(last!, read.settings, read.table).refusals.map((r) => r.code)).toContain("CASH_NEEDS_ROLE");
    const door = q("[data-cash-only-door]") as HTMLElement;
    expect(door.querySelector("[data-door-code]")?.getAttribute("data-door-code")).toBe("CASH_NEEDS_ROLE");
    expect(door.textContent).toContain("Cash comes with a role here.");
    expect(door.querySelector("[data-investor-door]")).not.toBeNull();
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("a role whose band this reader may not read (bandHidden)", () => {
  it("shows no figure the band could be read from, and lets the server's own check decide Send", () => {
    const start = { ...emptyDraft(read.settings), place: { kind: "lot" as const, categoryId: CAT_A, preferredLotIds: [], assignedLotId: null } };
    const withHidden = { ...start, parts: [newRolePart(FIXTURE_ROLES.find((r) => r.bandHidden)!, "self", read.settings)] };
    // The server values the role from its card; here a check that passes stands for its answer.
    const server: OfferCheck = { ...checkOffer(withHidden, read.settings, read.table), ok: true, refusals: [], gapMinor: 0, valueMinor: 123_456_00 };
    render(<Harness read={read} start={withHidden} serverCheck={server} />);
    expect(q("[data-role-value]")?.dataset.roleValue).toBe("hidden");
    expect(q('[data-total="hidden"]')?.textContent).toContain("Your offer reaches the minimum.");
    expect(q("[data-subtotal='role']")).toBeNull();
    expect(document.body.textContent).not.toContain(moneyMinor(123_456_00, "EUR"));
    expect(q('[data-summary-part-value="hidden"]')?.textContent).toBe("Valued by the village");
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false);
  });

  it("without the server's answer yet, Send waits and no figure shows", () => {
    const start = { ...emptyDraft(read.settings), place: { kind: "lot" as const, categoryId: CAT_A, preferredLotIds: [], assignedLotId: null } };
    render(<Harness read={read} start={{ ...start, parts: [newRolePart(FIXTURE_ROLES.find((r) => r.bandHidden)!, "self", read.settings)] }} />);
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(true);
    expect(q('[data-total="hidden"]')).not.toBeNull();
    expect(q('[data-refusal="VALUE_BELOW_MINIMUM"]')).toBeNull();
  });
});

describe("everyone named on an offer confirms their address (K16)", () => {
  it("takes each person's email, says who still has to confirm, and flags a malformed address", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    fireEvent.click(q('[data-seat-kind="household"] input') as HTMLElement);
    expect(q("[data-holders-confirm]")?.textContent).toContain("once everyone named on it has confirmed");
    fireEvent.change(screen.getByLabelText("Add a person"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByText("Add"));
    expect(q('[data-holder="h2"]')?.dataset.holderState).toBe("no-address");
    fireEvent.change(q('[data-holder="h2"] [data-holder-email]') as HTMLInputElement, { target: { value: "sam@example" } });
    expect(q('[data-holder="h2"] [data-holder-email]')?.getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(q('[data-holder="h2"] [data-holder-email]') as HTMLInputElement, { target: { value: "sam@example.org" } });
    expect(q('[data-holder="h2"]')?.dataset.holderState).toBe("waiting");
    expect(last!.holderEmails).toEqual({ h2: "sam@example.org" });
  });

  it("shows a confirmed person as confirmed and keeps their address fixed", () => {
    const start = { ...emptyDraft(read.settings), seatKind: "household" as const, holders: [{ ref: "self" }, { ref: "h2" }], holderLabels: { h2: "Sam" }, holderEmails: { h2: "sam@example.org" }, holderVerified: { h2: true } };
    render(<Harness read={read} start={start} />);
    expect(q('[data-holder="h2"]')?.dataset.holderState).toBe("confirmed");
    expect((q('[data-holder="h2"] [data-holder-email]') as HTMLInputElement).disabled).toBe(true);
  });
});

describe("contract v1.2.2 in the builder", () => {
  /** A role offer in category A that meets every rule, with the parts given. */
  const ready = (d: OfferDraft = emptyDraft(read.settings)) => addPart(chooseCategoryOf(d, CAT_A), newRolePart(FIXTURE_ROLES[0], MAKER_REF, read.settings));

  it("a person still to confirm holds the stewards' shortlist, never Send (K16, v1.2.3)", () => {
    const start = addHolder(setSeatKind(ready(), "household"), "Sam", "sam@example.org");
    // The contract keeps HOLDER_UNVERIFIED for the stewards' moves (shortlistCheck), not the person's Send.
    expect(shortlistCheck(asContractOffer(start), read.settings, read.table)).toEqual({ ok: false, code: "HOLDER_UNVERIFIED", refs: ["h2"] });
    render(<Harness read={read} start={start} />);
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false);
    expect(q('[data-refusal="HOLDER_UNVERIFIED"]')).toBeNull();
    expect(q('[data-holder="h2"]')?.dataset.holderState).toBe("waiting");
    expect(q("[data-holders-confirm]")?.textContent).toContain("The stewards can shortlist your offer once everyone named on it has confirmed.");
  });

  it("the read's own today is the check's today, before this browser's (ENGINE 49f5b6f9)", () => {
    const later: CampaignRead = { ...read, campaign: { ...read.campaign, today: "2027-01-10" } };
    const start = addPart(ready(), { id: "cash-1", kind: "cash", amountMinor: 500_000, years: 1, instalments: [{ dueOn: "2027-01-01", amountMinor: 500_000 }] });
    render(<Harness read={later} start={start} />);
    expect(q('[data-refusal="PART_TOO_LONG"]')).not.toBeNull();
  });

  it("refuses a payment date already past, by the village's today (PART_TOO_LONG, S14)", () => {
    const start = addPart(ready(), { id: "cash-1", kind: "cash", amountMinor: 500_000, years: 1, instalments: [{ dueOn: "2026-12-01", amountMinor: 500_000 }] });
    render(<Harness read={read} start={start} />);
    expect(q('[data-refusal="PART_TOO_LONG"]')?.textContent).toContain("no payment date is already past");
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("takes the same payment date from today on", () => {
    const start = addPart(ready(), { id: "cash-1", kind: "cash", amountMinor: 500_000, years: 1, instalments: [{ dueOn: "2026-12-20", amountMinor: 500_000 }] });
    render(<Harness read={read} start={start} />);
    expect(q('[data-refusal="PART_TOO_LONG"]')).toBeNull();
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("parts with no value yet, and stated values awaiting a steward (v1.2.3, K19)", () => {
  it("a part above the cap says so as a refusal, and is not counted as waiting on the stewards", () => {
    const start = addPart(chooseCategoryOf(emptyDraft(read.settings), CAT_A), { id: "goods-1", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: 20_000_000_000, years: 1 });
    render(<Harness read={read} start={start} />);
    expect(q('[data-refusal="VALUE_ABOVE_CAP"]')).not.toBeNull();
    expect(q("[data-unpriced]")).toBeNull();
  });

  it("a stated value counts for Send and is shown as awaiting a steward's valuation (K19)", () => {
    const withRole = addPart(chooseCategoryOf(emptyDraft(read.settings), CAT_A), newRolePart(FIXTURE_ROLES[0], MAKER_REF, read.settings));
    const start = addPart(withRole, { id: "goods-1", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: 1_000_000, years: 1 });
    expect(needsValuation(start, read.settings, read.table)).toEqual(["goods-1"]);
    render(<Harness read={read} start={start} />);
    expect(q("[data-awaiting-valuation]")?.dataset.awaitingValuation).toBe("1");
    expect(q("[data-unpriced]")).toBeNull();
    expect(q('[data-summary-part="goods-1"] [data-summary-awaiting]')?.textContent).toBe("The value you gave, awaiting a steward's valuation");
    expect(q('[data-summary-part="goods-1"] [data-summary-part-value]')?.textContent).toBe(moneyMinor(1_000_000, "EUR"));
  });
});

describe("the approvals record stays with the stewards in the builder (ENGINE 49f5b6f9)", () => {
  it("shows neither who recorded the approvals nor their note", () => {
    const approvals = { recordedBy: "Ana Ruiz-Steward", recordedAt: "2026-11-30T10:00:00Z", approved: true as const, note: "Counsel advised yes on the thirtieth" };
    const withRecord = fixtureCampaign({ settings: { maxYears: 7, approvals }, withSettings: true });
    render(<Harness read={withRecord} start={addPart(chooseCategoryOf(emptyDraft(withRecord.settings), CAT_A), newRolePart(FIXTURE_ROLES[0], MAKER_REF, withRecord.settings))} />);
    const text = document.body.textContent ?? "";
    expect(text).not.toContain("Ana Ruiz-Steward");
    expect(text).not.toContain("Counsel advised yes");
  });
});

describe("the name to show follows the contract's name rule (v1.2.5)", () => {
  function nameField(value: string) {
    render(<Harness read={read} />);
    fireEvent.click(q("[data-show-name] input") as HTMLElement);
    fireEvent.change(q("[data-display-name] input") as HTMLInputElement, { target: { value } });
  }

  it("says why it refuses a name with a phone number in it", () => {
    nameField("Ana 555 123 456");
    expect(q("[data-name-refused]")?.dataset.nameRefused).toBe("CONTACT_DETAIL");
    expect(q("[data-name-refused]")?.textContent).toBe("This name cannot be shown. Use a name with letters and spaces, and leave out phone numbers and email or web addresses.");
    expect(q("[data-display-name] input")?.getAttribute("aria-invalid")).toBe("true");
  });

  it("refuses an email address too", () => {
    nameField("ana@example.org");
    expect(q("[data-name-refused]")).not.toBeNull();
  });

  it("refuses six digits split by commas (v1.2.6) as a contact detail", () => {
    nameField("Ana 12,34,56");
    expect(q("[data-name-refused]")?.dataset.nameRefused).toBe("CONTACT_DETAIL");
  });

  it("says a pasted hidden character is the reason, in its own sentence (v1.2.9)", () => {
    // A hidden character can carry an address, so the rule refuses the name rather than publish it.
    nameField("A\u200Bna");
    expect(q("[data-name-refused]")?.dataset.nameRefused).toBe("HIDDEN_CHARACTER");
    expect(q("[data-name-refused]")?.textContent).toBe("Your name has hidden characters, often from copying and pasting. Please type it in.");
    expect(q("[data-name-shown]")).toBeNull();
  });

  it("says a word in two alphabets is the reason (v1.2.9)", () => {
    // A Cyrillic A in an otherwise Latin word.
    nameField("\u0410nna Ruiz");
    expect(q("[data-name-refused]")?.dataset.nameRefused).toBe("MIXED_SCRIPT");
    expect(q("[data-name-refused]")?.textContent).toBe("One word in your name mixes letters from different alphabets. Please type each word in one alphabet.");
  });

  it("says nothing of a blank name", () => {
    nameField("   ");
    expect(q("[data-name-refused]")).toBeNull();
    expect(q("[data-name-shown]")).toBeNull();
  });

  it("shows the cleaned form it would publish", () => {
    nameField("A\u202Ena");
    expect(q("[data-name-shown]")?.textContent).toBe("It will be shown as: Ana");
    expect(q("[data-name-refused]")).toBeNull();
  });

  it("says nothing of a plain name", () => {
    nameField("Wren Halloway");
    expect(q("[data-name-refused]")).toBeNull();
    expect(q("[data-name-shown]")).toBeNull();
  });
});

describe("everyone named can be reached (K33, the contract's HOLDER_UNREACHABLE since v1.2.12)", () => {
  const withRole = () => addPart(chooseCategoryOf(emptyDraft(read.settings), CAT_A), newRolePart(FIXTURE_ROLES[0], MAKER_REF, read.settings));

  it("holds Send while a named person has no email address, and says what to do", () => {
    const start = addHolder(setSeatKind(withRole(), "household"), "Sam");
    render(<Harness read={read} start={start} />);
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(true);
    expect(q('[data-refusal="HOLDER_UNREACHABLE"]')?.textContent).toContain("Someone named on your offer has no email address yet, so we cannot ask them to confirm.");
    expect(q('[data-refusal="HOLDER_UNREACHABLE"]')?.textContent).toContain("Add an email address for each person you name, or take them off the offer.");
    expect(q("[data-send-locked]")?.textContent).toContain("has no email address yet");
  });

  it("says it once however many people lack an address", () => {
    const start = addHolder(addHolder(setSeatKind(withRole(), "household"), "Sam"), "Kit");
    render(<Harness read={read} start={start} />);
    expect(document.querySelectorAll('[data-refusal="HOLDER_UNREACHABLE"]')).toHaveLength(1);
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("opens Send once they have an address, or have already confirmed one", () => {
    render(<Harness read={read} start={addHolder(setSeatKind(withRole(), "household"), "Sam", "sam@example.org")} />);
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false);
    expect(q('[data-refusal="HOLDER_UNREACHABLE"]')).toBeNull();
    cleanup();
    render(<Harness read={read} start={{ ...addHolder(setSeatKind(withRole(), "household"), "Sam"), holderVerified: { h2: true } }} />);
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("every radio and tick says what it is (walk W4)", () => {
  it("names each one by its own visible words, and no radio's value is the browser's default", () => {
    const start = addPart(setSeatKind(emptyDraft(read.settings), "household"), { id: "goods-1", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: 100_000, years: 1 });
    render(<Harness read={read} start={{ ...start, showName: true }} />);
    const inputs = Array.from(document.querySelectorAll('[data-builder] input[type="radio"], [data-builder] input[type="checkbox"]')) as HTMLInputElement[];
    expect(inputs.length).toBeGreaterThanOrEqual(8);
    for (const input of inputs) {
      const ids = (input.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
      const words = ids.map((id) => document.getElementById(id)?.textContent?.trim() ?? "").join(" ").trim();
      expect(words, input.outerHTML.slice(0, 80)).not.toBe("");
      if (input.type === "radio") expect(input.value, input.outerHTML.slice(0, 80)).not.toBe("on");
    }
  });

  it("reads a category with its minimum", () => {
    render(<Harness read={read} />);
    const radio = q(`[data-category-option="${CAT_A}"] input`) as HTMLInputElement;
    const words = (radio.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    expect(words).toContain(read.settings.categories[0].label);
    expect(words).toContain(moneyMinor(read.settings.categories[0].minimumMinor, "EUR"));
  });
});

describe("each category's own line in the choice (K34, contract v1.2.13)", () => {
  it("shows it under the category's name and describes the radio by it; one the contract refuses shows nothing", () => {
    const RYE = "Each comes with its condo built. The sooner you reserve, the more say you have in its design.";
    const [a, b, ...rest] = read.settings.categories;
    const described = fixtureCampaign({ settings: { maxYears: 7, categories: [{ ...a, description: RYE }, { ...b, description: "Call 0412 345 678 to reserve" }, ...rest] }, withSettings: true });
    render(<Harness read={described} />);
    const optA = q(`[data-category-option="${a.id}"]`) as HTMLElement;
    const aboutA = optA.querySelector("[data-category-description]") as HTMLElement;
    expect(aboutA.textContent).toBe(RYE);
    expect(optA.querySelector('input[type="radio"]')?.getAttribute("aria-describedby")).toBe(aboutA.id);
    const optB = q(`[data-category-option="${b.id}"]`) as HTMLElement;
    expect(optB.querySelector("[data-category-description]")).toBeNull();
    expect(optB.querySelector('input[type="radio"]')?.hasAttribute("aria-describedby")).toBe(false);
  });
});

describe("walk 3, fix wave 5: the builder (W12, W13, W14, W15)", () => {
  const sendButton = () => q("[data-send]") as HTMLButtonElement;

  it("W12: Choose a role adds a role with none chosen, and Send waits until the person picks one", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    fireEvent.click(q("[data-add-role]") as HTMLElement);
    const pick = q("[data-role-pick]") as HTMLSelectElement;
    expect(pick.value).toBe("");
    expect(pick.options[0]?.textContent).toBe("Choose a role");
    expect(pick.options[0]?.disabled).toBe(true);
    expect((last!.parts[0] as RolePart).roleId).toBe("");
    expect(q("[data-role-block]")?.dataset.roleChosen).toBe("no");
    expect(q("[data-commitment-input]")).toBeNull();
    expect(sendButton().disabled).toBe(true);
    expect(q("[data-send-locked]")?.textContent).toBe("Send opens once this is done: Choose which role you will take.");
    // With enough brought besides, the contract finds nothing to refuse (a role part is there, its value not yet
    // known), so only the wait for the choice holds Send.
    fireEvent.click(q('[data-add-part="equipment"]') as HTMLElement);
    fireEvent.change(q('[data-part-kind="equipment"] input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "90000" } });
    expect(checkOffer(asContractOffer(last!), read.settings, read.table, TODAY).ok).toBe(true);
    expect(sendButton().disabled).toBe(true);
    expect(q("[data-send-locked]")?.textContent).toBe("Send opens once this is done: Choose which role you will take.");
    fireEvent.change(pick, { target: { value: FIXTURE_ROLES[0].roleId } });
    expect((last!.parts[0] as RolePart).roleId).toBe(FIXTURE_ROLES[0].roleId);
    expect(q("[data-role-block]")?.dataset.roleChosen).toBe("yes");
    expect(q("[data-commitment-input]")).not.toBeNull();
    expect(sendButton().disabled).toBe(false);
  });

  it("W14: a worth that is not a number says so beside the field, counts as nothing, and holds Send until it reads", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    addRole();
    fireEvent.click(q('[data-add-part="equipment"]') as HTMLElement);
    const worth = q('[data-part-kind="equipment"] input[inputmode="decimal"]') as HTMLInputElement;
    const stated = () => (last!.parts.find((p) => p.kind === "equipment") as GoodsPart).statedValueMinor;
    fireEvent.change(worth, { target: { value: "1" } });
    expect(stated()).toBe(EUR(1));
    fireEvent.change(worth, { target: { value: "1small tractor" } });
    const said = q("[data-amount-unreadable]");
    expect(said?.textContent).toBe("Write a number, like 18000.");
    expect(worth.getAttribute("aria-invalid")).toBe("true");
    expect(worth.getAttribute("aria-describedby")).toBe(said?.id);
    expect(stated()).toBe(0);
    expect(sendButton().disabled).toBe(true);
    expect(q("[data-send-locked]")?.textContent).toBe("Send opens once this is done: Write each amount as a number, like 18000.");
    fireEvent.change(worth, { target: { value: "18000" } });
    expect(q("[data-amount-unreadable]")).toBeNull();
    expect(worth.getAttribute("aria-invalid")).toBeNull();
    expect(stated()).toBe(EUR(18_000));
    expect(sendButton().disabled).toBe(false);
  });

  it("W14: the cash field says the same, and a part taken off with words in it no longer holds Send", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    addRole();
    fireEvent.click(q('[data-add-part="cash"]') as HTMLElement);
    fireEvent.change(q('[data-part-kind="cash"] input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "50k" } });
    expect(q('[data-part-kind="cash"] [data-amount-unreadable]')?.textContent).toBe("Write a number, like 18000.");
    expect((last!.parts.find((p) => p.kind === "cash") as CashPart).amountMinor).toBe(0);
    expect(sendButton().disabled).toBe(true);
    fireEvent.click(screen.getByText("Remove cash"));
    expect(q('[data-part-kind="cash"]')).toBeNull();
    expect(sendButton().disabled).toBe(false);
  });

  it("live QA, 23 Dec: each Remove says what it removes, and the price leaves the words their width on a phone", () => {
    render(<Harness read={read} />);
    fireEvent.click(q('[data-add-part="equipment"]') as HTMLElement);
    fireEvent.click(q('[data-add-part="knowledge"]') as HTMLElement);
    expect(screen.getByRole("button", { name: "Remove: Equipment" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove: Know-how" })).toBeTruthy();
    // No layout here (jsdom), so the classes that wrap it are held: the card wraps, and the price takes a whole line.
    const card = q(`[data-category-option="${CAT_A}"]`) as HTMLElement;
    expect(card.classList.contains("flex-wrap")).toBe(true);
    expect((card.querySelector("[data-category-minimum]") as HTMLElement).classList.contains("basis-full")).toBe(true);
    // A payment date's row can shrink, and its date takes a whole line there.
    fireEvent.click(q('[data-add-part="cash"]') as HTMLElement);
    fireEvent.click(screen.getByText("Add a payment date"));
    const row = q("[data-instalment]") as HTMLElement;
    expect(row.classList.contains("grid-cols-[minmax(0,1fr)_auto]")).toBe(true);
    expect(row.firstElementChild?.classList.contains("col-span-2")).toBe(true);
  });

  it("W13: the cash guidance gives the share in whole units, as the campaign page does", () => {
    const withCents = { ...read, cash: { ...read.cash, perLot: read.cash.perLot.map((l) => ({ ...l, shareMinor: 6_183_498 })) } };
    render(<Harness read={withCents} />);
    chooseCategory(CAT_A);
    fireEvent.click(q('[data-pick-lot="a1"] button') as HTMLElement);
    fireEvent.click(q('[data-add-part="cash"]') as HTMLElement);
    // Rounded up since walk 4 W29: bringing the figure shown always meets the share.
    expect(q("[data-cash-guidance]")?.textContent).toBe("This place's share of the cash still needed is €61,835. Offers that bring at least that are more likely to be accepted.");
  });

  it("W15: each lot's button is named with its lot, after the words it shows", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    const names = () => qa("[data-pick-lot] button").map((b) => [b.textContent, b.getAttribute("aria-label")]);
    expect(names().every(([shown, name]) => name !== null && name.startsWith(`${shown}: `))).toBe(true);
    const open = () => qa("[data-pick-lot]").filter((li) => !(li.querySelector("button") as HTMLButtonElement).disabled);
    const [first, second] = open();
    expect(first?.querySelector("button")?.getAttribute("aria-label")).toBe(`Add as first choice: ${read.settings.lots.find((l) => l.id === first?.dataset.pickLot)?.label}`);
    fireEvent.click(first?.querySelector("button") as HTMLElement);
    expect(second?.querySelector("button")?.getAttribute("aria-label")).toBe(`Add as second choice: ${read.settings.lots.find((l) => l.id === second?.dataset.pickLot)?.label}`);
  });
});

describe("walk 4: whole units in the builder (W29), and a role not chosen yet (W30)", () => {
  // A role paid by the moon is worth cents over its years (the walk's "$207,791.31"): 3000 a moon at 60% for 7 years.
  const moonRole = role({ id: "r-moon", roleId: FIXTURE_ROLES[0].roleId, holderRef: MAKER_REF, band: { amount: 3000, currency: "EUR", per: "moon" }, commitmentPct: 60, years: 7 });
  const CENTS = /[€$][\d,]+\.\d/;

  it("W29: shows a role worth cents in whole units, down, in the role block, the subtotal, the summary and the total", () => {
    expect(roleValueMinor(moonRole, "EUR")).toBe(15_584_348);
    const start = addPart(chooseCategoryOf(emptyDraft(read.settings), CAT_A), moonRole);
    render(<Harness read={read} start={start} />);
    expect(q("[data-role-value]")?.dataset.roleValue).toBe("15584348");
    expect(q("[data-role-value]")?.textContent).toContain("€155,843");
    expect(q('[data-summary-part="r-moon"] [data-summary-part-value]')?.textContent).toBe("€155,843");
    expect(q("[data-total]")?.textContent).toContain("€155,843");
    for (const where of ["[data-role-block]", "[data-builder-total]", "[data-builder-send]"]) expect(q(where)?.textContent).not.toMatch(CENTS);
  });

  it("W29: an offer €1.40 short reads €2 still needed, and its total under the minimum, never level with it", () => {
    const need = read.settings.categories[2].minimumMinor;
    const cash: CashPart = { id: "cash-1", kind: "cash", amountMinor: need - 15_584_348 - 140, years: 1 };
    const start = addPart(addPart(chooseCategoryOf(emptyDraft(read.settings), "cat-c"), moonRole), cash);
    const c = checkOffer(asContractOffer(start), read.settings, read.table, TODAY);
    expect(c.gapMinor).toBe(140);
    render(<Harness read={read} start={start} />);
    expect(q("[data-total-minimum]")?.textContent).toContain("€250,000");
    expect(q("[data-total]")?.textContent).toContain("€249,998");
    expect(q("[data-gap]")?.dataset.gap).toBe("140");
    expect(q("[data-gap]")?.textContent).toMatch(/€2(?![\d,.])/);
    expect(q('[data-refusal="VALUE_BELOW_MINIMUM"]')?.textContent).toMatch(/€2(?![\d,.])/);
    expect(q('[data-summary-total]')?.textContent).toContain("€249,998 against a minimum of €250,000");
  });

  it("K44 b: an offer 40 cents short says €0.40 still needed, never €0 and never a whole €1", () => {
    const need = read.settings.categories[2].minimumMinor;
    const cash: CashPart = { id: "cash-1", kind: "cash", amountMinor: need - 15_584_348 - 40, years: 1 };
    const start = addPart(addPart(chooseCategoryOf(emptyDraft(read.settings), "cat-c"), moonRole), cash);
    expect(checkOffer(asContractOffer(start), read.settings, read.table, TODAY).gapMinor).toBe(40);
    render(<Harness read={read} start={start} />);
    expect(q("[data-gap]")?.textContent).toContain("€0.40");
    expect(q('[data-refusal="VALUE_BELOW_MINIMUM"]')?.textContent).toContain("€0.40");
  });

  it("K44 b: a part worth 50 cents reads €0.50 in the summary, never €0", () => {
    const tiny: GoodsPart = { id: "g-tiny", kind: "equipment", mode: "give", quantity: 1, unit: "seed packet", statedValueMinor: 50, years: 1, holderRef: MAKER_REF };
    const start = addPart(addPart(chooseCategoryOf(emptyDraft(read.settings), CAT_A), moonRole), tiny);
    render(<Harness read={read} start={start} />);
    expect(q('[data-summary-part="g-tiny"] [data-summary-part-value]')?.textContent).toBe("€0.50");
  });

  it("W29: a minimum that carries cents reads rounded up, in the total panel and the summary", () => {
    const centsMin: CampaignRead = { ...read, settings: { ...read.settings, categories: read.settings.categories.map((c) => (c.id === "cat-c" ? { ...c, minimumMinor: c.minimumMinor + 40 } : c)) } };
    const start = addPart(chooseCategoryOf(emptyDraft(centsMin.settings), "cat-c"), moonRole);
    render(<Harness read={centsMin} start={start} />);
    expect(q("[data-total-minimum]")?.dataset.totalMinimum).toBe("25000040");
    expect(q("[data-total-minimum]")?.textContent).toContain("€250,001");
    expect(q('[data-summary-total]')?.textContent).toContain("against a minimum of €250,001");
  });

  it("W29: the village's guide per unit keeps its cents", () => {
    const withGuide: CampaignRead = { ...read, table: { ...read.table, guides: { equipment: { unit: "hour", valuePerUnitMinor: 1_250 } } } };
    render(<Harness read={withGuide} />);
    chooseCategory(CAT_A);
    fireEvent.click(q('[data-add-part="equipment"]') as HTMLElement);
    const hint = q('[data-part-kind="equipment"]')?.textContent ?? "";
    expect(hint).toContain("The village's guide: €12.50 per hour.");
  });

  it("W30: a role with none chosen asks for the choice, never \"no value yet\", in the total and the summary", () => {
    const W30 = "Choose a role to see what it counts toward your place.";
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    fireEvent.click(q("[data-add-role]") as HTMLElement);
    expect(q("[data-role-unchosen-note]")?.textContent).toBe(W30);
    expect(q("[data-unpriced]")).toBeNull();
    expect(q("[data-awaiting-valuation]")).toBeNull();
    expect(q('[data-summary-part-value="unchosen"]')?.textContent).toBe(W30);
    expect(document.body.textContent).not.toContain("no value yet");
    fireEvent.change(q("[data-role-pick]") as HTMLSelectElement, { target: { value: FIXTURE_ROLES[0].roleId } });
    expect(q("[data-role-unchosen-note]")).toBeNull();
    expect(q('[data-summary-part-value="unchosen"]')).toBeNull();
    expect(document.body.textContent).not.toContain(W30);
  });
});

describe("R55: a role with no listed pay asks its person for a figure", () => {
  // As on the live village: no role's card lists pay; one lists it in another currency.
  const UNPAID: CrowdpoolRole[] = FIXTURE_ROLES.map((r) => ({ ...r, band: r.roleId === "role-b" ? { amount: 2500, currency: "USD", per: "month" as const } : null }));
  const figure = () => q("[data-role-figure] input") as HTMLInputElement;
  const send = () => q("[data-send]") as HTMLButtonElement;
  const roleOf = () => last!.parts.find((p) => p.kind === "role") as RolePart;
  const HOLD = "Send opens once this is done: Write what you think your role is worth.";

  it("a role alone reaches the lot's minimum at the person's figure, and Send opens (the live test's blocker)", () => {
    render(<Harness read={read} roles={UNPAID} />);
    chooseCategory(CAT_A);
    addRole();
    expect(send().disabled).toBe(true);
    expect(q("[data-send-locked]")?.textContent).toBe(HOLD);
    // The page asks for the figure; it never says a steward will settle it while the offer cannot be sent.
    expect(q("[data-role-value]")).toBeNull();
    expect(q("[data-unpriced]")).toBeNull();
    fireEvent.change(figure(), { target: { value: "60000" } });
    expect(roleOf().statedValueMinor).toBe(EUR(60_000));
    expect(q("[data-role-value]")?.textContent).toBe(`Your figure counts ${moneyMinor(EUR(60_000), "EUR")} toward your place until a steward agrees the value.`);
    expect(q("[data-total]")?.dataset.total).toBe(String(EUR(60_000)));
    expect(q("[data-awaiting-valuation]")?.dataset.awaitingValuation).toBe("1");
    expect(q(`[data-summary-part="${roleOf().id}"] [data-summary-awaiting]`)?.textContent).toBe("The value you gave, awaiting a steward's valuation");
    expect(send().disabled).toBe(false);
    expect((offerBody(last!).parts[0] as RolePart).statedValueMinor).toBe(EUR(60_000));
  });

  it("the field names the commitment and years the figure is for, and follows them as they change", () => {
    render(<Harness read={read} roles={UNPAID} />);
    chooseCategory(CAT_A);
    addRole();
    const label = () => (document.querySelector(`label[for="${figure().id}"]`) as HTMLElement).textContent;
    expect(label()).toBe("What you think this role is worth, at 50% for 7 years (EUR)");
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "1" } });
    expect(label()).toBe("What you think this role is worth, at 50% for 1 year (EUR)");
    expect(document.getElementById(figure().getAttribute("aria-describedby")!)?.textContent).toContain("This role lists no pay in EUR yet");
  });

  it("short of the minimum, the next step is one that helps: more years add nothing to a figure", () => {
    render(<Harness read={read} roles={UNPAID} />);
    chooseCategory(CAT_A);
    addRole("role-b");
    fireEvent.change(figure(), { target: { value: "100" } });
    const refusal = q('[data-refusal="VALUE_BELOW_MINIMUM"]') as HTMLElement;
    expect(refusal.textContent).toContain("Add another part, or look again at what you think your role is worth.");
    expect(refusal.textContent).not.toContain("Add years");
  });

  it("another role clears the figure, and a role with listed pay asks for none", () => {
    render(<Harness read={read} roles={[...UNPAID.slice(0, 2), FIXTURE_ROLES[2]]} />);
    chooseCategory(CAT_A);
    addRole();
    fireEvent.change(figure(), { target: { value: "60000" } });
    fireEvent.change(q("[data-role-pick]") as HTMLSelectElement, { target: { value: "role-b" } });
    expect([figure().value, roleOf().statedValueMinor]).toEqual(["", null]);
    fireEvent.change(figure(), { target: { value: "70000" } });
    fireEvent.change(q("[data-role-pick]") as HTMLSelectElement, { target: { value: "role-c" } });
    expect(q("[data-role-figure]")).toBeNull();
    expect(q("[data-role-value]")?.dataset.roleValue).toBe(String(roleValueMinor(roleOf(), "EUR")));
  });

  it("a role whose pay this reader may not see is never asked for a figure: the server knows its pay", () => {
    render(<Harness read={read} roles={UNPAID} />);
    chooseCategory(CAT_A);
    addRole("role-d");
    expect(q("[data-role-figure]")).toBeNull();
    expect(q("[data-role-value]")?.dataset.roleValue).toBe("hidden");
    expect(q("[data-send-locked]")?.textContent ?? "").not.toContain("what you think your role is worth");
  });

  it("a thing with no value yet holds Send too, by its name: a steward values down, never up (K18)", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    addRole();
    expect(send().disabled).toBe(false);
    fireEvent.click(q('[data-add-part="equipment"]') as HTMLElement);
    expect(send().disabled).toBe(true);
    expect(q("[data-send-locked]")?.textContent).toBe("Send opens once this is done: Write what you think this is worth: Equipment.");
    fireEvent.change(q('[data-part-kind="equipment"] input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "8000" } });
    expect(send().disabled).toBe(false);
  });
});

describe("the live test's form findings (17 Dec 2026)", () => {
  const goodsOf = (kind: string) => last!.parts.find((p) => p.kind === kind) as GoodsPart;
  const openPart = (kind: string) => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    fireEvent.click(q(`[data-add-part="${kind}"]`) as HTMLElement);
    return q(`[data-part-kind="${kind}"]`) as HTMLElement;
  };

  it("L4: \"How many\" selects itself on focus, can be emptied and written again, and never keeps nothing", () => {
    const count = openPart("equipment").querySelector('input[type="number"]') as HTMLInputElement;
    const select = vi.spyOn(count, "select");
    fireEvent.focus(count);
    expect(select).toHaveBeenCalled();
    fireEvent.change(count, { target: { value: "" } });
    expect([count.value, goodsOf("equipment").quantity]).toEqual(["", 1]);
    fireEvent.change(count, { target: { value: "3" } });
    expect([count.value, goodsOf("equipment").quantity]).toEqual(["3", 3]);
    fireEvent.change(count, { target: { value: "" } });
    fireEvent.blur(count);
    expect([count.value, goodsOf("equipment").quantity]).toEqual(["3", 3]);
  });

  it("L5: know-how and connections ask what they are, never how many or whether they are lent", () => {
    for (const [kind, label] of [["knowledge", "What you know"], ["connections", "Who you can connect the village with"]] as const) {
      const block = openPart(kind);
      expect(block.querySelector('input[type="number"]')).toBeNull();
      expect(block.querySelector('input[type="radio"]')).toBeNull();
      const words = screen.getByLabelText(label) as HTMLInputElement;
      fireEvent.change(words, { target: { value: "permaculture design" } });
      expect(goodsOf(kind)).toMatchObject({ unit: "permaculture design", quantity: 1, mode: "give" });
      const line = q(`[data-summary-part="${goodsOf(kind).id}"]`)?.textContent ?? "";
      expect(line).toContain(": permaculture design");
      expect(line).not.toMatch(/1 permaculture|given|lent/);
      cleanup();
    }
  });

  it("L3: words past the limit stay whole, say what to trim and hold Send, for a paste or for speech", () => {
    for (const [kind, name] of [["equipment", "Equipment"], ["knowledge", "Know-how"]] as const) {
      const block = openPart(kind);
      addRole();
      fireEvent.change(block.querySelector('input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "8000" } });
      const words = document.getElementById((block.querySelector('label[for$="-unit"]') as HTMLLabelElement).htmlFor) as HTMLInputElement;
      // No maxLength: a browser cuts a paste at it in silence, and dictated words pass it.
      expect(words.maxLength).toBe(-1);
      fireEvent.change(words, { target: { value: "w".repeat(OFFER_WORDS_MAX) } });
      expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false);
      expect(q("[data-words-count]")?.textContent).toBe(`${OFFER_WORDS_MAX} / ${OFFER_WORDS_MAX}`);
      fireEvent.change(words, { target: { value: "w".repeat(OFFER_WORDS_MAX + 12) } });
      expect([words.value.length, goodsOf(kind).unit.length]).toEqual([OFFER_WORDS_MAX + 12, OFFER_WORDS_MAX + 12]);
      expect(document.getElementById(words.getAttribute("aria-describedby")!)?.textContent).toContain("Trim 12 characters to send.");
      expect(words.getAttribute("aria-invalid")).toBe("true");
      expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(true);
      expect(q("[data-send-locked]")?.textContent).toBe(`Send opens once this is done: Shorten what you wrote about this: ${name}.`);
      fireEvent.change(words, { target: { value: "a tractor" } });
      expect(q("[data-words-count]")).toBeNull();
      cleanup();
    }
  });
});

describe("K44 a: cash of 0 holds Send", () => {
  const sendButton = () => q("[data-send]") as HTMLButtonElement;
  const cashField = () => q('[data-part-kind="cash"] input[inputmode="decimal"]') as HTMLInputElement;
  const HOLD = "Send opens once this is done: Write an amount above 0, or remove cash.";

  it("holds Send while a cash part is 0, says what to do, and opens once it has an amount", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    addRole();
    expect(sendButton().disabled).toBe(false);
    fireEvent.click(q('[data-add-part="cash"]') as HTMLElement);
    expect((last!.parts.find((p) => p.kind === "cash") as CashPart).amountMinor).toBe(0);
    expect(sendButton().disabled).toBe(true);
    expect(q("[data-send-locked]")?.textContent).toBe(HOLD);
    fireEvent.change(cashField(), { target: { value: "0" } });
    expect(sendButton().disabled).toBe(true);
    expect(q("[data-send-locked]")?.textContent).toBe(HOLD);
    fireEvent.change(cashField(), { target: { value: "500" } });
    expect(sendButton().disabled).toBe(false);
    expect(q("[data-send-locked]")).toBeNull();
  });

  it("opens Send once the cash of 0 is removed", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    addRole();
    fireEvent.click(q('[data-add-part="cash"]') as HTMLElement);
    expect(sendButton().disabled).toBe(true);
    fireEvent.click(screen.getByText("Remove cash"));
    expect(sendButton().disabled).toBe(false);
  });

  it("an amount that is not a number says so first: it is the thing to fix", () => {
    render(<Harness read={read} />);
    chooseCategory(CAT_A);
    addRole();
    fireEvent.click(q('[data-add-part="cash"]') as HTMLElement);
    fireEvent.change(cashField(), { target: { value: "50k" } });
    expect(q("[data-send-locked]")?.textContent).toBe("Send opens once this is done: Write each amount as a number, like 18000.");
  });
});
