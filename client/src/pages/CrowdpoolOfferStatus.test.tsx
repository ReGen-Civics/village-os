// @vitest-environment jsdom
/**
 * WHERE MY OFFER STANDS (MEMBER-7, MEMBER-8): the answer in words, which choice a shortlisted person got, the stewards'
 * reason and alternative, the confirmation deadline from `confirmBy` in the village's zone with the agreement's version
 * (confirmed by its id and hash, as ENGINE takes it), only the acts `canMove` and `canEditCore` open, the one
 * withdrawal rule, and each delivery's state from `deliveryState`.
 *
 * Driven through `fetch` of ENGINE's own answers (makerView, the campaign read, the agreement).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { confirmBy, deliveryState, partValueCapMinor, placeMinimumMinor } from "@shared/crowdpool";
import { EUR, cash, goods } from "@shared/crowdpool/__fixtures__/campaign";
import { FIXTURE_AGREEMENT, FIXTURE_ZONE, ROLE_A, fixtureEngineCampaign, fixtureEngineOffer, fixtureSettings } from "@/components/crowdpool/api.fixtures";
import type { EngineOffer } from "@/components/crowdpool/api";
import { moneyMinor, villageMoment, villageToday } from "@/components/crowdpool/format";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
/** Which of the page's two routes is open: the maker's own (`/crowdpool/offer/:id`) or the private link. */
let route: "id" | "token" = "id";
/** A private status link key shaped like the real one. A fixture, never a credential. */
const STATUS_LINK_FIXTURE = "test-token-not-a-secret-0002";
vi.mock("wouter", () => ({
  useRoute: (p: string) =>
    p === "/crowdpool/offer/:id" && route === "id" ? [true, { id: "offer-1" }] : p === "/crowdpool/status/:token" && route === "token" ? [true, { token: STATUS_LINK_FIXTURE }] : [false, null],
  useLocation: () => ["/crowdpool/offer/offer-1", vi.fn()],
  Link: ({ children, href, ...rest }: { children: ReactNode; href?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
let signedIn = true;
vi.mock("@/modules/ModuleProvider", () => ({
  useModule: () => (signedIn ? { id: "crowdpool", lifecycle: "members" } : undefined),
  useModules: () => ({ loaded: true, signInToSee: signedIn ? [] : ["crowdpool"] }),
}));
vi.mock("@/components/modules/ModuleGate", () => ({ default: () => <p data-module-gate="">gate</p> }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null }));

import CrowdpoolOfferStatus from "./CrowdpoolOfferStatus";

let offer: EngineOffer;
const posted: string[] = [];
/** ECON's membership route (X4): null while it does not exist. */
let membership: unknown = null;
/** What ECON's POST /membership/sign answers (#2500): the signed read, or 409 letter_changed with the letter now. */
let signAnswer: { status: number; body: unknown } = { status: 200, body: { signed: true, agreement: { version: "m2", url: "/love-letter" }, duplicate: false } };
/** What ENGINE's confirm answers when set (K35 a: 409 `OFFER_CHANGED`); otherwise the offer, as every other press. */
let confirmAnswer: { status: number; body: unknown } | null = null;
/** How many times the page read the maker's offer (K35 a: a changed value reads it again). */
let offerReads = 0;
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } });
beforeEach(() => {
  route = "id";
  signedIn = true;
  posted.length = 0;
  membership = null;
  confirmAnswer = null;
  offerReads = 0;
  signAnswer = { status: 200, body: { signed: true, agreement: { version: "m2", url: "/love-letter" }, duplicate: false } };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/crowdpool/membership/sign") {
        posted.push(`${init?.method} ${url} ${init?.body ?? ""}`);
        return new Response(JSON.stringify(signAnswer.body), { status: signAnswer.status, headers: { "Content-Type": "application/json" } });
      }
      if ((init?.method ?? "GET") !== "GET") {
        posted.push(`${init?.method} ${url} ${init?.body ?? ""}`);
        if (url.endsWith("/confirm") && confirmAnswer !== null) return new Response(JSON.stringify(confirmAnswer.body), { status: confirmAnswer.status, headers: { "Content-Type": "application/json" } });
        return json(offer);
      }
      if (url === "/api/crowdpool/membership") return membership ? json(membership) : new Response("{}", { status: 404 });
      if (url === "/api/crowdpool/offers/offer-1") {
        offerReads += 1;
        return json(offer);
      }
      if (url === `/api/crowdpool/status/${STATUS_LINK_FIXTURE}`) return json(offer);
      if (url === "/api/crowdpool/village/test-campaign") return json(fixtureEngineCampaign());
      if (url === "/api/crowdpool/village/test-campaign/agreement") return json(FIXTURE_AGREEMENT);
      if (url === "/api/crowdpool/village/test-campaign/roles") return json({ roles: [{ roleId: ROLE_A, name: "Garden lead", circleId: null, aim: null, band: null, bandHidden: false, commitmentMin: null, comingSoon: false }] });
      return new Response("{}", { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
async function open(state: EngineOffer["offer"]["state"], over: Partial<EngineOffer> = {}) {
  offer = fixtureEngineOffer(state, over);
  render(<CrowdpoolOfferStatus />);
  await waitFor(() => expect(q("[data-offer-state]")).not.toBeNull());
}

describe("the answers (research REC-27, REC-28)", () => {
  it("a shortlisted offer names the lot and which choice it was", async () => {
    await open("shortlisted");
    expect(q("[data-held-lot]")?.textContent).toBe("Held for A2, your second choice.");
  });

  it("a waitlisted offer gives its place in line and the stewards' reason", async () => {
    const base = fixtureEngineOffer("waitlisted");
    await open("waitlisted", { state: { ...base.state, reason: "Every lot in this category is held for now." } });
    expect(q("[data-waitlist-position]")?.textContent).toContain("number 4");
    expect(q("[data-reason]")?.textContent).toContain("Every lot in this category is held for now.");
  });

  it("a declined offer gives the reason and the one real alternative", async () => {
    const base = fixtureEngineOffer("declined");
    await open("declined", { state: { ...base.state, reason: "The lots are all held.", alternative: "A role on the garden team is open." } });
    expect(q("[data-reason]")?.textContent).toContain("The lots are all held.");
    expect(q("[data-alternative]")?.textContent).toContain("A role on the garden team is open.");
  });
});

describe("confirming (R12, Q20; research REC-30)", () => {
  it("shows the deadline from confirmBy in the village's zone, the agreement version, and confirms by its id and hash", async () => {
    await open("accepted");
    const { settings } = fixtureSettings();
    const deadline = confirmBy(new Date(offer.state.acceptedAt as string), settings.confirmWindowDays) as Date;
    expect(q("[data-confirm-by]")?.textContent).toBe(`Please confirm by ${villageMoment(deadline, FIXTURE_ZONE)}, Lisbon time.`);
    expect(q("[data-agreement-version]")?.textContent).toContain("version 3");
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(posted).toContain('POST /api/crowdpool/offers/offer-1/confirm {"agreementId":"agr-3","agreementHash":"h-agr-3","valueVersion":"val-0123456789abcdef0123456789abcdef"}'));
  });
});

describe("the yes confirms what the person saw (K35 a, fix wave 4)", () => {
  /** An accepted offer with goods a steward valued at `agreedWhole`, served at value version `version`. */
  const valued = (agreedWhole: number, version: string): Partial<EngineOffer> => {
    const base = fixtureEngineOffer("accepted");
    return { offer: { ...base.offer, parts: [...base.offer.parts, goods(10_000, { id: "g1", agreedValueMinor: EUR(agreedWhole), agreedBy: "steward-1" })] }, valueVersion: version };
  };
  const goodsValue = () => q('[data-summary-part="g1"] [data-summary-part-value]')?.dataset.summaryPartValue;
  const confirmBodies = () => posted.filter((p) => p.startsWith("POST /api/crowdpool/offers/offer-1/confirm ")).map((p) => JSON.parse(p.slice("POST /api/crowdpool/offers/offer-1/confirm ".length)) as Record<string, unknown>);

  it("sends back the value version the page was served, beside the agreement's id and hash", async () => {
    await open("accepted", valued(8_000, "vv-1"));
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(confirmBodies()).toEqual([{ agreementId: "agr-3", agreementHash: "h-agr-3", valueVersion: "vv-1" }]));
  });

  it("on OFFER_CHANGED reads the offer again, says a steward changed a value, and the next yes carries the new version", async () => {
    await open("accepted", valued(8_000, "vv-1"));
    expect(goodsValue()).toBe(String(EUR(8_000)));
    const readsBefore = offerReads;
    // A steward agrees the goods at 2,000 between the person's read and their press.
    offer = { ...offer, ...valued(2_000, "vv-2") };
    confirmAnswer = { status: 409, body: { error: "OFFER_CHANGED" } };
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(goodsValue()).toBe(String(EUR(2_000))));
    expect(offerReads).toBeGreaterThan(readsBefore);
    expect(q('[role="alert"]')?.textContent).toBe("A steward changed a value on your offer since this page opened. Your offer below now shows it. Read it again, then confirm.");
    expect(confirmBodies().map((b) => b.valueVersion)).toEqual(["vv-1"]);
    // The person reads it again and confirms: the yes now names the values they were shown.
    confirmAnswer = null;
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(confirmBodies().map((b) => b.valueVersion)).toEqual(["vv-1", "vv-2"]));
  });

  it("a page served no version sends none, and ENGINE's BAD_BODY on valueVersion reads the offer again with its own sentence", async () => {
    await open("accepted", { valueVersion: undefined });
    const readsBefore = offerReads;
    confirmAnswer = { status: 400, body: { error: "BAD_BODY", field: "valueVersion" } };
    offer = { ...offer, valueVersion: "vv-3" };
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(q('[role="alert"]')?.textContent).toBe("This page was out of date, so it has read your offer again. Read it below, then confirm."));
    await waitFor(() => expect(q("[data-confirm-button]")?.dataset.valueVersion).toBe("vv-3"));
    expect(offerReads).toBeGreaterThan(readsBefore);
    expect(confirmBodies()).toEqual([{ agreementId: "agr-3", agreementHash: "h-agr-3" }]);
    confirmAnswer = null;
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(confirmBodies().map((b) => b.valueVersion)).toEqual([undefined, "vv-3"]));
  });

  it("another refusal says its own sentence and reads nothing again", async () => {
    await open("accepted", valued(8_000, "vv-1"));
    const readsBefore = offerReads;
    confirmAnswer = { status: 409, body: { error: "AGREEMENT_CHANGED" } };
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(q('[role="alert"]')?.textContent).toContain("The co-founder agreement changed"));
    expect(offerReads).toBe(readsBefore);
  });
});

