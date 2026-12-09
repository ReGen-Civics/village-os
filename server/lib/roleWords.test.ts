/**
 * The roles a reader is shown, in their language (server/lib/roleWords.ts), and the founding words a full card's
 * translation now reaches (server/lib/contentTranslationRead.ts `roleCardTranslation`): Nikita's review of the
 * Spanish roles pages, 9 Dec 2026, where the list and the card's parameters read English under a Spanish card.
 */
import type { Pool } from "mysql2/promise";
import { describe, expect, it } from "vitest";
import type { RoleCardSections } from "../../shared/roleCardSections";
import { roleCardWordsDoc, sharedWithWords, type RoleCardWordsDoc } from "../../shared/roleCardShared";
import { sourceHash } from "../repos/contentTranslations";
import { roleCardTranslation } from "./contentTranslationRead";
import { offeredInLanguage, roleCardWordsInLanguage, roleNamesInLanguage, seatsInLanguage } from "./roleWords";
import { roleForSlug, rolePath } from "../../shared/roleSlug";

interface Stored { kind?: string; ref: string; field: string; text: string; english: string; status?: string }

/** A pool that answers each translation read with the stored rows of that kind, language and ref, as the table keeps them. */
function poolWith(rows: Stored[]): Pool {
  const stored = rows.map((r) => ({
    kind: r.kind ?? "role_card", ref_key: r.ref, field: r.field, locale: "es", text: r.text,
    source_hash: sourceHash(r.english), status: r.status ?? "approved", created_by: "x", approved_by: "x", updated_at: new Date(0),
  }));
  return {
    query: async (_sql: string, params: unknown[]) => {
      const [kind, locale, ...refs] = params as string[];
      return [stored.filter((s) => s.kind === kind && s.locale === locale && refs.includes(s.ref_key)), []];
    },
  } as unknown as Pool;
}

const WORDS: RoleCardWordsDoc = {
  nationality: "Costa Ricans first",
  firstReview: "After the first moon",
  lines: ["We meet each week."],
  rhythm: ["A call on Mondays"],
  onboarding: ["Read the handbook"],
};
const SETTINGS = { words: WORDS, firstConversationRole: "steward", paidConsentCircle: "anchor" };

const BOOKKEEPER = {
  id: "bookkeeper",
  name: "Local Bookkeeper",
  aim: "Keep the books.",
  timeCommitment: "Part time",
  accountabilities: ["Reconcile the accounts", "File the taxes"],
  card: {
    selectionCriteria: ["Knows Costa Rican tax", "Lives nearby"],
    villageGoals: ["Clean books by March"],
    languages: ["Spanish", "English"],
    publicPay: { kind: "tbd", note: "Open for negotiation." },
    nationality: "Costa Ricans first",
    firstReview: "After the first moon",
    firstConversation: "Village Steward",
    consentCircle: "Anchor Circle",
    conversations: [{ roleId: "steward", roleName: "Village Steward", minutes: 30 }],
  },
};
const STEWARD = { id: "steward", name: "Village Steward", aim: "Hold the whole." };

