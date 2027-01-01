// @vitest-environment jsdom
/**
 * EVERY WORD ON A DRAWN PAGE STILL CHANGES WITH NO RELOAD (page speed, 18 Dec 2026).
 *
 * Two things made the first view quick: a reader of English is drawn in the first pass, and a part of moved English
 * goes into the loaded set without telling the page (i18n.ts). Both are sound only while every other way a word can
 * change still reaches a page that is already there. So each test here draws the page first, the way the app does,
 * then changes a word: the village publishes its own, somebody edits one in place, a lazy piece brings its English,
 * Spanish has a gap, the reader switches language in the middle of a visit.
 *
 * The messages carry an id and no English of their own, which is what the build leaves in a chunk whose English it
 * moved out: an id nobody fills is drawn as the id, so a word that was missed shows.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { Trans } from "@lingui/react";
import { startTransition, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activateLocale, loadCopy, registerEnglish } from "./i18n";
import { LocaleProvider, LOCALE_STORAGE_KEY, useLocale } from "./LocaleProvider";
import { previewWords, setMyWords, setVillageWords } from "./villageWords";

const Line = ({ id }: { id: string }) => (
  <p data-testid={id}>
    <Trans id={id} />
  </p>
);
const words = (id: string) => screen.getByTestId(id).textContent;

/** What a test holds of the page: the language switch, and the door that draws the later piece. */
let hand: { setLocale: (tag: string | null) => void; openLater: () => void };

function Page({ now, later }: { now: string[]; later: string[] }) {
  const { setLocale } = useLocale();
  const [open, setOpen] = useState(false);
  hand = { setLocale, openLater: () => setOpen(true) };
  return (
    <>
      {now.map((id) => (
        <Line key={id} id={id} />
      ))}
      {open ? later.map((id) => <Line key={id} id={id} />) : null}
    </>
  );
}

/** A reader's page, on the screen. `spanish` is the whole catalog the server would send. */
async function open(browser: string, now: string[], later: string[] = [], spanish: Record<string, unknown> = {}) {
  render(
    <LocaleProvider sources={{ browser: [browser], villageDefault: null }} fetchCatalog={async () => ({ messages: spanish }) as never}>
      <Page now={now} later={later} />
    </LocaleProvider>,
  );
  await act(async () => {});
}

/** A lazy chunk's English arriving the way the preload helper brings it: before the chunk runs, and without a word to the page. */
const arrives = (part: string, messages: Record<string, unknown>) => act(async () => void (await loadCopy(part, async () => ({ messages }))));

beforeEach(() => {
  localStorage.clear();
  document.cookie = `${LOCALE_STORAGE_KEY}=; max-age=0; path=/`;
});
afterEach(() => {
  cleanup();
  for (const id of ["wr2", "wr3"]) previewWords(id, null);
  for (const locale of ["en", "es"]) {
    setVillageWords(locale, {});
    setMyWords(locale, {});
  }
  activateLocale("en", {});
  vi.unstubAllGlobals();
});

describe("a page drawn in the first pass", () => {
  it("shows the village's own words when they arrive, and the platform's again when the village takes them back", async () => {
    registerEnglish({ wr1: ["Welcome"] });
    await open("en-GB", ["wr1"]);
    expect(words("wr1")).toBe("Welcome");
    act(() => setVillageWords("en", { wr1: ["Welcome home"] }));
    expect(words("wr1")).toBe("Welcome home");
    act(() => setVillageWords("en", {}));
    expect(words("wr1")).toBe("Welcome");
  });

  it("follows Edit words as somebody types, and keeps what they saved", async () => {
    registerEnglish({ wr2: ["Come in"] });
    await open("en-GB", ["wr2"]);
    act(() => previewWords("wr2", ["Come on in"]));
    expect(words("wr2")).toBe("Come on in");
    act(() => previewWords("wr2", null));
    expect(words("wr2")).toBe("Come in");
    act(() => setMyWords("en", { wr2: ["Step inside"] }));
    expect(words("wr2")).toBe("Step inside");
  });

  it("draws a word it asked for too early as soon as its English is here", async () => {
    await open("en-GB", ["wr0"]);
    expect(words("wr0")).toBe("wr0");
    await arrives("partWR00000", { wr0: ["Here now"] });
    expect(words("wr0")).toBe("Here now");
  });
});

