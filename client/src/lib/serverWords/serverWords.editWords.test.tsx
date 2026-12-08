// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { activateLocale } from "@/i18n/i18n";
import { clearWordsIndex, findWords, startWordsIndex, stopWordsIndex } from "@/i18n/wordsIndex";
import { worded } from "./install";
import { SERVER_WORDS } from "./words";

/**
 * EDIT WORDS FINDS A REFUSAL THE SERVER SENT WITH A CODE (the coordinator's review of the phase 2a pull request).
 *
 * The refusal is drawn once, when the response arrives, and the page then shows the plain string. The index learns a
 * message when it passes through the app's i18n instance (client/src/i18n/runtime.tsx, the tap), which the draw does,
 * so these three cases are the ones that could still lose it: edit mode already on, edit mode switched on after the
 * refusal was shown, and a page change that empties the index while the refusal stays on screen. Nothing in
 * client/src/i18n is touched for any of them (words.ts redraws its last few refusals when the instance announces a
 * change, which switching edit mode on and a page change both do).
 */

const refusal = (body: unknown) => new Response(JSON.stringify(body), { status: 409, headers: { "content-type": "application/json" } });

/** What a page does with a refusal: reads `error` and shows it. */
async function shown(body: unknown): Promise<string> {
  const res = await worded(refusal(body));
  return ((await res.json()) as { error: string }).error;
}

afterEach(() => {
  cleanup();
  stopWordsIndex();
  clearWordsIndex();
  activateLocale("en", {});
  window.history.replaceState(null, "", "/");
});

describe("a refusal the server sent with a code is found by Edit words", () => {
  const id = SERVER_WORDS["quest.claim.closed"].id;
  const body = { error: "This quest is closed, so it is not taking new claims. The board has others open.", code: "quest.claim.closed" };
  // In Spanish, so the drawn words differ from the server's English and the response is rebuilt.
  const spanish = { "quest.claim.closed": "Esta misión está cerrada." };
  const speak = () => activateLocale("es", { [id]: spanish["quest.claim.closed"] });

  it("when edit mode is already on as the refusal is drawn", async () => {
    speak();
    startWordsIndex();
    const text = await shown(body);
    expect(text).toBe(spanish["quest.claim.closed"]);
    render(<p data-testid="p">{text}</p>);
    expect(findWords(screen.getByTestId("p"))?.matches.map((m) => m.id)).toEqual([id]);
  });

  it("when edit mode is switched on after the refusal was shown", async () => {
    speak();
    const text = await shown(body);
    render(<p data-testid="p">{text}</p>);
    expect(findWords(screen.getByTestId("p"))).toBeNull();
    startWordsIndex();
    expect(findWords(screen.getByTestId("p"))?.matches.map((m) => m.id)).toEqual([id]);
  });

  it("when a page change empties the index and the refusal is still on screen", async () => {
    speak();
    startWordsIndex();
    const text = await shown(body);
    render(<p data-testid="p">{text}</p>);
    clearWordsIndex();
    expect(findWords(screen.getByTestId("p"))).toBeNull();
    window.history.pushState(null, "", "/quests/next");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(findWords(screen.getByTestId("p"))?.matches.map((m) => m.id)).toEqual([id]);
  });

  it("with values, finds the message under the words with the values filled in", async () => {
    const stage = SERVER_WORDS["quest.claim.stage"].id;
    activateLocale("es", { [stage]: "Esta misión se abre en la etapa {stage}." });
    startWordsIndex();
    const text = await shown({ error: "This quest opens at the Member stage. Keep walking the path and it will unlock.", code: "quest.claim.stage", values: { stage: "Miembro" } });
    expect(text).toBe("Esta misión se abre en la etapa Miembro.");
    render(<p data-testid="p">{text}</p>);
    const found = findWords(screen.getByTestId("p"));
    expect(found?.matches.map((m) => m.id)).toEqual([stage]);
    expect(found?.matches[0].values).toEqual({ stage: "Miembro" });
  });
});