describe("the roles list in the reader's language", () => {
  it("lays accepted, current words over the seat, its card's parameters and its pay note", async () => {
    const pool = poolWith([
      { ref: "bookkeeper", field: "name", text: "Contador local", english: "Local Bookkeeper" },
      { ref: "bookkeeper", field: "time_commitment", text: "Medio tiempo", english: "Part time" },
      { ref: "bookkeeper", field: "accountabilities.1", text: "Presentar los impuestos", english: "File the taxes" },
      { ref: "bookkeeper", field: "selection_criteria.0", text: "Conoce los impuestos de Costa Rica", english: "Knows Costa Rican tax" },
      { ref: "bookkeeper", field: "languages.0", text: "Español", english: "Spanish" },
      { ref: "bookkeeper", field: "pay_note", text: "Abierto a negociación.", english: "Open for negotiation." },
    ]);
    const [out] = await seatsInLanguage(pool, [BOOKKEEPER], "es");
    expect(out.name).toBe("Contador local");
    expect(out.timeCommitment).toBe("Medio tiempo");
    expect(out.accountabilities).toEqual(["Reconcile the accounts", "Presentar los impuestos"]);
    expect(out.card.selectionCriteria).toEqual(["Conoce los impuestos de Costa Rica", "Lives nearby"]);
    expect(out.card.languages).toEqual(["Español", "English"]);
    expect(out.card.villageGoals).toEqual(["Clean books by March"]);
    expect(out.card.publicPay).toEqual({ kind: "tbd", note: "Abierto a negociación." });
    expect(BOOKKEEPER.card.publicPay.note).toBe("Open for negotiation.");
    expect(BOOKKEEPER.name).toBe("Local Bookkeeper");
  });

  it("lays nothing a person did not accept, nor a line whose English has changed since", async () => {
    const pool = poolWith([
      { ref: "bookkeeper", field: "name", text: "Contable", english: "Local Bookkeeper", status: "ai_draft" },
      { ref: "bookkeeper", field: "aim", text: "Llevar las cuentas.", english: "Keep the accounts." },
      { ref: "bookkeeper", field: "selection_criteria.1", text: "Vive cerca", english: "Lives close by" },
    ]);
    const shown = [BOOKKEEPER];
    expect(await seatsInLanguage(pool, shown, "es")).toEqual(shown);
  });

  it("keeps the address the English name gives, so a role's link opens in either language", async () => {
    const pool = poolWith([{ ref: "bookkeeper", field: "name", text: "Contador Local", english: "Local Bookkeeper" }]);
    const english = [BOOKKEEPER, STEWARD];
    const spanish = await seatsInLanguage(pool, english, "es");
    expect(spanish[0]).toMatchObject({ name: "Contador Local", slug: "local-bookkeeper" });
    expect(rolePath(spanish[0], spanish)).toBe(rolePath(BOOKKEEPER, english));
    expect(roleForSlug("local-bookkeeper", spanish)?.id).toBe("bookkeeper");
    // A role whose name has no translation, or that carries its own slug, is left as it came.
    expect(spanish[1]).toBe(STEWARD);
    const own = { ...BOOKKEEPER, slug: "books" };
    const [kept] = await seatsInLanguage(pool, [own], "es");
    expect(kept).toMatchObject({ name: "Contador Local", slug: "books" });
  });

  it("never adds a word the seat was not sent", async () => {
    const visitor = { id: "bookkeeper", name: "Local Bookkeeper", card: { languages: ["Spanish"] } };
    const pool = poolWith([
      { ref: "bookkeeper", field: "time_commitment", text: "Medio tiempo", english: "Part time" },
      { ref: "bookkeeper", field: "selection_criteria.0", text: "Conoce los impuestos de Costa Rica", english: "Knows Costa Rican tax" },
      { ref: "bookkeeper", field: "pay_note", text: "Abierto a negociación.", english: "Open for negotiation." },
    ]);
    const [out] = await seatsInLanguage(pool, [visitor], "es");
    expect(out).toEqual(visitor);
    expect(JSON.stringify(out)).not.toContain("negociación");
  });

  it("names the role that holds a conversation, and the consenting circle, by their accepted names", async () => {
    const pool = poolWith([
      { ref: "steward", field: "name", text: "Administrador de la aldea", english: "Village Steward" },
      { kind: "village_doc", ref: "circles", field: "anchor.name", text: "Círculo Ancla", english: "Anchor Circle" },
    ]);
    const [book, steward] = await seatsInLanguage(pool, [BOOKKEEPER, STEWARD] as Array<Record<string, any>>, "es", SETTINGS);
    expect(book.card.conversations).toEqual([{ roleId: "steward", roleName: "Administrador de la aldea", minutes: 30 }]);
    expect(book.card.firstConversation).toBe("Administrador de la aldea");
    expect(book.card.consentCircle).toBe("Círculo Ancla");
    expect(steward.name).toBe("Administrador de la aldea");
  });

  it("names the first-conversation role even when the list does not show it", async () => {
    const pool = poolWith([{ ref: "steward", field: "name", text: "Administrador de la aldea", english: "Village Steward" }]);
    const [book] = await seatsInLanguage(pool, [BOOKKEEPER], "es", SETTINGS);
    expect(book.card.firstConversation).toBe("Administrador de la aldea");
    expect(book.card.conversations[0].roleName).toBe("Administrador de la aldea");
  });

  it("lays the shared Nationality and first-review lines only over a card that carries their English", async () => {
    const pool = poolWith([
      { kind: "village_doc", ref: "role-cards", field: "shared.nationality", text: "Primero costarricenses", english: "Costa Ricans first" },
      { kind: "village_doc", ref: "role-cards", field: "shared.firstReview", text: "Después de la primera luna", english: "After the first moon" },
    ]);
    const other = { ...BOOKKEEPER, id: "other", card: { ...BOOKKEEPER.card, nationality: "Anyone", firstReview: null } };
    const [book, kept] = await seatsInLanguage(pool, [BOOKKEEPER, other], "es", SETTINGS);
    expect(book.card.nationality).toBe("Primero costarricenses");
    expect(book.card.firstReview).toBe("Después de la primera luna");
    expect(kept).toBe(other);
  });

  it("asks nothing in English or with nothing to show", async () => {
    const throws = { query: async () => { throw new Error("asked"); } } as unknown as Pool;
    const shown = [BOOKKEEPER];
    expect(await seatsInLanguage(throws, shown, null, SETTINGS)).toBe(shown);
    expect(await seatsInLanguage(throws, [], "es", SETTINGS)).toEqual([]);
    expect(await roleNamesInLanguage(throws, [STEWARD], null)).toEqual(new Map());
  });
});

