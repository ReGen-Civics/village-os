/**
 * THE DESK'S WORDS TO A PERSON (Rye, 4 Dec 2026: "instead of "wrong token" give a more helpful error to non-technical
 * people"). Every refusal in the catalog says what happened in plain words, and what to do where there is something
 * to do, and none of them carries a word a stranger to software would stumble on. The HTTP walk that proves each
 * route answers with these bodies is server/routes/fixDeskOrders.db.test.ts.
 */
import { describe, expect, it } from "vitest";
import { DESK_ERRORS, FIX_ORDER_KEYS, MEASURE_FILES_MAX, MEASURE_LINES_MAX, TITLE_MAX, clipToWord, readMeasure, titleOfBrief } from "./fixDeskOrders";

/*
 * THE ORDER'S KEYS, PINNED BY HAND. The HTTP walk compares an answer with FIX_ORDER_KEYS, which only proves the two
 * agree; this pins the list itself, so a key added to what every builder reads is a deliberate change in two places.
 * `pictures` and `deskReview` were added on 4 Dec 2026 with the builder's before and after pictures (spec 7b).
 */
describe("the order's keys", () => {
  it("are exactly these, in this order", () => {
    expect([...FIX_ORDER_KEYS]).toEqual([
      "id", "state", "claimedBy", "kind", "lane", "title", "brief", "pagePath", "view", "context", "hasPicture", "acceptedHow", "village", "createdAt",
      "pictures", "deskReview",
    ]);
  });
});

