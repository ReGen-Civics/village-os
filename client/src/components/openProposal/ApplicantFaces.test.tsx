// @vitest-environment jsdom
/**
 * AN APPLICANT'S PHOTO AND SOCIAL LINKS, the pieces (the lead, 8 Dec 2026, item 2.1): the form shrinks the photo in the
 * browser before it is kept, keeps only one, and offers up to four social links; the deciders' view shows both, or
 * "not given" for each, and nothing at all to anybody the server sent none.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { i18n } from "@lingui/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { APPLICANT_PHOTO_MAX_EDGE, APPLICANT_SOCIALS_MAX } from "@shared/applicantPhoto";

const prep = vi.hoisted(() => ({ calls: [] as Array<{ name: string; maxEdge: number }> }));
vi.mock("@/lib/imagePrep", () => ({
  prepareImageForUpload: async (file: File, opts: { maxEdge: number }) => {
    prep.calls.push({ name: file.name, maxEdge: opts.maxEdge });
    const shrunk = new File([new Uint8Array(10)], file.name.replace(/\.[^.]+$/, ".webp"), { type: "image/webp" });
    return { file: shrunk, changed: true, reason: "test", originalBytes: file.size, bytes: shrunk.size };
  },
}));

import { FacesView, PhotoAndSocialsFields, SocialLinks, socialsToSend } from "./ApplicantFaces";

i18n.loadAndActivate({ locale: "en", messages: {} });
afterEach(cleanup);
beforeEach(() => {
  prep.calls.length = 0;
  (URL as any).createObjectURL = () => "blob:preview";
  (URL as any).revokeObjectURL = () => undefined;
});

function Harness({ seen }: { seen: { photo: File | null; socials: string[] } }) {
  const [photo, setPhoto] = useState<File | null>(null);
  const [socials, setSocials] = useState<string[]>([]);
  seen.photo = photo;
  seen.socials = socials;
  return <PhotoAndSocialsFields photo={photo} onPhoto={setPhoto} socials={socials} onSocials={setSocials} />;
}

describe("the form's photo and social links", () => {
  it("shrinks a chosen photo in the browser before keeping it, and removes it on request", async () => {
    const seen = { photo: null as File | null, socials: [] as string[] };
    const { container } = render(<Harness seen={seen} />);
    const input = container.querySelector("[data-photo-input]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([new Uint8Array(5000)], "me.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(seen.photo?.name).toBe("me.webp"));
    expect(prep.calls).toEqual([{ name: "me.jpg", maxEdge: APPLICANT_PHOTO_MAX_EDGE }]);
    await waitFor(() => expect(container.querySelector("[data-photo-preview]")).toBeTruthy());
    fireEvent.click(container.querySelector("[data-photo-remove]") as HTMLButtonElement);
    expect(seen.photo).toBeNull();
    expect(container.querySelector("[data-photo-preview]")).toBeNull();
  });

  it("refuses a file that is not a photo, in words, without keeping it", async () => {
    const seen = { photo: null as File | null, socials: [] as string[] };
    const { container } = render(<Harness seen={seen} />);
    fireEvent.change(container.querySelector("[data-photo-input]") as HTMLInputElement, { target: { files: [new File([new Uint8Array(10)], "cv.pdf", { type: "application/pdf" })] } });
    await waitFor(() => expect(container.querySelector("[data-photo-problem]")?.textContent).toBe("Choose a photo saved as JPG, PNG or WebP."));
    expect(seen.photo).toBeNull();
    expect(prep.calls).toEqual([]);
  });

  it("offers social links up to the count, marks what is no web address, and sends only the filled ones, each with its https://", () => {
    const seen = { photo: null as File | null, socials: [] as string[] };
    const { container } = render(<Harness seen={seen} />);
    for (let i = 1; i < APPLICANT_SOCIALS_MAX; i++) fireEvent.click(container.querySelector("[data-social-add]") as HTMLButtonElement);
    expect(container.querySelectorAll("[data-social-row]")).toHaveLength(APPLICANT_SOCIALS_MAX);
    expect(container.querySelector("[data-social-add]")).toBeNull();
    const inputs = container.querySelectorAll("[data-social-row] input");
    const refusal = "That does not look like a web address. Try one like instagram.com/yourname.";
    for (const typed of ["@ana", "ana", "ana@example.test"]) {
      fireEvent.change(inputs[0], { target: { value: typed } });
      expect(screen.getByText(refusal), typed).toBeTruthy();
    }
    for (const [typed, sent] of [
      [" https://www.instagram.com/ana ", "https://www.instagram.com/ana"],
      ["www.instagram.com/ana", "https://www.instagram.com/ana"],
      ["Instagram.com/ana", "https://Instagram.com/ana"],
      ["http://plain.example/me", "https://plain.example/me"],
    ]) {
      fireEvent.change(inputs[0], { target: { value: typed } });
      expect(screen.queryByText(refusal), typed).toBeNull();
      expect(socialsToSend(seen.socials)).toEqual([sent]);
    }
  });

  it("promises who sees them, that they go with the proposal, and that leaving them out never counts against anyone", () => {
    const { container } = render(<Harness seen={{ photo: null, socials: [] }} />);
    expect(container.querySelector("[data-faces-promise]")?.textContent).toContain("Leaving them out never counts against you.");
  });
});

describe("the deciders' view", () => {
  it("shows the photo and each link by its site's name, opened only by the reader's choice", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(url);
      // jsdom's Blob cannot ride in a real Response, so the answer is shaped as one.
      return { ok: true, blob: async () => new Blob([new Uint8Array([1])], { type: "image/webp" }) } as unknown as Response;
    }));
    const { container } = render(<FacesView name="Ana" faces={{ photo: "/api/governance/open-proposals/op-1/photo", socials: ["https://www.instagram.com/ana"] }} />);
    // Read through the page's own fetch (which carries the sign-in), then shown from a local address.
    await waitFor(() => expect((container.querySelector("[data-faces-photo]") as HTMLImageElement).getAttribute("src")).toBe("blob:preview"));
    expect(asked).toEqual(["/api/governance/open-proposals/op-1/photo"]);
    vi.unstubAllGlobals();
    const a = screen.getByText("Instagram") as HTMLAnchorElement;
    expect(a.getAttribute("rel")).toContain("noopener");
    expect(a.getAttribute("target")).toBe("_blank");
  });

  it("says 'not given' for each one left out, and draws nothing for a reader the server sent none", () => {
    const { container } = render(<FacesView name="Ana" faces={{ photo: null, socials: [] }} />);
    expect(container.querySelector('[data-faces-photo="not-given"]')?.textContent).toBe("Photo: not given");
    expect(container.querySelector('[data-socials="not-given"]')?.textContent).toBe("Social media: not given");
    cleanup();
    const none = render(<FacesView name="Ana" faces={null} />);
    expect(none.container.innerHTML).toBe("");
    cleanup();
    expect(render(<SocialLinks socials={[]} compact />).container.textContent).toBe("Social media: not given");
  });
});