describe("the application form's roles in the reader's language", () => {
  it("names each role and its circle in Spanish and keeps the ids an application names", async () => {
    const offered = [
      { id: "bookkeeper", name: "Local Bookkeeper", circle: "Anchor Circle", circleId: "anchor-circle", aim: "Keep the books.", accountabilities: ["Reconcile the accounts"] },
      { id: "steward", name: "Village Steward", circle: "Anchor Circle", circleId: "anchor-circle", aim: "Hold the whole.", accountabilities: [] },
    ];
    const pool = poolWith([
      { ref: "bookkeeper", field: "name", text: "Contador Local", english: "Local Bookkeeper" },
      { ref: "bookkeeper", field: "accountabilities.0", text: "Conciliar las cuentas", english: "Reconcile the accounts" },
      { kind: "village_doc", ref: "circles", field: "anchor-circle.name", text: "Círculo Ancla", english: "Anchor Circle" },
    ]);
    const out = await offeredInLanguage(pool, offered, "es");
    expect(out.map((r) => r.id)).toEqual(["bookkeeper", "steward"]);
    expect(out[0]).toMatchObject({ name: "Contador Local", circle: "Círculo Ancla", aim: "Keep the books.", accountabilities: ["Conciliar las cuentas"] });
    expect(out[1]).toMatchObject({ name: "Village Steward", circle: "Círculo Ancla" });
    expect(await offeredInLanguage(pool, offered, null)).toBe(offered);
  });
});

