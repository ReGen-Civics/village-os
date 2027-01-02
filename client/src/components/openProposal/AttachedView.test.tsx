// @vitest-environment jsdom
/**
 * A DECIDER OPENS AN APPLICANT'S FILE WITH THEIR OWN SIGN-IN (the Gate lane, 8 Dec 2026). The file door
 * (GET /api/governance/open-proposals/:id/files/:fileId) asks for the reader's sign-in, which rides on a fetch's
 * Authorization header and never on a cookie, so a plain `<a href download>` to it was answered 401. Each file is now a
 * button that fetches it with the header and hands it over as a download.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TOKEN_KEY } from "@/lib/gameApi";
import { AttachedView } from "./AttachedView";

const HREF = "/api/governance/open-proposals/op-0123456789abcdef/files/pf-0123456789abcdef";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("a decider's links and files", () => {
  it("opens a file with the reader's sign-in, never by a plain link to the private door", async () => {
    window.localStorage.setItem(TOKEN_KEY, "TEST-reader-token");
    const fetched: Array<{ url: string; auth: string | null }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        fetched.push({ url: String(url), auth: new Headers(init?.headers ?? {}).get("Authorization") });
        return new Response("%PDF-1.7 TEST", { status: 200, headers: { "content-type": "application/pdf" } });
      }),
    );
    const made = vi.fn(() => "blob:TEST");
    Object.assign(URL, { createObjectURL: made, revokeObjectURL: vi.fn() });
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(<AttachedView attached={{ links: [], files: [{ id: "pf-0123456789abcdef", kind: "pdf" as const, name: "TEST plan.pdf", size: 1200 }].map((f) => ({ ...f, href: HREF })) }} />);
    // No link anywhere points at the private door: a browser would follow it with no sign-in.
    expect(Array.from(document.querySelectorAll("a")).filter((a) => a.getAttribute("href")?.startsWith("/api/"))).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "TEST plan.pdf" }));
    await waitFor(() => expect(clicked).toHaveBeenCalled());
    expect(fetched).toEqual([{ url: HREF, auth: "Bearer TEST-reader-token" }]);
    expect(made).toHaveBeenCalled();
  });

  it("says so when the file does not open", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    render(<AttachedView attached={{ links: [], files: [{ id: "pf-0123456789abcdef", kind: "pdf", name: "TEST plan.pdf", size: 1200, href: HREF }] }} />);
    fireEvent.click(screen.getByRole("button", { name: "TEST plan.pdf" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That file did not open.");
  });
});
