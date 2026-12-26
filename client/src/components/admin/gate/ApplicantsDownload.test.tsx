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

  it("stands folded in a small menu, and downloads every applicant, or one role's", async () => {
    serve(true);
    const { container } = render(<ApplicantsDownload token="t" />);
    const menu = await waitFor(() => {
      const m = container.querySelector<HTMLDetailsElement>('[data-gate-menu="download"]');
      expect(m).toBeTruthy();
      return m!;
    });
    expect(menu.open).toBe(false);
    expect(menu.querySelector("summary")?.getAttribute("aria-label")).toBe("Download applicants");
    menu.open = true;
    const press = () => fireEvent.click(menu.querySelector("[data-gate-applicants-csv]") as HTMLElement);
    press();
    await waitFor(() => expect(calls).toContain("/api/admin/applicants-export"));
    fireEvent.change(screen.getByLabelText("Download for"), { target: { value: "role-springs" } });
    await waitFor(() => expect(menu.querySelector("[data-gate-applicants-csv]")?.textContent).toBe("Download applicants (CSV)"));
    press();
    await waitFor(() => expect(calls).toContain("/api/admin/applicants-export?role=role-springs"));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(2));
    // The menu stays where the reader is: nothing closed it under the press, and the press kept the focus it had.
    expect(menu.open).toBe(true);
  });

  it("while a file is being made a second press asks for nothing more, and the button never goes dead under the focus", async () => {
    serve(true);
    const { container } = render(<ApplicantsDownload token="t" />);
    const button = await waitFor(() => {
      const b = container.querySelector<HTMLButtonElement>("[data-gate-applicants-csv]");
      expect(b).toBeTruthy();
      return b!;
    });
    fireEvent.click(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute("aria-disabled")).toBe("false"));
    expect(calls.filter((u) => u.endsWith("/applicants-export"))).toHaveLength(1);
  });
});
