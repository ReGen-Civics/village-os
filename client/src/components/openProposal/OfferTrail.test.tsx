// @vitest-environment jsdom
/**
 * YOUR OFFERS AND REPLIES, IN YOUR PROFILE (the lead, 8 Dec 2026, 59a): every offer and counter-offer, who made it and
 * when, what waits on whom, and the applicant's own replies, read from their own door.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";

i18n.load("en", {});
i18n.activate("en");

vi.mock("@/lib/gameApi", () => ({ authToken: () => "TEST-reader-token" }));

import OfferTrail, { offersDoor } from "./OfferTrail";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TRAIL = {
  items: [
    { at: "2026-12-04T10:00:00.000Z", who: "you", kind: "answered", lines: [{ label: "Rhythm", choice: "talk", note: "TEST fortnightly?" }] },
    { at: "2026-12-02T10:00:00.000Z", who: "us", kind: "offered", lines: [{ label: "Rhythm", from: "weekly", to: "monthly" }, { label: "Price for Ops", from: null, to: "6,500 USD a month" }] },
    { at: "2026-12-01T10:00:00.000Z", who: "you", kind: "proposed", lines: [{ label: "Commitment for Ops", to: "40%" }] },
  ],
  onYou: ["Price for Ops"],
  onUs: ["Rhythm"],
  agreed: false,
  countered: true,
  open: true,
};

const serve = (body: unknown, status = 200) => {
  const calls: Array<{ url: string; auth: string | null }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), auth: new Headers(init?.headers ?? {}).get("Authorization") });
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
};

const draw = (props: Partial<Parameters<typeof OfferTrail>[0]> = {}) =>
  render(
    <I18nProvider i18n={i18n}>
      <OfferTrail applicationRef="op-0123456789abcdef0123" signedIn answerHref="/application-status/op-0123456789abcdef0123" {...props} />
    </I18nProvider>,
  );

describe("the applicant's offers and replies", () => {
  it("draws who offered what, when, what waits on whom, and their own replies, newest first", async () => {
    const calls = serve({ success: true, trail: TRAIL });
    const { container } = draw();
    expect(await screen.findByText("Offers and replies")).toBeTruthy();
    expect(calls).toEqual([{ url: "/api/governance/applications/op-0123456789abcdef0123/offers", auth: "Bearer TEST-reader-token" }]);
    expect(screen.getByText("1 waiting on you")).toBeTruthy();
    expect(container.querySelector("[data-offer-trail-on-you]")?.textContent).toContain("Waiting on you: Price for Ops.");
    expect(screen.getByRole("link", { name: "Answer on your application's page" }).getAttribute("href")).toBe("/application-status/op-0123456789abcdef0123");
    expect(container.querySelector("[data-offer-trail-on-us]")?.textContent).toBe("Waiting on us: you asked to talk about Rhythm.");
    const items = Array.from(container.querySelectorAll("[data-offer-trail-item]"));
    expect(items.map((i) => [i.getAttribute("data-offer-trail-who"), i.getAttribute("data-offer-trail-item")])).toEqual([
      ["you", "answered"],
      ["us", "offered"],
      ["you", "proposed"],
    ]);
    expect(items[0].textContent).toContain("Let's talk");
    expect(items[0].textContent).toContain("TEST fortnightly?");
    expect(items[1].textContent).toContain("We offered");
    expect(items[1].textContent).toContain("monthly");
    expect(items[1].textContent).toContain("Before: weekly");
    expect(items[1].textContent).toContain("6,500 USD a month");
    expect(items[2].textContent).toContain("You proposed");
  });

  it("before any counter-offer it says the proposal stands; a door that refuses draws nothing", async () => {
    serve({ success: true, trail: { ...TRAIL, items: TRAIL.items.slice(2), onYou: [], onUs: [], countered: false } });
    const { container } = draw();
    expect(await screen.findByText("We have not offered different terms. Your proposal stands as you sent it.")).toBeTruthy();
    expect(container.querySelector("[data-offer-trail-on-you]")).toBeNull();
    cleanup();
    serve({ error: "not_found" }, 404);
    const refused = draw();
    await waitFor(() => expect((globalThis.fetch as any).mock.calls.length).toBe(1));
    expect(refused.container.querySelector("[data-offer-trail]")).toBeNull();
  });

  it("reads by the emailed link, the signed-in door, or this device's verified visit", () => {
    expect(offersDoor("op-1", "tok en", false)).toBe("/api/application-status/op-1/offers?token=tok%20en");
    expect(offersDoor("op-1", null, true)).toBe("/api/governance/applications/op-1/offers");
    expect(offersDoor("op-1", null, false)).toBe("/api/application-status/op-1/offers");
  });
});
