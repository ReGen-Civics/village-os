/**
 * Lots from the masterplan (R23): the pinned CSV and the one validator both doors use. Controls SPEC-C39, C40, C86.
 */
import { describe, expect, it } from "vitest";
import { amountToMinor, parseLotCsv, slugOf, splitCsv, validateLotRows } from "./lots";

const CSV = [
  "Lot,Category,Category_Minimum,Lot_Minimum,Place_Ref",
  "A1,Category A,50000,,",
  '"A2, by the stream",Category A,50000.00,60000,place-a2',
  "B1,Category B,120000,,",
].join("\r\n");

describe("the pinned CSV [SPEC-C39]", () => {
  it("reads categories and lots, every lot a draft until a steward confirms it", () => {
    const r = parseLotCsv(`\uFEFF${CSV}\r\n`, "EUR");
    expect(r.problems).toEqual([]);
    expect(r.categories).toEqual([
      { id: "category-a", label: "Category A", minimumMinor: 5_000_000 },
      { id: "category-b", label: "Category B", minimumMinor: 12_000_000 },
    ]);
    expect(r.lots[1]).toEqual({ id: "a2-by-the-stream", label: "A2, by the stream", categoryId: "category-a", minimumMinor: 6_000_000, placeRef: "place-a2", source: "csv", confirmed: false });
    expect(r.lots.every((l) => l.confirmed === false)).toBe(true);
  });

  it("names a missing required column and imports nothing", () => {
    expect(parseLotCsv("lot,category\nA1,Category A", "EUR")).toEqual({ categories: [], lots: [], problems: [{ line: 1, code: "MISSING_COLUMN", column: "category_minimum" }] });
  });

  it("refuses a thousands separator, a category whose minimum differs, and a lot named twice, by line", () => {
    const bad = ["lot,category,category_minimum", 'A1,Cat,"50,000"', "A2,Cat,50000", "B1,Cat,60000", "A2,Cat,50000"].join("\n");
    expect(parseLotCsv(bad, "EUR").problems).toEqual([
      { line: 2, code: "BAD_AMOUNT", column: "category_minimum" },
      { line: 4, code: "CATEGORY_MINIMUM_DIFFERS", column: "category_minimum" },
      { line: 5, code: "DUPLICATE_LOT", column: "lot" },
    ]);
  });

  it("an empty file imports nothing", () => {
    expect(parseLotCsv("", "EUR").problems).toEqual([{ line: 1, code: "EMPTY_FILE" }]);
    expect(parseLotCsv("lot,category,category_minimum\n", "EUR").problems).toEqual([{ line: 2, code: "EMPTY_FILE" }]);
  });
});

describe("the agent-draft door goes through the same validator [SPEC-C40]", () => {
  it("marks its lots as drafted by the agent, unconfirmed", () => {
    const r = validateLotRows([{ lot: "R1", category: "Ridge", categoryMinimum: "250000" }], "EUR", "agent-draft");
    expect(r.lots).toEqual([{ id: "r1", label: "R1", categoryId: "ridge", minimumMinor: null, placeRef: null, source: "agent-draft", confirmed: false }]);
    expect(r.categories).toEqual([{ id: "ridge", label: "Ridge", minimumMinor: 25_000_000 }]);
  });

  it("refuses a row with no lot or no category", () => {
    expect(validateLotRows([{ lot: " ", category: "Ridge", categoryMinimum: "1" }], "EUR", "agent-draft").problems).toEqual([{ line: 1, code: "MISSING_LOT", column: "lot" }]);
    expect(validateLotRows([{ lot: "R1", category: "", categoryMinimum: "1" }], "EUR", "agent-draft").problems).toEqual([{ line: 1, code: "MISSING_CATEGORY", column: "category" }]);
  });
});

describe("the pieces", () => {
  it("amounts are whole units with at most the currency's decimals, never zero", () => {
    expect(amountToMinor("200000", "EUR")).toBe(20_000_000);
    expect(amountToMinor("200000.5", "EUR")).toBe(20_000_050);
    expect(amountToMinor("200000.555", "EUR")).toBeNull();
    expect(amountToMinor("0", "EUR")).toBeNull();
    expect(amountToMinor("1.5", "JPY")).toBeNull();
    expect(amountToMinor("15", "JPY")).toBe(15);
  });

  it("splits quoted fields and doubled quotes", () => {
    expect(splitCsv('a,"b ""c"", d"\nx,y')).toEqual([["a", 'b "c", d'], ["x", "y"]]);
    expect(slugOf("Océano Vista 3")).toBe("oceano-vista-3");
  });
});