describe("the confirm waits while the offer fails its own checks (K36 a)", () => {
  const base = () => fixtureEngineOffer("accepted");
  /** The accepted offer with these parts beside its role and cash. */
  const withParts = (...parts: EngineOffer["offer"]["parts"]): Partial<EngineOffer> => ({ offer: { ...base().offer, parts: [...base().offer.parts, ...parts] } });
  const button = () => q("[data-confirm-button]") as HTMLButtonElement;
  const confirms = () => posted.filter((p) => p.startsWith("POST /api/crowdpool/offers/offer-1/confirm ")).length;
  const waits = () => q("[data-confirm-waits]");

  it("an offer that passes its checks says nothing and keeps the button open", async () => {
    await open("accepted", withParts(goods(10_000, { id: "g1", agreedValueMinor: EUR(8_000), agreedBy: "steward-1" })));
    expect(waits()).toBeNull();
    expect(button().disabled).toBe(false);
    expect(button().getAttribute("aria-describedby")).toBeNull();
  });

  it("a part a steward has not valued (a value cleared after the accept) holds the button and says so, counted", async () => {
    await open("accepted", withParts(goods(10_000, { id: "g1" })));
    expect(waits()?.dataset.confirmWaits).toBe("VALUE_NOT_AGREED");
    expect(waits()?.textContent).toBe("A steward still needs to value one part before you can confirm.Equipment: 1 tractorThere is nothing for you to do yet. Confirm opens on this page once every part is valued.");
    expect(button().disabled).toBe(true);
    expect(button().getAttribute("aria-describedby")).toBe("cp-confirm-waits");
    expect(q("#cp-confirm-waits")).toBe(waits());
    // Said where a screen reader hears it, politely: a refused press puts it here too.
    expect(waits()?.getAttribute("role")).toBe("status");
    fireEvent.click(button());
    expect(confirms()).toBe(0);
    cleanup();
    await open("accepted", withParts(goods(10_000, { id: "g1" }), goods(4_000, { id: "g2" })));
    expect(waits()?.textContent).toContain("A steward still needs to value 2 parts before you can confirm.");
  });

  it("someone named who has not confirmed their address holds the button, and the shortlisting line is not said", async () => {
    await open("accepted", {
      offer: { ...base().offer, holders: [{ ref: "self", accountRef: "self" }, { ref: "h2" }] },
      holders: [{ ref: "self", name: null, self: true }, { ref: "h2", name: "Sam", self: false, email: "sam@example.org", verified: false }],
    });
    expect(waits()?.dataset.confirmWaits).toBe("HOLDER_UNVERIFIED");
    expect(waits()?.textContent).toContain("One person named on your offer still needs to confirm their address before you can confirm.");
    expect(waits()?.textContent).toContain("Ask them to open the email we sent them.");
    expect(button().disabled).toBe(true);
    expect(q("[data-holders-status]")?.textContent).toContain("Sam: waiting for them to confirm from their email");
    expect(q("[data-holders-status]")?.textContent).not.toContain("shortlist");
  });

  it("values under the lot's minimum hold the button and name the minimum the contract gives", async () => {
    const o = base();
    await open("accepted", { offer: { ...o.offer, parts: [cash(1_000, { id: "c1" })] } });
    const minimum = placeMinimumMinor(o.offer.place, fixtureSettings().settings) as number;
    expect(waits()?.dataset.confirmWaits).toBe("VALUE_BELOW_MINIMUM");
    expect(waits()?.textContent).toContain(`The values agreed for your offer do not reach your lot's minimum of ${moneyMinor(minimum, "EUR")}, so you cannot confirm yet.`);
    expect(button().disabled).toBe(true);
  });

  it("a part above the cap, or one with an amount nobody can read, holds the button until a steward corrects it", async () => {
    const cap = partValueCapMinor(fixtureSettings().settings);
    await open("accepted", withParts(goods(1, { id: "g1", statedValueMinor: cap + 100, agreedValueMinor: cap + 100, agreedBy: "steward-1" })));
    expect(waits()?.dataset.confirmWaits).toBe("VALUE_ABOVE_CAP");
    expect(waits()?.textContent).toContain("A steward needs to correct it first.");
    expect(button().disabled).toBe(true);
    cleanup();
    await open("accepted", withParts(goods(1, { id: "g1", statedValueMinor: 1.5 })));
    expect(waits()?.dataset.confirmWaits).toBe("BAD_PART");
    expect(button().disabled).toBe(true);
  });

  it("a confirm ENGINE refuses on a value cleared between the read and the press reads the offer again, and the button waits", async () => {
    await open("accepted", withParts(goods(10_000, { id: "g1", agreedValueMinor: EUR(8_000), agreedBy: "steward-1" })));
    const readsBefore = offerReads;
    offer = { ...offer, ...withParts(goods(10_000, { id: "g1" })) };
    confirmAnswer = { status: 409, body: { error: "VALUE_NOT_AGREED", offer: "offer-1", parts: ["g1"] } };
    fireEvent.click(button());
    // The refusal's own words show at once; the button waits once the offer read again lands and its check fails.
    await waitFor(() => expect(waits()?.dataset.confirmWaits).toBe("VALUE_NOT_AGREED"));
    await waitFor(() => expect(button().disabled).toBe(true));
    expect(offerReads).toBeGreaterThan(readsBefore);
    expect(q('[role="alert"]')).toBeNull();
  });

  it("a refusal the read does not show is said with its code until the next press, and the button stays open", async () => {
    await open("accepted");
    expect(waits()).toBeNull();
    const readsBefore = offerReads;
    confirmAnswer = { status: 409, body: { error: "HOLDER_UNVERIFIED", offer: "offer-1", holders: ["h2"] } };
    fireEvent.click(button());
    await waitFor(() => expect(waits()?.dataset.confirmWaits).toBe("HOLDER_UNVERIFIED"));
    expect(waits()?.textContent).toContain("One person named on your offer still needs to confirm their address before you can confirm.");
    expect(offerReads).toBeGreaterThan(readsBefore);
    expect(q('[role="alert"]')).toBeNull();
    await waitFor(() => expect(button().disabled).toBe(false));
    confirmAnswer = null;
    fireEvent.click(button());
    await waitFor(() => expect(confirms()).toBe(2));
    await waitFor(() => expect(waits()).toBeNull());
  });

  it("ENGINE's VALUE_BELOW_MINIMUM (a minimum raised after the accept) says the lot's minimum", async () => {
    await open("accepted");
    confirmAnswer = { status: 409, body: { error: "VALUE_BELOW_MINIMUM" } };
    fireEvent.click(button());
    await waitFor(() => expect(waits()?.dataset.confirmWaits).toBe("VALUE_BELOW_MINIMUM"));
    const minimum = placeMinimumMinor(offer.offer.place, fixtureSettings().settings) as number;
    expect(waits()?.textContent).toContain(`do not reach your lot's minimum of ${moneyMinor(minimum, "EUR")}`);
  });

  it("names the parts it waits on by the names the summary gives them", async () => {
    await open("accepted", withParts(goods(10_000, { id: "g1" }), goods(4_000, { id: "g2", unit: "seed drill" })));
    expect(Array.from(document.querySelectorAll("[data-confirm-waits-on]")).map((e) => [(e as HTMLElement).dataset.confirmWaitsOn, e.textContent])).toEqual([
      ["g1", "Equipment: 1 tractor"],
      ["g2", "Equipment: 1 seed drill"],
    ]);
    expect(q('[data-summary-part="g1"]')?.textContent).toContain("Equipment: 1 tractor");
  });
});

