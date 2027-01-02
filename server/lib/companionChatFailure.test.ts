import { describe, expect, it } from "vitest";
import { CHAT_DEADLINE_MS, chatFailureSentence } from "./companionChatFailure";

describe("a companion chat that fails", () => {
  it("names the engine and the next move instead of a bare code", () => {
    expect(chatFailureSentence("assistant-error", "Sera")).toBe("Sera did not answer just now. Send it again in a moment.");
    expect(chatFailureSentence("assistant-unavailable", "Scarlet")).toBe("Scarlet cannot answer right now. Try again later.");
  });

  it("passes a sentence the engine already wrote through unchanged", () => {
    expect(chatFailureSentence("The guide cannot check its limits right now. Try again shortly.", "Sera")).toBe(
      "The guide cannot check its limits right now. Try again shortly.",
    );
  });

  it("keeps the deadline under a 100 second gateway, with room for the Sera road's 60 seconds", () => {
    expect(CHAT_DEADLINE_MS).toBeLessThan(100_000);
    expect(CHAT_DEADLINE_MS).toBeGreaterThanOrEqual(60_000);
  });
});
