import { afterEach, describe, expect, it } from "vitest";
import { activateLocale, i18n, registerEnglish } from "./i18n";
import { layVillageWords, previewWords, setMyWords, setVillageWords } from "./villageWords";

/**
 * THE ORDER OF THE LAYERS (spec section 8.1), lowest first:
 *   English built into the page, the active language's catalog, the village's English changes
 *   (only for ids the active catalog does not translate), the village's changes for the active
 *   language, the holder's waiting changes, the unsaved preview.
 * Every test here loads real compiled arrays through the real `i18n` instance.
 */

/** The spec's own example: an argument, a tag and a plural. */
const PAID = ["Paid ", ["paidOn"], " <0>here</0> ", ["count", "plural", { one: ["#", " moon"], other: ["#", " moons"] }]] as const;

const read = (id: string, values?: Record<string, unknown>) => i18n._(id, values);

afterEach(() => {
  for (const id of ["pv1", "pv2", "lw9", "lm2", "lf1", "lf3"]) previewWords(id, null);
  for (const locale of ["en", "es"]) {
    setVillageWords(locale, {});
    setMyWords(locale, {});
  }
  activateLocale("en", {});
});

describe("the village's English", () => {
  it("shows in English over the English built into the page", () => {
    registerEnglish({ lw1: ["Welcome"] });
    activateLocale("en", {});
    expect(read("lw1")).toBe("Welcome");
    setVillageWords("en", { lw1: ["Welcome home"] });
    expect(read("lw1")).toBe("Welcome home");
  });

  it("goes back to the platform's words when the change is taken away", () => {
    registerEnglish({ lw2: ["Welcome"] });
    activateLocale("en", {});
    setVillageWords("en", { lw2: ["Welcome home"] });
    setVillageWords("en", {});
    expect(read("lw2")).toBe("Welcome");
  });

  it("shows over an id the page carries only as its own descriptor English", () => {
    activateLocale("en", {});
    setVillageWords("en", { lw3: ["Only the village says this"] });
    expect(i18n._({ id: "lw3", message: "Built in" })).toBe("Only the village says this");
    setVillageWords("en", {});
    expect(i18n._({ id: "lw3", message: "Built in" })).toBe("Built in");
  });
});

describe("under Spanish", () => {
  const spanish = { lw4: ["Hola"] };

  it("Spanish keeps its own words for an id Spanish translates, whatever the village's English says", () => {
    registerEnglish({ lw4: ["Hello"] });
    setVillageWords("en", { lw4: ["Howdy"] });
    activateLocale("es", spanish);
    expect(read("lw4")).toBe("Hola");
  });

  it("shows the village's English for an id Spanish does not translate", () => {
    registerEnglish({ lw5: ["Bye"] });
    setVillageWords("en", { lw5: ["Cheerio"] });
    activateLocale("es", spanish);
    expect(read("lw5")).toBe("Cheerio");
  });

  it("the village's Spanish change wins over Spanish's own words", () => {
    registerEnglish({ lw4: ["Hello"] });
    activateLocale("es", spanish);
    setVillageWords("es", { lw4: ["Buenas"] });
    expect(read("lw4")).toBe("Buenas");
  });

  it("the village's Spanish change beats the village's English for an id Spanish does not translate", () => {
    registerEnglish({ lw10: ["Ten"] });
    setVillageWords("en", { lw10: ["Ten, village English"] });
    setVillageWords("es", { lw10: ["Diez, aldea"] });
    activateLocale("es", spanish);
    expect(read("lw10")).toBe("Diez, aldea");
  });

  it("the village's Spanish change does not show under English", () => {
    registerEnglish({ lw4: ["Hello"] });
    activateLocale("en", {});
    setVillageWords("es", { lw4: ["Buenas"] });
    expect(read("lw4")).toBe("Hello");
  });
});

