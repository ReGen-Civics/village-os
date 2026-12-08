// @vitest-environment jsdom
/**
 * HOW A TAP IS READ WHILE EDIT WORDS IS ON: the person can always move around the app. A control with no words of its own and
 * a button that opens a menu behave as they always do; words in the navigation that can be changed offer a small choice;
 * words anywhere else open the editor; a card made clickable by a covering link still gives up its words.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const index = vi.hoisted(() => ({ known: new Set<string>() }));
vi.mock("./wordsApi", () => ({
  findWords: (el: Element) => {
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    return index.known.has(text) ? { matches: [{ id: "aaa111", values: {}, text }], text } : null;
  },
}));

import { isLeftAlone, tapKind } from "./wordsPointing";

const html = (markup: string) => {
  document.body.innerHTML = markup;
};
const q = (sel: string) => document.querySelector(sel)!;
afterEach(() => {
  document.body.innerHTML = "";
  index.known.clear();
});

describe("a tap in the page", () => {
  it("opens the editor on words that are a message", () => {
    index.known.add("Send your idea");
    html(`<main><p id="w">Send your idea</p></main>`);
    expect(tapKind(q("#w")).kind).toBe("editor");
  });
  it("opens the editor's note on words that are not a message", () => {
    html(`<main><p id="w">Welcome someone new</p></main>`);
    expect(tapKind(q("#w")).kind).toBe("editor");
  });
  it("reads a button's words from the one element inside it, whether the tap lands on its padding or its arrow (found by the sweep)", () => {
    index.known.add("The grounds");
    html(`<main><button id="b"><span id="arrow" aria-hidden="true">←</span><span id="w">The grounds</span></button></main>`);
    for (const at of ["#b", "#arrow", "#w"]) {
      const k = tapKind(q(at));
      expect(k.kind).toBe("editor");
      expect(k.kind === "editor" && k.pointed.el).toBe(q("#w"));
    }
  });
  it("still reads words a person sees inside a drawing a screen reader skips ('Today' on a progress bar; found by the sweep)", () => {
    index.known.add("Today");
    html(`<main><div aria-hidden="true"><span id="w">Today</span></div></main>`);
    const k = tapKind(q("#w"));
    expect(k.kind === "editor" && k.pointed.el).toBe(q("#w"));
  });
  it("leaves a button with two pieces of words inside it to its own words, never guessing between them", () => {
    html(`<main><button id="b"><span>One</span><span>Two</span></button></main>`);
    expect(tapKind(q("#b")).kind).toBe("normal");
  });
  it("leaves an icon with no words of its own to do what it does", () => {
    html(`<main><button id="b" aria-label="Close"><svg id="i"></svg></button></main>`);
    expect(tapKind(q("#i")).kind).toBe("normal");
  });
});

describe("a tap in the navigation", () => {
  it("offers the small choice on a button that opens a menu when its words can be changed, opening the menu as its second choice (found by the sweep)", () => {
    index.known.add("More");
    html(`<nav data-mobile-tabbar><button id="more" aria-expanded="false" aria-controls="menu"><span id="w">More</span></button></nav>`);
    const k = tapKind(q("#w"));
    expect(k.kind).toBe("choice");
    expect(k.kind === "choice" && k.opens).toBe(true);
    expect(k.kind === "choice" && k.pointed.act).toBe(q("#more"));
  });
  it("leaves a button that opens a menu to open it when its words are not a message (a person's name)", () => {
    html(`<header><button id="acct" aria-haspopup="true"><span id="w">Elena</span></button></header>`);
    expect(tapKind(q("#w")).kind).toBe("normal");
  });
  it("offers the small choice on a link whose words can be changed", () => {
    index.known.add("Roles");
    html(`<nav data-mobile-tabbar><a id="l" href="/roles"><span id="w">Roles</span></a></nav>`);
    expect(tapKind(q("#w")).kind).toBe("choice");
  });
  it("lets a link whose words are not a message simply go", () => {
    html(`<header><a href="/x"><span id="w">Unnamed Village</span></a></header>`);
    expect(tapKind(q("#w")).kind).toBe("normal");
  });
  it("treats the phone's More sheet as a menu to move around in, not a dialog to leave alone", () => {
    html(`<div data-more-sheet><div role="dialog"><a id="l" href="/fixes"><span id="w">Fixes</span></a></div></div>`);
    expect(isLeftAlone(q("#w"))).toBe(false);
    index.known.add("Fixes");
    expect(tapKind(q("#w")).kind).toBe("choice");
  });
});

describe("what is always left alone", () => {
  it("a form field, a tooltip, and anything Edit words draws", () => {
    html(
      `<input id="f"><div data-radix-popper-content-wrapper><p id="t">A tip</p></div><div data-words-ui><p id="o">Mine</p></div>`
    );
    expect(isLeftAlone(q("#f"))).toBe(true);
    expect(isLeftAlone(q("#t"))).toBe(true);
    expect(isLeftAlone(q("#o"))).toBe(true);
  });
});

describe("a tap in a dialog the page opened (every dialog was left alone before 7 Dec 2026)", () => {
  it("opens the editor on plain words the index knows", () => {
    index.known.add("Tell us what happened");
    html(`<div role="dialog" aria-modal="true"><p id="w">Tell us what happened</p></div>`);
    expect(isLeftAlone(q("#w"))).toBe(false);
    expect(tapKind(q("#w")).kind).toBe("editor");
  });
  it("offers the small choice on a button whose words can be changed, so the dialog still works", () => {
    index.known.add("Next");
    html(`<div data-fix-desk><div role="dialog"><button id="b"><span id="w">Next</span></button></div></div>`);
    const k = tapKind(q("#w"));
    expect(k.kind).toBe("choice");
  });
  it("lets a button whose words are not a message simply work", () => {
    html(`<div role="alertdialog"><button id="b">Elena's report</button></div>`);
    expect(tapKind(q("#b")).kind).toBe("normal");
  });
});

describe("a card with a covering link", () => {
  it("finds the words under the link, and says the link is what Go there presses", () => {
    index.known.add("Quests coming soon");
    html(`<div><a id="cover" href="/q" style="position:absolute"></a><h3 id="w">Quests coming soon</h3></div>`);
    (document as unknown as { elementsFromPoint: () => Element[] }).elementsFromPoint = () => [q("#cover"), q("#w")];
    const k = tapKind(q("#cover"), { x: 5, y: 5 });
    expect(k.kind).toBe("editor");
    if (k.kind !== "normal") {
      expect(k.pointed.el.id).toBe("w");
      expect(k.pointed.act?.id).toBe("cover");
    }
  });
});

describe("the how-to guide's download link and Edit words' own switch (Rye, 7-8 Dec 2026)", () => {
  it("lets an icon-only download link do what it does, beside a button with words, in the footer and in a menu", () => {
    index.known.add("Fixes & features");
    html(
      `<footer><div id="wrap"><button id="b"><svg aria-hidden="true"></svg><span>Fixes & features</span></button>` +
        `<a id="dl" href="/api/uploads/x-1-a.pdf" download aria-label="Download the guide"><svg id="mark" aria-hidden="true"></svg></a></div></footer>` +
        `<div role="menu"><div id="frame"><button><span>Fixes & features</span></button><a id="dl2" href="/api/uploads/x-1-a.pdf" download><svg id="mark2" aria-hidden="true"></svg></a></div></div>`,
    );
    for (const at of ["#dl", "#mark", "#dl2", "#mark2"]) expect(tapKind(q(at)).kind, at).toBe("normal");
  });

  it("still opens the editor on the button's own words beside it", () => {
    index.known.add("Fixes & features");
    html(`<main><div><button id="b"><span id="w">Fixes & features</span></button><a id="dl" href="/x.pdf" download><svg id="m"></svg></a></div></main>`);
    expect(tapKind(q("#w")).kind).toBe("editor");
    expect(tapKind(q("#m")).kind).toBe("normal");
  });

  it("leaves Edit words' own switch alone wherever it is drawn, so the way to turn it off is never taken as words", () => {
    index.known.add("Edit words");
    html(`<div role="menu"><button role="switch" aria-checked="true" data-edit-words-row><span id="w">Edit words</span></button></div>`);
    expect(isLeftAlone(q("#w"))).toBe(true);
    expect(isLeftAlone(q("button"))).toBe(true);
  });
});