describe("the words every card shares, in the reader's language", () => {
  it("lays each accepted, current line over its place", async () => {
    const pool = poolWith([
      { kind: "village_doc", ref: "role-cards", field: "shared.lines.0", text: "Nos reunimos cada semana.", english: "We meet each week." },
      { kind: "village_doc", ref: "role-cards", field: "shared.rhythm.0", text: "Una llamada los lunes", english: "A call on Tuesdays" },
      { kind: "village_doc", ref: "role-cards", field: "shared.onboarding.0", text: "Leer el manual", english: "Read the handbook", status: "ai_draft" },
    ]);
    const out = await roleCardWordsInLanguage(pool, WORDS, "es");
    expect(out.lines).toEqual(["Nos reunimos cada semana."]);
    expect(out.rhythm).toEqual(["A call on Mondays"]);
    expect(out.onboarding).toEqual(["Read the handbook"]);
    expect(WORDS.lines).toEqual(["We meet each week."]);
  });

  it("reads the shared words as one document and puts its lines back, the tips kept", () => {
    const vars: Record<string, string> = {
      "org.role_card_nationality": " Costa Ricans first ",
      "org.role_card_first_review": "After the first moon",
    };
    const doc = roleCardWordsDoc((k) => vars[k] ?? "");
    expect(doc.nationality).toBe("Costa Ricans first");
    expect(doc.firstReview).toBe("After the first moon");
    const shared = { lines: ["a"], rhythm: ["b"], onboarding: ["c"], tips: [{ word: "moon", tip: "A month." }] };
    expect(sharedWithWords(shared as never, { ...doc, lines: ["x"], rhythm: ["y"], onboarding: ["z"] })).toEqual({ lines: ["x"], rhythm: ["y"], onboarding: ["z"], tips: shared.tips });
  });
});

describe("the full card's translation reaches its founding sections, and leaves the card's parameters to the list", () => {
  const role = {
    id: "bookkeeper",
    name: "Local Bookkeeper",
    selectionCriteria: ["Knows Costa Rican tax"],
    termsOffer: { pay: { kind: "tbd", note: "Open for negotiation." } },
  };
  const sections = {
    aiSupport: "", payNote: "", qualities: [], idealBackground: [], payShape: [],
    where: "On the land by the river",
    onboarding: ["Meet the steward"],
    deliverables: [{ title: "Monthly close", workstream: "Books", feeds: "The treasury", due: "2027-01-31" }],
  } as unknown as RoleCardSections;
  const pool = poolWith([
    { ref: "bookkeeper", field: "name", text: "Contador local", english: "Local Bookkeeper", status: "ai_draft" },
    { ref: "bookkeeper", field: "selection_criteria.0", text: "Conoce los impuestos de Costa Rica", english: "Knows Costa Rican tax" },
    { ref: "bookkeeper", field: "pay_note", text: "Abierto a negociación.", english: "Open for negotiation." },
    { kind: "role_card_sections", ref: "bookkeeper", field: "where", text: "En la tierra junto al río", english: "On the land by the river" },
    { kind: "role_card_sections", ref: "bookkeeper", field: "onboarding.0", text: "Conocer al administrador", english: "Meet the steward" },
    { kind: "role_card_sections", ref: "bookkeeper", field: "deliverables.0.title", text: "Cierre mensual", english: "Monthly close" },
    { kind: "role_card_sections", ref: "bookkeeper", field: "deliverables.0.feeds", text: "La tesorería", english: "The treasury was" },
  ]);

  it("lays the sections, a machine's draft named, and leaves the deliverable's date and stale words", async () => {
    const t = (await roleCardTranslation(pool, role, sections, "es"))!;
    expect(t.seat).toEqual({ name: "Contador local" });
    expect(t.machine).toEqual(["role_card:name"]);
    expect(t.sections.where).toBe("En la tierra junto al río");
    expect(t.sections.onboarding).toEqual(["Conocer al administrador"]);
    expect(t.sections.deliverables).toEqual([{ title: "Cierre mensual", workstream: "Books", feeds: "The treasury", due: "2027-01-31" }]);
    // The card's parameters and pay note are laid by /api/org over the seat (seatsInLanguage), accepted words only.
    expect(JSON.stringify(t)).not.toContain("impuestos");
    expect(JSON.stringify(t)).not.toContain("negociación");
  });

  it("serves only what a person accepted to a surface that cannot mark a draft", async () => {
    const t = (await roleCardTranslation(pool, role, sections, "es", { approvedOnly: true }))!;
    expect(t.seat.name).toBeUndefined();
    expect(t.machine).toEqual([]);
    expect(t.sections.where).toBe("En la tierra junto al río");
  });
});