describe("the holder's waiting words and the preview", () => {
  it("a waiting change wins over a live one", () => {
    registerEnglish({ lw6: ["Plain"] });
    activateLocale("en", {});
    setVillageWords("en", { lw6: ["Live"] });
    setMyWords("en", { lw6: ["Waiting"] });
    expect(read("lw6")).toBe("Waiting");
    setMyWords("en", {});
    expect(read("lw6")).toBe("Live");
  });

  it("a waiting English change reaches an id Spanish does not translate, and a waiting Spanish change wins", () => {
    registerEnglish({ lw7: ["Seven"], lw8: ["Eight"] });
    activateLocale("es", { lw8: ["Ocho"] });
    setMyWords("en", { lw7: ["Seven, waiting"], lw8: ["Eight, waiting"] });
    expect(read("lw7")).toBe("Seven, waiting");
    expect(read("lw8")).toBe("Ocho");
    setMyWords("es", { lw8: ["Ocho, esperando"] });
    expect(read("lw8")).toBe("Ocho, esperando");
  });

  it("a preview wins over everything, and taking it away shows what was under it", () => {
    registerEnglish({ lw9: ["Plain"] });
    activateLocale("en", {});
    setVillageWords("en", { lw9: ["Live"] });
    setMyWords("en", { lw9: ["Waiting"] });
    previewWords("lw9", ["Typing right now"]);
    expect(read("lw9")).toBe("Typing right now");
    previewWords("lw9", null);
    expect(read("lw9")).toBe("Waiting");
  });

  it("a preview of an id nothing else changed puts the platform's words back when it goes", () => {
    registerEnglish({ pv1: ["Platform"] });
    activateLocale("en", {});
    previewWords("pv1", ["Draft"]);
    expect(read("pv1")).toBe("Draft");
    previewWords("pv1", null);
    expect(read("pv1")).toBe("Platform");
  });
});

describe("after the language is activated again", () => {
  it("every layer is still in place", () => {
    registerEnglish({ la1: ["One"], la2: ["Two"], la3: ["Three"], la4: ["Four"], la5: ["Five"] });
    setVillageWords("en", { la1: ["One, village"], la2: ["Two, village"] });
    setVillageWords("es", { la3: ["Tres, aldea"] });
    setMyWords("es", { la4: ["Cuatro, esperando"] });
    previewWords("pv2", ["Typing"]);
    const catalog = { la2: ["Dos"], la3: ["Tres"], la4: ["Cuatro"], la5: ["Cinco"], pv2: ["Platform es"] };
    for (let round = 0; round < 2; round++) {
      activateLocale("es", catalog);
      expect(read("la1")).toBe("One, village");
      expect(read("la2")).toBe("Dos");
      expect(read("la3")).toBe("Tres, aldea");
      expect(read("la4")).toBe("Cuatro, esperando");
      expect(read("la5")).toBe("Cinco");
      expect(read("pv2")).toBe("Typing");
    }
    activateLocale("en", {});
    expect(read("la1")).toBe("One, village");
    expect(read("la2")).toBe("Two, village");
    expect(read("la3")).toBe("Three");
  });

  it("an English part that arrives later does not push a change off the top", () => {
    activateLocale("en", {});
    setVillageWords("en", { lp1: ["Village words"] });
    registerEnglish({ lp1: ["Platform words"], lp2: ["Other"] });
    expect(read("lp1")).toBe("Village words");
    expect(read("lp2")).toBe("Other");
  });

  it("a village change for an id Spanish lacks survives a later English part under Spanish", () => {
    activateLocale("es", {});
    setVillageWords("en", { lp3: ["Village words"] });
    registerEnglish({ lp3: ["Platform words"] });
    expect(read("lp3")).toBe("Village words");
  });
});

