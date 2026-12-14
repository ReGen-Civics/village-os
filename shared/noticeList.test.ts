/**
 * A list of names in a notice (shared/noticeList.ts): in English it is EXACTLY what the producers write today, and in any other
 * language it is the language's own list ("A, B y C").
 */
import { describe, expect, it } from "vitest";
import { NOTICE_KEYS, NOTICE_LIST_VALUE_MAX, NOTICE_TEXT_VALUE_MAX, cleanParams, noticeWordsJson, readNoticeWords } from "./noticeKeys";
import { sayNotice } from "./noticeKeyMessages";
import { englishList, formatNoticeList } from "./noticeList";
import { seatList } from "./seatApplications";

const NAMES = ["Gate Keeper", "Seed Keeper", "Water Keeper", "Hearth Keeper"];

describe("the English of a list is the producer's own join", () => {
  it("`list` is seatList for 1, 2, 3 and 4 names (no serial comma, and even for two)", () => {
    for (let n = 1; n <= NAMES.length; n++) {
      const names = NAMES.slice(0, n);
      expect(formatNoticeList(names, "en", "list"), `${n} names`).toBe(seatList(names));
      expect(formatNoticeList(names, "en-GB", "list")).toBe(seatList(names));
      expect(englishList(names, "list")).toBe(seatList(names));
    }
    expect(formatNoticeList(NAMES, "en", "list")).toBe("Gate Keeper, Seed Keeper, Water Keeper and Hearth Keeper");
  });

  it("`list` reads names as seatList does: trimmed, a blank one dropped", () => {
    const names = [" Gate Keeper ", "", "  ", "Seed Keeper"];
    expect(formatNoticeList(names, "en", "list")).toBe(seatList(names));
  });

  it("`commaList` is `names.join(\", \")` for 1, 2, 3 and 4 names", () => {
    for (let n = 1; n <= NAMES.length; n++) expect(formatNoticeList(NAMES.slice(0, n), "en", "commaList"), `${n} names`).toBe(NAMES.slice(0, n).join(", "));
  });

  it("is NOT Intl.ListFormat('en-US'), which writes an Oxford comma the producers never wrote", () => {
    const oxford = new Intl.ListFormat("en-US", { style: "long", type: "conjunction" }).format(NAMES.slice(0, 3));
    expect(oxford).toBe("Gate Keeper, Seed Keeper, and Water Keeper");
    expect(formatNoticeList(NAMES.slice(0, 3), "en", "list")).not.toBe(oxford);
  });

  it("an empty list says nothing (its sentence is its own key)", () => {
    expect(formatNoticeList([], "en", "list")).toBe("");
    expect(formatNoticeList([], "es", "list")).toBe("");
  });
});

describe("any other language joins in its own way", () => {
  it("Spanish: \"A y B\", \"A, B y C\", and the \"e\" before an i", () => {
    expect(formatNoticeList(["Cuidado", "Semilla"], "es", "list")).toBe("Cuidado y Semilla");
    expect(formatNoticeList(["Cuidado", "Semilla", "Agua"], "es", "commaList")).toBe("Cuidado, Semilla y Agua");
    expect(formatNoticeList(["Semilla", "Hogar", "Isla"], "es", "list")).toBe("Semilla, Hogar e Isla");
  });

  it("the test skins of English read as English, and a locale Intl does not know falls back to English", () => {
    expect(formatNoticeList(["A", "B", "C"], "en-XA", "list")).toBe("A, B and C");
    expect(formatNoticeList(["A", "B"], "", "commaList")).toBe("A, B");
    expect(formatNoticeList(["A", "B"], "not a locale!!", "list")).toBe("A and B");
  });
});

