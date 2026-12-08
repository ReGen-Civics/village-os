// @vitest-environment jsdom
/**
 * ADVICE ON A ROLE PROPOSAL (shared/proposalAskedRoles.ts): the list every reader the server gives it to sees,
 * signed by role and never by name, and the adviser's box, drawn only while the server says `mayAdvise`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ProposalAdvice from "./ProposalAdvice";

const APP = "sa-00000000000000d1";
const URL = `/api/governance/role-applications/${APP}/advice`;
const ONE = { text: "Name a review date in February.", on: "2026-12-08", roles: ["CRM & Hiring Coordination Steward"] };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
let posts: Array<{ url: string; body: any }> = [];
let reply: (body: any) => Response;

beforeEach(() => {
  posts = [];
  reply = (body) => json({ advice: [ONE, { text: body.text, on: "2026-12-09", roles: ["CRM & Hiring Coordination Steward"] }] }, 201);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      const body = init?.body ? JSON.parse(init.body) : {};
      posts.push({ url, body });
      return reply(body);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("advice on a role proposal", () => {
  it("draws nothing with no advice for a reader who may not advise", () => {
    const { container } = render(<ProposalAdvice applicationId={APP} advice={[]} mayAdvise={false} />);
    expect(container.innerHTML).toBe("");
  });

  it("lists the advice signed by role and day, and says it does not count toward consent, with no box", () => {
    render(<ProposalAdvice applicationId={APP} advice={[ONE]} mayAdvise={false} />);
    expect(screen.getByText("Name a review date in February.")).toBeTruthy();
    expect(screen.getByText("CRM & Hiring Coordination Steward, 8 December 2026")).toBeTruthy();
    expect(screen.getByText("Advice is read by the circle and the member. It does not count toward consent.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send advice" })).toBeNull();
  });

  it("an adviser sends advice, refuses an empty box, and sees the list the server returns", async () => {
    render(<ProposalAdvice applicationId={APP} advice={[ONE]} mayAdvise />);
    fireEvent.click(screen.getByRole("button", { name: "Send advice" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Write your advice first.");
    expect(posts).toEqual([]);
    fireEvent.change(screen.getByLabelText("Your advice"), { target: { value: "Keep the land days." } });
    fireEvent.click(screen.getByRole("button", { name: "Send advice" }));
    await waitFor(() => expect(screen.getByText("Keep the land days.")).toBeTruthy());
    expect(posts).toEqual([{ url: URL, body: { text: "Keep the land days." } }]);
  });

  it("shows the route's own sentence when it refuses", async () => {
    reply = () => json({ error: "closed", message: "This proposal has been decided or withdrawn, so advice is closed." }, 409);
    render(<ProposalAdvice applicationId={APP} advice={[]} mayAdvise />);
    fireEvent.change(screen.getByLabelText("Your advice"), { target: { value: "Late." } });
    fireEvent.click(screen.getByRole("button", { name: "Send advice" }));
    expect((await screen.findByRole("alert")).textContent).toBe("This proposal has been decided or withdrawn, so advice is closed.");
  });
});
