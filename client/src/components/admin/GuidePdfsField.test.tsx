// @vitest-environment jsdom
/**
 * ADMIN'S "HOW-TO GUIDES": two PDFs, each with Upload or Replace, Remove, and Open once set. The upload goes through the one
 * brand door, and only a PDF address that door returns can be set (the server holds the same line at the save).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";

const toasts = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasts }));

import GuidePdfsField from "./GuidePdfsField";

const PDF = "/api/uploads/brand-1733600000000-ab12c.pdf";

function Harness({ start = {} as Record<string, string> }) {
  const [images, setImages] = useState<Record<string, unknown>>(start);
  return (
    <>
      <GuidePdfsField images={images} password="pw" onChange={(k, v) => setImages((i) => ({ ...i, [k]: v }))} />
      <output data-testid="held">{JSON.stringify(images)}</output>
    </>
  );
}
const held = () => JSON.parse(screen.getByTestId("held").textContent ?? "{}");
const fileFor = (name: string, type: string) => new File(["%PDF-1.4"], name, { type });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  toasts.error.mockReset();
});

describe("the how-to guides block", () => {
  it("names both guides, offers Upload PDF for each, and takes a PDF file only", () => {
    render(<Harness />);
    expect(screen.getByText("How-to guides")).toBeInTheDocument();
    expect(screen.getByText("Fixes & features guide")).toBeInTheDocument();
    expect(screen.getByText("Edit words guide")).toBeInTheDocument();
    expect(screen.getAllByText("Upload PDF")).toHaveLength(2);
    expect(screen.queryByText("Remove")).toBeNull();
    for (const input of Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]'))) {
      expect(input.accept).toBe("application/pdf,.pdf");
    }
  });

  it("uploads through the brand door and holds the address it answers, then offers Replace, Open and Remove", async () => {
    const fetched = vi.fn(async () => new Response(JSON.stringify({ url: PDF, filename: "x.pdf" }), { status: 200 }));
    vi.stubGlobal("fetch", fetched);
    render(<Harness />);
    const row = document.querySelector('[data-guide-field="fixesGuidePdf"]') as HTMLElement;
    await act(async () => {
      fireEvent.change(row.querySelector('input[type="file"]')!, { target: { files: [fileFor("how.pdf", "application/pdf")] } });
    });
    expect(fetched).toHaveBeenCalledTimes(1);
    const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/admin/brand/image");
    expect(init.method).toBe("POST");
    expect(held()).toEqual({ fixesGuidePdf: PDF });
    expect(within(row).getByText("Replace PDF")).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "Open" })).toHaveAttribute("href", PDF);
    // The other guide is untouched.
    expect(within(document.querySelector('[data-guide-field="editWordsGuidePdf"]') as HTMLElement).getByText("Upload PDF")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("refuses a file the door stored that is not a PDF, and sets nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ url: "/api/uploads/brand-1733600000000-ab12c.webp" }), { status: 200 })));
    render(<Harness />);
    const row = document.querySelector('[data-guide-field="editWordsGuidePdf"]') as HTMLElement;
    await act(async () => {
      fireEvent.change(row.querySelector('input[type="file"]')!, { target: { files: [fileFor("pic.png", "image/png")] } });
    });
    expect(held()).toEqual({});
    expect(toasts.error).toHaveBeenCalledWith("That file is not a PDF. Pick the guide as a PDF file.");
    vi.unstubAllGlobals();
  });

  it("says why when the upload is refused", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Too big" }), { status: 400 })));
    render(<Harness />);
    const row = document.querySelector('[data-guide-field="fixesGuidePdf"]') as HTMLElement;
    await act(async () => {
      fireEvent.change(row.querySelector('input[type="file"]')!, { target: { files: [fileFor("how.pdf", "application/pdf")] } });
    });
    expect(held()).toEqual({});
    expect(toasts.error).toHaveBeenCalledWith("Too big");
    vi.unstubAllGlobals();
  });

  it("removes a guide by emptying its field", () => {
    render(<Harness start={{ fixesGuidePdf: PDF, editWordsGuidePdf: PDF }} />);
    const row = document.querySelector('[data-guide-field="fixesGuidePdf"]') as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Remove" }));
    expect(held()).toEqual({ fixesGuidePdf: "", editWordsGuidePdf: PDF });
    expect(within(row).getByText("Upload PDF")).toBeInTheDocument();
  });

  it("does not treat an outside link as a set guide", () => {
    render(<Harness start={{ fixesGuidePdf: "https://example.org/g.pdf" }} />);
    const row = document.querySelector('[data-guide-field="fixesGuidePdf"]') as HTMLElement;
    expect(within(row).getByText("No PDF yet")).toBeInTheDocument();
    expect(within(row).queryByRole("link", { name: "Open" })).toBeNull();
  });
});
