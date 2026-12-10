/**
 * The village's words on the roles journey in the reader's language (server/lib/journeyWords.ts): the pay shape every
 * card shows and the application's own words, which a Spanish reader read in English until 10 Dec 2026.
 */
import type { Pool } from "mysql2/promise";
import { describe, expect, it } from "vitest";
import { foundingSetupFrom } from "../../shared/foundingApplication";
import { villagePayFrom } from "../../shared/roleCardSections";
import { translationTarget } from "../../shared/contentTranslation";
import { villageDocFields } from "../../shared/villageDocTranslation";
import { sourceHash } from "../repos/contentTranslations";
import { foundingSetupIn, inWords, journeyWordsFor, roleJourneyWordsDoc, villagePayIn, wordsByEnglish } from "./journeyWords";
import { roleCardWordsVillageDoc } from "./roleWords";

const VARS: Record<string, string> = {
  "org.role_card_nationality": "Costa Ricans first",
  "org.pay_shape": "Cash 60, Village Credits 40",
  "org.pay_shape_at_risk": "Credits  depend on what the village earns.",
  "org.pay_shape_note": "Terms are reviewed each moon.",
  "org.founding_know_us": "Attend the webinar\nCome to a potluck",
  "org.founding_know_us_note": "Meeting us first helps.",
  "org.founding_first_cycle": "Your first cycle is one paid month.",
  "org.founding_first_conversations": "A welcome from the team\nMeeting your circle",
  "org.founding_updated_note": "",
};
const get = (k: string) => VARS[k] ?? "";

/** A pool that answers the "role-cards" translation read with these rows, each written against its English. */
function poolWith(rows: Array<{ field: string; text: string; english: string; status?: string }>): Pool {
  const stored = rows.map((r) => ({
    kind: "village_doc", ref_key: "role-cards", field: r.field, locale: "es", text: r.text,
    source_hash: sourceHash(r.english), status: r.status ?? "approved", created_by: "x", approved_by: "x", updated_at: new Date(0),
  }));
  return {
    query: async (_sql: string, params: unknown[]) => {
      const [kind, locale, ...refs] = params as string[];
      return [stored.filter((s) => s.kind === kind && s.locale === locale && refs.includes(s.ref_key)), []];
    },
  } as unknown as Pool;
}

describe("the role-cards document carries the pay and application words", () => {
  it("reads each one from its setting, the pay shape's names without their percents", () => {
    const doc = roleJourneyWordsDoc(get);
    expect(doc.nationality).toBe("Costa Ricans first");
    expect(doc.payShares).toEqual(["Cash", "Village Credits"]);
    expect(doc.payAtRisk).toBe("Credits  depend on what the village earns.");
    expect(doc.knowUs).toEqual(["Attend the webinar", "Come to a potluck"]);
    expect(doc.firstConversations).toEqual(["A welcome from the team", "Meeting your circle"]);
    expect(doc.firstCycle).toBe("Your first cycle is one paid month.");
  });

  it("gives every one of them an address, and none to a word the village left empty", () => {
    const fields = villageDocFields("role-cards", roleCardWordsVillageDoc(roleJourneyWordsDoc(get))).map((f) => f.field);
    for (const f of ["shared.payShares.0", "shared.payShares.1", "shared.payAtRisk", "shared.payNote", "shared.knowUs.1", "shared.knowUsNote", "shared.firstCycle", "shared.firstConversations.0"]) {
      expect(fields, f).toContain(f);
      expect(translationTarget("village_doc", "role-cards", f).ok, f).toBe(true);
    }
    expect(fields).not.toContain("shared.applicationNote");
    expect(fields).not.toContain("shared.id");
  });
});

describe("the reader's words are found by the English they translate", () => {
  const en = roleJourneyWordsDoc(get);
  const said = wordsByEnglish(en, { ...en, payShares: ["Efectivo", "Village Credits"], payAtRisk: "Los créditos dependen de lo que gane la aldea.", knowUs: ["Asistir al seminario web", "Come to a potluck"] });

  it("maps only what a person said differently, spaces folded", () => {
    expect(said.get("Cash")).toBe("Efectivo");
    expect(said.has("Village Credits")).toBe(false);
    expect(inWords(said, "Credits depend on what the village earns.")).toBe("Los créditos dependen de lo que gane la aldea.");
    expect(inWords(said, "Something else")).toBe("Something else");
    expect(inWords(said, "")).toBe("");
  });

  it("lays the card's pay block, its percents untouched", () => {
    const pay = villagePayFrom({ shape: VARS["org.pay_shape"], atRisk: VARS["org.pay_shape_at_risk"], note: VARS["org.pay_shape_note"] });
    const out = villagePayIn(pay, said);
    expect(out.shape).toEqual([{ ...pay.shape[0], label: "Efectivo" }, pay.shape[1]]);
    expect(out.atRisk).toBe("Los créditos dependen de lo que gane la aldea.");
    expect(out.note).toBe("Terms are reviewed each moon.");
    expect(villagePayIn(pay, new Map())).toBe(pay);
  });

  it("keeps each way's English for the tick and carries the reader's words beside it", () => {
    const setup = foundingSetupFrom(get as never);
    const out = foundingSetupIn(setup, said);
    expect(out.knowUs).toEqual(["Attend the webinar"]);
    expect(out.knowUsWords).toEqual(["Asistir al seminario web"]);
    expect(out.shares.map((s) => s.label)).toEqual(["Efectivo", "Village Credits"]);
    expect(out.atRisk).toBe("Los créditos dependen de lo que gane la aldea.");
    expect(foundingSetupIn(setup, new Map())).toBe(setup);
  });
});

describe("journeyWordsFor reads the accepted, current translations", () => {
  it("lays an approved line, never a draft or one written against other English", async () => {
    const pool = poolWith([
      { field: "shared.payShares.0", text: "Efectivo", english: "Cash" },
      { field: "shared.firstCycle", text: "Su primer ciclo es un mes pagado.", english: "Your first cycle is one paid month." },
      { field: "shared.knowUsNote", text: "Conocernos ayuda.", english: "Meeting us first helps.", status: "ai_draft" },
      { field: "shared.payNote", text: "Viejo", english: "An older note." },
    ]);
    const said = await journeyWordsFor(pool, get, "es");
    expect(inWords(said, "Cash")).toBe("Efectivo");
    expect(inWords(said, "Your first cycle is one paid month.")).toBe("Su primer ciclo es un mes pagado.");
    expect(inWords(said, "Meeting us first helps.")).toBe("Meeting us first helps.");
    expect(inWords(said, "Terms are reviewed each moon.")).toBe("Terms are reviewed each moon.");
    expect((await journeyWordsFor(pool, get, null)).size).toBe(0);
  });
});
