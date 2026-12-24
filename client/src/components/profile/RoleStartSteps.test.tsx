// @vitest-environment jsdom
/**
 * THE STEPS BEFORE A ROLE STARTS, ON THE PROFILE (role journey L7).
 *
 *   - a waiting role draws "Two steps before your role starts", the
 *     confidentiality agreement to align with right there, and a door to the
 *     membership letter;
 *   - CONTROL: nothing waiting draws nothing, so a holder whose role started
 *     is never told about steps.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { START_WORDS } from "@shared/roleStartWords";

vi.mock("@/lib/gameApi", () => ({ useSeason: () => ({ timezone: "UTC" }), authToken: () => "member-token" }));
vi.mock("wouter", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/auth/ConfirmWithGoogle", () => ({
  IdentityConfirmField: () => null,
  identityBody: () => ({}),
  identityReady: () => false,
  useIdentityConfirm: () => ({ confirmWith: "password", confirmed: false, reset: () => undefined }),
}));

import RoleStartSteps from "./RoleStartSteps";

const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
const AGREEMENT = { title: "Confidentiality agreement", body: "Keep it to yourself.\n", intent: "I align with the Confidentiality agreement.", version: "cv-0123456789abcdef", document: null };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the steps before a role starts, on the profile", () => {
  it("names the steps, lets the holder align with the agreement right there, and opens the letter's door", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/profile/role-start-steps")
          return json({ waiting: [{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [{ step: "confidentiality", href: "/aligned" }, { step: "membership", href: "/love-letter" }] }] });
        if (url === "/api/confidentiality") return json({ agreement: AGREEMENT, you: { holds: false } });
        return json({});
      }),
    );
    render(<RoleStartSteps />);
    expect(await screen.findByRole("heading", { name: START_WORDS.cardTitle })).toBeTruthy();
    expect(screen.getByText("Gate Keeper")).toBeTruthy();
    // The agreement is aligned with in place, not somewhere the holder has to find.
    expect(await screen.findByText(AGREEMENT.intent)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Align" })).toBeTruthy();
    expect(screen.getByRole("link", { name: START_WORDS.step.membership }).getAttribute("href")).toBe("/love-letter");
    expect(screen.getByText(START_WORDS.after)).toBeTruthy();
  });

  it("CONTROL: nothing waiting draws nothing", async () => {
    const fetch = vi.fn(async () => json({ waiting: [] }));
    vi.stubGlobal("fetch", fetch);
    const { container } = render(<RoleStartSteps />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.innerHTML).toBe("");
  });

  it("is one card: role terms that wait on the holder are listed in it, and it tells the page it is shown (audit M8)", async () => {
    const termsRow = { textId: "t1", kind: "seat_terms", title: "Terms for Gate Keeper", href: "/aligned#t1", you: { aligned: false, mayAlign: true, partyKey: "me", alignedAt: null } };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/profile/role-start-steps") return json({ waiting: [{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [{ step: "confidentiality", href: "/aligned" }] }] });
        if (url === "/api/confidentiality") return json({ agreement: AGREEMENT, you: { holds: false } });
        if (url.startsWith("/api/profile/alignments")) return json({ alignments: [termsRow] });
        return json({});
      }),
    );
    const onShown = vi.fn();
    render(<RoleStartSteps onShown={onShown} />);
    expect(await screen.findByRole("heading", { name: "Before you start" })).toBeTruthy();
    expect((await screen.findByRole("link", { name: "Align with Terms for Gate Keeper" })).getAttribute("href")).toBe("/aligned#t1");
    expect(onShown).toHaveBeenCalledWith(true);
  });

  it("D-09: inside the path card, the step the card's own act opens is drawn once, not twice", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/profile/role-start-steps")
          return json({ waiting: [{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [{ step: "membership", href: "/love-letter" }, { step: "terms", href: "/aligned/terms" }] }] });
        return json({});
      }),
    );
    render(<RoleStartSteps embedded skipHref="/love-letter" />);
    // CONTROL: the other step still shows, so the box itself drew.
    expect(await screen.findByRole("link", { name: START_WORDS.step.terms })).toBeTruthy();
    expect(screen.queryByRole("link", { name: START_WORDS.step.membership })).toBeNull();
  });

  it("D-09: with only the card's own act waiting, no second box is drawn at all", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/profile/role-start-steps")
          return json({ waiting: [{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [{ step: "membership", href: "/love-letter" }] }] });
        return json({});
      }),
    );
    const shown = vi.fn();
    render(<RoleStartSteps embedded skipHref="/love-letter" onShown={shown} />);
    await waitFor(() => expect(shown).toHaveBeenCalledWith(true));
    expect(document.querySelector("[data-role-start-steps]")).toBeNull();
  });
});

/**
 * What the press did, where it was pressed. The card is drawn from what still waits, so it went with its last step and took
 * "You aligned on ..." along: the only new words on the page stood 600 px above the screen (the nightly walk, 23 Dec 2026).
 */
