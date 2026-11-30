import { describe, expect, it } from "vitest";
import { roleCardView } from "./roleCardView";
import { readParameter } from "./roleParameters";

describe("the public card's conversations carry no booking link (the lead, 30 Nov 2026)", () => {
  it("lists each conversation, then says the booking link comes after a shortlist", () => {
    const view = roleCardView({
      card: {
        firstConversation: "Steward",
        conversations: [
          { roleId: "a", minutes: 30, roleName: "Finance", booking: { kind: "link", url: "https://cal.example.org/f" } },
          { roleId: "b", minutes: 30, roleName: "Care" },
        ],
      },
    });
    const row = view.rows.find((r) => r.id === "interviews")!;
    expect(row.lines).toContain("Once you are shortlisted, we send you a link to book each conversation.");
    // A booking left in an old answer is never drawn: the row carries lines only.
    expect(row).not.toHaveProperty("bookings");
    expect(JSON.stringify(view)).not.toContain("cal.example.org");
  });

  it("says nothing about booking on a card with no conversations", () => {
    const view = roleCardView({ card: { firstConversation: "Steward" } });
    expect(view.rows.find((r) => r.id === "interviews")!.lines.join(" ")).not.toMatch(/shortlisted/);
  });

  it("a role's own booking setting is unchanged: it still feeds the letters after a shortlist", () => {
    expect(readParameter("bookingUrl", "whatsapp")).toEqual({ ok: true, value: "whatsapp" });
    expect(readParameter("bookingUrl", "ftp://x").ok).toBe(false);
  });
});
