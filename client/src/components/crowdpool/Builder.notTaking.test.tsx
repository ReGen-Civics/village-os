// @vitest-environment jsdom
/**
 * THE OFFER BUILDER ON A CAMPAIGN THAT IS NOT TAKING OFFERS. The server refuses a first send there, so the builder
 * says so before anything is built, Send stays shut and points at the reason, and an offer already sent keeps its own
 * save. Beside Send, a link opens the co-founder agreement on the campaign's page.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { useState } from "react";
import { checkOffer } from "@shared/crowdpool";
import { CAT_A, FIXTURE_ROLES, fixtureCampaign } from "./api.fixtures";
import { AGREEMENT_ANCHOR } from "./AgreementFold";
import type { CampaignRead, OfferDraft } from "./api";
import Builder from "./Builder";
import { MAKER_REF, addPart, asContractOffer, chooseCategory, emptyDraft, newRolePart } from "./offerDraft";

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

const TODAY = "2026-12-12";
const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const WORDS = "This campaign is not taking offers now. Your offer stays saved.";

const base = fixtureCampaign({ settings: { maxYears: 7 } });
const notTaking: CampaignRead = { ...base, campaign: { ...base.campaign, takesOffers: false } };
/** An offer the contract accepts whole, so nothing but the campaign's state holds Send. */
const whole = (read: CampaignRead): OfferDraft => addPart(chooseCategory(emptyDraft(read.settings), CAT_A), newRolePart(FIXTURE_ROLES[0], MAKER_REF, read.settings));

function Harness({ read, sent = false, unsaved = false }: { read: CampaignRead; sent?: boolean; unsaved?: boolean }) {
  const [draft, setDraft] = useState<OfferDraft>(whole(read));
  return <Builder read={read} roles={FIXTURE_ROLES} draft={draft} onChange={setDraft} saveState="idle" onRetrySave={() => undefined} onSend={() => undefined} sending={false} serverRefusals={[]} serverRoute={null} serverCheck={null} today={TODAY} sent={sent} unsaved={unsaved} />;
}

describe("the fixture offer is one the contract accepts", () => {
  it("so only the campaign's state can hold Send", () => {
    const d = whole(base);
    expect(checkOffer(asContractOffer(d), base.settings, base.table, TODAY).ok).toBe(true);
  });
});

describe("a campaign that is not taking offers", () => {
  it("says so at the top of the builder and beside Send, and Send stays shut and points at the reason", () => {
    render(<Harness read={notTaking} />);
    expect(q("[data-builder-not-taking]")!.textContent).toBe(WORDS);
    expect(q("[data-builder-not-taking]")!.getAttribute("role")).toBe("status");
    const send = q("[data-send]") as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    const why = document.getElementById(send.getAttribute("aria-describedby")!)!;
    expect(why.textContent).toBe(WORDS);
    expect(why.hasAttribute("data-send-shut")).toBe(true);
  });
  it("a campaign taking offers keeps Send open for the same offer, and says nothing of it", () => {
    render(<Harness read={base} />);
    expect(q("[data-builder-not-taking]")).toBeNull();
    expect(q("[data-send-shut]")).toBeNull();
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false);
  });
  it("an offer already sent keeps its own save", () => {
    render(<Harness read={notTaking} sent unsaved />);
    expect(q("[data-builder-not-taking]")).toBeNull();
    expect(q("[data-send-shut]")).toBeNull();
    expect((q('[data-send="changes"]') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("the co-founder agreement beside Send", () => {
  it("is a link above the Send button to the fold on the campaign's page, in a new tab so the builder stays as it is", () => {
    render(<Harness read={base} />);
    const link = q("[data-at-send] [data-agreement-link]") as HTMLAnchorElement;
    expect(link.compareDocumentPosition(q("[data-send]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The address names the fold by the id the campaign page gives it.
    expect(link.getAttribute("href")).toBe(`/crowdpool/${base.campaign.slug}#${AGREEMENT_ANCHOR}`);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener");
    expect(link.textContent).toBe("Read the co-founder agreement (opens the campaign's page in a new tab)");
  });
});

describe("the most years a role may run, counted", () => {
  it("one year reads as one year, and seven as seven years", () => {
    const one = fixtureCampaign({ settings: { maxYears: 1 } });
    const first = render(<Harness read={one} />);
    expect(document.body.textContent).toContain("Up to 1 year, counted from when you confirm.");
    first.unmount();
    render(<Harness read={base} />);
    expect(document.body.textContent).toContain("Up to 7 years, counted from when you confirm.");
  });
});
