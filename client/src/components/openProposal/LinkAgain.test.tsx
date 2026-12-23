// @vitest-environment jsdom
/**
 * "Send me my link again" (the lead, 30 Nov 2026): the address asks the server to send to itself, and the screen says
 * the same words whatever the server knows about it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { wordsIn } from "@shared/applicantWords";
import LinkAgain from "./LinkAgain";

const W = wordsIn("en").status.linkAgain;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function serve(status: number) {
  const sent: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify(status === 200 ? { sent: true } : { error: "too_many" }), { status });
    }),
  );
  return sent;
}

describe("send me my link again", () => {
  it("sends the typed address to the server and says the same thing it always says", async () => {
    const sent = serve(200);
    render(<LinkAgain words={W} />);
    fireEvent.change(screen.getByLabelText(W.label), { target: { value: " test-applicant@example.com " } });
    fireEvent.click(screen.getByRole("button", { name: W.button }));
    expect((await screen.findByRole("status")).textContent).toBe(W.sent);
    expect(sent).toEqual([{ url: "/api/application-status/link-again", body: { email: "test-applicant@example.com" } }]);
    // The words never say whether the address had a proposal.
    expect(W.sent).toMatch(/^If that address has a proposal with us/);
  });

  it("a connection that asked too often is told to wait, which says nothing about any address", async () => {
    serve(429);
    render(<LinkAgain words={W} />);
    fireEvent.change(screen.getByLabelText(W.label), { target: { value: "test-applicant@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: W.button }));
    expect((await screen.findByRole("status")).textContent).toBe(W.tooMany);
  });

  /** Type an address and press the button. */
  const press = () => {
    render(<LinkAgain words={W} />);
    fireEvent.change(screen.getByLabelText(W.label), { target: { value: "test-applicant@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: W.button }));
  };
  /** Press it, and answer what the screen then says. */
  const ask = async () => {
    press();
    return (await screen.findByRole("status")).textContent;
  };

  it("when nothing was sent it says so, never \"on its way\", and the address stays typed (23 Dec 2026)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await ask()).toBe("That did not go through. Check your connection and try again.");
    expect((screen.getByLabelText(W.label) as HTMLInputElement).value).toBe("test-applicant@example.com");
    cleanup();
    serve(500);
    expect(await ask()).toBe(W.failed);
    // Pressed again once the line is back, it goes, and only then says so.
    serve(200);
    fireEvent.click(screen.getByRole("button", { name: W.button }));
    expect((await screen.findByText(W.sent)).getAttribute("data-link-again-said")).toBe("sent");
  });

  it("a request that never answers is given up, and says nothing went", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal("fetch", vi.fn((_url: string, init?: RequestInit) => new Promise((_ok, no) => init?.signal?.addEventListener("abort", () => no(new DOMException("aborted", "AbortError"))))));
      press();
      await act(() => vi.advanceTimersByTimeAsync(19_000));
      expect(screen.queryByRole("status")).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(screen.getByRole("status").textContent).toBe(W.failed);
      expect((screen.getByRole("button", { name: W.button }) as HTMLButtonElement).disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("an address the server will not take says to check it, and nothing about whether we know it", async () => {
    serve(400);
    expect(await ask()).toBe("That address doesn't look right. Check it and try again.");
    for (const lang of ["en", "es"] as const) expect(wordsIn(lang).status.linkAgain.wrongAddress).not.toMatch(/know|proposal|found|propuesta|conocemos/i);
  });

  it("speaks Spanish with Spanish words", () => {
    serve(200);
    render(<LinkAgain words={wordsIn("es").status.linkAgain} />);
    expect(screen.getByRole("button", { name: "Envíenme mi enlace de nuevo" })).toBeTruthy();
  });
});
