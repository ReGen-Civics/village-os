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
import { confirmBy, deliveryState, partValue, partValueCapMinor, placeMinimumMinor } from "@shared/crowdpool";
import { EUR, cash, goods, role } from "@shared/crowdpool/__fixtures__/campaign";
import { CAT_A, FIXTURE_AGREEMENT, FIXTURE_ZONE, ROLE_A, fixtureEngineCampaign, fixtureEngineOffer, fixtureSettings } from "@/components/crowdpool/api.fixtures";
import type { EngineOffer } from "@/components/crowdpool/api";
import { moneyMinor, villageDay, villageMoment, villageToday } from "@/components/crowdpool/format";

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
/** ENGINE's agreement read: the version, title and words the person ticks as read (walk 3 W24). */
let agreementAnswer: typeof FIXTURE_AGREEMENT = FIXTURE_AGREEMENT;
/** ECON's answer to the person's "not mine" (K41 d, #2500 1731e0bb). */
let notMineReply: { status: number; body: unknown } = { status: 200, body: { ok: true, duplicate: false, status: "disowned" } };
/** K46: whether the stand-in serves the campaign marked TEST. */
let campaignIsTest = false;
/** K63: what the stand-in's campaign says of an unfinished role period; null says nothing. */
let campaignSays: "kept" | "lost" | null = null;
/** What a press meets on a weak signal: it lands and its answer is lost ("lost"), or it never leaves ("down"). */
let signal: "lost" | "down" | null = null;
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } });
beforeEach(() => {
  route = "id";
  signedIn = true;
  posted.length = 0;
  membership = null;
  confirmAnswer = null;
  offerReads = 0;
  agreementAnswer = FIXTURE_AGREEMENT;
  notMineReply = { status: 200, body: { ok: true, duplicate: false, status: "disowned" } };
  campaignIsTest = false;
  campaignSays = null;
  signal = null;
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
        const met = signal;
        signal = null;
        if (met === "down") throw new TypeError("Failed to fetch");
        if (url.endsWith("/withdraw")) {
          if (offer.offer.state === "withdrawn") return new Response(JSON.stringify({ error: "NOT_A_MOVE", state: "withdrawn" }), { status: 409, headers: { "Content-Type": "application/json" } });
          if (met === "lost") {
            offer = fixtureEngineOffer("withdrawn");
            throw new TypeError("Failed to fetch");
          }
        }
        if (url === "/api/crowdpool/money-in/not-mine") return new Response(JSON.stringify(notMineReply.body), { status: notMineReply.status, headers: { "Content-Type": "application/json" } });
        if (url.endsWith("/confirm") && confirmAnswer !== null) return new Response(JSON.stringify(confirmAnswer.body), { status: confirmAnswer.status, headers: { "Content-Type": "application/json" } });
        return json(offer);
      }
      if (url === "/api/crowdpool/membership") return membership ? json(membership) : new Response("{}", { status: 404 });
      if (url === "/api/crowdpool/offers/offer-1") {
        offerReads += 1;
        return json(offer);
      }
      if (url === `/api/crowdpool/status/${STATUS_LINK_FIXTURE}`) return json(offer);
      if (url === "/api/crowdpool/village/test-campaign") return json(fixtureEngineCampaign(campaignIsTest || campaignSays ? { settings: { ...(campaignIsTest ? { test: true } : {}), ...(campaignSays ? { partWorked: campaignSays } : {}) } } : {}));
      if (url === "/api/crowdpool/village/test-campaign/agreement") return json(agreementAnswer);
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
/** Opens the page; on an accepted offer the person ticks that they read the agreement, as every confirm needs (walk 3 W24). */
async function open(state: EngineOffer["offer"]["state"], over: Partial<EngineOffer> = {}, tickRead = true) {
  offer = fixtureEngineOffer(state, over);
  render(<CrowdpoolOfferStatus />);
  await waitFor(() => expect(q("[data-offer-state]")).not.toBeNull());
  const read = q("[data-agreement-read] input");
  if (tickRead && read !== null) fireEvent.click(read);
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
    await waitFor(() => expect(offerReads).toBeGreaterThan(readsBefore));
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
    await waitFor(() => expect(offerReads).toBeGreaterThan(readsBefore));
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
    await waitFor(() => expect(offerReads).toBeGreaterThan(readsBefore));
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
    await waitFor(() => expect(offerReads).toBeGreaterThan(readsBefore));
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

  it("a yes that never reached the village says so, and the next one goes (24 Dec 2026)", async () => {
    await open("accepted");
    signal = "down";
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(document.body.textContent).toContain("That did not go through. Try again in a moment."));
    expect((q("[data-confirm-button]") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(posted.filter((p) => p.includes("/confirm"))).toHaveLength(2));
    await waitFor(() => expect(document.body.textContent).not.toContain("That did not go through."));
  });

  it("a withdrawal that landed and whose answer was lost shows the offer withdrawn at the next press (24 Dec 2026)", async () => {
    await open("submitted");
    const withdraw = () => {
      fireEvent.click(q("[data-withdraw]") as HTMLElement);
      fireEvent.click(q("[data-withdraw-yes]") as HTMLElement);
    };
    signal = "lost";
    withdraw();
    await waitFor(() => expect(document.body.textContent).toContain("That did not go through. Try again in a moment."));
    expect(q("[data-offer-state]")?.dataset.offerState).toBe("submitted");
    withdraw();
    await waitFor(() => expect(q("[data-offer-state]")?.dataset.offerState).toBe("withdrawn"));
  });

  it("says the offer is with the stewards after it was sent, and no longer once they answered", async () => {
    window.history.replaceState(null, "", "/crowdpool/offer/offer-1?sent=1");
    try {
      await open("submitted");
      expect(q("[data-receipt]")?.textContent).toContain("Your offer is with the stewards.");
      cleanup();
      await open("shortlisted");
      expect(q("[data-receipt]")).toBeNull();
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("says the changes are saved after a sent offer was changed, and only then", async () => {
    window.history.replaceState(null, "", "/crowdpool/offer/offer-1?changed=1");
    await open("submitted");
    expect(q("[data-changes-saved]")?.textContent).toContain("Your changes are saved.");
    expect(q("[data-receipt]")).toBeNull();
    cleanup();
    window.history.replaceState(null, "", "/");
    await open("submitted");
    expect(q("[data-changes-saved]")).toBeNull();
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

describe("walk 3, fix wave 5: the lot given, the agreement read, the plan by part (W23, W24, W26)", () => {
  const button = () => q("[data-confirm-button]") as HTMLButtonElement;
  const confirms = () => posted.filter((p) => p.startsWith("POST /api/crowdpool/offers/offer-1/confirm ")).length;

  it("W23: from the accept on, the top of the page says the lot the person was given and which choice it was", async () => {
    for (const state of ["accepted", "confirmed", "delivering", "complete"] as const) {
      await open(state);
      expect(q('[data-your-lot="a2"]')?.textContent, state).toBe("Your lot: A2, your second choice.");
      cleanup();
    }
    const base = fixtureEngineOffer("confirmed");
    await open("confirmed", { offer: { ...base.offer, place: { kind: "lot", categoryId: CAT_A, preferredLotIds: ["a1"], assignedLotId: "a2" } } });
    expect(q("[data-your-lot]")?.textContent).toBe("Your lot: A2.");
  });

  it("W23: says nothing of a lot before the accept, or of one the campaign does not list", async () => {
    await open("submitted");
    expect(q("[data-your-lot]")).toBeNull();
    cleanup();
    await open("shortlisted");
    expect(q("[data-your-lot]")).toBeNull();
    expect(q("[data-held-lot]")).not.toBeNull();
    cleanup();
    const base = fixtureEngineOffer("accepted");
    await open("accepted", { offer: { ...base.offer, place: { kind: "lot", categoryId: CAT_A, preferredLotIds: [], assignedLotId: "no-such-lot" } } });
    expect(q("[data-your-lot]")).toBeNull();
  });

  it("W24: the agreement's words show above Confirm, and Confirm waits for the tick that says it was read", async () => {
    await open("accepted", {}, false);
    expect(q("[data-agreement-text] h3")?.textContent).toBe("Co-founder agreement");
    expect(q("[data-agreement-text] p")?.textContent).toBe("Test text.");
    expect(q("[data-agreement-text]")?.getAttribute("tabindex")).toBe("0");
    expect(q("[data-agreement-read]")?.textContent).toBe("I have read the co-founder agreement, version 3.");
    expect(button().disabled).toBe(true);
    expect(button().getAttribute("aria-describedby")).toBe("cp-status-read-agreement");
    fireEvent.click(button());
    expect(confirms()).toBe(0);
    fireEvent.click(q("[data-agreement-read] input") as HTMLElement);
    expect(button().disabled).toBe(false);
    expect(button().getAttribute("aria-describedby")).toBeNull();
    fireEvent.click(button());
    await waitFor(() => expect(confirms()).toBe(1));
  });

  it("W24: the words are text, never markup; with no words there is nothing to show and the tick still holds Confirm", async () => {
    agreementAnswer = { agreement: { ...FIXTURE_AGREEMENT.agreement, body: "<b>Clause 1</b>\nClause 2" } };
    await open("accepted", {}, false);
    expect(q("[data-agreement-text] b")).toBeNull();
    expect(q("[data-agreement-text] p")?.textContent).toBe("<b>Clause 1</b>\nClause 2");
    cleanup();
    agreementAnswer = { agreement: { ...FIXTURE_AGREEMENT.agreement, body: "  " } };
    await open("accepted", {}, false);
    expect(q("[data-agreement-text]")).toBeNull();
    expect(button().disabled).toBe(true);
  });

  it("W24: a new version of the agreement unticks it, and Confirm waits again", async () => {
    await open("accepted");
    expect(button().disabled).toBe(false);
    agreementAnswer = { agreement: { ...FIXTURE_AGREEMENT.agreement, id: "agr-4", version: "4", hash: "h-agr-4" } };
    confirmAnswer = { status: 409, body: { error: "OFFER_CHANGED" } };
    fireEvent.click(button());
    await waitFor(() => expect(q("[data-agreement-version]")?.dataset.agreementVersion).toBe("4"));
    expect((q("[data-agreement-read] input") as HTMLInputElement).checked).toBe(false);
    expect(button().disabled).toBe(true);
  });

  it("W26: the plan is one line a part, what it is and its value, the dates folded, and what waits on the person left open", async () => {
    const today = villageToday(FIXTURE_ZONE);
    const later = (days: number) => new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
    const flow = { valueMinor: 125_000, tokenUnits: null, holds: [], issued: false, held: false, saidDelivered: false, confirmed: false, paused: false };
    const deliveries = [
      { ...flow, id: "m3", partId: "r1", kind: "role" as const, dueOn: later(60) },
      { ...flow, id: "m1", partId: "r1", kind: "role" as const, dueOn: today },
      { ...flow, id: "m2", partId: "r1", kind: "role" as const, dueOn: later(30) },
      { ...flow, id: "c", partId: "c1", kind: "cash" as const, dueOn: later(10), valueMinor: 2_000_000 },
    ];
    await open("delivering", { deliveries });
    const { settings, table } = fixtureSettings();
    const parts = Array.from(document.querySelectorAll("[data-delivery-part]")).map((e) => (e as HTMLElement).dataset.deliveryPart);
    expect(parts).toEqual(["r1", "c1"]);
    const role = q('[data-delivery-part="r1"]') as HTMLElement;
    const roleValue = partValue(offer.offer.parts[0], settings, table).valueMinor as number;
    // The role library answers after the offer: the part is named by it once it has.
    await waitFor(() => expect(role.textContent).toContain("Garden lead"));
    expect(role.querySelector("[data-delivery-part-value]")?.textContent).toBe(moneyMinor(roleValue, "EUR"));
    expect(role.querySelector("[data-delivery-span]")?.textContent).toBe(`3 moons, from ${villageDay(today)} to ${villageDay(later(60))}. Next: ${villageDay(today)}.`);
    // The moon due today waits on the person, so it stays open; the two ahead fold, in date order.
    expect(q('[data-delivery="m1"]')?.closest("details")).toBeNull();
    expect(q('[data-delivery="m1"] button')?.textContent).toBe("I've delivered this");
    expect(Array.from(role.querySelectorAll("details [data-delivery]")).map((e) => (e as HTMLElement).dataset.delivery)).toEqual(["m2", "m3"]);
    expect(role.querySelector("details summary")?.textContent).toBe("Each date and how it stands");
    expect(q('[data-delivery="m2"] [data-delivery-line]')?.textContent).toBe(`${villageDay(later(30))} · Upcoming · ${moneyMinor(125_000, "EUR")}`);
    // One cash delivery: its value, its row open, no span and no fold.
    const cash = q('[data-delivery-part="c1"]') as HTMLElement;
    expect(cash.querySelector("[data-delivery-part-value]")?.textContent).toBe(moneyMinor(partValue(offer.offer.parts[1], settings, table).valueMinor as number, "EUR"));
    expect(cash.querySelector("[data-delivery-span]")).toBeNull();
    expect(cash.querySelector("details")).toBeNull();
    expect(cash.querySelector('[data-delivery="c"]')).not.toBeNull();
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
    expect(q("[data-delivery-held]")?.textContent).toContain("Arrived Monday, 2 November 2026. Its");
    expect(q("[data-delivery-held]")?.textContent).toContain("and the Voice it earns wait until the village switches cash on.");
  });

  it("says nothing about the switch when it is on", async () => {
    await open("delivering", { deliveries: [cashDelivery({ held: false, issued: true, receivedOn: "2026-11-02", issuedAt: "2026-12-12T15:30:00.000Z" })] });
    expect(q("[data-delivery-held]")).toBeNull();
    expect(q('[data-delivery="d9"]')?.dataset.deliveryState).toBe("confirmed");
  });

  it("shows both dates, arrived and issued (K8)", async () => {
    await open("delivering", { deliveries: [cashDelivery({ issued: true, receivedOn: "2026-11-02", issuedAt: "2026-12-12T15:30:00.000Z" })] });
    expect(q("[data-delivery-dates]")?.textContent).toBe("Arrived Monday, 2 November 2026, issued Saturday, 12 December 2026");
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

describe("walk 4: whole units on the status page (W29), and the name tick once confirmed (W31)", () => {
  const CENTS = /[€$][\d,]+\.\d/;

  it("W29: a role paid by the moon, worth cents, reads in whole units, down, in the plan and the summary", async () => {
    const base = fixtureEngineOffer("delivering");
    // 3000 a moon at 60% for 7 years: 15,584,348 cents, the walk's "$207,791.31" in kind.
    const moonRole = role({ id: "r1", roleId: ROLE_A, holderRef: "self", band: { amount: 3000, currency: "EUR", per: "moon" }, commitmentPct: 60, years: 7 });
    const today = villageToday(FIXTURE_ZONE);
    const flow = { tokenUnits: null, holds: [], issued: false, held: false, saidDelivered: false, confirmed: false, paused: false };
    const deliveries = [
      { ...flow, id: "m1", partId: "r1", kind: "role" as const, dueOn: today, valueMinor: 179_130 },
      { ...flow, id: "c", partId: "c1", kind: "cash" as const, dueOn: today, valueMinor: 2_000_000 },
    ];
    await open("delivering", { offer: { ...base.offer, parts: [moonRole, base.offer.parts[1]] }, deliveries });
    const { settings, table } = fixtureSettings();
    expect(partValue(moonRole, settings, table).valueMinor).toBe(15_584_348);
    expect(q('[data-delivery-part="r1"] [data-delivery-part-value]')?.textContent).toBe("€155,843");
    expect(q('[data-delivery="m1"] [data-delivery-line]')?.textContent).toBe(`${villageDay(today)} · Due · €1,791`);
    expect(q('[data-summary-part="r1"] [data-summary-part-value]')?.textContent).toBe("€155,843");
    expect(q("main")?.textContent ?? document.body.textContent).not.toMatch(CENTS);
  });

  it("W31: a confirmed offer's name tick no longer says \"once I confirm\"", async () => {
    await open("confirmed");
    const words = q("[data-show-name-words]") as HTMLElement;
    expect(words.dataset.showNameWords).toBe("confirmed");
    expect(words.textContent).toBe("Show my name on the public list of co-founders. Amounts are never shown beside a name.");
    expect((q("[data-show-name] input") as HTMLInputElement).getAttribute("aria-labelledby")).toBe(words.id);
  });

  it("W31: so too while delivering, and before the confirm the tick still says when the name shows", async () => {
    await open("delivering");
    expect(q("[data-show-name-words]")?.textContent).not.toContain("once I confirm");
    cleanup();
    await open("accepted");
    expect(q("[data-show-name-words]")?.dataset.showNameWords).toBe("before");
    expect(q("[data-show-name-words]")?.textContent).toBe("Show my name on the public list of co-founders once I confirm. Amounts are never shown beside a name.");
  });
});

describe("the person's \"not mine\" beside their yes (K41 d, ECON #2500 1731e0bb)", () => {
  const awaiting = (over: Record<string, unknown> = {}) =>
    ({
      id: "d9", partId: "c1", kind: "cash" as const, dueOn: villageToday(FIXTURE_ZONE), valueMinor: 2_000_000, saidDelivered: true, confirmed: false, paused: false,
      tokenUnits: 20000, holds: ["awaiting-money-in"], issued: false, held: false, receivedOn: "2026-11-02", issuedAt: null, moneyIn: { fingerprint: "MI-7Q2K", awaitingYes: true }, ...over,
    }) as NonNullable<EngineOffer["deliveries"]>[number];
  const disowned = () => awaiting({ holds: ["disowned"], moneyIn: null });
  const notMinePosts = () => posted.filter((p) => p.includes("/money-in/not-mine"));
  const said = () => q("[data-not-mine-said]");
  const ask = (reason?: string) => {
    fireEvent.click(q("[data-not-mine]") as HTMLElement);
    if (reason !== undefined) fireEvent.change(q("[data-not-mine-reason]") as HTMLInputElement, { target: { value: reason } });
    fireEvent.click(q("[data-not-mine-send]") as HTMLElement);
  };

  it("sits beside the yes, asks before it sends, and Go back sends nothing", async () => {
    await open("delivering", { deliveries: [awaiting()] });
    const door = q("[data-money-in-yes] [data-not-mine]") as HTMLButtonElement;
    expect(door.textContent).toBe("This is not my payment");
    expect(q("[data-not-mine-ask]")).toBeNull();
    fireEvent.click(door);
    expect(q("[data-not-mine-ask]")?.textContent).toContain("Tell the stewards this record is not yours? It will not count. If you did pay, a steward can record your payment again.");
    const reason = q("[data-not-mine-reason]") as HTMLInputElement;
    expect(reason.maxLength).toBe(2000);
    expect(document.querySelector(`label[for="${reason.id}"]`)?.textContent).toBe("What is wrong? You can leave this empty.");
    fireEvent.click(q("[data-not-mine-back]") as HTMLElement);
    expect(q("[data-not-mine-ask]")).toBeNull();
    expect(notMinePosts()).toEqual([]);
  });

  it("sends the fingerprint it showed with the reason, reads the offer again, and the row says the record was disowned", async () => {
    await open("delivering", { deliveries: [awaiting()] });
    const reads = offerReads;
    offer = { ...offer, deliveries: [disowned()] };
    ask("  It never left my bank.  ");
    await waitFor(() => expect(notMinePosts()).toEqual(['POST /api/crowdpool/money-in/not-mine {"fingerprint":"MI-7Q2K","reason":"It never left my bank."}']));
    await waitFor(() => expect(q('[data-delivery="d9"] [data-delivery-disowned]')).not.toBeNull());
    await waitFor(() => expect(offerReads).toBeGreaterThan(reads));
    expect(q("[data-delivery-disowned]")?.textContent).toBe("You told the stewards this payment record is not yours, so it does not count. If you did pay, a steward can record your payment again.");
    expect(q("[data-money-in-yes]")).toBeNull();
    expect(q("[data-not-mine]")).toBeNull();
    expect(said()).toBeNull();
  });

  it("a blank reason sends none, and ECON writes its own", async () => {
    await open("delivering", { deliveries: [awaiting()] });
    ask("   ");
    await waitFor(() => expect(notMinePosts()).toEqual(['POST /api/crowdpool/money-in/not-mine {"fingerprint":"MI-7Q2K"}']));
  });

  it("a disowned record stays open in the plan, never folded away", async () => {
    const later = (days: number) => new Date(Date.parse(`${villageToday(FIXTURE_ZONE)}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
    await open("delivering", { deliveries: [awaiting({ ...disowned(), dueOn: later(-40) }), awaiting({ id: "d10", dueOn: later(30), moneyIn: null, holds: [], saidDelivered: false })] });
    expect(q('[data-delivery="d9"]')?.closest("details")).toBeNull();
    expect(q('[data-delivery="d9"] [data-delivery-disowned]')).not.toBeNull();
  });

  it("ECON's wrong_state says only a steward can decline it now, and reads the offer again", async () => {
    notMineReply = { status: 409, body: { error: "wrong_state", message: "money-in record mi-1 is confirmed" } };
    await open("delivering", { deliveries: [awaiting()] });
    const reads = offerReads;
    ask();
    await waitFor(() => expect(said()?.textContent).toBe("This payment is already confirmed, so only a steward can decline it now. Reply to the stewards' email to tell them it is not yours."));
    await waitFor(() => expect(offerReads).toBeGreaterThan(reads));
    expect(said()?.getAttribute("role")).toBe("alert");
  });

  it("ECON's not_found says the record no longer waits, and reads the offer again", async () => {
    notMineReply = { status: 404, body: { error: "not_found" } };
    await open("delivering", { deliveries: [awaiting()] });
    const reads = offerReads;
    ask();
    await waitFor(() => expect(said()?.textContent).toBe("This record is no longer waiting for your answer. The page has read your offer again."));
    await waitFor(() => expect(offerReads).toBeGreaterThan(reads));
  });

  it("ECON's auth_required asks the person to sign in, and reads nothing again", async () => {
    notMineReply = { status: 401, body: { error: "auth_required" } };
    await open("delivering", { deliveries: [awaiting()] });
    const reads = offerReads;
    ask();
    await waitFor(() => expect(said()?.textContent).toBe("Sign in to answer for this payment, then open this page again."));
    expect(offerReads).toBe(reads);
    expect(q("[data-not-mine-ask]")).not.toBeNull();
  });

  it("an answer ECON does not name says try again; the next yes clears the sentence", async () => {
    notMineReply = { status: 500, body: { error: "boom" } };
    await open("delivering", { deliveries: [awaiting()] });
    ask();
    await waitFor(() => expect(said()?.textContent).toBe("That did not go through. Try again in a moment."));
    fireEvent.click(q("[data-money-in-yes-button]") as HTMLElement);
    await waitFor(() => expect(said()).toBeNull());
  });

  it("shows no door where no record waits for a yes", async () => {
    await open("delivering", { deliveries: [awaiting({ moneyIn: null })] });
    expect(q("[data-not-mine]")).toBeNull();
    expect(q("[data-delivery-disowned]")).toBeNull();
  });
});
/** K46: the banner is there, drawn as the app's own layer, never pressed, hidden from screen readers, with one line read. */
function expectTestBanner(word = "TEST") {
  const layer = document.querySelector("[data-test-banner]") as HTMLElement | null;
  expect(layer).not.toBeNull();
  expect(layer?.getAttribute("aria-hidden")).toBe("true");
  for (const cls of ["pointer-events-none", "fixed", "inset-0", "z-40"]) expect(layer?.className.split(" ")).toContain(cls);
  expect(layer?.textContent).toBe(word);
  expect(document.querySelectorAll("[data-test-campaign-said]")).toHaveLength(1);
  expect(document.querySelector("[data-test-campaign-said]")?.className).toBe("sr-only");
}

describe("K63: leaving after confirming, as the person reads it", () => {
  const roleId = () => fixtureEngineOffer("confirmed").offer.parts[0].id;
  const running = { deliveryId: "r2", partId: roleId(), startOn: "2026-11-01", workedFrom: "2026-11-01", waits: [], dueOn: "2026-12-01", periodMinor: EUR(3_000), daysWorked: 12, daysInPeriod: 30, partMinor: EUR(1_200), countedMinor: EUR(1_200), paused: false };
  const seat = (state: EngineOffer["offer"]["state"]) => ({ ...fixtureEngineOffer(state).offer, place: { kind: "seat" as const } });
  const row = (id: string, dueOn: string, over: Record<string, unknown> = {}) => ({ id, partId: fixtureEngineOffer("confirmed").offer.parts[0].id, kind: "role" as const, dueOn, valueMinor: EUR(3_000), saidDelivered: false, confirmed: false, paused: false, tokenUnits: null, holds: [], issued: false, held: false, ...over });
  const left = (over: Record<string, unknown> = {}) => {
    const base = fixtureEngineOffer("withdrawn");
    return { state: { ...base.state, reason: "Moving home to be near family." }, left: { lastDay: "2026-11-13", rule: "kept" as const, running: [running], notDone: [], payments: [], ...over } };
  };

  it("before the yes, one sentence says what an unfinished role period counts for on their place: always kept on a lot, else as the campaign says", async () => {
    campaignSays = "lost";
    await open("accepted");
    expect([q("[data-part-worked]")?.dataset.partWorked, q("[data-part-worked]")?.textContent]).toEqual(["kept", "If you leave partway through a role period, the days you worked in it still count toward your Contribution tokens."]);
    cleanup();
    await open("accepted", { offer: seat("accepted") });
    expect([q("[data-part-worked]")?.dataset.partWorked, q("[data-part-worked]")?.textContent]).toEqual(["lost", "If you leave partway through a role period, that unfinished period counts for nothing. The periods you finished before it keep what they earned."]);
    cleanup();
    campaignSays = null;
    await open("accepted", { offer: seat("accepted") });
    expect(q("[data-part-worked]")?.dataset.partWorked).toBe("kept");
  });

  it("once they left: titled so, the last day, the reason, the part counted by its role, and that what was delivered before keeps what it earned", async () => {
    const base = fixtureEngineOffer("withdrawn");
    const paid = cash(500, { id: "cash-9" });
    const cashTitle = "Cash";
    const notDone = [{ deliveryId: "b", partId: roleId(), kind: "role", dueOn: "2026-11-01", valueMinor: EUR(3_000) }, { deliveryId: "e", partId: paid.id, kind: "cash", dueOn: "2026-10-05", valueMinor: EUR(500) }];
    await open("withdrawn", { ...left({ notDone }), offer: { ...base.offer, parts: [...base.offer.parts, paid] }, deliveries: [row("a", "2026-10-01", { confirmed: true, issued: true }), row("b", "2026-11-01"), row("c", "2026-11-13", { valueMinor: EUR(1_200), confirmed: true }), row("d", "2027-01-01"), row("z", "2033-10-10")] });
    const card = q("[data-offer-state]")!;
    expect(card.querySelector("h2")!.textContent).toBe("You left");
    await waitFor(() => expect(card.textContent).toContain("Garden lead:"));
    for (const words of [`Your last day was ${villageDay("2026-11-13")}.`, "The stewards' reason: Moving home to be near family.", `Garden lead: 12 of the 30 days of the period that began on ${villageDay("2026-11-01")} were worked. That part is counted: ${moneyMinor(EUR(1_200), "EUR")}.`, "What was still to come has ended.", "Anything you already delivered keeps what it earned."]) expect(card.textContent, words).toContain(words);
    // K65.3, K66.4: one line for each period not done or thing with no arrival recorded, and never "ended when you left" for it.
    expect(Array.from(document.querySelectorAll("[data-left] p")).map((p) => p.textContent).filter((x) => /recorded( as not done)?\.$/.test(x!))).toEqual([`Garden lead, the period due ${villageDay("2026-11-01")}: recorded as not done.`, `${cashTitle}, due ${villageDay("2026-10-05")}: no arrival recorded.`]);
    // What was confirmed is listed, and no figure or date for years that will not come: not the role's whole worth, its span or its last day.
    expect(Array.from(document.querySelectorAll<HTMLElement>("[data-delivery]")).map((d) => d.dataset.delivery)).toEqual(["a", "c"]);
    expect([q("[data-delivery-part-value]"), q("[data-delivery-span]"), q("[data-status-summary]")]).toEqual([null, null, null]);
    for (const words of ["2033", "2027", "moons", "Ended when you left", "I've delivered this", "If a part runs late"]) expect(document.body.textContent, words).not.toContain(words);
    expect(document.body.textContent).not.toMatch(/\bs(ell|old)\b/i);
  });

  it("K66.7: once they left a confirmed payment opens with the day it arrived, never a due day that will not come; one named with no arrival recorded is not listed as confirmed", async () => {
    const base = fixtureEngineOffer("withdrawn");
    const pay = { partId: "cash-9", kind: "cash" as const, valueMinor: EUR(500), confirmed: true };
    const paid = [row("p", "2027-12-28", { ...pay, issued: true, issuedAt: "2026-11-02T12:00:00.000Z", receivedOn: "2026-10-26" }), row("q", "2028-12-28", { ...pay, holds: ["declined"], receivedOn: "2026-10-27" }), row("r", "2029-12-28", { ...pay, holds: ["awaiting-money-in"] })];
    const notDone = [{ deliveryId: "q", partId: "cash-9", kind: "cash", dueOn: "2028-12-28", valueMinor: EUR(500) }];
    await open("withdrawn", { ...left({ notDone, running: [] }), offer: { ...base.offer, parts: [...base.offer.parts, cash(500, { id: "cash-9" })] }, deliveries: paid });
    const lines = Object.fromEntries(Array.from(document.querySelectorAll<HTMLElement>("[data-delivery]")).map((d) => [d.dataset.delivery, d.querySelector("[data-delivery-line]")!.textContent]));
    // With no arrival day on it, a payment opens with where it stands.
    expect(lines).toEqual({ p: `${villageDay("2026-10-26")} · Delivered and confirmed · ${moneyMinor(EUR(500), "EUR")}`, r: `Recorded, waiting for the stewards' second key · ${moneyMinor(EUR(500), "EUR")}` });
    // While the offer stands, the due day is the plan.
    cleanup();
    await open("confirmed", { deliveries: [paid[0]] });
    expect(q("[data-delivery-line]")!.textContent).toContain(villageDay("2027-12-28")!);
  });

  it("K65.3: no line about the lot's lease once they left, whatever its last note said", async () => {
    const note = (at: string, text: string) => ({ partId: null, kind: "lease", fromState: null, toState: null, actorRole: "the village", note: text, at });
    for (const last of ["lease-1: 2000 units, locked", "LOT_NOT_HELD_FOR_PERSON"]) {
      await open("withdrawn", { ...left(), log: [note("2026-11-10T00:00:00.000Z", last)] });
      expect(q("[data-lease]"), last).toBeNull();
      cleanup();
    }
    await open("confirmed", { log: [note("2026-11-10T00:00:00.000Z", "lease-1: 2000 units, locked")] });
    expect(q("[data-lease]")).not.toBeNull();
  });

  it("K65.7: on a household's offer each line says whose role it was when it is not the reader's", async () => {
    const base = fixtureEngineOffer("withdrawn");
    const parts = [...base.offer.parts, role({ id: "r9", holderRef: "h2" })];
    const both = { ...left({ running: [running, { ...running, deliveryId: "r3", partId: "r9" }] }), offer: { ...base.offer, parts }, holders: [...base.holders, { ref: "h2", name: "Pia", self: false, verified: true }] };
    await open("withdrawn", both);
    const lines = Array.from(q("[data-left]")!.querySelectorAll("p")).map((p) => p.textContent!).filter((x) => x.includes("were worked"));
    expect(lines).toHaveLength(2);
    expect([lines[0].includes("Pia"), lines[1].includes("(Pia):")]).toEqual([false, true]);
  });

  it("says when the campaign counts no unfinished period, and when a paused one counts for nothing", async () => {
    await open("withdrawn", left({ rule: "lost", running: [{ ...running, countedMinor: 0 }, { ...running, deliveryId: "r3", paused: true, daysWorked: 0, partMinor: 0, countedMinor: 0 }] }));
    const said = q("[data-left]")!.textContent!;
    expect(said).toContain("was left unfinished, and this campaign does not count an unfinished period.");
    expect(said).toContain("was paused, so no days in it are counted.");
    expect(said).not.toContain("That part is counted");
  });

  it("a person who withdrew before confirming reads Withdrawn, their offer as it was, and no last day", async () => {
    await open("withdrawn");
    expect([q("[data-left]"), q("[data-reason]"), q("[data-offer-state] h2")!.textContent]).toEqual([null, null, "Withdrawn"]);
    expect(q("[data-status-summary]")).not.toBeNull();
  });
});

describe("K46: the status page of a TEST campaign's offer says so across the centre", () => {
  it("shows the banner, and the confirm still opens", async () => {
    campaignIsTest = true;
    await open("accepted");
    expectTestBanner();
    expect((q("[data-confirm-button]") as HTMLButtonElement).disabled).toBe(false);
  });
  it("shows nothing for a campaign not marked TEST", async () => {
    await open("accepted");
    expect(q("[data-test-banner]")).toBeNull();
  });
});
