// @vitest-environment jsdom
/**
 * SAVE TO FINISH LATER (MEMBER-6, research REC-19): an offer in progress saves itself through the role proposals'
 * `useAutosave`, and closing the page halfway and coming back restores every part. And Send flushes the last change,
 * submits, and opens the status page; a refusal from the server comes back as the same sentences.
 *
 * The server here is an in-memory stand-in that answers in api.ts's shapes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { fixtureCampaign, FIXTURE_ROLES, fixtureOfferRead, CAT_A } from "@/components/crowdpool/api.fixtures";
import type { OfferDraft } from "@/components/crowdpool/api";
import { AUTOSAVE } from "@/components/roleProposal/useAutosave";

const navigate = vi.fn();
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("wouter", () => ({
  useRoute: () => [true, { slug: "test-campaign" }],
  useLocation: () => ["/crowdpool/test-campaign/offer", navigate],
  Link: ({ children, href, ...rest }: { children: ReactNode; href?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: () => ({ id: "crowdpool", lifecycle: "members" }), useModules: () => ({ loaded: true }) }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null }));
vi.mock("@/components/roleCard/ValueCallout", () => ({ default: () => null }));

import CrowdpoolOffer from "./CrowdpoolOffer";

/** The stand-in server: one stored draft, and what the last submit answered. */
let stored: { id: string; draft: OfferDraft } | null = null;
let submitAnswer: { status: number; body: unknown } = { status: 200, body: { id: "o-9", state: "submitted", statusToken: "tok" } };
const calls: string[] = [];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  AUTOSAVE.delayMs = 0;
  stored = null;
  calls.length = 0;
  navigate.mockReset();
  window.localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url}`);
      if (url === "/api/crowdpool/village/test-campaign") return json(fixtureCampaign());
      if (url === "/api/crowdpool/village/test-campaign/roles") return json({ roles: FIXTURE_ROLES });
      if (url === "/api/crowdpool/village/test-campaign/offers" && method === "POST") {
        stored = { id: "o-9", draft: JSON.parse(String(init?.body)) };
        return json({ id: "o-9", state: "draft" });
      }
      if (url === "/api/crowdpool/offers/o-9" && method === "PUT") {
        stored = { id: "o-9", draft: JSON.parse(String(init?.body)) };
        return json({ id: "o-9", state: "draft" });
      }
      if (url === "/api/crowdpool/offers/o-9" && method === "GET" && stored) {
        const base = fixtureOfferRead("draft");
        const d = stored.draft;
        return json({ ...base, offer: { ...base.offer, id: "o-9", state: "draft", seatKind: d.seatKind, holders: d.holders, place: d.place, parts: d.parts }, draft: { holderLabels: d.holderLabels, showName: d.showName } });
      }
      if (url === "/api/crowdpool/offers/o-9/submit") return json(submitAnswer.body, submitAnswer.status);
      return json({ error: "not found" }, 404);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;

async function build(years = "4") {
  render(<CrowdpoolOffer />);
  await waitFor(() => expect(q("[data-builder]")).not.toBeNull());
  fireEvent.click(q(`[data-category-option="${CAT_A}"] input`) as HTMLElement);
  fireEvent.click(q('[data-pick-lot="a2"] button') as HTMLElement);
  fireEvent.click(q("[data-add-role]") as HTMLElement);
  fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: years } });
  await waitFor(() => expect(q('[data-save-state="saved"]')).not.toBeNull());
}

describe("save to finish later (research REC-19)", () => {
  it("saves as the person builds, and a return restores every part", async () => {
    await build();
    expect(calls).toContain("POST /api/crowdpool/village/test-campaign/offers");
    expect(stored?.draft.parts).toHaveLength(1);
    cleanup();

    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-role-block]")).not.toBeNull());
    expect((q(`[data-category-option="${CAT_A}"] input`) as HTMLInputElement).checked).toBe(true);
    expect(Array.from(document.querySelectorAll("[data-ranked-lot]")).map((e) => (e as HTMLElement).dataset.rankedLot)).toEqual(["a2"]);
    expect((q("[data-role-years]") as HTMLSelectElement).value).toBe("4");
    expect(calls.filter((c) => c === "POST /api/crowdpool/village/test-campaign/offers")).toHaveLength(1);
  });
});

describe("send (research REC-24, REC-25)", () => {
  it("submits the saved offer and opens its status page", async () => {
    // 30% of the role for 5 years reaches the category's minimum, so Send opens.
    await build("5");
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/crowdpool/offer/o-9?sent=1"));
    expect(calls).toContain("POST /api/crowdpool/offers/o-9/submit");
  });

  it("a refusal from the server comes back in the builder's own sentences", async () => {
    submitAnswer = { status: 422, body: { error: "refused", codes: ["SETTINGS_INCOMPLETE"] } };
    await build("5");
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(q("[data-server-refusals]")?.textContent).toContain("The village is still setting up this campaign"));
    expect(navigate).not.toHaveBeenCalled();
    submitAnswer = { status: 200, body: { id: "o-9", state: "submitted", statusToken: "tok" } };
  });
});
