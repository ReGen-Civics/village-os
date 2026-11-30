// @vitest-environment jsdom
/**
 * NOW, drawn (design/SPRING.md 2.3): the verdict, the one thing to do next with its fix one press away, a failed read
 * said as unknown, and no key's characters anywhere on the page, even when the read carries them.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import NowView from "./NowView";
import type { NowReads, Read } from "./springFacts";

afterEach(cleanup);

const AT = Date.now();
const ok = <T,>(body: T): Read<T> => ({ phase: "ready", body, at: AT });

function reads(over: Partial<NowReads> = {}): NowReads {
  return {
    health: ok({ status: "ok", database: { ok: true } }),
    failures: ok({ open: [], job: { everyMinutes: 60, schedulerEnabled: true, lastRunSecondsAgo: 300, lastResult: "ok" } }),
    integrations: ok({
      emailConfigured: true,
      stripeConfigured: true,
      // The read carries each key's last four characters; Now must never draw them.
      secrets: [{ key: "resend_api_key", configured: true, last4: "QZ7W" } as never],
      cards: [
        { key: "resend_api_key", module: "email", health: [{ verdict: "working" }] },
        { key: "stripe_secret_key", module: "payments", health: [{ verdict: "working" }] },
        { module: "events", health: [{ verdict: "working" }] },
        { module: "saberra", health: [{ verdict: "working" }] },
      ],
      villageSecretsKey: { configured: true, problem: null },
    }),
    signing: ok({ atRest: "sealed", canSign: true, pending: null }),
    crashes: ok({ crashes: [], signatures: [] }),
    letters: ok({ letters: [] }),
    launch: ok({ items: [] }),
    capacity: ok({ memory: { limitBytes: 100, rssBytes: 10 }, disk: { freeBytes: 90, totalBytes: 100 } }),
    platform: ok({ version: "1.4.9", build: "b" }),
    inbox: { phase: "ready", bySource: {} },
    agentsDoor: { kind: "tab", tab: "players" },
    lettersDoor: { kind: "tab", tab: "players" },
    ...over,
  };
}

describe("Now", () => {
  it("says the village is well only when every read answered well, and keeps the rooms one press away", () => {
    const open = vi.fn();
    render(<NowView reads={reads()} open={open} onReadAgain={() => {}} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("The village is well.");
    fireEvent.click(screen.getByRole("button", { name: "Open Integrations" }));
    expect(open).toHaveBeenCalledWith({ kind: "tab", tab: "integrations" });
    fireEvent.click(screen.getByRole("button", { name: "Open What is failing" }));
    expect(open).toHaveBeenCalledWith({ kind: "tab", tab: "failures" });
  });

  it("draws the worst line as the one thing to do next, with its fix in one press", () => {
    const open = vi.fn();
    render(<NowView reads={reads({ failures: ok({ open: [{ title: "Mail run", failingForSeconds: 7200 }], job: { everyMinutes: 60, schedulerEnabled: true, lastRunSecondsAgo: 60, lastResult: "ok" } }) })} open={open} onReadAgain={() => {}} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("1 thing needs a look.");
    const next = document.querySelector("[data-spring-next]")!;
    expect(next.getAttribute("data-spring-next")).toBe("failures");
    expect(next.textContent).toContain("The oldest: Mail run, for 2 hours.");
    fireEvent.click(next.querySelector("button")!);
    expect(open).toHaveBeenCalledWith({ kind: "tab", tab: "failures" });
  });

  it("says a failed read could not be read, never well, and never prints the raw refusal word", () => {
    render(<NowView reads={reads({ signing: { phase: "failed", status: 500, at: AT }, capacity: { phase: "failed", status: 401, at: AT } })} open={() => {}} onReadAgain={() => {}} />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("1 thing needs a look.");
    const text = document.body.textContent ?? "";
    expect(text).toContain("could not be read (the server answered 500)");
    expect(text).toContain("Opens to whoever holds the power to recover the village.");
    expect(text).not.toContain("auth_required");
    expect(text).not.toContain("The signing key is sealed and signs.");
  });

  it("never draws any part of a key", () => {
    render(<NowView reads={reads()} open={() => {}} onReadAgain={() => {}} />);
    const html = document.body.innerHTML;
    expect(html).not.toContain("QZ7W");
    expect(html).not.toContain("••••");
  });
});
