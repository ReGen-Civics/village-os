// @vitest-environment jsdom
/**
 * The Gate's "Download applicants (CSV)" (the lead, 2 Dec 2026): a reader the server refuses sees NOTHING, and an admin
 * downloads the whole list or one role's, by the address the server serves.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ApplicantsDownload from "./ApplicantsDownload";

const calls: string[] = [];

function serve(rolesOk: boolean) {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(url);
      if (url.endsWith("/roles")) return rolesOk ? { ok: true, json: async () => ({ roles: [{ id: "role-springs", name: "Spring Keeper" }] }) } : { ok: false, json: async () => ({}) };
      return { ok: true, headers: { get: () => 'attachment; filename="applicants-2026-12-02.csv"' }, blob: async () => new Blob(["\uFEFFname"]) };
    }),
  );
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Download applicants (CSV)", () => {
  it("draws nothing for a reader the server refuses", async () => {
    serve(false);
    const { container } = render(<ApplicantsDownload token="t" />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(container.innerHTML).toBe("");
  });

  it("downloads every applicant, or one role's", async () => {
    serve(true);
    render(<ApplicantsDownload token="t" />);
    const button = await screen.findByRole("button", { name: "Download applicants (CSV)" });
    fireEvent.click(button);
    await waitFor(() => expect(calls).toContain("/api/admin/applicants-export"));
    fireEvent.change(screen.getByLabelText("Download for"), { target: { value: "role-springs" } });
    fireEvent.click(screen.getByRole("button", { name: "Download applicants (CSV)" }));
    await waitFor(() => expect(calls).toContain("/api/admin/applicants-export?role=role-springs"));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
  });
});
