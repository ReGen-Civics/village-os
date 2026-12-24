// @vitest-environment jsdom
/**
 * OUTSIDE THE PORTAL ENTRANCE a reader of another language is drawn the door from its own few hundred sentences, which
 * the page's own script asked for before the app ran, and the whole language follows the first draw (24 Dec 2026).
 */
import { Trans } from "@lingui/react/macro";
import { generateMessageId } from "@lingui/message-utils/generateMessageId";
import { compileMessage } from "@lingui/message-utils/compileMessage";
import { ENTRANCE_EARLY_WORDS } from "@shared/entrance";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let drawn: () => void = () => {};
vi.mock("@/lib/afterFirstView", () => ({ firstDrawDone: () => new Promise<void>((r) => (drawn = r)) }));

import { LocaleProvider, LOCALE_STORAGE_KEY } from "./LocaleProvider";

const early = globalThis as unknown as Record<string, unknown>;
const words = (locale: string, pairs: Record<string, string>) => ({
  locale,
  messages: Object.fromEntries(Object.entries(pairs).map(([en, es]) => [generateMessageId(en), compileMessage(es)])),
});
const DOOR = words("es", { "Come in": "Entre" });
const WHOLE = words("es", { "Come in": "Entre", "Behind the door": "Detrás de la puerta" });

const page = (fetchCatalog: () => Promise<{ messages: Record<string, unknown> }>, offered: string[] | null = null) => (
  <LocaleProvider sources={{ browser: ["es-CR"], villageDefault: null, offered }} fetchCatalog={fetchCatalog} fallback={<p>waiting</p>}>
    <p>
      <Trans>Come in</Trans>, <Trans>Behind the door</Trans>
    </p>
  </LocaleProvider>
);
const settled = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

beforeEach(() => {
  localStorage.clear();
  document.cookie = `${LOCALE_STORAGE_KEY}=; max-age=0; path=/`;
});
afterEach(() => {
  cleanup();
  early[ENTRANCE_EARLY_WORDS] = undefined;
});

it("draws the door in its own words, and asks for the whole language only after the first draw", async () => {
  early[ENTRANCE_EARLY_WORDS] = Promise.resolve(DOOR);
  const whole = vi.fn(async () => WHOLE);
  render(page(whole));
  await settled();
  expect(screen.getByText(/Entre, Behind the door/)).toBeTruthy();
  expect(document.documentElement.lang).toBe("es");
  expect(whole).not.toHaveBeenCalled();
  await act(async () => drawn());
  await settled();
  expect(whole).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Entre, Detrás de la puerta/)).toBeTruthy();
  // From now on the few never stand in for the many.
  expect(early[ENTRANCE_EARLY_WORDS]).toBeUndefined();
});

it("keeps the door in its language when the village's settings arrive, and when the whole language fails", async () => {
  early[ENTRANCE_EARLY_WORDS] = Promise.resolve(DOOR);
  const whole = vi.fn(async () => Promise.reject(new Error("the line dropped")));
  const { rerender } = render(page(whole));
  rerender(page(whole, ["en", "es"]));
  await settled();
  expect(screen.getByText(/Entre, /)).toBeTruthy();
  await act(async () => drawn());
  await settled();
  expect(whole).toHaveBeenCalled();
  expect(screen.getByText(/Entre, /)).toBeTruthy();
  expect(document.documentElement.lang).toBe("es");
});

it.each([
  ["the read failed", null],
  ["they are in another language", words("fr", { "Come in": "Entrez" })],
  ["there are none", words("es", {})],
])("asks for the whole language at once when %s", async (_why, answer) => {
  early[ENTRANCE_EARLY_WORDS] = Promise.resolve(answer);
  const whole = vi.fn(async () => WHOLE);
  render(page(whole));
  await settled();
  expect(whole).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Entre, Detrás de la puerta/)).toBeTruthy();
});
