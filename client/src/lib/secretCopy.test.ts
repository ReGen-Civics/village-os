// @vitest-environment jsdom
/** The shared copy behind every secret shown once: what it claims when the browser is missing a piece. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { startSecretCopy } from "./secretCopy";

const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

beforeEach(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  toast.success.mockClear();
  toast.warning.mockClear();
});

const clipboard = (value: unknown) => Object.defineProperty(navigator, "clipboard", { configurable: true, value });

describe("startSecretCopy", () => {
  it("falls back to a plain write after the answer where there is no ClipboardItem", async () => {
    const writeText = vi.fn(async () => {});
    clipboard({ writeText });
    await expect(startSecretCopy().give("abc", { kind: "link" })).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("abc");
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("claims nothing where there is no clipboard", async () => {
    clipboard(undefined);
    await expect(startSecretCopy().give("abc", { kind: "address" })).resolves.toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledTimes(1);
  });

  it("claims nothing for a write the browser never answers", async () => {
    vi.useFakeTimers();
    clipboard({ writeText: () => new Promise(() => {}) });
    const copied = startSecretCopy().give("abc", { kind: "secret" });
    await vi.advanceTimersByTimeAsync(5000);
    await expect(copied).resolves.toBe(false);
  });
});
