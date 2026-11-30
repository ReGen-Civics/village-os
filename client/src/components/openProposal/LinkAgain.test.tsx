// @vitest-environment jsdom
/**
 * "Send me my link again" (the lead, 30 Nov 2026): the address asks the server to send to itself, and the screen says
 * the same words whatever the server knows about it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

  it("speaks Spanish with Spanish words", () => {
    serve(200);
    render(<LinkAgain words={wordsIn("es").status.linkAgain} />);
    expect(screen.getByRole("button", { name: "Envíenme mi enlace de nuevo" })).toBeTruthy();
  });
});