describe("the answer to Align, on the profile", () => {
  type Waits = Array<{ applicationId: string; roles: string[]; steps: Array<{ step: string; href: string }>; waitsForSeat?: boolean }>;
  const AGREE = { step: "confidentiality", href: "/aligned" };
  const LETTER = { step: "membership", href: "/love-letter" };
  /** The server's list before the press and after it. */
  const village = (before: Waits, after: Waits | "down") => {
    let holds = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { method?: string }) => {
        if (url === "/api/profile/confidentiality" && init?.method === "POST") {
          holds = true;
          return json({ success: true, textId: "at-1", already: false, alignedAt: "2026-12-23T18:00:00.000Z" });
        }
        if (url === "/api/profile/role-start-steps") {
          if (holds && after === "down") return new Response("{}", { status: 503 });
          return json({ waiting: holds ? after : before });
        }
        if (url === "/api/confidentiality") return json({ agreement: AGREEMENT, you: { holds } });
        return json({});
      }),
    );
  };
  const align = async () => fireEvent.click(await screen.findByRole("button", { name: "Align" }));
  const answer = () => document.querySelector("[data-aligned-here]");

  it("says the role starts now when it was the last one, has the focus the button had, and stays when the card has gone", async () => {
    village([{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [AGREE] }], []);
    render(<RoleStartSteps embedded />);
    await align();
    await waitFor(() => expect(answer()?.textContent).toBe("Aligned. Your role starts now."));
    expect(document.querySelector("[data-role-start-steps]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Align" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(answer()));
    // Once: it is heard by the focus, so it is no live region as well.
    expect(answer()!.closest("[role=status], [aria-live]")).toBeNull();
    await new Promise((r) => setTimeout(r, 400));
    expect(answer()?.textContent).toBe("Aligned. Your role starts now.");
  });

  it("speaks of every role that starts with it", async () => {
    village([{ applicationId: "sa-1", roles: ["Gate Keeper", "Path Keeper"], steps: [AGREE] }], []);
    render(<RoleStartSteps embedded />);
    await align();
    await waitFor(() => expect(answer()?.textContent).toBe("Aligned. Your roles start now."));
  });

  it("promises no start while another step waits, and leaves that step under it", async () => {
    village([{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [AGREE, LETTER] }], [{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [LETTER] }]);
    render(<RoleStartSteps />);
    await align();
    await waitFor(() => expect(answer()?.textContent).toBe("Aligned."));
    expect(screen.getByRole("link", { name: START_WORDS.step.membership })).toBeTruthy();
  });

  it("says when it starts if all is agreed and the start has not come yet, and nothing of it while the role is full", async () => {
    village([{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [AGREE] }], [{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [] }]);
    const first = render(<RoleStartSteps embedded />);
    await align();
    await waitFor(() => expect(answer()?.textContent).toBe("Aligned. Your role starts within the hour."));
    first.unmount();
    village([{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [AGREE], waitsForSeat: true }], [{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [], waitsForSeat: true }]);
    render(<RoleStartSteps embedded />);
    await align();
    await waitFor(() => expect(answer()?.textContent).toBe("Aligned."));
  });

  it("says only what it knows when the page could not be read again, and keeps the card", async () => {
    village([{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [AGREE] }], "down");
    render(<RoleStartSteps />);
    await align();
    await waitFor(() => expect(answer()?.textContent).toBe("Aligned."));
    expect(document.querySelector("[data-role-start-steps]")).not.toBeNull();
  });

  it("CONTROL: says nothing to somebody who pressed nothing", async () => {
    village([{ applicationId: "sa-1", roles: ["Gate Keeper"], steps: [AGREE] }], []);
    render(<RoleStartSteps embedded />);
    await screen.findByRole("button", { name: "Align" });
    expect(answer()).toBeNull();
  });
});