describe("the yes reads ENGINE's own verdict on the offer as it stands (K36 a, ENGINE 9546d8fe)", () => {
  const base = () => fixtureEngineOffer("accepted");
  const button = () => q("[data-confirm-button]") as HTMLButtonElement;
  const waits = () => q("[data-confirm-waits]");
  const on = () => Array.from(document.querySelectorAll("[data-confirm-waits-on]")).map((e) => e.textContent);

  it("ENGINE's VALUE_NOT_AGREED holds the button, though the offer as this page reads it passes (ADV's cleared value)", async () => {
    await open("accepted", { offer: { ...base().offer, parts: [...base().offer.parts, goods(10_000, { id: "g1", agreedValueMinor: EUR(8_000), agreedBy: "steward-1" })] }, confirmCheck: { ok: false, code: "VALUE_NOT_AGREED", parts: ["g1"] } });
    expect(waits()?.dataset.confirmWaits).toBe("VALUE_NOT_AGREED");
    expect(waits()?.textContent).toContain("A steward still needs to value one part before you can confirm.");
    expect(on()).toEqual(["Equipment: 1 tractor"]);
    expect(button().disabled).toBe(true);
  });

  it("ENGINE's ok opens the button, whatever this page's own reading of the offer", async () => {
    await open("accepted", { offer: { ...base().offer, parts: [...base().offer.parts, goods(10_000, { id: "g1" })] }, confirmCheck: { ok: true } });
    expect(waits()).toBeNull();
    expect(button().disabled).toBe(false);
  });

  it("ENGINE's HOLDER_UNVERIFIED names the people by the names on the offer, and the maker as you", async () => {
    await open("accepted", {
      holders: [{ ref: "self", name: null, self: true }, { ref: "h2", name: "Sam", self: false, email: "sam@example.org", verified: false }],
      confirmCheck: { ok: false, code: "HOLDER_UNVERIFIED", holders: ["self", "h2"] },
    });
    expect(waits()?.textContent).toContain("2 people named on your offer still need to confirm their address before you can confirm.");
    expect(on()).toEqual(["You", "Sam"]);
    expect(button().disabled).toBe(true);
  });

  it("ENGINE's VALUE_BELOW_MINIMUM names the minimum the contract gives, with no list", async () => {
    await open("accepted", { confirmCheck: { ok: false, code: "VALUE_BELOW_MINIMUM" } });
    const minimum = placeMinimumMinor(base().offer.place, fixtureSettings().settings) as number;
    expect(waits()?.textContent).toContain(`do not reach your lot's minimum of ${moneyMinor(minimum, "EUR")}`);
    expect(on()).toEqual([]);
    expect(button().disabled).toBe(true);
  });

  it("a verdict the contract does not know is no verdict: the page reads the offer itself", async () => {
    await open("accepted", { confirmCheck: { ok: false, code: "SOMETHING_NEW" } });
    expect(waits()).toBeNull();
    expect(button().disabled).toBe(false);
  });
});

