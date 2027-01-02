// @vitest-environment jsdom
/**
 * CHANGING A SENT APPLICATION'S PHOTO AND LINKS (the lead, 8 Dec 2026: "they can edit EVERYTHING"). The form opens on
 * the links they sent and says their photo stays; a change always sends the links, so taking one off takes it off,
 * and the photo comes off only when they ask. A new application sends links only when there are some.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { useApplicantFaces } from "./applicantFacesForm";

i18n.loadAndActivate({ locale: "en", messages: {} });
afterEach(cleanup);
beforeEach(() => {
  (URL as any).createObjectURL = () => "blob:preview";
  (URL as any).revokeObjectURL = () => undefined;
});

type Faces = ReturnType<typeof useApplicantFaces>;
function Harness({ kept, seen }: { kept?: { socials: string[]; photo: boolean } | null; seen: { faces: Faces | null } }) {
  const faces = useApplicantFaces(kept);
  seen.faces = faces;
  return <div>{faces.fields(null)}</div>;
}

describe("the photo and links on a sent application being changed", () => {
  it("opens on the links they sent and keeps the photo, until they take it off", async () => {
    const seen = { faces: null as Faces | null };
    const { container } = render(<Harness kept={{ socials: ["https://social.example.test/fern"], photo: true }} seen={seen} />);
    await waitFor(() => expect((container.querySelector("[data-social-row] input") as HTMLInputElement | null)?.value).toBe("https://social.example.test/fern"));
    expect(container.querySelector("[data-photo-kept]")?.getAttribute("data-photo-kept")).toBe("kept");
    expect(container.querySelector("[data-photo-kept]")?.textContent).toContain("The photo you sent stays.");
    expect(seen.faces?.body).toEqual({ socials: ["https://social.example.test/fern"] });
    act(() => fireEvent.click(container.querySelector("[data-photo-kept-toggle]") as HTMLButtonElement));
    expect(container.querySelector("[data-photo-kept]")?.getAttribute("data-photo-kept")).toBe("off");
    expect(seen.faces?.body).toEqual({ socials: ["https://social.example.test/fern"], removePhoto: true });
    // Changing their mind keeps it.
    act(() => fireEvent.click(container.querySelector("[data-photo-kept-toggle]") as HTMLButtonElement));
    expect(seen.faces?.body).toEqual({ socials: ["https://social.example.test/fern"] });
  });

  it("sends the links even when they cleared them all, so a link taken off comes off", async () => {
    const seen = { faces: null as Faces | null };
    const { container } = render(<Harness kept={{ socials: ["https://social.example.test/fern"], photo: false }} seen={seen} />);
    const input = await waitFor(() => {
      const el = container.querySelector("[data-social-row] input") as HTMLInputElement | null;
      expect(el?.value).toBe("https://social.example.test/fern");
      return el as HTMLInputElement;
    });
    expect(container.querySelector("[data-photo-kept]")).toBeNull();
    act(() => fireEvent.change(input, { target: { value: "" } }));
    expect(seen.faces?.body).toEqual({ socials: [] });
  });

  it("shows nothing and sends nothing when the server kept them back", () => {
    const seen = { faces: null as Faces | null };
    const { container } = render(<Harness kept={null} seen={seen} />);
    expect(container.querySelector("[data-applicant-faces]")).toBeNull();
    expect(seen.faces?.body).toEqual({});
  });

  it("on a new application, sends links only when there are some", async () => {
    const seen = { faces: null as Faces | null };
    const { container } = render(<Harness seen={seen} />);
    await waitFor(() => expect(container.querySelector("[data-applicant-faces]")).toBeTruthy());
    expect(container.querySelector("[data-photo-kept]")).toBeNull();
    expect(seen.faces?.body).toEqual({});
  });
});
