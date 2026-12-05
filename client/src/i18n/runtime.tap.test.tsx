// @vitest-environment jsdom
import { msg } from "@lingui/core/macro";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { activateLocale, i18n, registerEnglish } from "./i18n";
import { LocaleProvider } from "./LocaleProvider";
import { setWordsTap } from "./runtime";

/**
 * THE TAP (spec 8.2). `setWordsTap(fn | null)` is the one hook point every message passes: with edit mode on,
 * each message rendered is recorded as { id, values, text }, text being what a person reads. Off, it is nothing:
 * no wrapper on the instance, no extra call, no allocation per message.
 */

type Seen = { id: string; values: Record<string, unknown> | undefined; text: string };
const proto = Object.getPrototypeOf(i18n) as { _: unknown };
const originalT = i18n.t;

afterEach(() => {
  setWordsTap(null);
  activateLocale("en", {});
});

function Plain() {
  return <p>
    <Trans>Hello from the tap</Trans>
  </p>;
}

function Tagged() {
  return <p data-testid="tagged">
    <Trans>
      Read <b>the terms</b> before you <i>go</i> now
    </Trans>
  </p>;
}

function WithValue({ count, name }: { count: number; name: string }) {
  const { t } = useLingui();
  return <p>
    <Trans>
      Hi {name}, <Plural value={count} one="# report" other="# reports" /> waiting
    </Trans>
    <button aria-label={t`Close the tap panel`} />
  </p>;
}

describe("with no tap", () => {
  it("adds nothing to the instance: no own wrapper, the prototype's own method", () => {
    expect(Object.prototype.hasOwnProperty.call(i18n, "_")).toBe(false);
    expect(i18n._).toBe(proto._);
    expect(i18n.t).toBe(originalT);
  });

  it("calls a tap that was set and then taken away no more, and puts the instance back", () => {
    const tap = vi.fn();
    setWordsTap(tap);
    expect(Object.prototype.hasOwnProperty.call(i18n, "_")).toBe(true);
    setWordsTap(null);
    expect(Object.prototype.hasOwnProperty.call(i18n, "_")).toBe(false);
    expect(i18n._).toBe(proto._);
    expect(i18n.t).toBe(originalT);
    tap.mockClear();
    render(<Plain />);
    i18n._("anything");
    expect(tap).not.toHaveBeenCalled();
  });
});

describe("with a tap", () => {
  it("records a <Trans> as { id, values, text }", () => {
    const seen: Seen[] = [];
    setWordsTap((entry) => seen.push(entry as Seen));
    render(<Plain />);
    expect(screen.getByText("Hello from the tap")).toBeTruthy();
    const mine = seen.filter((s) => s.text === "Hello from the tap");
    expect(mine).toHaveLength(1);
    expect(mine[0].id).toMatch(/^[A-Za-z0-9_-]{6}$/);
  });

  it("records the text a person reads, tags removed", () => {
    const seen: Seen[] = [];
    setWordsTap((entry) => seen.push(entry as Seen));
    render(<Tagged />);
    expect(screen.getByTestId("tagged").textContent).toBe("Read the terms before you go now");
    expect(seen.map((s) => s.text)).toContain("Read the terms before you go now");
  });

  it("records the arguments and the plural as filled in, for <Trans> and for t", () => {
    const seen: Seen[] = [];
    setWordsTap((entry) => seen.push(entry as Seen));
    render(<WithValue count={5} name="Ana" />);
    const trans = seen.find((s) => s.text === "Hi Ana, 5 reports waiting");
    expect(trans).toBeTruthy();
    expect(trans?.values).toMatchObject({ name: "Ana", count: 5 });
    const t = seen.find((s) => s.text === "Close the tap panel");
    expect(t).toBeTruthy();
    expect(t?.id).toMatch(/^[A-Za-z0-9_-]{6}$/);
  });

  it("records a message called straight on the instance, by descriptor or by id", () => {
    registerEnglish({ tp1: ["From the instance"] });
    const seen: Seen[] = [];
    setWordsTap((entry) => seen.push(entry as Seen));
    const descriptor = msg`Called with a descriptor`;
    expect(i18n._(descriptor)).toBe("Called with a descriptor");
    expect(i18n._("tp1")).toBe("From the instance");
    expect(seen.find((s) => s.id === descriptor.id)?.text).toBe("Called with a descriptor");
    expect(seen.find((s) => s.id === "tp1")?.text).toBe("From the instance");
  });

  it("still returns exactly what Lingui returns, tags and all", () => {
    registerEnglish({ tp2: ["Go <0>here</0> now"] });
    setWordsTap(() => {});
    expect(i18n._("tp2")).toBe("Go <0>here</0> now");
  });

  it("is seen inside the provider as well, through its context", async () => {
    const seen: Seen[] = [];
    setWordsTap((entry) => seen.push(entry as Seen));
    render(
      <LocaleProvider sources={{ browser: ["en"], villageDefault: null }} fetchCatalog={async () => ({ messages: {} })}>
        <Plain />
        <WithValue count={1} name="Bo" />
      </LocaleProvider>,
    );
    await screen.findByText("Hello from the tap");
    expect(seen.map((s) => s.text)).toEqual(expect.arrayContaining(["Hello from the tap", "Hi Bo, 1 report waiting", "Close the tap panel"]));
  });

  it("does not break a page when the tap throws", () => {
    setWordsTap(() => {
      throw new Error("a bug in the index");
    });
    render(<Plain />);
    expect(screen.getByText("Hello from the tap")).toBeTruthy();
  });

  it("re-renders a mounted page when it is turned on and when it is turned off", async () => {
    render(
      <LocaleProvider sources={{ browser: ["en"], villageDefault: null }} fetchCatalog={async () => ({ messages: {} })}>
        <Plain />
      </LocaleProvider>,
    );
    await screen.findByText("Hello from the tap");
    const seen: Seen[] = [];
    await act(async () => setWordsTap((entry) => seen.push(entry as Seen)));
    expect(seen.map((s) => s.text)).toContain("Hello from the tap");
    await act(async () => setWordsTap(null));
    seen.length = 0;
    await act(async () => {});
    expect(seen).toEqual([]);
  });
});
