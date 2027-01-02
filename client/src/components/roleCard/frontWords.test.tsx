// @vitest-environment jsdom
/**
 * THE CLOSED CARD'S FRONT (the lead, 23 Nov 2026): the status pill says the kind, the pay split is a mini bar with a
 * one-line legend (credits always, 0% said as not in use yet), the pay at the top from the card's own ceiling for a
 * reader who receives it (the lead, 1 Dec 2026), and otherwise no amount, the last day to apply as a seal and a ribbon,
 * and "Upcoming paid role" on an upcoming role. Unit checks of the words, then the team sheet and the upcoming cards.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupI18n } from "@lingui/core";
import { cleanup, render } from "@testing-library/react";
import { DEFAULT_SHARE_NAMES, type ShareNames } from "@shared/contributionToken";
import { readApplyBy, readSections } from "@shared/roleCardSections";
import { applyByParts, ceilingAmounts, comingSoonSeat, filledSeat, frontKind, frontPay, payMixParts, payMixWords, pillKind, soonIsPaid, volunteerLine } from "./frontWords";
import FoundingTeam, { type FoundingRole } from "./FoundingTeam";
import ComingSoonRoles from "./ComingSoonRoles";
import PaySplitMini from "./PaySplitMini";
import { FillMeter } from "./lineupParts";

vi.mock("@/lib/natureArt", () => ({ useRoleArt: () => () => null }));

const i18n = setupI18n({ locale: "en", messages: { en: {} } });
const NAMES: ShareNames = { equity: "Harbour Tokens", equityShort: "Harbour tokens", credits: "Harbour Credits" };
const SECTIONS = { idealBackground: [], qualities: [], aiSupport: "", aiCompanion: "", paid: false, payShape: [], payNote: "", payCeiling: null, paySplitNote: "" };

describe("the front's words", () => {
  it("names the role's kind from its track, then the card's paid flag; a venture and an AI role say nothing", () => {
    expect(frontKind({ card: { track: "contractor" } }, null)).toBe("paid");
    expect(frontKind({ card: { track: "paid" } }, null)).toBe("paid");
    expect(frontKind({ card: { track: "employee" } }, null)).toBe("paid");
    expect(frontKind({ card: { track: "volunteer" } }, { paid: true })).toBe("volunteer");
    expect(frontKind({ card: { track: "ai" } }, { paid: true })).toBeNull();
    expect(frontKind({ card: {} }, { paid: true })).toBe("paid");
    expect(frontKind({ card: {} }, { paid: false, payCeiling: { amount: 9000, currency: "USD", per: "month" } })).toBe("paid");
    expect(frontKind({ card: {} }, { paid: false })).toBeNull();
    expect(frontKind({ futureVenture: true, card: { track: "contractor" } }, { paid: true })).toBeNull();
  });

  it("says only the shares above zero, with the village's own token names, and never an amount", () => {
    expect(payMixWords(i18n, [{ label: "Cash", pct: 60 }, { label: "Equity", pct: 40 }, { label: "Credits", pct: 0 }], NAMES)).toBe("60% cash, 40% Harbour tokens");
    expect(payMixWords(i18n, [{ label: "Cash", pct: 40 }, { label: "Harbour Tokens", pct: 55 }, { label: "Credits", pct: 5 }], NAMES)).toBe("40% cash, 55% Harbour tokens, 5% Harbour Credits");
    expect(payMixWords(i18n, [{ label: "Cash", pct: 100 }], DEFAULT_SHARE_NAMES)).toBe("100% cash");
    // A label that reads as no share is said as written.
    expect(payMixWords(i18n, [{ label: "Housing", pct: 30 }, { label: "Cash", pct: 70 }], NAMES)).toBe("30% Housing, 70% Cash");
    expect(payMixWords(i18n, [], NAMES)).toBe("Compensation in cash and tokens");
  });

  it("gives the pill its kind: Open paid role for a paid track, Open role for the rest; Volunteer role is said once", () => {
    expect(pillKind("paid")).toBe("openPaid");
    expect(pillKind("volunteer")).toBe("open");
    expect(pillKind(null)).toBe("open");
    expect(volunteerLine(i18n, "volunteer")).toBe("Volunteer role");
    expect(volunteerLine(i18n, "paid")).toBeNull();
  });

  it("never calls a coming-soon role open: its pill says upcoming (Nikita's QA, 9 Dec 2026)", () => {
    expect(pillKind("paid", true)).toBe("upcomingPaid");
    expect(pillKind("volunteer", true)).toBe("upcoming");
    expect(pillKind(null, true)).toBe("upcoming");
    expect(comingSoonSeat({ comingSoon: true })).toBe(true);
    // A venture brings its own proposal, and a filled role is not waiting: neither is coming soon.
    expect(comingSoonSeat({ comingSoon: true, futureVenture: true })).toBe(false);
    expect(comingSoonSeat({ comingSoon: true, state: "filled" })).toBe(false);
    expect(comingSoonSeat({ comingSoon: false })).toBe(false);
    expect(comingSoonSeat(null)).toBe(false);
  });

  it("calls a covered role filled, never open, unless it still asks for more players (the roles e2e pass, 9 Dec 2026)", () => {
    expect(pillKind("paid", false, true)).toBe("filled");
    expect(pillKind("volunteer", true, true)).toBe("filled");
    // The fill decides where it was sent: a shared role stays open below its target (ruling 4, 14 Nov 2026).
    expect(filledSeat({ state: "filled" }, { covered: false })).toBe(false);
    expect(filledSeat({ state: "open" }, { covered: true })).toBe(true);
    // Without a fill, the seat's state decides.
    expect(filledSeat({ state: "filled" })).toBe(true);
    expect(filledSeat({ state: "partial" })).toBe(false);
    // "More players welcome" stays open whatever it holds.
    expect(filledSeat({ state: "filled", recruiting: true }, { covered: true })).toBe(false);
    expect(filledSeat(null)).toBe(false);
  });

  it("keeps the credits share at 0% only when asked, for the mini split", () => {
    const shape = [{ label: "Cash", pct: 60 }, { label: "Equity", pct: 40 }, { label: "Credits", pct: 0 }];
    expect(payMixParts(i18n, shape, NAMES).map((p) => p.part)).toEqual(["cash", "equity"]);
    expect(payMixParts(i18n, shape, NAMES, { withCredits: true }).map((p) => [p.part, p.pct])).toEqual([["cash", 60], ["equity", 40], ["credits", 0]]);
    // CONTROL: a 0% cash share never shows, with or without the credits.
    expect(payMixParts(i18n, [{ label: "Cash", pct: 0 }, { label: "Equity", pct: 100 }], NAMES, { withCredits: true }).map((p) => p.part)).toEqual(["equity", "credits"]);
  });

  it("gives the stamp its pieces, and the days left only inside the last week", () => {
    const far = applyByParts(i18n, "2026-12-15", "2026-11-24");
    expect(far && { ...far }).toEqual({ eyebrow: "Propose by", day: "15", month: "Dec", weekday: "Tuesday", line: "Proposals close Tue\u00a015\u00a0Dec", label: "Proposals close Tuesday 15 December", plain: "Make a proposal by 15 December", daysLeft: 21, soon: null });
    expect(applyByParts(i18n, "2026-11-30", "2026-11-24")?.soon).toBe("6 days left");
    expect(applyByParts(i18n, "2026-11-30", "2026-11-23")?.soon).toBe("7 days left");
    expect(applyByParts(i18n, "2026-11-30", "2026-11-22")?.soon).toBeNull();
    expect(applyByParts(i18n, "2026-11-30", "2026-11-29")?.soon).toBe("1 day left");
    expect(applyByParts(i18n, "2026-11-30", "2026-11-30")?.soon).toBe("Closes today");
    // A day gone by, none, or one that does not read shows nothing.
    expect(applyByParts(i18n, "2026-11-30", "2026-12-01")).toBeNull();
    expect(applyByParts(i18n, "", "2026-11-23")).toBeNull();
    expect(applyByParts(i18n, "30/11/2026", "2026-11-23")).toBeNull();
  });

  it("reads an upcoming role as paid unless its track says otherwise", () => {
    expect(soonIsPaid({ card: {} })).toBe(true);
    expect(soonIsPaid({ card: { track: "contractor" } })).toBe(true);
    expect(soonIsPaid({ card: { track: "volunteer" } })).toBe(false);
    expect(soonIsPaid({ card: { track: "ai" } })).toBe(false);
  });
});

describe("the pay at the top of the card (the lead, 1 Dec 2026)", () => {
  const SHAPE = [{ label: "Cash", pct: 60 }, { label: "Equity", pct: 40 }, { label: "Credits", pct: 0 }];

  it("shows no amount without a ceiling: never a guessed or default one", () => {
    expect(frontPay(i18n, null, SHAPE, NAMES)).toBeNull();
    expect(frontPay(i18n, undefined, SHAPE, NAMES)).toBeNull();
    expect(frontPay(i18n, { amount: 0, currency: "USD", per: "month" }, SHAPE, NAMES)).toBeNull();
  });

  it("says the most the role pays, in the card's own currency and period, and each part's amount", () => {
    const pay = frontPay(i18n, { amount: 6000, currency: "USD", per: "month" }, SHAPE, NAMES)!;
    expect(pay.headline).toBe("Up to $6,000 a month");
    // A 0% share has no amount: it keeps its words.
    expect(pay.amounts).toEqual(["$3,600 cash", "$2,400 in Harbour tokens", null]);
    expect(frontPay(i18n, { amount: 4000, currency: "USD", per: "moon" }, SHAPE, NAMES)!.headline).toBe("Up to $4,000 a moon");
    expect(frontPay(i18n, { amount: 90000, currency: "USD", per: "year" }, SHAPE, NAMES)!.headline).toBe("Up to $90,000 a year");
    // Another currency is shown as the card set it, never converted.
    expect(frontPay(i18n, { amount: 5000, currency: "EUR", per: "month" }, SHAPE, NAMES)!.headline).toBe("Up to €5,000 a month");
    // A credits share above 0% is an amount too, in the village's own word.
    expect(frontPay(i18n, { amount: 10000, currency: "USD", per: "month" }, [{ label: "Cash", pct: 40 }, { label: "Equity", pct: 55 }, { label: "Credits", pct: 5 }], NAMES)!.amounts).toEqual(["$4,000 cash", "$5,500 in Harbour tokens", "$500 in Harbour Credits"]);
  });

  it("makes the parts add up to the ceiling exactly: the token part takes what rounding leaves", () => {
    const parts = [{ part: "cash" as const, pct: 60 }, { part: "equity" as const, pct: 40 }, { part: "credits" as const, pct: 0 }];
    expect(ceilingAmounts(1001, parts)).toEqual([601, 400, 0]);
    for (const amount of [1, 999, 1001, 3333, 6000, 7777, 12345]) {
      for (const shape of [[33, 67, 0], [60, 40, 0], [40, 55, 5], [34, 33, 33]]) {
        const p = [{ part: "cash" as const, pct: shape[0] }, { part: "equity" as const, pct: shape[1] }, { part: "credits" as const, pct: shape[2] }];
        const out = ceilingAmounts(amount, p);
        expect(out.reduce((n, x) => n + x, 0), `${amount} ${shape}`).toBe(amount);
        expect(out.every((x) => x >= 0)).toBe(true);
      }
    }
    // With no token part, the last part above zero takes it.
    expect(ceilingAmounts(1001, [{ part: "cash", pct: 50 }, { part: "credits", pct: 50 }])).toEqual([501, 500]);
    expect(ceilingAmounts(500, [{ part: "cash", pct: 0 }])).toEqual([0]);
  });

  it("never words the token part as something to sell or cash out", () => {
    const words = frontPay(i18n, { amount: 6000, currency: "USD", per: "month" }, SHAPE, NAMES)!.amounts.join(" ");
    expect(words).not.toMatch(/sell|cash out|convert|redeem|worth/i);
  });
});

describe("the apply-by date in the card's sections", () => {
  it("keeps a real civil date, clears a blank, and refuses anything else", () => {
    expect(readApplyBy("2026-11-30")).toEqual({ ok: true, value: "2026-11-30" });
    expect(readApplyBy("")).toEqual({ ok: true, value: "" });
    expect(readApplyBy(undefined)).toEqual({ ok: true, value: "" });
    expect(readApplyBy("2026-02-30").ok).toBe(false);
    expect(readApplyBy("30 Nov").ok).toBe(false);
    expect(readApplyBy(20261130).ok).toBe(false);
    const kept = readSections({ ...SECTIONS, applyBy: "2026-11-30" });
    expect(kept.ok && kept.value.applyBy).toBe("2026-11-30");
    // A card without one stores exactly what it stored before.
    const none = readSections({ ...SECTIONS, applyBy: "" });
    expect(none.ok && "applyBy" in none.value).toBe(false);
    const bad = readSections({ ...SECTIONS, applyBy: "soon" });
    expect(bad.ok ? null : bad.field).toBe("sections.applyBy");
  });
});

describe("the team sheet's front", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
    Element.prototype.scrollIntoView = vi.fn();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-23T12:00:00Z"));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("draws the pill's kind, the mini split from the card's shape or the village's, and the apply-by stamp", () => {
    const roles: FoundingRole[] = [
      { seat: { id: "a", name: "Role A", state: "open", archetypes: [], card: { track: "contractor" } }, circleName: "Anchor Circle", sections: { ...SECTIONS, payShape: [{ label: "Cash", pct: 60 }, { label: "Equity", pct: 40 }], applyBy: "2026-11-30" } },
      { seat: { id: "b", name: "Role B", state: "open", archetypes: [], card: { track: "contractor" } }, circleName: "Anchor Circle", sections: { ...SECTIONS } },
      { seat: { id: "c", name: "Role C", state: "open", archetypes: [], card: { track: "volunteer" } }, circleName: "Anchor Circle", sections: { ...SECTIONS } },
    ];
    const { container } = render(<FoundingTeam roles={roles} villagePay={{ shape: [{ label: "Cash", pct: 100 }], atRisk: "", note: "" }} />);
    const frame = (id: string) => container.querySelector(`[data-role-frame="${id}"]`) as HTMLElement;
    const segments = (id: string) => Array.from(frame(id).querySelectorAll("[data-pay-segment]")).map((s) => [s.getAttribute("data-pay-segment"), (s as HTMLElement).style.width]);
    expect(frame("a").querySelector("[data-status-pill]")?.textContent).toBe("Open paid role");
    expect(frame("a").querySelector("[data-pay-split-words]")?.textContent).toBe("60% cash·40% Contribution tokens·0% Credits, not in use yet");
    // A segment only above 0%: the credits share is said, never drawn, at 0%.
    expect(segments("a")).toEqual([["cash", "60%"], ["equity", "40%"]]);
    expect(frame("a").querySelector('[data-pay-share-zero="credits"]')).toBeTruthy();
    // The last day to apply is a stamp now (the lead, 24 Nov 2026): a seal from 1024px, a ribbon on the painting below.
    expect(frame("a").querySelector("[data-front-apply-by]")).toBeNull();
    // Plain text in both places now (the team, 26 Nov 2026: "just keep it the text"): no circle, no tilt, no gold band.
    for (const sel of ["[data-apply-stamp]", "[data-apply-ribbon]"]) {
      const el = frame("a").querySelector(sel)!;
      expect(el.querySelector(".sr-only")?.textContent, sel).toBe("Proposals close Monday 30 November. 7 days left.");
      expect(el.querySelector("[aria-hidden]")?.textContent, sel).toBe("Make a proposal by 30 November");
      expect(el.querySelector("[data-apply-soon]")?.textContent, sel).toBe("7 days left");
      expect(el.outerHTML, sel).not.toMatch(/rotate|rounded-full|bg-dash-gold|border-dash-gold/);
    }
    expect(frame("b").querySelector("[data-status-pill]")?.textContent).toBe("Open paid role");
    expect(segments("b")).toEqual([["cash", "100%"]]);
    expect(frame("b").querySelector("[data-apply-stamp]")).toBeNull();
    expect(frame("b").querySelector("[data-apply-ribbon]")).toBeNull();
    expect(frame("c").querySelector("[data-status-pill]")?.textContent).toBe("Open role");
    expect(frame("c").querySelector("[data-front-kind]")?.textContent).toBe("Volunteer role");
    expect(frame("c").querySelector("[data-pay-split-mini]")).toBeNull();
    // The old "Open paid role ·" line is gone, and no amount shows on the front.
    expect(container.textContent).not.toContain("Open paid role ·");
    expect(frame("a").textContent).not.toMatch(/\$/);
  });
});

describe("the bar that says how much of a role is held", () => {
  afterEach(cleanup);
  // Two thin bars of one shape, the pay split's and this one (the live site, 22 Dec 2026).
  it("is a short, edged gauge on the line of its words, where the pay split's bar runs the width of its legend", () => {
    const { container } = render(<><PaySplitMini shape={[{ label: "Cash", pct: 60 }, { label: "Equity", pct: 40 }]} names={NAMES} /><FillMeter f={{ heldPct: 0, targetPct: 100, openPct: 100, covered: false }} /></>);
    const meter = container.querySelector("[data-fill-meter]") as HTMLElement;
    const bar = meter.querySelector("[data-fill-bar]") as HTMLElement;
    expect(meter.className).toContain("flex items-center");
    expect(bar.className).toMatch(/w-16 .*border-border/);
    expect(bar.className).not.toContain("w-full");
    expect(bar.nextElementSibling?.textContent).toBe("0% held · 100% open");
    expect((container.querySelector("[data-pay-segment]")?.parentElement as HTMLElement).className).toContain("w-full");
  });
});

describe("the pay split's middle dots", () => {
  afterEach(cleanup);
  // The live site at 1151px (22 Dec 2026): "60% cash · 40% Amora tokens ·", then the credits share on the next line.
  it("stand in front of a share in a gutter the row clips, so a wrapped line neither ends nor starts with one", () => {
    const { container } = render(<PaySplitMini shape={[{ label: "Cash", pct: 60 }, { label: "Equity", pct: 40 }]} names={NAMES} />);
    const row = container.querySelector("[data-pay-split-words]") as HTMLElement;
    const shares = Array.from(row.children);
    expect(shares).toHaveLength(3);
    expect(shares.map((s) => (s.textContent ?? "").endsWith("·"))).toEqual([false, false, false]);
    expect(shares.map((s) => (s.textContent ?? "").startsWith("·"))).toEqual([false, true, true]);
    // The dot takes a gutter as wide as the row hangs outside the edge that clips it.
    expect(row.className).toContain("-ml-4");
    expect(row.parentElement?.className).toContain("overflow-x-clip");
    for (const s of shares) expect(s.className).toContain("pl-4");
    for (const d of Array.from(row.querySelectorAll("[data-pay-dot]"))) expect(d.className).toMatch(/absolute left-0 w-4/);
  });
});

describe("the team sheet's front with the pay at the top (the lead, 1 Dec 2026)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("a covered role says Role filled, gives no last day to apply, and is counted filled rather than open", () => {
    const roles: FoundingRole[] = [
      { seat: { id: "a", name: "Role A", state: "open", archetypes: [], card: { track: "contractor" } }, circleName: "Anchor Circle", sections: { ...SECTIONS, applyBy: "2099-01-31" } },
      { seat: { id: "h", name: "Role H", state: "filled", archetypes: [], card: { track: "contractor" } }, circleName: "Anchor Circle", sections: { ...SECTIONS, applyBy: "2099-01-31" } },
    ];
    const fill = { a: { heldPct: 0, targetPct: 100, openPct: 100, covered: false }, h: { heldPct: 100, targetPct: 100, openPct: 0, covered: true } };
    const { container } = render(<FoundingTeam roles={roles} fill={fill} villagePay={{ shape: [{ label: "Cash", pct: 100 }], atRisk: "", note: "" }} />);
    const frame = (id: string) => container.querySelector(`[data-role-frame="${id}"]`) as HTMLElement;
    expect(frame("a").querySelector("[data-status-pill]")?.textContent).toBe("Open paid role");
    expect(frame("a").querySelector("[data-apply-stamp]")).toBeTruthy();
    expect(frame("h").querySelector("[data-status-pill]")?.textContent).toBe("Role filled");
    expect(frame("h").querySelector("[data-apply-stamp]")).toBeNull();
    expect(frame("h").querySelector("[data-apply-ribbon]")).toBeNull();
    const tally = container.querySelector('[data-testid="lineup-tally"]')?.textContent ?? "";
    expect(tally).toContain("1 open now");
    expect(tally).toContain("1 filled");
  });

  it("shows the ceiling under the pill and each part's amount, only where the card carries a ceiling for this reader", () => {
    const CEILING = { amount: 6000, currency: "USD", per: "month" as const };
    const shape = [{ label: "Cash", pct: 60 }, { label: "Equity", pct: 40 }];
    const roles: FoundingRole[] = [
      { seat: { id: "a", name: "Role A", state: "open", archetypes: [], card: { track: "contractor" } }, circleName: "Anchor Circle", sections: { ...SECTIONS, payShape: shape, payCeiling: CEILING } },
      // No ceiling (none set, or this reader may not see it: the server leaves it out): the percents, no amount.
      { seat: { id: "b", name: "Role B", state: "open", archetypes: [], card: { track: "contractor" } }, circleName: "Anchor Circle", sections: { ...SECTIONS, payShape: shape } },
      // A volunteer role is unchanged, whatever its sections hold.
      { seat: { id: "c", name: "Role C", state: "open", archetypes: [], card: { track: "volunteer" } }, circleName: "Anchor Circle", sections: { ...SECTIONS, payCeiling: CEILING } },
    ];
    const { container } = render(<FoundingTeam roles={roles} villagePay={{ shape: [{ label: "Cash", pct: 100 }], atRisk: "", note: "" }} />);
    const frame = (id: string) => container.querySelector(`[data-role-frame="${id}"]`) as HTMLElement;
    const pay = frame("a").querySelector("[data-front-pay]")!;
    expect(pay.textContent).toBe("Up to $6,000 a month");
    // Under the pill, above the name.
    expect(pay.previousElementSibling?.matches("[data-status-pill]")).toBe(true);
    expect(pay.nextElementSibling?.tagName).toBe("H3");
    expect(frame("a").querySelector("[data-pay-split-words]")?.textContent).toBe("$3,600 cash·$2,400 in Contribution tokens·0% Credits, not in use yet");
    expect(frame("b").querySelector("[data-front-pay]")).toBeNull();
    expect(frame("b").querySelector("[data-pay-split-words]")?.textContent).toBe("60% cash·40% Contribution tokens·0% Credits, not in use yet");
    expect(frame("b").textContent).not.toMatch(/\$/);
    expect(frame("c").querySelector("[data-front-pay]")).toBeNull();
    expect(frame("c").textContent).not.toMatch(/\$/);
    expect(frame("c").querySelector("[data-front-kind]")?.textContent).toBe("Volunteer role");
  });
});

describe("the upcoming roles", () => {
  afterEach(() => cleanup());
  it("say Upcoming paid role in their pill, with no amount, on a role that will be paid", () => {
    render(<ComingSoonRoles roles={[{ id: "garden", name: "Garden Steward", paid: true }, { id: "kitchen", name: "Kitchen Steward", paid: false }]} />);
    expect(document.getElementById("role-garden")?.querySelector("[data-soon-paid]")?.textContent).toBe("Upcoming paid role");
    expect(document.getElementById("role-garden")?.querySelector('[data-status-pill="upcomingPaid"]')).toBeTruthy();
    expect(document.getElementById("role-kitchen")?.querySelector("[data-soon-paid]")).toBeNull();
  });
});