describe("a builder's measure (readMeasure)", () => {
  it("is null when none was sent, and the three values when they are well formed", () => {
    expect(readMeasure(undefined)).toBeNull();
    expect(readMeasure(null)).toBeNull();
    expect(readMeasure({ files: 3, lines: 42, migration: false })).toEqual({ files: 3, lines: 42, migration: false });
    expect(readMeasure({ files: 0, lines: 0, migration: true, extra: "ignored" })).toEqual({ files: 0, lines: 0, migration: true });
    expect(readMeasure({ files: MEASURE_FILES_MAX, lines: MEASURE_LINES_MAX, migration: true })).toEqual({ files: MEASURE_FILES_MAX, lines: MEASURE_LINES_MAX, migration: true });
  });

  it("is refused (false) for anything else: fractions, negatives, strings, past the bounds, a missing value, a truthy word", () => {
    for (const bad of [
      "3 files",
      [3, 4, false],
      { files: 1.5, lines: 2, migration: false },
      { files: -1, lines: 2, migration: false },
      { files: "3", lines: 2, migration: false },
      { files: MEASURE_FILES_MAX + 1, lines: 2, migration: false },
      { files: 1, lines: MEASURE_LINES_MAX + 1, migration: false },
      { files: 1, lines: Number.NaN, migration: false },
      { files: 1, lines: Infinity, migration: false },
      { files: 1, lines: 2 },
      { files: 1, lines: 2, migration: "yes" },
      { files: 1, lines: 2, migration: 1 },
    ]) {
      expect(readMeasure(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

/** What no sentence a person reads from the desk may contain (the HTTP walk holds the same list). */
const UNFRIENDLY = /token|unauthori[sz]ed|invalid|payload|bearer|header|authori[sz]ation|\b[1-5]\d\d\b/i;

describe("the desk's refusals", () => {
  it("each has a machine code, a plain message, and plain words for what to do", () => {
    for (const [name, body] of Object.entries(DESK_ERRORS)) {
      expect(body.error, name).toMatch(/^[a-z_]+$/);
      expect(body.message.trim().length, name).toBeGreaterThan(10);
      expect(body.message, name).not.toMatch(UNFRIENDLY);
      if ("whatToDo" in body) {
        expect(body.whatToDo.trim().length, name).toBeGreaterThan(10);
        expect(body.whatToDo, name).not.toMatch(UNFRIENDLY);
      }
      expect(Object.keys(body).every((k) => ["error", "message", "whatToDo"].includes(k)), name).toBe(true);
    }
  });

  it("says the wrong key, the taken work and the missing picture in the founder's chosen words", () => {
    expect(DESK_ERRORS.keyNotRecognised.message).toBe("This village did not recognise that desk key.");
    expect(DESK_ERRORS.keyNotRecognised.whatToDo).toBe(
      "Copy it again from Admin, under Integrations, where it says Fixes & features desk key, and save it where your builder keeps it.",
    );
    expect(DESK_ERRORS.notOnTheList.message).toBe("That piece of work is not on the list any more. It may have been taken, finished or set aside.");
    expect(DESK_ERRORS.alreadyTaken.message).toBe("Someone else has already taken this one.");
    expect(DESK_ERRORS.noPicture.message).toBe("There is no picture a builder may see for this one.");
    expect(DESK_ERRORS.pausedAfterWrongKeys.whatToDo).toMatch(/^Wait an hour/);
  });
});

/*
 * A FIX'S TITLE (tested on a live village, 4 Dec 2026): the judge wrote a paragraph on the brief's first line and the
 * old rule cut it at 200 characters mid-sentence with no mark. Every row is what a person reads on /fixes, in the
 * Store's thanks list, in the thanks notice, in a builder's order and as the GitHub issue's title.
 */
describe("a fix's title", () => {
  const LIVE =
    "Add a Back button to the reports list view inside the reports panel. When a member opens and reads a report, they can click Back to return to the form for sending a new fix or feature, without closing the panel.\nThe rest of the order.";
  const count = (s: string) => Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)).length;
  const exactly90 = "Show the opening hours of the tool shed on its page, under the heading, in a village's own";
  const cafe90 = `${"Café 👍 ñandú ".repeat(6)}Café 👨‍👩‍👧 ñandú`;

  const table: Array<[string, string, string]> = [
    ["the live village's line takes its first sentence", LIVE, "Add a Back button to the reports list view inside the reports panel"],
    ["a short line is its own title", "Older fix title\nThe rest of the work order.", "Older fix title"],
    ["a Spanish line takes its first sentence", "Añadir un botón Atrás en la lista de informes. Cuando un miembro abre un informe, puede volver al formulario.", "Añadir un botón Atrás en la lista de informes"],
    ["a Spanish question keeps its marks", "¿Por qué no carga el mapa en el móvil? Al abrirlo se queda en blanco.", "¿Por qué no carga el mapa en el móvil?"],
    ["a version number is not a sentence end", "Update the footer to say 1.4.48 on every page. It still shows the old one.", "Update the footer to say 1.4.48 on every page"],
    ["an address is not a sentence end", "Fix the link to village.example.org on the welcome page. It opens a blank tab.", "Fix the link to village.example.org on the welcome page"],
    ["a file name is not a sentence end", "The heading in Fixes.tsx is spelled wrong. Change Fxes to Fixes.", "The heading in Fixes.tsx is spelled wrong"],
    ["a decimal is not a sentence end", "Show 3.5 hours as the default shift length. Members asked for it.", "Show 3.5 hours as the default shift length"],
    ["an English abbreviation is not a sentence end", "Show tools, e.g. Hammer and saw, on the shed page. Today it shows none.", "Show tools, e.g. Hammer and saw, on the shed page"],
    ["a Spanish abbreviation is not a sentence end", "Corregir la dirección Av. Central en el mapa. Aparece en otro sitio.", "Corregir la dirección Av. Central en el mapa"],
    ["a first sentence too short to stand alone keeps the line", "Bug. The map shows nothing on phones.", "Bug. The map shows nothing on phones"],
    ["a heading mark comes off", "## Wall heading typo\nThe heading says Gratitdue.", "Wall heading typo"],
    [
      "one long sentence is cut at a word, with no trailing comma or connective",
      "The quest list on the members page stops scrolling halfway down on small phones, and the rest of the quests cannot be reached at all",
      "The quest list on the members page stops scrolling halfway down on small phones…",
    ],
    [
      "a long Spanish sentence is cut the same way",
      "La lista de misiones de la página de miembros deja de desplazarse a la mitad en los teléfonos pequeños y no se ve el resto",
      "La lista de misiones de la página de miembros deja de desplazarse a la mitad…",
    ],
    [
      "a dash left at the cut comes off",
      "Fix the shed page heading so it reads well on the smallest phones and on old tablets — the words run off the edge",
      "Fix the shed page heading so it reads well on the smallest phones and on old tablets…",
    ],
    ["one very long word is the only cut inside a word", "Z".repeat(150), `${"Z".repeat(89)}…`],
    ["a line exactly at the limit stays whole", exactly90, exactly90],
    ["one character over the limit is cut", `${exactly90}s`, "Show the opening hours of the tool shed on its page, under the heading, in a village's…"],
    ["emoji and accented letters count as one character each", cafe90, cafe90],
    ["a blank brief has no title", " \n\t\n ", ""],
  ];

  it.each(table)("%s", (_name, brief, want) => {
    expect(titleOfBrief(brief)).toBe(want);
  });

  it("the fixtures measure what their names say", () => {
    expect(count(exactly90)).toBe(TITLE_MAX);
    expect(count(cafe90)).toBe(TITLE_MAX);
    expect(new TextEncoder().encode(cafe90).length, "far more bytes than characters").toBeGreaterThan(TITLE_MAX + 30);
  });

  it("every title fits, is never empty for a line with words, and never ends on a comma, a connective or a cut word", () => {
    for (const [, brief] of table) {
      const t = titleOfBrief(brief);
      expect(count(t)).toBeLessThanOrEqual(TITLE_MAX);
      if (brief.trim()) expect(t.length).toBeGreaterThan(0);
      expect(t).not.toMatch(/[,;:]…?$/);
      expect(t).not.toMatch(/\s(and|or|the|a|to|of|y|de|la|el|en|para)…$/i);
      if (t.endsWith("…") && /\s/.test(t)) {
        const kept = t.slice(0, -1);
        const line = brief.split("\n")[0];
        expect(line.startsWith(kept)).toBe(true);
        expect(line.charAt(kept.length)).toMatch(/[\s,]/);
      }
    }
  });
});

/*
 * A PERSON'S TITLE IN A NOTICE ("Your fix is accepted: ...", "A question about your idea: ...", the live notice): the
 * notices cut it at 120 characters, mid-word with no mark. They now cut at a whole word with an ellipsis, by the same
 * rule as a fix's title.
 */
describe("a title shortened for a notice", () => {
  it("leaves a short title alone and cuts a long one at a word, with an ellipsis", () => {
    expect(clipToWord("The map is blank", 120)).toBe("The map is blank");
    const long = "When I open the map on my phone the pins near the well sit on top of each other and I cannot tap the one I want to see";
    const clipped = clipToWord(long, 60);
    expect(clipped).toBe("When I open the map on my phone the pins near the well sit…");
    expect(Array.from(clipped).length).toBeLessThanOrEqual(60);
    expect(clipToWord("  two   spaces\tand a tab  ", 120)).toBe("two spaces and a tab");
  });
});