describe("what a list value may be (cleanParams)", () => {
  const key = "role.proposalAdviceAsk" as const;
  const stored = (roles: unknown) => cleanParams(key, { roles });

  it("keeps a list of names, trimmed and without blanks", () => {
    expect(NOTICE_KEYS[key].values.roles).toBe("list");
    expect(stored(["Gate Keeper", " Seed Keeper "])).toEqual({ roles: ["Gate Keeper", "Seed Keeper"] });
  });

  it("stores nothing for a text where a list belongs, an empty list, or a list of blanks", () => {
    expect(stored("Gate Keeper and Seed Keeper")).toBeNull();
    expect(stored([])).toBeNull();
    expect(stored(["", "  "])).toBeNull();
    expect(stored([1, 2])).toBeNull();
    expect(stored(undefined)).toBeNull();
  });

  it("never cuts a list: more than 20 names, or a name past 200 characters, stores no words at all", () => {
    expect(stored(Array.from({ length: NOTICE_LIST_VALUE_MAX }, (_, i) => `Role ${i}`))).not.toBeNull();
    expect(stored(Array.from({ length: NOTICE_LIST_VALUE_MAX + 1 }, (_, i) => `Role ${i}`))).toBeNull();
    expect(stored(["x".repeat(NOTICE_TEXT_VALUE_MAX)])).not.toBeNull();
    expect(stored(["x".repeat(NOTICE_TEXT_VALUE_MAX + 1)])).toBeNull();
    expect(noticeWordsJson("role_proposal_advice_ask", { key, params: { roles: Array.from({ length: 21 }, () => "Role") } }, "t", [])).toBeNull();
  });

  it("a stored list stays under the 2,000-byte cap, or the whole words are not stored", () => {
    const long = Array.from({ length: 20 }, () => "y".repeat(150));
    expect(noticeWordsJson("role_proposal_advice_ask", { key, params: { roles: long } }, "t", [])).toBeNull();
    expect(noticeWordsJson("role_proposal_advice_ask", { key, params: { roles: ["Gate Keeper", "Seed Keeper"] } }, "t", [])).toContain('"roles":["Gate Keeper","Seed Keeper"]');
  });

  it("a commaList is the producer's own join: a blank name stores nothing rather than read differently from the English", () => {
    const k = "role.agentAdopted" as const;
    expect(NOTICE_KEYS[k].values.roles).toBe("commaList");
    expect(cleanParams(k, { agent: "Sera", roles: ["Gate Keeper", "Seed Keeper"] })).toEqual({ agent: "Sera", roles: ["Gate Keeper", "Seed Keeper"] });
    expect(cleanParams(k, { agent: "Sera", roles: ["Gate Keeper", " "] })).toBeNull();
    expect(cleanParams(k, { agent: "Sera", roles: [] })).toBeNull();
  });
});

describe("a notice stored before a value became a list", () => {
  const key = "role.proposalAdviceAsk" as const;
  const type = "role_proposal_advice_ask";
  const old = JSON.stringify({ key, params: { roles: "Gate Keeper and Seed Keeper" }, own: [], title: "T" });

  it("still reads, with the text it was stored with; nothing is ever written that way", () => {
    expect(readNoticeWords(old, "T", type)).toEqual({ key, params: { roles: "Gate Keeper and Seed Keeper" }, own: [] });
    expect(noticeWordsJson(type, { key, params: { roles: "Gate Keeper and Seed Keeper" } as never }, "T", [])).toBeNull();
    expect(cleanParams(key, { roles: "Gate Keeper" })).toBeNull();
    // A blank or over-long old text reads nothing (the English stands), as it would have been refused when it was a text.
    expect(readNoticeWords(JSON.stringify({ key, params: { roles: "  " }, own: [], title: "T" }), "T", type)).toBeNull();
    expect(readNoticeWords(JSON.stringify({ key, params: { roles: "x".repeat(201) }, own: [], title: "T" }), "T", type)).toBeNull();
  });

  it("is said as stored in the email and the digest, and a stored list in the recipient's own language", () => {
    const say = (m: { message: string }, values?: Record<string, unknown>) => `${m.message}|${String(values?.roles)}`;
    const words = readNoticeWords(old, "T", type);
    expect(sayNotice({ title: "T", words }, say, "es").title).toMatch(/\|Gate Keeper and Seed Keeper$/);
    const fresh = readNoticeWords(JSON.stringify({ key, params: { roles: ["Cuidado", "Semilla"] }, own: [], title: "T" }), "T", type);
    expect(sayNotice({ title: "T", words: fresh }, say, "es").title).toMatch(/\|Cuidado y Semilla$/);
    expect(sayNotice({ title: "T", words: fresh }, say, "en").title).toBe("T");
  });
});
