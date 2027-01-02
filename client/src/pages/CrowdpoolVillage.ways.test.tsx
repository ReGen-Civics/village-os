// @vitest-environment jsdom
/**
 * THE CAMPAIGN PAGE, THE WAYS IN AND THE AGREEMENT. What it holds:
 *
 *   - while the gate stands it is the whole page, so its heading is the page's first
 *   - the answer "sign in first" carries two ways in, each coming back to this page
 *   - the reader's own offer is read only once the gate is behind them
 *   - the co-founder agreement can be read here, before anything is offered
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { FIXTURE_AGREEMENT, fixtureEngineCampaign, fixtureEngineOffer } from "@/components/crowdpool/api.fixtures";
import type { EngineGate } from "@/components/crowdpool/api";
import { GATE_WORDS_VERSION } from "@/components/crowdpool/words";
import { AGREEMENT_ANCHOR } from "@/components/crowdpool/AgreementFold";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("wouter", () => ({
  useRoute: () => [true, { slug: "test-campaign" }],
  Link: ({ children, href, ...rest }: { children: ReactNode; href?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/modules/ModuleProvider", () => ({
  useModule: () => ({ id: "crowdpool", lifecycle: "members" }),
  useModules: () => ({ loaded: true }),
}));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null }));

import CrowdpoolVillage from "./CrowdpoolVillage";

let gate: EngineGate | null = null;
/** What the acknowledgement POST answers: the server's refusal for a reader nobody is signed in as, or a yes. */
let ackAnswer: { status: number; body: unknown } = { status: 200, body: { needed: false, version: "v2" } };
let agreement: { status: number; body: unknown } = { status: 200, body: FIXTURE_AGREEMENT };
const got: string[] = [];
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  gate = null;
  ackAnswer = { status: 200, body: { needed: false, version: "v2" } };
  agreement = { status: 200, body: FIXTURE_AGREEMENT };
  got.length = 0;
  window.sessionStorage.clear();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/crowdpool/test-campaign?from=share");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      got.push(`${init?.method ?? "GET"} ${url}`);
      if (url === "/api/crowdpool/village/test-campaign/acknowledgement") {
        if (!gate) return json({ error: "NO_CAMPAIGN" }, 404);
        return init?.method === "POST" ? json(ackAnswer.body, ackAnswer.status) : json(gate);
      }
      if (url === "/api/crowdpool/village/test-campaign") return json(fixtureEngineCampaign());
      if (url === "/api/crowdpool/village/test-campaign/mine") return json({ offers: [fixtureEngineOffer("submitted")] });
      if (url === "/api/crowdpool/village/test-campaign/named") return json({ offers: [] });
      if (url === "/api/crowdpool/village/test-campaign/agreement") return json(agreement.body, agreement.status);
      return json({ error: "NO_CAMPAIGN" }, 404);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const standing = async () => {
  render(<CrowdpoolVillage />);
  return waitFor(() => {
    const el = q("[data-cofounder-gate]");
    expect(el).not.toBeNull();
    return el as HTMLElement;
  });
};
const passed = () => window.localStorage.setItem("crowdpool-gate:test-campaign", JSON.stringify({ personRef: "this-browser", at: "2026-12-12T00:00:00Z", textVersion: GATE_WORDS_VERSION }));

describe("the gate is the whole page while it stands", () => {
  it("its heading is the page's first, and the only one of its level", async () => {
    const g = await standing();
    const h1 = Array.from(document.querySelectorAll("h1"));
    expect(h1.length).toBe(1);
    expect(h1[0]!.id).toBe("cp-gate-heading");
    expect(g.getAttribute("aria-labelledby") ?? g.querySelector("[aria-labelledby]")?.getAttribute("aria-labelledby") ?? "cp-gate-heading").toBe("cp-gate-heading");
  });
  it("once it is passed, the campaign's title is the page's first heading", async () => {
    passed();
    render(<CrowdpoolVillage />);
    await waitFor(() => expect(q("[data-ask-panel]")).not.toBeNull());
    expect(Array.from(document.querySelectorAll("h1")).map((h) => h.textContent)).toEqual(["Co-found the village"]);
  });
});