describe("a row with more or fewer fields than the header is refused (ROOM, v1.2.2) [SPEC-C86]", () => {
  const head = "lot,category,category_minimum";

  it("an unquoted thousands comma never becomes a smaller minimum", () => {
    const r = parseLotCsv(`${head}\nA1,Homes,200,000\nA2,Homes,"200000"`, "EUR");
    expect(r).toEqual({ categories: [], lots: [], problems: [{ line: 2, code: "BAD_ROW" }] });
    // The coordinator's reproduction at 2c3bbad8: this imported a minimum of 200.00 with no problem.
    expect(parseLotCsv("lot,category,category_minimum\nE1,Category E,200,000\n", "EUR").problems).toEqual([{ line: 2, code: "BAD_ROW" }]);
  });

  it("a short row is refused too, and every ragged line is named", () => {
    const r = parseLotCsv(`${head}\nA1,Homes\nA2,Homes,1000\nA3,Homes,1000,extra`, "EUR");
    expect(r.problems).toEqual([{ line: 2, code: "BAD_ROW" }, { line: 4, code: "BAD_ROW" }]);
    expect(r.lots).toEqual([]);
  });

  it("a quoted amount with its comma is one field, never a ragged row", () => {
    const r = parseLotCsv(`${head}\nA1,Homes,"200,000"`, "EUR");
    expect(r.problems.some((p) => p.code === "BAD_ROW")).toBe(false);
  });
});

describe("the lots CSV carries a category's description (K34) [SPEC-C210 to C216]", () => {
  const head = "lot,category,category_minimum,category_description";

  it("written once, on a category's first row, it is the category's, cleaned", () => {
    const r = parseLotCsv(`${head}\nC1,Elder condos,200000,"Each comes with its condo built.  The sooner you reserve, the more say you have in its design."\nC2,Elder condos,200000,\nP1,Plots,90000,`, "EUR");
    expect(r.problems).toEqual([]);
    expect(r.categories).toEqual([
      { id: "elder-condos", label: "Elder condos", minimumMinor: 20_000_000, description: "Each comes with its condo built. The sooner you reserve, the more say you have in its design." },
      { id: "plots", label: "Plots", minimumMinor: 9_000_000 },
    ]);
    expect(r.categories[1]).not.toHaveProperty("description");
    expect(r.lots.map((l) => l.categoryId)).toEqual(["elder-condos", "elder-condos", "plots"]);
  });

  it("a later row may give it, and every row that gives it gives the same text, compared cleaned", () => {
    const later = parseLotCsv(`${head}\nC1,Condos,200000,\nC2,Condos,200000,Built condo\nC3,Condos,200000,"Built  condo"`, "EUR");
    expect(later.problems).toEqual([]);
    expect(later.categories[0]!.description).toBe("Built condo");
    const differs = parseLotCsv(`${head}\nC1,Condos,200000,Built condo\nC2,Condos,200000,Land only`, "EUR");
    expect(differs).toEqual({ categories: [], lots: [], problems: [{ line: 3, code: "CATEGORY_DESCRIPTION_DIFFERS", column: "category_description" }] });
  });

  it("a description the plain-text rule refuses is refused with its reason, and the file imports nothing", () => {
    const r = parseLotCsv(`${head}\nC1,Condos,200000,Call 8888 1234\nC2,Condos,200000,"Built\u200Bcondo"\nC3,Condos,200000,${"a".repeat(281)}`, "EUR");
    expect(r).toEqual({
      categories: [],
      lots: [],
      problems: [
        { line: 2, code: "BAD_DESCRIPTION", column: "category_description", reason: "CONTACT_DETAIL" },
        { line: 3, code: "BAD_DESCRIPTION", column: "category_description", reason: "HIDDEN_CHARACTER" },
        { line: 4, code: "BAD_DESCRIPTION", column: "category_description", reason: "TOO_LONG" },
      ],
    });
  });

  it("a file without the column imports as before, and the agent's rows carry a description too", () => {
    const plain = parseLotCsv("lot,category,category_minimum\nA1,Homes,1000", "EUR");
    expect(plain.problems).toEqual([]);
    expect(plain.categories[0]).not.toHaveProperty("description");
    const drafted = validateLotRows([{ lot: "C1", category: "Condos", categoryMinimum: "200000", categoryDescription: "Each comes with its condo built." }], "EUR", "agent-draft");
    expect(drafted.problems).toEqual([]);
    expect(drafted.categories[0]!.description).toBe("Each comes with its condo built.");
  });
});