describe("plurals and arguments from an override", () => {
  const override = ["Paid ", ["paidOn"], " <0>there</0> ", ["count", "plural", { one: ["#", " lune"], other: ["#", " lunes"] }]] as const;

  it("the platform's own message renders as the spec shows it", () => {
    registerEnglish({ lm1: PAID as never });
    activateLocale("en", {});
    expect(read("lm1", { paidOn: "May 3", count: 1 })).toBe("Paid May 3 <0>here</0> 1 moon");
    expect(read("lm1", { paidOn: "May 3", count: 5 })).toBe("Paid May 3 <0>here</0> 5 moons");
  });

  it("an override keeps its argument, its tag and both plural branches", () => {
    registerEnglish({ lm1: PAID as never });
    activateLocale("en", {});
    setVillageWords("en", { lm1: override as never });
    expect(read("lm1", { paidOn: "May 3", count: 1 })).toBe("Paid May 3 <0>there</0> 1 lune");
    expect(read("lm1", { paidOn: "May 4", count: 5 })).toBe("Paid May 4 <0>there</0> 5 lunes");
  });

  it("a preview renders the same way", () => {
    registerEnglish({ lm2: PAID as never });
    activateLocale("en", {});
    previewWords("lm2", override as never);
    expect(read("lm2", { paidOn: "Today", count: 2 })).toBe("Paid Today <0>there</0> 2 lunes");
  });
});

describe("a village with no changes", () => {
  it("costs no re-render when the layers are laid", () => {
    registerEnglish({ lc1: ["Plain"] });
    activateLocale("en", {});
    let changes = 0;
    const stop = i18n.on("change", () => changes++);
    layVillageWords();
    setVillageWords("en", {});
    setMyWords("es", {});
    previewWords("lc1", null);
    stop();
    expect(changes).toBe(0);
    expect(read("lc1")).toBe("Plain");
  });

  it("a change re-renders once", () => {
    registerEnglish({ lc2: ["Plain"] });
    activateLocale("en", {});
    let changes = 0;
    const stop = i18n.on("change", () => changes++);
    setVillageWords("en", { lc2: ["Changed"] });
    stop();
    expect(changes).toBe(1);
  });
});

describe("while a change is shown (the live freeze of 7 Dec 2026)", () => {
  it("a lay that moves no word draws nothing, however often it is called", () => {
    registerEnglish({ lf1: ["Plain"], lf2: ["Other"] });
    activateLocale("en", {});
    previewWords("lf1", ["Typed"]);
    let changes = 0;
    const stop = i18n.on("change", () => changes++);
    for (let i = 0; i < 10; i++) {
      layVillageWords();
      setMyWords("en", {});
      registerEnglish({ lf2: ["Other"] });
      previewWords("lf1", ["Typed"]);
    }
    stop();
    expect(changes).toBe(0);
    expect(read("lf1")).toBe("Typed");
    previewWords("lf1", null);
  });

  it("a page that keeps asking to be drawn again has the unsaved change taken off, and settles", () => {
    registerEnglish({ lf3: ["Plain"] });
    activateLocale("en", {});
    const errors: unknown[] = [];
    const was = console.error;
    console.error = (...a: unknown[]) => void errors.push(a);
    let changes = 0;
    // Every redraw changes the preview again, the way a page that loops on its own draw would.
    const stop = i18n.on("change", () => {
      changes++;
      if (changes < 500) previewWords("lf3", [`Typed ${changes}`]);
    });
    try {
      previewWords("lf3", ["Typed 0"]);
    } finally {
      stop();
      console.error = was;
    }
    expect(changes).toBeLessThan(260);
    expect(read("lf3")).toBe("Plain");
    expect(String((errors[0] as unknown[])?.[0])).toMatch(/kept drawing itself again/);
  });
});

describe("what a server answer may carry", () => {
  it("ignores an entry that is not a compiled array and an id that is not an id", () => {
    registerEnglish({ lx1: ["Plain"] });
    activateLocale("en", {});
    // JSON.parse makes "__proto__" a real own key, which an object literal would not.
    setVillageWords("en", JSON.parse('{"lx1":"not an array","__proto__":["x"],"a b":["x"]}'));
    expect(read("lx1")).toBe("Plain");
    expect(i18n.messages).not.toHaveProperty("a b");
    expect(Object.keys(i18n.messages)).not.toContain("__proto__");
    expect(Array.isArray(Object.getPrototypeOf(i18n.messages))).toBe(false);
  });
});