describe("the acts open to the person (research REC-18, REC-26)", () => {
  it("a sent offer can be changed and withdrawn, asked twice before withdrawing", async () => {
    await open("submitted");
    expect(q("[data-edit-offer]")).not.toBeNull();
    fireEvent.click(q("[data-withdraw]") as HTMLElement);
    expect(q("[data-withdraw-ask]")).not.toBeNull();
    fireEvent.click(q("[data-withdraw-yes]") as HTMLElement);
    await waitFor(() => expect(posted.some((p) => p.startsWith("POST /api/crowdpool/offers/offer-1/withdraw"))).toBe(true));
  });

  it("a confirmed offer can no longer be changed or withdrawn alone, and says the one rule", async () => {
    await open("confirmed");
    expect(q("[data-edit-offer]")).toBeNull();
    expect(q("[data-withdraw]")).toBeNull();
    expect(q("[data-withdraw-rule]")?.textContent).toContain("After you confirm, a steward records a withdrawal with you");
  });

  it("the name tick waits for a name, then sends it with the name (R15)", async () => {
    await open("submitted");
    const tick = q("[data-show-name] input") as HTMLInputElement;
    expect(tick.checked).toBe(false);
    expect(tick.disabled).toBe(true);
    fireEvent.change(q("[data-display-name] input") as HTMLInputElement, { target: { value: "Wren" } });
    fireEvent.click(tick);
    await waitFor(() => expect(posted).toContain('PUT /api/crowdpool/offers/offer-1/show-name {"show":true,"displayName":"Wren"}'));
  });
});

