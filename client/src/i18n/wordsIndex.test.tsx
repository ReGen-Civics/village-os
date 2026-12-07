// @vitest-environment jsdom
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { activateLocale, i18n } from "./i18n";
import { LocaleProvider } from "./LocaleProvider";
import { clearWordsIndex, findWords, startWordsIndex, stopWordsIndex } from "./wordsIndex";

/**
 * FINDING WHICH MESSAGE SOME WORDS ARE (spec 8.2). The index fills from the tap while edit mode is on, and
 * `findWords(el)` reads real DOM: the deepest element under the pointer, then the nearest block, against
 * what was rendered, with whitespace folded.
 */

afterEach(() => {
  stopWordsIndex();
  clearWordsIndex();
  vi.restoreAllMocks();
  activateLocale("en", {});
});

describe("findWords", () => {
  it("finds a message by its exact text", () => {
    startWordsIndex();
    render(<button data-testid="b"><Trans>Save these words</Trans></button>);
    const found = findWords(screen.getByTestId("b"));
    expect(found?.text).toBe("Save these words");
    expect(found?.matches).toHaveLength(1);
    expect(found?.matches[0].id).toMatch(/^[A-Za-z0-9_-]{6}$/);
    expect(found?.matches[0].text).toBe("Save these words");
  });

  it("finds a message whose text is split across elements by a tag, from the tag or from the block", () => {
    startWordsIndex();
    render(
      <p data-testid="p">
        <Trans>
          Read <b data-testid="b">the terms</b> before you go
        </Trans>
      </p>,
    );
    const fromBlock = findWords(screen.getByTestId("p"));
    expect(fromBlock?.text).toBe("Read the terms before you go");
    const fromTag = findWords(screen.getByTestId("b"));
    expect(fromTag?.text).toBe("Read the terms before you go");
    expect(fromTag?.matches[0].id).toBe(fromBlock?.matches[0].id);
  });

  it("finds a sentence that holds a word with a tooltip, from the sentence or from the word (found on the live village)", () => {
    // As the glossary draws a word: the word, and its explanation hidden beside it, inside the sentence's element.
    const Gloss = ({ children }: { children?: React.ReactNode }) => (
      <span>
        <span role="button" data-testid="w">
          {children}
        </span>
        <span role="tooltip" hidden>
          {"An explanation of the word."}
        </span>
      </span>
    );
    startWordsIndex();
    render(
      <p data-testid="p">
        <Trans>
          Quests pay in <Gloss>Village Credits</Gloss> today
        </Trans>
      </p>,
    );
    expect(findWords(screen.getByTestId("p"))?.text).toBe("Quests pay in Village Credits today");
    expect(findWords(screen.getByTestId("w"))?.text).toBe("Quests pay in Village Credits today");
  });

  it("returns both messages when two messages have the same text", () => {
    startWordsIndex();
    render(
      <div>
        <button data-testid="a"><Trans context="a button">Open</Trans></button>
        <a data-testid="b"><Trans context="a menu">Open</Trans></a>
      </div>,
    );
    const found = findWords(screen.getByTestId("a"));
    expect(found?.matches).toHaveLength(2);
    expect(new Set(found?.matches.map((m) => m.id)).size).toBe(2);
    expect(found?.text).toBe("Open");
    expect(findWords(screen.getByTestId("b"))?.matches).toHaveLength(2);
  });

  it("returns one match for a message drawn many times on the page", () => {
    startWordsIndex();
    render(
      <ul>
        {[1, 2, 3].map((n) => (
          <li key={n} data-testid={`li${n}`}><Trans>Remove this</Trans></li>
        ))}
      </ul>,
    );
    expect(findWords(screen.getByTestId("li2"))?.matches).toHaveLength(1);
  });

  it("finds a message with its argument filled in", () => {
    startWordsIndex();
    function Reports({ count }: { count: number }) {
      return <span data-testid="s"><Plural value={count} one="# report" other="# reports" /></span>;
    }
    render(<Reports count={5} />);
    const found = findWords(screen.getByTestId("s"));
    expect(found?.text).toBe("5 reports");
    expect(found?.matches[0].values).toMatchObject({ count: 5 });
  });

  it("folds whitespace on both sides", () => {
    startWordsIndex();
    render(
      <p data-testid="p">
        <Trans>
          A   long
          sentence    over lines
        </Trans>
      </p>,
    );
    const el = screen.getByTestId("p");
    el.textContent = `  A long\n\n   sentence over   lines `;
    // The page text was rewritten with odd spacing; the index still folds to the same words.
    expect(findWords(el)?.text).toBe("A long sentence over lines");
  });

  it("returns null for words no message made", () => {
    startWordsIndex();
    render(
      <div>
        <p data-testid="plain">A string nobody wrapped</p>
        <button data-testid="b"><Trans>Save these words</Trans></button>
      </div>,
    );
    expect(findWords(screen.getByTestId("plain"))).toBeNull();
  });

  it("returns null for an element with no words at all", () => {
    startWordsIndex();
    render(<div data-testid="empty"><span /></div>);
    expect(findWords(screen.getByTestId("empty"))).toBeNull();
  });

  it("climbs from an icon with no words to the button that holds them", () => {
    startWordsIndex();
    render(
      <button data-testid="btn">
        <svg data-testid="icon" />
        <Trans>Send it now</Trans>
      </button>,
    );
    expect(findWords(screen.getByTestId("icon"))?.text).toBe("Send it now");
  });

  it("prefers the element's own words over its block's", () => {
    startWordsIndex();
    render(
      <p data-testid="p">
        <span data-testid="inner"><Trans>Inner words</Trans></span> and outside
      </p>,
    );
    expect(findWords(screen.getByTestId("inner"))?.text).toBe("Inner words");
  });

  it("finds one of several messages that sit in the same element as separate text", () => {
    startWordsIndex();
    render(
      <p data-testid="p">
        <Trans>First message here</Trans> <Trans>Second message here</Trans>
      </p>,
    );
    const p = screen.getByTestId("p");
    // Without a point, the first message that matches is the answer; with one, the text under it.
    expect(findWords(p)?.text).toBe("First message here");
    const second = Array.from(p.childNodes).find((n) => n.textContent === "Second message here")!;
    const range = { startContainer: second, startOffset: 3 };
    (document as unknown as { caretRangeFromPoint: unknown }).caretRangeFromPoint = () => range;
    expect(findWords(p, { x: 10, y: 10 })?.text).toBe("Second message here");
    delete (document as unknown as { caretRangeFromPoint?: unknown }).caretRangeFromPoint;
  });

  it("works through t as well", () => {
    startWordsIndex();
    function Labelled() {
      const { t } = useLingui();
      return <button data-testid="b">{t`A label from t`}</button>;
    }
    render(<Labelled />);
    expect(findWords(screen.getByTestId("b"))?.text).toBe("A label from t");
  });

  it("ignores words drawn by a call the macro never compiled: they have no id to change (found by the sweep)", () => {
    startWordsIndex();
    function Raw() {
      // As a helper that took `t` as a value drew them: a descriptor with no id.
      const said = (i18n._ as (d: unknown) => string)({ message: "Words with no id" });
      return <p data-testid="p">{said}</p>;
    }
    render(<Raw />);
    expect(findWords(screen.getByTestId("p"))).toBeNull();
  });
});