describe("the answer \"sign in first\" carries the ways in", () => {
  it("two links, a member's sign-in and a visitor's code, each coming back to this page", async () => {
    gate = { needed: true, text: null, version: "v2", acknowledgedAt: null };
    ackAnswer = { status: 401, body: { error: "SIGN_IN_FIRST" } };
    const g = await standing();
    expect(q("[data-gate-ways-in]")).toBeNull();
    fireEvent.click(g.querySelector("[data-gate-tick] input") as HTMLElement);
    fireEvent.click(g.querySelector("[data-gate-acknowledge]") as HTMLElement);
    await waitFor(() => expect(q("[data-gate-ways-in]")).not.toBeNull());
    expect(g.querySelector('[role="alert"]')!.textContent).toBe("Come in through the Portal or sign in first, so the offer is yours.");
    const here = encodeURIComponent("/crowdpool/test-campaign?from=share");
    expect(q("[data-gate-sign-in]")!.getAttribute("href")).toBe(`/login?next=${here}`);
    expect(q("[data-gate-sign-in]")!.textContent).toBe("Sign in");
    expect(q("[data-gate-visitor-code]")!.getAttribute("href")).toBe(`/visitor/sign-in?next=${here}`);
  });
  it("another refusal draws its words and no way in", async () => {
    gate = { needed: true, text: null, version: "v2", acknowledgedAt: null };
    ackAnswer = { status: 429, body: { error: "SLOW_DOWN" } };
    const g = await standing();
    fireEvent.click(g.querySelector("[data-gate-tick] input") as HTMLElement);
    fireEvent.click(g.querySelector("[data-gate-acknowledge]") as HTMLElement);
    await waitFor(() => expect(g.querySelector('[role="alert"]')).not.toBeNull());
    expect(q("[data-gate-ways-in]")).toBeNull();
  });
});

describe("the reader's own offer is read once the gate is behind them", () => {
  const mineReads = () => got.filter((g) => g.endsWith("/mine")).length;
  it("no read of it while the gate stands", async () => {
    await standing();
    await new Promise((r) => setTimeout(r, 30));
    expect(mineReads()).toBe(0);
    expect(q("[data-my-offer]")).toBeNull();
  });
  it("read, and linked, once the page is open", async () => {
    passed();
    render(<CrowdpoolVillage />);
    await waitFor(() => expect(q("[data-my-offer] a")?.getAttribute("href")).toBe("/crowdpool/offer/offer-1"));
    expect(mineReads()).toBe(1);
  });
});

describe("the co-founder agreement, read before anything is offered", () => {
  const fold = () => q("[data-agreement-fold]") as HTMLDetailsElement;
  const reads = () => got.filter((g) => g.endsWith("/agreement")).length;
  const openPage = async () => {
    passed();
    render(<CrowdpoolVillage />);
    await waitFor(() => expect(q("[data-agreement-open]")).not.toBeNull());
  };
  /** What a press on the fold's line does in a browser: it opens or closes, and the fold hears its own toggle. */
  const toggle = async (open: boolean) => {
    fold().open = open;
    await new Promise((r) => setTimeout(r, 0));
  };
  it("is asked for only when opened, and then shows its title, version and words", async () => {
    await openPage();
    expect(fold().tagName).toBe("DETAILS");
    expect(fold().id).toBe(AGREEMENT_ANCHOR);
    expect(fold().open).toBe(false);
    expect(reads()).toBe(0);
    expect(q("[data-agreement-open]")!.tagName).toBe("SUMMARY");
    expect(q("[data-agreement-open]")!.textContent).toBe("Read the co-founder agreement");
    await toggle(true);
    await waitFor(() => expect(fold().dataset.agreementFold).toBe("ready"));
    const text = q("[data-agreement-fold-text]")!;
    expect(text.querySelector("h3")!.textContent).toBe("Co-founder agreement");
    expect(text.getAttribute("aria-labelledby")).toBe(text.querySelector("h3")!.id);
    expect(text.textContent).toContain("Version 3. You accept it only when you confirm a place.");
    expect(text.textContent).toContain("Test text.");
    // Closing and opening again reads nothing a second time.
    await toggle(false);
    await toggle(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(reads()).toBe(1);
  });
  it("says so in one line when the stewards have written none", async () => {
    agreement = { status: 404, body: { error: "NO_AGREEMENT" } };
    await openPage();
    await toggle(true);
    await waitFor(() => expect(fold().dataset.agreementFold).toBe("none"));
    expect(q("[data-agreement-none]")!.textContent).toContain("The stewards have not written the co-founder agreement yet.");
    expect(q("[data-agreement-fold-text]")).toBeNull();
  });
  it("a read that fails says so, and opening it again asks again", async () => {
    agreement = { status: 500, body: { error: "boom" } };
    await openPage();
    await toggle(true);
    await waitFor(() => expect(fold().dataset.agreementFold).toBe("failed"));
    expect(fold().querySelector('[role="alert"]')!.textContent).toBe("The agreement could not be read just now. Close this and open it again in a moment.");
    agreement = { status: 200, body: FIXTURE_AGREEMENT };
    await toggle(false);
    await toggle(true);
    await waitFor(() => expect(fold().dataset.agreementFold).toBe("ready"));
    expect(reads()).toBe(2);
  });
  it("an address that names the fold, as the builder's link beside Send does, opens it and reads it", async () => {
    window.history.replaceState(null, "", `/crowdpool/test-campaign#${AGREEMENT_ANCHOR}`);
    await openPage();
    await waitFor(() => expect(fold().dataset.agreementFold).toBe("ready"));
    expect(fold().open).toBe(true);
  });
});