describe("delivery over years (research REC-34, REC-35)", () => {
  it("reads each delivery's state off deliveryState, and offers 'I've delivered this' only when due or behind", async () => {
    const today = villageToday(FIXTURE_ZONE);
    const past = new Date(Date.parse(`${today}T00:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 10);
    const future = new Date(Date.parse(`${today}T00:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10);
    const flow = { valueMinor: 100_000, tokenUnits: null, holds: [], issued: false, held: false };
    const deliveries = [
      { ...flow, id: "d1", partId: "r1", kind: "role" as const, dueOn: past, saidDelivered: false, confirmed: false, paused: false },
      { ...flow, id: "d2", partId: "c1", kind: "cash" as const, dueOn: future, saidDelivered: false, confirmed: false, paused: false },
      { ...flow, id: "d3", partId: "c1", kind: "cash" as const, dueOn: past, saidDelivered: false, confirmed: true, paused: false },
    ];
    await open("delivering", { deliveries });
    const { settings } = fixtureSettings();
    for (const d of deliveries) {
      expect(q(`[data-delivery="${d.id}"]`)?.dataset.deliveryState, d.id).toBe(deliveryState({ ...d, issueHeld: d.held }, today, settings.behindAfterDays));
    }
    expect(q('[data-delivery="d1"]')?.dataset.deliveryState).toBe("behind");
    expect(q('[data-delivery="d1"] button')).not.toBeNull();
    expect(q('[data-delivery="d2"] button')).toBeNull();
    expect(q('[data-delivery="d3"] button')).toBeNull();
  });
});

describe("cash and the village's legal switch (R35, K8, E1)", () => {
  const today = villageToday(FIXTURE_ZONE);
  const cashDelivery = (over: Record<string, unknown>) => ({
    id: "d9", partId: "c1", kind: "cash" as const, dueOn: today, valueMinor: 2_000_000, saidDelivered: true, confirmed: true, paused: false,
    tokenUnits: 20000, holds: [], issued: false, held: false, ...over,
  });

  it("says the cash arrived and its tokens and Voice wait, only while the village's switch is off", async () => {
    await open("delivering", { deliveries: [cashDelivery({ held: true, receivedOn: "2026-11-02" })] });
    expect(q('[data-delivery="d9"]')?.dataset.deliveryState).toBe("held");
    expect(q("[data-delivery-held]")?.textContent).toContain("Arrived Mon, 2 November 2026. Its");
    expect(q("[data-delivery-held]")?.textContent).toContain("and the Voice it earns wait until the village switches cash on.");
  });

  it("says nothing about the switch when it is on", async () => {
    await open("delivering", { deliveries: [cashDelivery({ held: false, issued: true, receivedOn: "2026-11-02", issuedAt: "2026-12-12T15:30:00.000Z" })] });
    expect(q("[data-delivery-held]")).toBeNull();
    expect(q('[data-delivery="d9"]')?.dataset.deliveryState).toBe("confirmed");
  });

  it("shows both dates, arrived and issued (K8)", async () => {
    await open("delivering", { deliveries: [cashDelivery({ issued: true, receivedOn: "2026-11-02", issuedAt: "2026-12-12T15:30:00.000Z" })] });
    expect(q("[data-delivery-dates]")?.textContent).toBe("Arrived Mon, 2 November 2026, issued Sat, 12 December 2026");
  });

  it("asks the person's yes to the money-in record by its fingerprint (E1)", async () => {
    await open("delivering", { deliveries: [cashDelivery({ confirmed: false, receivedOn: "2026-11-02", moneyIn: { fingerprint: "MI-7Q2K", awaitingYes: true } })] });
    expect(q("[data-money-in-yes]")?.textContent).toContain("MI-7Q2K");
    fireEvent.click(q("[data-money-in-yes-button]") as HTMLElement);
    await waitFor(() => expect(posted).toContain('POST /api/crowdpool/deliveries/d9/yes {"fingerprint":"MI-7Q2K"}'));
  });
});

describe("the membership signature at confirm (II.18, X4)", () => {
  it("says Voice waits for the signature while ECON's route does not answer, with no tick", async () => {
    await open("accepted");
    await waitFor(() => expect(q("[data-membership]")?.dataset.membership).toBe("unknown"));
    expect(q("[data-membership]")?.textContent).toContain("Your Voice in the village waits until you sign its membership agreement.");
    expect(q("[data-membership-tick]")).toBeNull();
  });

  it("offers the signature in the same step and signs it with the confirmation when ticked", async () => {
    membership = { signed: false, agreement: { version: "m2", url: null } };
    await open("accepted");
    await waitFor(() => expect(q("[data-membership-tick]")).not.toBeNull());
    fireEvent.click(q("[data-membership-tick] input") as HTMLElement);
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(posted).toContain('POST /api/crowdpool/membership/sign {"version":"m2"}'));
    expect(posted.findIndex((p) => p.includes("/confirm"))).toBeLessThan(posted.findIndex((p) => p.includes("/membership/sign")));
  });

  it("says nothing more for a person who already signed", async () => {
    membership = { signed: true, agreement: { version: "m2", url: null } };
    await open("accepted");
    await waitFor(() => expect(q("[data-confirm-button]")).not.toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    expect(q("[data-membership]")).toBeNull();
  });
});

describe("everyone named confirms their address (K16)", () => {
  it("lists who has confirmed and says the stewards wait for everyone", async () => {
    await open("submitted", { holders: [{ ref: "self", name: null, self: true }, { ref: "h2", name: "Sam", self: false, email: "sam@example.org", verified: false }, { ref: "h3", name: "Kit", self: false, email: "kit@example.org", verified: true }] });
    expect(Array.from(document.querySelectorAll("[data-holder-status]")).map((e) => (e as HTMLElement).dataset.holderStatus)).toEqual(["waiting", "confirmed"]);
    expect(q("[data-holders-status]")?.textContent).toContain("Sam: waiting for them to confirm from their email");
    expect(q("[data-holders-status]")?.textContent).toContain("once everyone named on it has confirmed");
  });
});

describe("the private link reads signed out (REC-25)", () => {
  it("opens by its token for a signed-out visitor while the module is members-only", async () => {
    route = "token";
    signedIn = false;
    await open("submitted");
    expect(q("[data-module-gate]")).toBeNull();
    expect(q("[data-offer-state]")).not.toBeNull();
  });

  it("the maker's own route still asks a signed-out visitor to sign in", () => {
    signedIn = false;
    offer = fixtureEngineOffer("submitted");
    render(<CrowdpoolOfferStatus />);
    expect(q("[data-module-gate]")).not.toBeNull();
    expect(q("[data-offer-state]")).toBeNull();
  });
});

describe("a part awaiting a steward's valuation (K19)", () => {
  const goods = { id: "g1", kind: "equipment" as const, mode: "give" as const, quantity: 1, unit: "tractor", statedValueMinor: 1_000_000, years: 1 };

  it("a sent offer with a stated value says the stewards value it before they shortlist", async () => {
    const base = fixtureEngineOffer("submitted");
    await open("submitted", { offer: { ...base.offer, parts: [...base.offer.parts, goods] } });
    expect(q('[data-shortlist-waits="VALUE_NOT_AGREED"]')?.textContent).toContain("A steward has not yet valued every part of this offer.");
    expect(q('[data-summary-part="g1"] [data-summary-awaiting]')).not.toBeNull();
  });

  it("says nothing of valuation when every part already counts", async () => {
    await open("submitted");
    expect(q("[data-shortlist-waits]")).toBeNull();
  });

  it("says nothing of it once the offer is shortlisted", async () => {
    const base = fixtureEngineOffer("shortlisted");
    await open("shortlisted", { offer: { ...base.offer, parts: [...base.offer.parts, goods] } });
    expect(q("[data-shortlist-waits]")).toBeNull();
  });
});

describe("the name to show on the status page (v1.2.5)", () => {
  it("keeps the tick shut while the name rule refuses the name, and says why", async () => {
    await open("submitted");
    fireEvent.change(q("[data-display-name] input") as HTMLInputElement, { target: { value: "ana@example.org" } });
    expect(q("[data-name-refused]")).not.toBeNull();
    expect((q("[data-show-name] input") as HTMLInputElement).disabled).toBe(true);
  });

  it("sends the cleaned name with the tick", async () => {
    await open("submitted");
    fireEvent.change(q("[data-display-name] input") as HTMLInputElement, { target: { value: "A\u202Ena" } });
    fireEvent.click(q("[data-show-name] input") as HTMLElement);
    await waitFor(() => expect(posted).toContain('PUT /api/crowdpool/offers/offer-1/show-name {"show":true,"displayName":"Ana"}'));
  });
});

describe("the lot lease, from the offer's history (FLOW, R19)", () => {
  const entry = (note: string | null, kind = "lease") => ({ partId: null, kind, fromState: null, toState: null, actorRole: "the village", note, at: "2026-12-12T18:00:00.000Z" });

  it("a lease recorded with its tokens locked says how many are set aside, and that they keep their Voice", async () => {
    await open("confirmed", { log: [entry("lease-1: 40 units, locked")] });
    expect(q("[data-lease]")?.dataset.lease).toBe("locked");
    expect(q("[data-lease]")?.textContent).toContain("Your lot's lease is recorded. 40 of your");
    expect(q("[data-lease]")?.textContent).toContain("are set aside for it, and they keep their Voice while they are.");
  });

  it("one token reads in the singular", async () => {
    await open("confirmed", { log: [entry("lease-1: 1 units, locked")] });
    expect(q("[data-lease]")?.textContent).toContain("1 of your");
    expect(q("[data-lease]")?.textContent).toContain("is set aside for it, and it keeps its Voice while it is.");
  });

  it("a lease with no ledger lock yet says it is recorded for N tokens", async () => {
    await open("confirmed", { log: [entry("lease-1: 40 units")] });
    expect(q("[data-lease]")?.dataset.lease).toBe("recorded");
    expect(q("[data-lease]")?.textContent).toContain("Your lot's lease is recorded for 40 of your");
  });

  it("words each code it waits on", async () => {
    await open("confirmed", { log: [entry("LEASE_UNITS_SHORT")] });
    expect(q("[data-lease]")?.textContent).toContain("Your lot's lease will be recorded once you hold enough");
    cleanup();
    await open("confirmed", { log: [entry("LEASE_RATE_UNSET")] });
    expect(q("[data-lease]")?.textContent).toBe("The village hasn't set its token rate yet, so your lease waits.");
    for (const code of ["LOT_NOT_HELD_FOR_PERSON", "LOT_ALREADY_LEASED", "LEDGER_LOCK_REFUSED", "LOT_MINIMUM_UNSET", "NO_ACCOUNT", "TOKEN_UNREGISTERED"]) {
      cleanup();
      await open("confirmed", { log: [entry(code)] });
      expect(q("[data-lease]")?.dataset.lease, code).toBe(code);
      expect(q("[data-lease]")?.textContent, code).toBe("A steward is sorting out your lot. You don't need to do anything.");
    }
  });

  it("the latest attempt is the one said, and other history is not a lease", async () => {
    await open("confirmed", { log: [entry("LEASE_UNITS_SHORT"), entry("moved", "moved"), entry("lease-1: 40 units, locked"), entry(null, "holder-confirmed")] });
    expect(q("[data-lease]")?.dataset.lease).toBe("locked");
  });

  it("says nothing for a note it does not know, or no lease at all", async () => {
    await open("confirmed", { log: [entry("SOMETHING_NEW")] });
    expect(q("[data-lease]")).toBeNull();
    cleanup();
    await open("confirmed");
    expect(q("[data-lease]")).toBeNull();
  });
});

describe("the membership signature after confirming (II.18, X4; ECON #2500)", () => {
  it("asks a confirmed person who has not signed, and signs the letter at its version", async () => {
    membership = { signed: false, agreement: { version: "m2", url: "/love-letter" } };
    await open("confirmed");
    await waitFor(() => expect(q("[data-membership-after]")?.dataset.membershipAfter).toBe("unsigned"));
    expect(q("[data-membership-after]")?.textContent).toContain("version m2");
    expect(q('[data-membership-after] a[href="/love-letter"]')).not.toBeNull();
    fireEvent.click(q("[data-membership-sign]") as HTMLElement);
    await waitFor(() => expect(posted).toContain('POST /api/crowdpool/membership/sign {"version":"m2"}'));
    await waitFor(() => expect(q("[data-membership-after]")?.dataset.membershipAfter).toBe("signed"));
    expect(q("[data-membership-after]")?.textContent).toContain("You have signed the village's membership agreement.");
  });

  it("redraws with the letter as it stands now when it changed, and signs that version next", async () => {
    membership = { signed: false, agreement: { version: "m2", url: "/love-letter" } };
    signAnswer = { status: 409, body: { error: "letter_changed", agreement: { version: "m3", url: "/love-letter" } } };
    await open("confirmed");
    await waitFor(() => expect(q("[data-membership-sign]")).not.toBeNull());
    fireEvent.click(q("[data-membership-sign]") as HTMLElement);
    await waitFor(() => expect(q('[data-membership-note="changed"]')).not.toBeNull());
    expect(q("[data-membership-after]")?.textContent).toContain("version m3");
    signAnswer = { status: 200, body: { signed: true, agreement: { version: "m3", url: "/love-letter" }, duplicate: false } };
    fireEvent.click(q("[data-membership-sign]") as HTMLElement);
    await waitFor(() => expect(posted).toContain('POST /api/crowdpool/membership/sign {"version":"m3"}'));
  });

  it("says nothing more to a person who has signed, or before an offer is accepted", async () => {
    membership = { signed: true, agreement: { version: "m2", url: "/love-letter" } };
    await open("confirmed");
    expect(q("[data-membership-after]")).toBeNull();
    cleanup();
    membership = { signed: false, agreement: { version: "m2", url: "/love-letter" } };
    await open("submitted");
    expect(q("[data-membership-after]")).toBeNull();
  });
});
