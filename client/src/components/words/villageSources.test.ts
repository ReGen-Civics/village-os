// @vitest-environment jsdom
/**
 * EVERY RECORD EDIT WORDS REACHES (docs/EDIT_WORDS_SPEC.md section 13), against a stand-in for each record's own route: the
 * words are found, one change sends exactly one save to that record's own route holding only what changed, the rest of a
 * record saved whole goes back as it was read, and a record that does more than read differently is a door.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const net = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/gameApi", () => ({ gameFetch: (...a: unknown[]) => net.fetch(...a), authToken: () => "t1" }));

import { VILLAGE_SOURCES } from "./villageSources";
import { saveVillageText, type VillagePlace } from "./villageText";
import { ADMIN_TABS } from "@shared/adminTabs";
import { contentVersion } from "@shared/pageContent";

const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
const ON = ["camp", "tools", "badges", "events", "stays", "library", "commerce", "comms"];
let reads: Record<string, unknown> = {};
let sent: Array<{ method: string; path: string; body: any; headers: Record<string, string> }> = [];

const RECORDS = (): Record<string, unknown> => ({
  "/api/modules": { modules: ON.map(id => ({ id })) },
  "/api/game/config": { currency: { name: "Warmth", value: { name: "Fern Credits" } }, project: { name: "Fern", footerBlurb: "A village of the platform's words" } },
  "/api/admin/page-specs/kept": { specs: [] },
  "/api/admin/content": { "page-visit": { hero: { title: "Come and see {village}" } }, team: [{ id: "t1", name: "Ana", bio: "Keeps the seed store" }] },
  "/api/admin/brand": { brand: { project: { name: "Fern", tagline: "Grow together", footerBlurb: "" } } },
  "/api/admin/visit-config": { hero_subtitle: "Walk the land", visit_types: [{ id: "v1", title: "Day visit", description: "One day here", cost: "From 40 dollars", cta_url: "/x" }] },
  "/api/admin/work-with-us-config": { intro: "We grow through offers", reciprocityOptions: [{ value: "trade", title: "Trade", desc: "Swap work" }] },
  "/api/admin/investor-summary": { headline: "What it does", details: [{ id: "d1", label: "Land", value: "Held together", icon: "map" }], cta_url: "/x" },
  "/api/admin/faqs": { resident: [{ id: "f1", question: "Can I bring a dog?", answer: "Yes" }, { id: "f2", question: "Is there a shop?", answer: "No" }] },
  "/api/quests": [{ id: "q1", title: "Mend the gate", description: "It sticks", steps: ["Look", "Mend"], stepNeeds: [false, false], gratitude: "50" }, { id: "q2", title: "Plant the hedge", steps: ["Dig", "Send a photo"], stepNeeds: [false, true] }, { id: "ex", title: "An example", isExample: true }],
  "/api/admin/tools": { tools: [{ id: "t1", name: "Chat", purpose: "Talk", ctaLabel: "Join" }] },
  "/api/admin/training-modules": [{ id: "l1", title: "Listening", description: "How to hear" }],
  "/api/admin/badges": { badges: [{ id: "b1", name: "Mapmaker", description: "Draws the land" }] },
  "/api/admin/archetypes": { archetypes: [{ key: "building", name: "The Builder", subtitle: "Builds", blurb: "Makes things", examples: ["Homes", "Tools"], sigil: "hammer" }] },
  "/api/events": { events: [{ id: "e1", title: "Supper", description: "Bring a dish" }, { id: "g1", title: "From elsewhere", description: "Another calendar's words", sourceModule: "google" }] },
  "/api/stays": { accommodations: [{ id: "s1", name: "Ridge cabin", description: "One room" }] },
  "/api/library": { items: [{ id: "i1", name: "Broadfork", description: "Opens beds" }] },
  "/api/admin/products": { products: [{ id: "p1", name: "Land fund", description: "For the land" }] },
  "/api/camp/desk": {
    title: "A week here",
    words: { purpose: "To gather", purposeEs: "Para reunirnos", about: "Seven days", aboutEs: "", expect: "Bring a lantern", expectEs: "" },
    plan: [{ day: "2027-01-26", text: "Arriving", textEs: "" }],
    blocks: [{ id: "cb1", title: "Circle", titleEs: "", text: "We sit", textEs: "", place: "The tree" }],
    answers: [{ id: "cq1", text: "Dogs?", textEs: "", answer: "On a lead", answerEs: "", shown: true }],
  },
  "/api/org": { circles: [{ id: "c1", name: "Water", purpose: "Holds the springs" }], roles: [{ id: "r1", name: "Seed keeper", aim: "Seeds for all" }] },
  "/api/admin/village-paths": { words: { stages: { guest: { name: "Garden guest" } } } },
  "/api/admin/seasons": { seasons: [{ id: "s", name: "Rain season", startsOn: "2027-01-01" }] },
  "/api/membership-letter": { title: "Our letter", body: "Dear friend" },
  "/api/exit-policy": { policy: { voluntary: { unwindSteps: ["Return what you borrowed"] } } },
  "/api/comms/village": { journeys: [{ key: "g", title: "Saying yes" }] },
});

beforeEach(() => {
  reads = RECORDS();
  sent = [];
  net.fetch.mockReset();
  net.fetch.mockImplementation(async (url: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) => {
    if (init.method) {
      sent.push({ method: init.method, path: url, body: JSON.parse(init.body!), headers: init.headers ?? {} });
      return answer(200, {});
    }
    return url in reads ? answer(200, reads[url]) : answer(404, { error: "No such endpoint" });
  });
});

const all = async (locale = "en", at = "/camp"): Promise<VillagePlace[]> => (await Promise.all(VILLAGE_SOURCES.map(s => s.load({ path: at, locale })))).flat();
const find = async (text: string, locale = "en") => (await all(locale)).filter(p => p.text === text);
const change = async (text: string, next: string) => {
  const [p] = await find(text);
  expect(p, text).toBeDefined();
  expect(p!.door, text).toBeUndefined();
  expect(await saveVillageText(p!, next)).toMatchObject({ ok: true });
  expect(sent).toHaveLength(1);
  return sent[0]!;
};

describe("words changed from the page", () => {
  it("the camp's words, its schedule, its days and its answers (the words that could not be changed, 30 Dec 2026)", async () => {
    expect(await change("Bring a lantern", "Bring two lanterns")).toMatchObject({ method: "PUT", path: "/api/camp/desk/settings", body: { words: { expect: "Bring two lanterns" } } });
    for (const [was, method, url, body] of [
      ["We sit", "PATCH", "/api/camp/desk/blocks/cb1", { text: "New" }],
      ["Arriving", "PUT", "/api/camp/desk/days/2027-01-26", { text: "New" }],
      ["On a lead", "POST", "/api/camp/desk/answers", { id: "cq1", answer: "New" }],
      ["A week here", "PUT", "/api/camp/desk/settings", { title: "New" }],
    ] as const) {
      sent = [];
      const got = await change(was, "New");
      expect(got).toMatchObject({ method, path: url });
      expect(got.body).toEqual(body);
    }
  });
  it("the camp's words are named as a guest meets them, and nobody on its list is ever offered as words (1.10.4)", async () => {
    // What the desk calls "How the days work" (`about`) is what guests read under "What to expect", as `expect` is.
    for (const t of ["Seven days", "Bring a lantern"]) expect((await find(t))[0]!.where, t).toBe("The camp: What to expect");
    Object.assign(reads["/api/camp/desk"] as object, {
      people: [{ id: "p1", name: "Ana Ruiz", greet: "Ana", note: "Vegetarian", emailAddedAt: "2027-01-02" }],
      guests: [{ name: "Ana", days: ["2027-01-26"] }],
      confirmed: 7,
      names: { u1: "Bram" },
      feedback: [{ id: "f1", text: "A word to the hosts" }],
      offers: [{ id: "o1", title: "A guest's own session" }],
    });
    const texts = (await all()).filter(p => p.id.startsWith("camp:")).map(p => p.text);
    expect(texts).toContain("Bring a lantern");
    for (const t of ["Ana Ruiz", "Ana", "Vegetarian", "Bram", "A word to the hosts", "A guest's own session", "7"]) expect(texts).not.toContain(t);
  });
  it("the camp's Spanish where there is some, and the English, said to be English, where there is none", async () => {
    const [es] = await find("Para reunirnos", "es");
    expect(es!.english).toBe(false);
    await saveVillageText(es!, "Para estar juntos");
    expect(sent[0]!.body).toEqual({ words: { purposeEs: "Para estar juntos" } });
    expect((await find("Seven days", "es"))[0]!.english).toBe(true);
    expect(await find("To gather", "es")).toEqual([]);
  });
  it("a page's words, with the fingerprint of the words they were made from", async () => {
    const stored = (reads["/api/admin/content"] as any)["page-visit"];
    const got = (await all()).find(p => p.id.startsWith("page:visit:hero:"))!;
    expect(got.page).toBe("/visit");
    expect(await saveVillageText(got, "Come by")).toMatchObject({ ok: true });
    expect(sent[0]).toMatchObject({ method: "PUT", path: "/api/admin/content/page-visit", headers: { "x-content-was": contentVersion(stored) } });
    expect(JSON.stringify(sent[0]!.body)).toContain("Come by");
  });
  it("a page the platform still writes is changed as the village's own, and the platform's words typed back follow the platform again", async () => {
    reads["/api/admin/content"] = {};
    const p = (await all()).find(x => x.id.startsWith("page:home:") && !x.id.includes(":cards:") && !x.door && x.text.length > 20)!;
    await saveVillageText(p, "Ours now");
    expect(JSON.stringify(sent[0]!.body)).toContain("Ours now");
    sent = [];
    await p.write!(p.raw);
    expect(sent[0]!.body).toEqual({});
  });
  it("the village's line under every page, whose blank record shows the platform's words", async () => {
    const got = await change("A village of the platform's words", "Our own line");
    expect(got).toMatchObject({ path: "/api/admin/brand", body: { project: { footerBlurb: "Our own line" } } });
  });
  it("a document saved whole hands back everything else as it was read, and one saved in part sends only its part", async () => {
    const whole = await change("One day here", "A day with us");
    const was = RECORDS()["/api/admin/visit-config"] as any;
    expect(whole.body).toEqual({ ...was, visit_types: [{ ...was.visit_types[0], description: "A day with us" }] });
    sent = [];
    expect((await change("We grow through offers", "New")).body).toEqual({ intro: "New" });
    sent = [];
    expect((await change("Land", "The land")).body.details[0]).toEqual({ id: "d1", label: "The land", value: "Held together", icon: "map" });
    sent = [];
    const faq = await change("Yes", "Yes, on a lead");
    expect(faq).toMatchObject({ path: "/api/admin/faqs/resident" });
    expect(faq.body).toEqual([{ id: "f1", question: "Can I bring a dog?", answer: "Yes, on a lead" }, { id: "f2", question: "Is there a shop?", answer: "No" }]);
  });
  it("one field of one row, and nothing about its value, its price or its powers", async () => {
    for (const [was, url, body] of [
      ["It sticks", "/api/admin/quests/q1", { description: "New" }],
      ["Mend", "/api/admin/quests/q1", { steps: ["Look", "New"] }],
      ["Join", "/api/admin/tools/t1", { ctaLabel: "New" }],
      ["How to hear", "/api/admin/training-modules/l1", { description: "New" }],
      ["Draws the land", "/api/admin/badges/b1", { description: "New" }],
      ["Bring a dish", "/api/admin/events/e1", { description: "New" }],
      ["One room", "/api/admin/stays/accommodations/s1", { description: "New" }],
      ["Opens beds", "/api/admin/library/items/i1", { description: "New" }],
      ["For the land", "/api/admin/products/p1", { description: "New" }],
      ["Tools", "/api/admin/archetypes/building", { name: "The Builder", subtitle: "Builds", blurb: "Makes things", examples: ["Homes", "New"], sigil: "hammer" }],
    ] as const) {
      sent = [];
      const got = await change(was, "New");
      expect(got.path).toBe(url);
      expect(got.body, was).toEqual(body);
    }
  });
  it("never offers machinery as words: an id, an address, an icon", async () => {
    const texts = (await all()).map(p => p.text);
    for (const t of ["/x", "map", "v1", "trade", "2027-01-01"]) expect(texts).not.toContain(t);
  });
});

describe("doors: found, and changed in their own editor", () => {
  it.each([
    ["Holds the springs", "org-chart"],
    ["Seed keeper", "org-chart"],
    ["Rain season", "season"],
    ["Garden guest", "paths-stages"],
    ["Dear friend", "pages"],
    ["Return what you borrowed", "exits-admin"],
    ["Saying yes", "comms-words"],
    ["Supper", "events-admin"],
    ["Land fund", "products"],
    ["Keeps the seed store", "team"],
    ["An example", "quests-admin"],
    // Rewording one step clears which steps ask for proof (server/repos/quests.ts), so with any asked for, all are a door.
    ["Dig", "quests-admin"],
    ["Send a photo", "quests-admin"],
    ["From 40 dollars", "pages"],
    ["Held together", "investor-summary"],
  ])("%s", async (text, tab) => {
    const [p] = await find(text);
    expect(p!.door!.href).toBe(`/admin?tab=${tab}`);
    expect(p!.door!.why).toMatch(/\.$/);
    expect(p!.write).toBeUndefined();
  });
  it("the village's name, which is used all through the app", async () => {
    const name = (await find("Fern")).find(p => p.id === "identity:name")!;
    expect(name.door!.href).toBe("/admin?tab=setup");
    for (const token of ["Warmth", "Fern Credits"]) expect((await find(token)).find(p => p.id.startsWith("identity:token:"))!.door!.href).toBe("/admin?tab=tokens");
  });
  it("the menu and the foot of the page belong to every page, never to one", async () => {
    const site = (await all()).filter(p => p.id.startsWith("page:site:"));
    expect(site.length).toBeGreaterThan(5);
    expect(site.filter(p => p.page !== undefined)).toEqual([]);
  });
  it("every word of a page people agree to is a door (the letter, the rights pages, the good neighbor agreement)", async () => {
    const binding = (await all()).filter(p => /^page:(love-letter|rights-resident|rights-steward|good-neighbor):/.test(p.id));
    expect(binding.length).toBeGreaterThan(20);
    expect(binding.filter(p => !p.door)).toEqual([]);
  });
});

describe("what a save could undo or lose (the review of 31 Dec 2026)", () => {
  it("offers nothing of an event another calendar writes over at its next reading", async () => {
    const texts = (await all()).map(p => p.text);
    for (const t of ["From elsewhere", "Another calendar's words"]) expect(texts).not.toContain(t);
  });
  it("says a record kept once is changed for every language, and never calls it English: a village may write it in Spanish", async () => {
    for (const t of ["Talk", "It sticks", "Walk the land", "Grow together"]) {
      const [es, en] = [(await find(t, "es"))[0]!, (await find(t))[0]!];
      expect([es.everyLanguage, es.english, en.everyLanguage], t).toEqual([true, undefined, false]);
    }
  });
  it("hands back an erased piece when Undo is held for it, and no other blank piece", async () => {
    const tools = (reads["/api/admin/tools"] as any).tools;
    tools[0].description = "";
    tools[0].gettingStarted = "";
    (reads["/api/camp/desk"] as any).words.expect = "";
    (reads["/api/camp/desk"] as any).words.purposeEs = "";
    const ids = async (keep?: string, locale = "en") => (await Promise.all(VILLAGE_SOURCES.map(s => s.load({ path: "/camp", locale, keep })))).flat().map(p => p.id);
    for (const [id, locale] of [["tools:t1:description", "en"], ["camp:words:expect", "en"], ["camp:words:purposeEs", "es"]] as const) {
      expect(await ids(undefined, locale)).not.toContain(id);
      expect(await ids(id, locale)).toContain(id);
    }
    expect(await ids("tools:t1:description")).not.toContain("tools:t1:gettingStarted");
  });
  it("refuses to reword a quest's step when somebody has asked for proof since the page was read", async () => {
    const [step] = await find("Mend");
    (reads["/api/quests"] as any)[0].stepNeeds = [true, false];
    expect(await saveVillageText(step!, "Mend it")).toMatchObject({ ok: false, error: expect.stringContaining("ask for a photo") });
    expect(sent).toEqual([]);
  });
  it("offers no Undo on a translation a model drafted, which would come back as approved, and does on a person's", async () => {
    const field = "hero.title";
    const url = "/api/admin/content-translations?kind=page_section&ref=page-visit&locale=es";
    const page = (await all()).find(p => p.id === "page:visit:hero:title") ?? (await all()).find(p => p.id.startsWith("page:visit:hero:"))!;
    const key = page.id.split(":")[3];
    for (const [status, noUndo] of [["ai_draft", true], ["approved", false]] as const) {
      reads[url] = { fields: [{ field: `hero.${key}`, translation: { text: "Venga", status, stale: false } }] };
      const got = (await all("es", "/visit")).find(p => p.text === "Venga")!;
      expect(got.noUndo, field).toBe(noUndo);
    }
  });
  it("reads the page again after words the whole app read once: the menu, the foot of the page, the village's lines", async () => {
    const places = await all();
    expect(places.filter(p => p.id.startsWith("page:site:")).every(p => p.everywhere)).toBe(true);
    expect((await find("Grow together")).every(p => p.everywhere)).toBe(true);
    expect((await find("Talk"))[0]!.everywhere).toBeFalsy();
  });
});

describe("the list itself", () => {
  it("leads only to Admin tabs that exist", async () => {
    const tabs = new Set([...ADMIN_TABS.map(t => t.key as string), "pages", "team"]);
    const doors = new Set((await all()).flatMap(p => (p.door ? [p.door.href.replace("/admin?tab=", "")] : [])));
    expect(Array.from(doors).filter(d => !tabs.has(d))).toEqual([]);
  });
  it("saves only through routes the server really has", async () => {
    const root = path.resolve(__dirname, "../../../../server");
    const files = [path.join(root, "index.ts"), ...fs.readdirSync(path.join(root, "routes")).filter(f => f.endsWith(".ts") && !f.includes(".test.")).map(f => path.join(root, "routes", f))];
    const known = files.flatMap(f =>
      Array.from(fs.readFileSync(f, "utf8").matchAll(/app\.(put|patch|post)\(\s*"(\/api\/[^"]+)"/g), m => new RegExp(`^${m[1]!.toUpperCase()} ${m[2]!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/:[a-zA-Z]+/g, "[^/]+")}$`))
    );
    // Registered through a constant, not a literal path (server/routes/contentTranslations.ts).
    expect(known.length).toBeGreaterThan(300);
    for (const p of (await all()).filter(x => x.write)) {
      sent = [];
      await p.write!("New words");
      const said = `${sent[0]!.method} ${sent[0]!.path}`;
      expect(known.some(r => r.test(said)), said).toBe(true);
    }
  });
  it("asks nothing of a module that is off", async () => {
    reads["/api/modules"] = { modules: [] };
    await all();
    const asked = net.fetch.mock.calls.map(c => c[0] as string);
    for (const url of ["/api/camp/desk", "/api/admin/tools", "/api/events", "/api/comms/village"]) expect(asked).not.toContain(url);
  });
});
