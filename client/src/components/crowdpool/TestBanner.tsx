/**
 * K46 (under R53, Rye 15 Dec 2026: "a 'test' banner across the center"). Until the village has a staging site, the
 * crowdpool is tested on the live village inside a campaign marked TEST, and every crowdpool page for that campaign
 * says so: the campaign page, the builder, the status page and the holder pages.
 *
 * One word across the centre of the screen, turned against the page, large and faint. It stays in view as the page
 * scrolls (fixed), never takes a press or a tap (pointer-events none), sits under the site header and any dialog (z-40
 * against the header's z-50), and is hidden from screen readers, which hear one line instead, once, where the page
 * begins. The classes and the style are exported so the Store room (lane ROOM) draws the same banner; the room keeps a
 * copy of them, and its test holds the copy to these.
 *
 * HOW FAINT (the lead, 27 Dec 2026, looking at a TEST campaign on a desktop: "we can make the 'test' in the background
 * a little less obnoxious"). The word sits ON TOP of the page, because a word under the page's opaque cards would be
 * hidden, so its opacity is also a tint over every line it crosses. Measured on the platform's two palettes, text and
 * ground both under the word: at 0.3 every colour of text but the main ink fell under the 4.5 to 1 a line of text wants
 * on a tile, in both modes (in light mode the status chip read 3.6 and a lot's price 3.8). At 0.14 the main ink, the
 * quiet ink and the accent (titles, body, chips, prices, links) keep 4.5 on every surface in both modes, and the word
 * is still read at a glance at 390px wide in Spanish, its smallest. Higher, quiet text on a tile goes under in light
 * mode (4.45 at 0.16); by 0.10 the first letters are lost on a dark panel on a phone. Held green and an error on a
 * dark tile are the two pairs 0.14 leaves under: 4.3 and 4.2, from 3.1 and 3.0. The weight stays 800: a broad stroke
 * this faint is a wash, and a thin one reads as lines struck through the text. `rules.test.ts` measures both halves;
 * move the number and it says which half gave.
 */
import { useLingui } from "@lingui/react/macro";

/** The layer: the whole viewport, centred, never pressed. Every class is one the app already ships. */
export const TEST_BANNER_LAYER = "pointer-events-none fixed inset-0 z-40 flex items-center justify-center overflow-hidden select-none";

/** The word: the display face in the village's accent (`text-notice`), drawn by an inline style that costs no CSS. */
export const TEST_BANNER_WORD = "font-display font-bold leading-none text-notice";
export const TEST_BANNER_STYLE = { fontWeight: 800, transform: "rotate(-30deg)", opacity: 0.14, whiteSpace: "nowrap" } as const;

/**
 * The word's size, from its length, so the whole word stays on the screen once turned: "TEST" at 30vw, "PRUEBA" at
 * 22vw, never above 16rem. (A bold capital is about 0.72em wide; turned 30 degrees, n letters span about
 * 0.62n + 0.5 em across.)
 */
export function testBannerFontSize(word: string): string {
  const letters = Math.max(Array.from(word.trim()).length, 1);
  return `min(${Math.min(30, Math.floor(95 / (0.62 * letters + 0.5)))}vw, 16rem)`;
}

/** Shown only when the read marks the campaign TEST (`test === true`, never a truthy guess). */
export function TestBanner({ test }: { test: boolean }) {
  const { t } = useLingui();
  if (test !== true) return null;
  const word = t({ message: "TEST", context: "crowdpool: the word across a TEST campaign's pages, K46" });
  return (
    <>
      <p className="sr-only" data-test-campaign-said="">
        {t({ message: "This is a test campaign.", context: "crowdpool: said once to screen readers on a TEST campaign's pages, K46" })}
      </p>
      <div className={TEST_BANNER_LAYER} aria-hidden="true" data-test-banner="">
        <span className={TEST_BANNER_WORD} style={{ ...TEST_BANNER_STYLE, fontSize: testBannerFontSize(word) }}>
          {word}
        </span>
      </div>
    </>
  );
}