describe("a piece that arrives later", () => {
  it("has its words when it is drawn, the village's own over them, and an edit over both", async () => {
    // The village's change is known before the piece's English has ever been fetched.
    await open("en-GB", [], ["wr3", "wr4"]);
    act(() => setVillageWords("en", { wr3: ["Our own words"] }));
    await arrives("partWR30000", { wr3: ["The platform's words"], wr4: ["Left as it was"] });
    act(() => hand.openLater());
    expect(words("wr3")).toBe("Our own words");
    expect(words("wr4")).toBe("Left as it was");
    act(() => previewWords("wr3", ["An edit"]));
    expect(words("wr3")).toBe("An edit");
    act(() => previewWords("wr3", null));
    act(() => setVillageWords("en", {}));
    expect(words("wr3")).toBe("The platform's words");
  });
});

describe("a reader of Spanish", () => {
  const spanish = { wr5: ["Hola"], wr7: ["Más tarde"] };

  it("reads English where Spanish has a gap, in the page and in a piece that arrives later", async () => {
    registerEnglish({ wr5: ["Hello"], wr6: ["Not translated yet"] });
    await open("es-CR", ["wr5", "wr6"], ["wr7", "wr8"], spanish);
    expect(words("wr5")).toBe("Hola");
    expect(words("wr6")).toBe("Not translated yet");
    await arrives("partWR70000", { wr7: ["Later"], wr8: ["Later, not translated yet"] });
    act(() => hand.openLater());
    expect(words("wr7")).toBe("Más tarde");
    expect(words("wr8")).toBe("Later, not translated yet");
    // The village's own English fills the gap too, and never covers what Spanish says.
    act(() => setVillageWords("en", { wr5: ["Howdy"], wr8: ["Ours, in English"] }));
    expect(words("wr5")).toBe("Hola");
    expect(words("wr8")).toBe("Ours, in English");
  });

  it("switches to English and back in the middle of a visit, with what arrived in between", async () => {
    registerEnglish({ wr5: ["Hello"], wr6: ["Not translated yet"] });
    await open("es-CR", ["wr5", "wr6"], ["wr7", "wr9"], spanish);
    // Fetched while the page was in Spanish.
    await arrives("partWR90000", { wr7: ["Later"], wr9: ["Fetched in Spanish"] });
    act(() => hand.openLater());
    await act(async () => hand.setLocale("en"));
    expect([words("wr5"), words("wr6"), words("wr7"), words("wr9")]).toEqual(["Hello", "Not translated yet", "Later", "Fetched in Spanish"]);
    expect(document.documentElement.lang).toBe("en");
    act(() => setVillageWords("es", { wr5: ["Pura vida"] }));
    expect(words("wr5")).toBe("Hello");
    await act(async () => hand.setLocale("es"));
    expect([words("wr5"), words("wr6"), words("wr7"), words("wr9")]).toEqual(["Pura vida", "Not translated yet", "Más tarde", "Fetched in Spanish"]);
    expect(document.documentElement.lang).toBe("es");
  });
});

/**
 * THE APP'S OWN ROOT. Lingui's provider hears nothing until its first drawing is on the page, and with the page drawn in
 * that same pass, a word laid any earlier would be missed for good. LocaleRoot asks for the village's words in an effect,
 * and a child's effects run before its parent's, so the provider is always listening by then. This is that order, held.
 */
describe("the app's root, drawn as main.tsx draws it", () => {
  let root: Root | null = null;
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.doUnmock("@/contexts/AuthContext");
    vi.doUnmock("@/lib/gameApi");
    vi.resetModules();
  });

  it("asks for the village's words only once the page can hear them, and shows them", async () => {
    vi.resetModules();
    vi.doMock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
    // The settings are already here at the first draw, the earliest they can ever be.
    vi.doMock("@/lib/gameApi", () => ({ authToken: () => null, gameFetch: vi.fn(), useGameConfig: () => config }));
    const config = { wordsVersion: { en: "v1" }, defaultLocale: null, offeredLocales: null };
    const listening: boolean[] = [];
    const { i18n, registerEnglish: register } = await import("./i18n");
    const { Trans: T } = await import("@lingui/react");
    const { LocaleRoot } = await import("./LocaleRoot");
    register({ wr10: ["Welcome"], wr11: ["Goodbye"] });
    const listeners = () => (i18n as unknown as { _events: Record<string, Set<unknown> | undefined> })._events.change?.size ?? 0;
    const before = listeners();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        listening.push(listeners() > before);
        return new Response(JSON.stringify({ messages: { wr10: ["Welcome home"], wr11: ["Go well"] } }));
      }),
    );
    const box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    await act(async () =>
      startTransition(() =>
        root!.render(
          <LocaleRoot>
            <p>
              <T id="wr10" />, <T id="wr11" />
            </p>
          </LocaleRoot>,
        ),
      ),
    );
    await act(async () => {});
    expect(listening).toEqual([true]);
    expect(box.textContent).toBe("Welcome home, Go well");
  });
});
