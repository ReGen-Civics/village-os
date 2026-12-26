// @vitest-environment jsdom
/** The page asks what the server asks: the same English for every case, and nothing of it left in Spanish (shared/renewalPay.ts). */
import path from "node:path";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { i18n, setupI18n, type I18n } from "@lingui/core";
import { formatter } from "@lingui/format-po";
import { compileMessage } from "@lingui/message-utils/compileMessage";
import { I18nProvider } from "@lingui/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { renewalQuestion, type RenewalRisk } from "@shared/renewalPay";
// @ts-expect-error - scripts/ is untyped JavaScript, deliberately outside tsconfig
import { mergedPoText } from "../../../scripts/lib/poFragments.mjs";
import { useRenewalWords } from "./renewalWords";

/** Days are written the reader's way. */
const reader = vi.hoisted(() => ({ days: "en-GB" }));
vi.mock("@/lib/displayLocale", () => ({ displayLocale: () => reader.days }));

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
/** An invoice sent and not approved yet, asked about or beside one not sent (24 Dec 2026). */
const SENT: typeof CASES = [
  ["sent and not approved, in this moon", { sent: true }],
  ["sent, one day", { sent: true, days: 1 }],
  ["last moon's sent", { sent: true, moon: LAST, days: 30 }],
  ["sent, ahead of its first day", { sent: true, today: false, endsOn: "2037-04-04", days: 27 }],
  ["sent, ahead, one day", { sent: true, today: false, endsOn: "2037-03-09", days: 1 }],
  ["sent, before a vote", { sent: true, today: false, vote: true, endsOn: "2037-04-02", days: 25 }],
  ["last moon's sent beside this moon's missing", { also: { running: false, days: 30 } }],
  ["one day of last moon beside it", { also: { running: false, days: 1 } }],
  ["this moon's sent beside last moon's missing", { moon: LAST, days: 30, also: { running: true, days: 15 } }],
  ["one beside the other, before a vote", { today: false, vote: true, endsOn: "2037-04-02", days: 25, also: { running: false, days: 30 } }],
  ["both sent", { sent: true, also: { running: false, days: 30 } }],
];
const words = (speaks: I18n = i18n) => renderHook(() => useRenewalWords(), { wrapper: ({ children }: { children: ReactNode }) => <I18nProvider i18n={speaks}>{children}</I18nProvider> }).result.current;

describe("the question before a renewal, in the reader's language (23 Dec 2026)", () => {
  afterEach(() => act(() => i18n.loadAndActivate({ locale: "en", messages: {} })));

  it.each([...CASES, ...SENT])("%s: word for word what the server answers in English", (_what, over) => {
    act(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
    const risk = { ...RISK, ...over };
    expect(words().question(risk)).toBe(renewalQuestion(risk));
    if (over.sent || over.also) expect(renewalQuestion(risk)).toContain("is sent and not approved yet");
  });

  it("a row in the list says the same two edges in one breath", () => {
    act(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
    expect(words().line(RISK)).toBe("Ana holds this role now. Wait until Ana's invoice is in and approved (due by 4 April), then accept by 7 April.");
    expect(words().line({ ...RISK, moon: LAST, dueOn: "2037-03-05", acceptBy: null })).toBe("Ana holds this role now. Wait until Ana's invoice is in and approved (due by 5 March).");
    // Sent and not approved yet: nothing is due from Ana any more. Beside one not sent, the row names the one not sent.
    expect(words().line({ ...RISK, sent: true })).toBe("Ana holds this role now. Wait until Ana's invoice is approved, then accept by 7 April.");
    expect(words().line({ ...RISK, also: { running: false, days: 30 } })).toBe(words().line(RISK));
  });
});

describe("in Spanish, in usted", () => {
  let es: I18n;
  beforeAll(async () => {
    const dir = path.resolve(import.meta.dirname, "../locales");
    const catalog = await formatter({ lineNumbers: false }).parse(mergedPoText(dir, "es"), { locale: "es", sourceLocale: "en", filename: path.join(dir, "es.po") });
    es = setupI18n({ locale: "es", messages: { es: Object.fromEntries(Object.entries(catalog).filter(([, m]) => m.translation).map(([id, m]) => [id, compileMessage(m.translation as string)])) } });
    reader.days = "es-CR";
  });

  it.each(SENT)("%s: no sentence is left in English", (_what, over) => {
    const said = words(es).question({ ...RISK, ...over });
    expect(said).toContain("ya se envió, pero todavía no se ha aprobado");
    expect(said).not.toMatch(/\b(the|and|invoice|moon|days?|until)\b/);
  });

  it("an invoice sent and not approved yet, word for word", () => {
    const ask = (over: Partial<RenewalRisk>) => words(es).question({ ...RISK, sent: true, ...over });
    const holds = "Ana ocupa este rol ahora.";
    const until = "Espere a que se apruebe, y después acepte a más tardar el 7 de abril, y así no se pierde ningún día.";
    expect(ask({})).toBe(`${holds} La factura de Ana por esta luna ya se envió, pero todavía no se ha aprobado. Al aceptar, el acuerdo actual termina hoy y, si esa factura se devuelve, ya no podría incluir los 15 días anteriores a hoy. ${until}`);
    expect(ask({ days: 1 })).toContain("ya no podría incluir el día anterior a hoy.");
    expect(ask({ moon: LAST, days: 30 })).toBe(`${holds} La factura de Ana por la luna del 6 de febrero al 7 de marzo ya se envió, pero todavía no se ha aprobado. Al aceptar, el acuerdo actual termina hoy y, si esa factura se devuelve, ya no podría incluir ninguno de esos días. ${until}`);
    expect(ask({ today: false, endsOn: "2037-04-04", days: 27 })).toContain("Al aceptar, el acuerdo actual termina el 4 de abril. Si esa factura no se aprueba antes y se devuelve, ya no podría incluir los 27 días anteriores al 4 de abril.");
    expect(ask({ today: false, vote: true, endsOn: "2037-04-02", days: 25 })).toMatch(/Si la aldea dice que sí, el acuerdo actual terminaría el 2 de abril como pronto\. Si esa factura no se aprueba antes y se devuelve, ya no podría incluir los 25 días anteriores al 2 de abril\. Espere a que se apruebe\.$/);
    expect(ask({ sent: undefined, also: { running: false, days: 30 } })).toBe(`${holds} Al aceptar, el acuerdo actual termina hoy, y la factura de Ana por esta luna todavía no se ha enviado, así que le faltarían los 15 días anteriores a hoy. La de la luna pasada ya se envió, pero todavía no se ha aprobado: si se devuelve, ya no podría incluir 30 días. Espere a que se aprueben las dos, y después acepte a más tardar el 7 de abril, y así no se pierde ningún día.`);
    expect(ask({ sent: undefined, moon: LAST, days: 30, vote: true, today: false, also: { running: true, days: 1 } })).toMatch(/ La de esta luna ya se envió, pero todavía no se ha aprobado: si se devuelve, ya no podría incluir un día\. Espere a que se aprueben las dos\.$/);
    expect(words(es).line({ ...RISK, sent: true })).toBe(`${holds} Espere a que se apruebe la factura de Ana, y después acepte a más tardar el 7 de abril.`);
  });
});
