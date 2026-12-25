/** The roles a co-founder may take, named in the reader's language (walk of the live QA fixes, 24 Dec 2026). */
import { describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { sourceHash } from "../repos/contentTranslations";
import { libraryInLanguage } from "./crowdpoolVillage";

const LIBRARY = [
  { roleId: "r-1", name: "Permaculture Steward", aim: "Tend the gardens.", circleId: "land", band: { amount: 7000, currency: "USD", per: "moon" }, comingSoon: false },
  { roleId: "r-2", name: "Local Bookkeeper", aim: null, circleId: null, band: null, comingSoon: false },
];
/** A pool that answers the translation read with these rows, as the table keeps them. */
function poolWith(rows: Array<{ ref: string; field: string; text: string; english: string; status?: string }>): Pool {
  const stored = rows.map((r) => ({ kind: "role_card", ref_key: r.ref, field: r.field, locale: "es", text: r.text, source_hash: sourceHash(r.english), status: r.status ?? "approved", created_by: "x", approved_by: "x", updated_at: new Date(0) }));
  return { query: async (_sql: string, params: unknown[]) => [stored.filter((s) => s.kind === params[0] && s.locale === params[1] && params.slice(2).includes(s.ref_key)), []] } as unknown as Pool;
}

describe("the crowdpool's roles in the reader's language", () => {
  it("names a role by its accepted, current translation and leaves everything else as it was", async () => {
    const pool = poolWith([
      { ref: "r-1", field: "name", text: "Custodio de permacultura", english: "Permaculture Steward" },
      { ref: "r-1", field: "aim", text: "Cuidar los huertos.", english: "Tend the gardens." },
      { ref: "r-2", field: "name", text: "Contador", english: "An older name" },
    ]);
    expect(await libraryInLanguage(pool, LIBRARY, "es")).toEqual([{ ...LIBRARY[0], name: "Custodio de permacultura", aim: "Cuidar los huertos." }, LIBRARY[1]]);
  });
  it("a machine's draft is not shown, and a reader who asks for no language gets the English unread", async () => {
    const pool = poolWith([{ ref: "r-1", field: "name", text: "Borrador", english: "Permaculture Steward", status: "ai_draft" }]);
    expect(await libraryInLanguage(pool, LIBRARY, "es")).toEqual(LIBRARY);
    const never = { query: () => { throw new Error("read"); } } as unknown as Pool;
    expect(await libraryInLanguage(never, LIBRARY, null)).toBe(LIBRARY);
  });
});
