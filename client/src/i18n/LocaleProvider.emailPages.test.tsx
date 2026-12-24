// @vitest-environment jsdom
import { Trans } from "@lingui/react/macro";
import { generateMessageId } from "@lingui/message-utils/generateMessageId";
import { compileMessage } from "@lingui/message-utils/compileMessage";
import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider, LOCALE_STORAGE_KEY } from "./LocaleProvider";

/** A compiled catalog the way the server sends it: id -> compiled message. */
function catalog(pairs: Record<string, string>) {
  const messages: Record<string, unknown> = {};
  for (const [english, spanish] of Object.entries(pairs)) messages[generateMessageId(english)] = compileMessage(spanish);
  return { messages };
}

function Hello() {
  return (
    <p>
      <Trans>Hello there</Trans> <Trans>Nobody translated me</Trans>
    </p>
  );
}

beforeEach(() => {
  localStorage.clear();
  document.cookie = `${LOCALE_STORAGE_KEY}=; max-age=0; path=/`;
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
});
afterEach(() => vi.useRealTimers());

describe("the pages an email opens (/email/...): the letter's language, for this visit only", () => {
  afterEach(() => window.history.replaceState({}, "", "/"));
  const open = (path: string, sources: Partial<ComponentProps<typeof LocaleProvider>["sources"]>) => {
    window.history.replaceState({}, "", path);
    const fetchCatalog = vi.fn(async () => catalog({ "Hello there": "Hola" }));
    render(
      <LocaleProvider sources={{ browser: ["en"], villageDefault: null, ...sources }} fetchCatalog={fetchCatalog}>
        <Hello />
      </LocaleProvider>,
    );
    return fetchCatalog;
  };

  it("a Spanish letter's link opens in Spanish in a browser that holds no choice, and nothing is stored or remembered", async () => {
    open("/email/a?t=abc&lang=es", {});
    expect(await screen.findByText(/Hola/)).toBeTruthy();
    expect(document.documentElement.lang).toBe("es");
    expect(localStorage.length).toBe(0);
    expect(document.cookie).not.toContain(LOCALE_STORAGE_KEY + "=es");
    expect(document.cookie).not.toContain(LOCALE_STORAGE_KEY + "=en");
  });

  it("a choice saved in this browser wins over the letter's language", async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "en");
    const fetchCatalog = open("/email/preferences?t=abc&lang=es", {});
    expect(await screen.findByText(/Hello there/)).toBeTruthy();
    expect(fetchCatalog).not.toHaveBeenCalled();
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("en");
  });

  it("a member's own saved language wins over the letter's language", async () => {
    const fetchCatalog = open("/email/a?t=abc&lang=es", { saved: "en" });
    expect(await screen.findByText(/Hello there/)).toBeTruthy();
    expect(fetchCatalog).not.toHaveBeenCalled();
  });

  it("a village that does not offer the letter's language opens it in the village's own", async () => {
    const fetchCatalog = open("/email/unsubscribe?t=abc&lang=es", { offered: ["en"] });
    expect(await screen.findByText(/Hello there/)).toBeTruthy();
    expect(fetchCatalog).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it("every other page keeps remembering a shared language (control)", async () => {
    open("/roles?lang=es", {});
    expect(await screen.findByText(/Hola/)).toBeTruthy();
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("es");
  });
});
