// @vitest-environment jsdom
/**
 * THE VILLAGE'S OWN WORDS, FOUND AND SAVED (docs/EDIT_WORDS_SPEC.md section 13): the index, what an element's words are, the
 * preview that never adds to or takes from the page, and a save that never writes over somebody else's words.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  findVillageText,
  previewOf,
  saveVillageText,
  startVillageText,
  stopVillageText,
  readTheRest,
  type VillagePlace,
  type VillageSource,
} from "./villageText";

const place = (o: Partial<VillagePlace> & { id: string; text: string }): VillagePlace => ({ where: o.id, raw: o.text, ...o });
const source = (id: string, places: VillagePlace[], o: Partial<VillageSource> = {}): VillageSource => ({ id, on: () => true, load: async () => places, ...o });
const start = (...places: VillagePlace[]) => startVillageText([source("s", places)], "/here", "en");
const draw = (html: string) => {
  document.body.innerHTML = html;
  return document.body.querySelector("[data-t]") as Element;
};
const ids = (el: Element) => findVillageText(el)?.hits.map(h => h.place.id) ?? null;

afterEach(() => {
  stopVillageText();
  document.body.innerHTML = "";
});

const CAMP = "Supper is by the river at six.\n\nBring a cup and a song.";

describe("which record holds these words", () => {
  it("finds a field drawn as one piece, its line breaks folded", async () => {
    await start(place({ id: "about", text: CAMP }));
    expect(ids(draw(`<p data-t>${CAMP}</p>`))).toEqual(["about"]);
  });
  it("finds one paragraph of a field drawn as several", async () => {
    await start(place({ id: "about", text: CAMP }));
    const el = draw(`<div><p>Supper is by the river at six.</p><p data-t>Bring a cup and a song.</p></div>`);
    const found = findVillageText(el)!;
    expect(found.hits[0]!.place.id).toBe("about");
    expect(found.hits[0]!.part).toEqual({ split: "blocks", at: 1 });
  });
  it("finds the sentence from the bold word inside it, and reads no stars as words", async () => {
    await start(place({ id: "line", text: "We **share** the harvest" }));
    expect(ids(draw(`<p>We <strong data-t>share</strong> the harvest</p>`))).toEqual(["line"]);
  });
  it("finds a sentence whose {word} only its page can fill, and says what was filled in", async () => {
    await start(place({ id: "deposit", text: "Hold your place with a deposit{range}. Ask how it works." }));
    const found = findVillageText(draw(`<p data-t>Hold your place with a deposit of $500. Ask how it works.</p>`))!;
    expect(found.hits[0]).toMatchObject({ place: { id: "deposit" }, values: { range: " of $500" } });
  });
  it("never takes a bare {word} for every sentence on the page", async () => {
    await start(place({ id: "bare", text: "{village}" }));
    expect(ids(draw(`<p data-t>Anything at all, said by anybody</p>`))).toBeNull();
  });
  it("means the words of this page before the same words on another", async () => {
    await start(place({ id: "there", text: "Welcome", page: "/there" }), place({ id: "here", text: "Welcome", page: "/here" }));
    expect(ids(draw(`<h1 data-t>Welcome</h1>`))).toEqual(["here"]);
  });
  it("offers the menu's record beside this page's own when both hold the words, hiding neither (the review of 31 Dec 2026)", async () => {
    await start(place({ id: "card", text: "Investor", page: "/here" }), place({ id: "menu", text: "Investor" }), place({ id: "far", text: "Investor", page: "/there" }));
    expect(ids(draw(`<a data-t>Investor</a>`))).toEqual(["card", "menu"]);
  });
  it("means words every page shows before another page's, and never another page's bare {word}", async () => {
    await start(place({ id: "menu", text: "Gratitude" }), place({ id: "card", text: "Gratitude", raw: "{token}", page: "/there" }), place({ id: "alone", text: "Fern", raw: "{village}", page: "/there" }));
    expect(ids(draw(`<a data-t>Gratitude</a>`))).toEqual(["menu"]);
    expect(ids(draw(`<p data-t>Fern</p>`))).toBeNull();
  });
  it("offers every record when two hold the same words and neither is this page's", async () => {
    await start(place({ id: "a", text: "Tend the garden" }), place({ id: "b", text: "Tend the garden" }));
    expect(ids(draw(`<p data-t>Tend the garden</p>`))).toEqual(["a", "b"]);
  });
  it("does not climb past the block the words are in", async () => {
    await start(place({ id: "whole", text: "One Two" }));
    expect(ids(draw(`<div><p data-t>One</p> <p>Two</p></div>`))).toBeNull();
  });
  it("one source that fails costs the others nothing, and a stop forgets everything", async () => {
    const el = draw(`<p data-t>Tend the garden</p>`);
    await startVillageText([source("bad", [], { load: () => Promise.reject(new Error("off")) }), source("good", [place({ id: "a", text: "Tend the garden" })])], "/here", "en");
    expect(ids(el)).toEqual(["a"]);
    stopVillageText();
    expect(ids(el)).toBeNull();
  });
  it("reads this page's own first and the rest once behind it, and leaves an `only` source to its own page", async () => {
    const asked: string[] = [];
    const s = (id: string, o: Partial<VillageSource>) => source(id, [], { load: async () => (asked.push(id), []), ...o });
    const list = [s("mine", {}), s("rest", { on: () => false }), s("limited", { on: () => false, only: true })];
    await startVillageText(list, "/here", "en");
    await readTheRest();
    expect(asked).toEqual(["mine", "rest"]);
    await startVillageText(list, "/next", "en");
    expect(asked).toEqual(["mine", "rest", "mine"]);
  });
});

describe("the page as the person types", () => {
  it("writes into the text the page drew, and puts it back", async () => {
    await start(place({ id: "about", text: CAMP }));
    const el = draw(`<p data-t>${CAMP}</p>`);
    const node = el.firstChild;
    const found = findVillageText(el)!;
    const p = previewOf(found, found.hits[0]!);
    expect(p.show("New words")).toBe(true);
    expect(el.textContent).toBe("New words");
    // The page's own text node, never a new one: the page's drawing still owns it.
    expect(el.firstChild).toBe(node);
    p.back();
    expect(el.textContent).toBe(CAMP);
  });
  it("shows one paragraph's change in its own paragraph, and says no when the paragraphs no longer line up", async () => {
    await start(place({ id: "about", text: CAMP }));
    const el = draw(`<div><p>Supper is by the river at six.</p><p data-t>Bring a cup and a song.</p></div>`);
    const found = findVillageText(el)!;
    const p = previewOf(found, found.hits[0]!);
    expect(p.show(CAMP.replace("a song", "a story"))).toBe(true);
    expect(el.textContent).toBe("Bring a cup and a story.");
    expect(p.show(`${CAMP}\n\nMore`)).toBe(false);
    expect(p.show(CAMP.replace("Supper", "Dinner"))).toBe(false);
  });
  it("never writes over what the page has drawn since", async () => {
    await start(place({ id: "a", text: "Tend the garden" }));
    const el = draw(`<p data-t>Tend the garden</p>`);
    const found = findVillageText(el)!;
    const p = previewOf(found, found.hits[0]!);
    el.firstChild!.nodeValue = "The page moved on";
    expect(p.show("Mine")).toBe(false);
    p.back();
    expect(el.textContent).toBe("The page moved on");
  });
  it("fills the {words} as the page does", async () => {
    await start(place({ id: "a", raw: "Welcome to {village}", text: "Welcome to Fern", fill: s => s.replace("{village}", "Fern") }));
    const el = draw(`<p data-t>Welcome to Fern</p>`);
    const found = findVillageText(el)!;
    expect(previewOf(found, found.hits[0]!).show("Come to {village}")).toBe(true);
    expect(el.textContent).toBe("Come to Fern");
  });
});

describe("a save", () => {
  const kept = (now: string | null, o: Partial<VillagePlace> = {}) => {
    let held = now;
    // As a real route does: the words are trimmed as they are kept.
    const write = vi.fn(async (next: string) => ((held = next.trim()), { ok: true as const, data: {} }));
    return { write, p: place({ id: "a", text: "Old", read: async () => held, write, ...o }) };
  };
  it("writes when the record still says what the page was read with", async () => {
    const { p, write } = kept("Old");
    expect(await saveVillageText(p, "New")).toEqual({ ok: true, kept: "New" });
    expect(write).toHaveBeenCalledWith("New");
  });
  it("says what the record kept, which is what Undo is held to, and not what was typed", async () => {
    expect(await saveVillageText(kept("Old").p, "New \n")).toEqual({ ok: true, kept: "New" });
  });
  it("refuses, and writes nothing, when somebody changed the words meanwhile, or they cannot be read", async () => {
    for (const [now, why] of [["Theirs", "moved"], [null, "unread"]] as const) {
      const { p, write } = kept(now);
      expect(await saveVillageText(p, "New")).toEqual({ ok: false, why });
      expect(write).not.toHaveBeenCalled();
    }
  });
  it("never takes somebody's newer words for its own: Undo would write over them", async () => {
    const { p } = kept("Old");
    let asked = 0;
    const read = async () => (asked++ === 0 ? "Old" : "Theirs, saved a moment later");
    expect(await saveVillageText({ ...p, read }, "New")).toEqual({ ok: true, kept: "New" });
  });
  it("compares with what the record really holds when the page shows the platform's words over a blank", async () => {
    const { p, write } = kept("", { kept: "" });
    expect(await saveVillageText(p, "New")).toMatchObject({ ok: true });
    expect(write).toHaveBeenCalledTimes(1);
  });
  it("refuses a blank and words over the limit before asking anybody, and lets an optional piece go blank", async () => {
    const { p, write } = kept("Old", { max: 5 });
    expect(await saveVillageText(p, "  ")).toEqual({ ok: false, why: "blank" });
    expect(await saveVillageText(p, "Longer than five")).toEqual({ ok: false, why: "long" });
    expect(write).not.toHaveBeenCalled();
    expect(await saveVillageText({ ...p, optional: true }, "")).toMatchObject({ ok: true });
  });
  it("hands on the record's own refusal, and never writes through a door", async () => {
    const no = place({ id: "a", text: "Old", read: async () => "Old", write: async () => ({ ok: false as const, status: 409, code: "x", error: "The village is voting on this badge." }) });
    expect(await saveVillageText(no, "New")).toEqual({ ok: false, error: "The village is voting on this badge." });
    expect(await saveVillageText(place({ id: "d", text: "Old", door: { href: "/admin", why: "Agreed" } }), "New")).toEqual({ ok: false, why: "unread" });
  });
});
