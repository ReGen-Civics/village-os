// @vitest-environment jsdom
/** The page asks what the server asks: the same English for every case, and nothing of it left in Spanish (shared/renewalPay.ts). */
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { afterEach, describe, expect, it } from "vitest";
import { renewalQuestion, type RenewalRisk } from "@shared/renewalPay";
import { useRenewalWords } from "./renewalWords";

const RISK: RenewalRisk = {
  name: "Ana",
  roles: ["Cook"],
  only: true,
  endsOn: "2037-03-23",
  today: true,
  vote: false,
  moon: { firstDay: "2037-03-08", lastDay: "2037-04-06", running: true },
  days: 15,
  dueOn: "2037-04-04",
  acceptBy: "2037-04-07",
};
const LAST = { firstDay: "2037-02-06", lastDay: "2037-03-07", running: false };
const CASES: Array<[string, Partial<RenewalRisk>]> = [
  ["today, in this moon", {}],
  ["one day", { days: 1 }],
  ["last moon's invoice missing", { moon: LAST, days: 30, dueOn: "2037-03-05" }],
  ["both missing", { moon: LAST, days: 30, dueOn: "2037-03-05", acceptBy: null }],
  ["ahead of its first day", { today: false, endsOn: "2037-04-04", days: 27 }],
  ["ahead, for a moon to come", { today: false, endsOn: "2037-04-10", days: 3, moon: { ...LAST, firstDay: "2037-04-07", lastDay: "2037-05-06" } }],
  ["before a vote", { today: false, vote: true, endsOn: "2037-04-02", days: 25 }],
  ["before a vote, one day", { today: false, vote: true, endsOn: "2037-03-09", days: 1 }],
  ["two of its roles", { roles: ["Cook", "Baker"], only: false }],
];
const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider i18n={i18n}>{children}</I18nProvider>;
const words = () => renderHook(() => useRenewalWords(), { wrapper }).result.current;

describe("the question before a renewal, in the reader's language (23 Dec 2026)", () => {
  afterEach(() => act(() => i18n.loadAndActivate({ locale: "en", messages: {} })));

  it.each(CASES)("%s: word for word what the server answers in English", (_what, over) => {
    act(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
    const risk = { ...RISK, ...over };
    expect(words().question(risk)).toBe(renewalQuestion(risk));
  });

  it("a row in the list says the same two edges in one breath", () => {
    act(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
    expect(words().line(RISK)).toBe("Ana holds this role now. Wait until Ana's invoice is in and approved (due by 4 April), then accept by 7 April.");
    expect(words().line({ ...RISK, moon: LAST, dueOn: "2037-03-05", acceptBy: null })).toBe("Ana holds this role now. Wait until Ana's invoice is in and approved (due by 5 March).");
  });
});