describe("the index", () => {
  it("is empty until it is started, and finds nothing for a page drawn before", () => {
    render(<button data-testid="b"><Trans>Drawn before the index</Trans></button>);
    expect(findWords(screen.getByTestId("b"))).toBeNull();
  });

  it("fills from a page that is already drawn, once it is started under the provider", async () => {
    render(
      <LocaleProvider sources={{ browser: ["en"], villageDefault: null }} fetchCatalog={async () => ({ messages: {} })}>
        <button data-testid="b"><Trans>Already on the page</Trans></button>
      </LocaleProvider>,
    );
    await screen.findByTestId("b");
    expect(findWords(screen.getByTestId("b"))).toBeNull();
    await act(async () => startWordsIndex());
    expect(findWords(screen.getByTestId("b"))?.text).toBe("Already on the page");
  });

  it("is cleared by clearWordsIndex and stops filling when stopped", () => {
    startWordsIndex();
    render(<button data-testid="b"><Trans>Once seen</Trans></button>);
    expect(findWords(screen.getByTestId("b"))).not.toBeNull();
    clearWordsIndex();
    expect(findWords(screen.getByTestId("b"))).toBeNull();
    stopWordsIndex();
    render(<button data-testid="c"><Trans>Never seen</Trans></button>);
    expect(findWords(screen.getByTestId("c"))).toBeNull();
  });

  it("is cleared on each page change, and the page's words are read again", async () => {
    render(
      <LocaleProvider sources={{ browser: ["en"], villageDefault: null }} fetchCatalog={async () => ({ messages: {} })}>
        <button data-testid="shell"><Trans>The shell stays</Trans></button>
      </LocaleProvider>,
    );
    await screen.findByTestId("shell");
    await act(async () => startWordsIndex());
    expect(findWords(screen.getByTestId("shell"))).not.toBeNull();
    const stale = document.createElement("p");
    stale.textContent = "Words of the old page";
    // Something left over from the old page that no message on screen makes any more.
    i18n._({ id: "wi0", message: "Words of the old page" });
    expect(findWords(stale)?.text).toBe("Words of the old page");
    // The same page rewriting its own address (a filter in the query) is not a new page: nothing is emptied or drawn.
    // A page that rewrote its address on every draw used to be drawn again by this on every address, forever.
    const start = window.location.pathname;
    let draws = 0;
    const stop = i18n.on("change", () => draws++);
    await act(async () => {
      window.history.replaceState(null, "", `${start}?circle=one`);
      window.dispatchEvent(new Event("replaceState"));
    });
    stop();
    expect(draws).toBe(0);
    expect(findWords(stale)?.text).toBe("Words of the old page");
    await act(async () => {
      window.history.pushState(null, "", "/another-page");
      window.dispatchEvent(new Event("pushState"));
    });
    expect(findWords(stale)).toBeNull();
    expect(findWords(screen.getByTestId("shell"))?.text).toBe("The shell stays");
    window.history.replaceState(null, "", start);
  });
});
