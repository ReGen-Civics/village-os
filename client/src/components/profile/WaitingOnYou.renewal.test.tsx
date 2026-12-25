// @vitest-environment jsdom
/** A row about somebody who holds the role now names when it is safe to accept them, and never urges it (shared/renewalPay.ts). */
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RenewalRisk } from "@shared/renewalPay";
import { WAITING_COPY, WAITING_URL, type WaitingApplication } from "@shared/waitingOnYou";

import WaitingOnYou from "./WaitingOnYou";

i18n.loadAndActivate({ locale: "en", messages: {} });

const renewal: RenewalRisk = {
  name: "Ana", roles: ["Cook"], only: true, endsOn: "2037-03-23", today: true, vote: false,
  moon: { firstDay: "2037-03-08", lastDay: "2037-04-06", running: true }, days: 15, dueOn: "2037-04-04", acceptBy: "2037-04-07",
};
const row = (id: string, over: Partial<WaitingApplication> = {}): WaitingApplication => ({ id, href: `/role-applications/${id}`, seats: ["Cook"], circles: ["Kitchen Circle"], applicant: "Ana", appliedOn: "2037-03-20", ...over });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the list of what waits on a holder (23 Dec 2026)", () => {
  it("names both edges for a renewal, and keeps its usual words for everybody else", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).endsWith(WAITING_URL) ? { applications: [row("sa-1", { renewal }), row("sa-2"), row("sa-3", { renewal: { ...renewal, sent: true } })], drafts: [] } : {}), { status: 200, headers: { "Content-Type": "application/json" } })));
    render(<I18nProvider i18n={i18n}><WaitingOnYou /></I18nProvider>);
    const links = await screen.findAllByRole("link");
    const [asked, usual, sent] = ["sa-1", "sa-2", "sa-3"].map((id) => links.find((l) => l.getAttribute("href") === `/role-applications/${id}`)!);
    expect(asked.textContent).toContain("Ana holds this role now. Wait until Ana's invoice is in and approved (due by 4 April), then accept by 7 April.");
    expect(asked.textContent).not.toContain(WAITING_COPY.applicationAction);
    expect(usual.textContent).toContain(WAITING_COPY.applicationAction);
    // Her invoice is sent and not approved yet: it is the approval that is waited for.
    expect(sent.textContent).toContain("Ana holds this role now. Wait until Ana's invoice is approved, then accept by 7 April.");
    expect(sent.textContent).not.toContain(WAITING_COPY.applicationAction);
  });
});
