// @vitest-environment jsdom
/**
 * ASKING AN APPLICANT FOR THEIR SOCIAL LINKS, THEN A HEADSHOT (the lead, 8 Dec 2026): one ask at a time, in that order,
 * each with "I'd rather not", through the applicant's own doors; and the Gate's two starting letters, which a person
 * changes and sends, and which send nothing by themselves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/imagePrep", () => ({
  prepareImageForUpload: async (file: File) => ({ file: new File([new Uint8Array(4)], "me.webp", { type: "image/webp" }), changed: true, reason: "test", originalBytes: file.size, bytes: 4 }),
}));
vi.mock("@/lib/gameApi", () => ({ gameFetch: vi.fn(async () => new Response(JSON.stringify({ letter: { state: "sent" } }), { status: 200 })) }));

import FacesAsk, { facesUrl } from "./FacesAsk";
import WriteLetter from "@/components/admin/gate/WriteLetter";
import { gameFetch } from "@/lib/gameApi";

i18n.loadAndActivate({ locale: "en", messages: {} });
const REF = "op-0123456789abcdef0123";
let ask: string | null;
let posts: Array<{ url: string; body: unknown }>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  ask = "socials";
  posts = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        const body = init.body instanceof FormData ? { photo: (init.body.get("photo") as File)?.name } : JSON.parse(String(init.body));
        posts.push({ url, body });
        if (url.includes("/socials")) ask = "photo";
        if (url.includes("/photo")) ask = null;
        return json({ success: true });
      }
      return json({ ask });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the applicant's page asks for links, then a headshot", () => {
  it("goes through the token's doors when there is a token, and the signed-in doors when there is none", () => {
    expect(facesUrl(REF, "tok", "socials")).toBe(`/api/application-status/${REF}/socials?token=tok`);
    expect(facesUrl(REF, "", "faces")).toBe(`/api/governance/applications/${REF}/faces`);
  });

  it("asks for the links first, saves them, then asks for a headshot, sends it shrunk, then thanks them", async () => {
    const { container } = render(<FacesAsk applicationRef={REF} token="tok" />);
    await waitFor(() => expect(container.querySelector('[data-faces-ask="socials"]')).not.toBeNull());
    fireEvent.change(container.querySelector("[data-faces-social]")!, { target: { value: "https://www.instagram.com/rowan.test" } });
    fireEvent.click(container.querySelector("[data-faces-save]")!);
    await waitFor(() => expect(container.querySelector('[data-faces-ask="photo"]')).not.toBeNull());
    expect(posts[0]).toEqual({ url: `/api/application-status/${REF}/socials?token=tok`, body: { socials: ["https://www.instagram.com/rowan.test"] } });
    fireEvent.change(container.querySelector("[data-faces-photo-input]")!, { target: { files: [new File([new Uint8Array(900)], "me.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(container.querySelector('[data-faces-ask="done"]')).not.toBeNull());
    expect(posts[1]).toEqual({ url: `/api/application-status/${REF}/photo?token=tok`, body: { photo: "me.webp" } });
  });

  it("'I'd rather not' is an answer: it moves on, and says no more than thank you", async () => {
    const { container } = render(<FacesAsk applicationRef={REF} token="tok" />);
    await waitFor(() => expect(container.querySelector('[data-faces-decline="socials"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-faces-decline="socials"]')!);
    await waitFor(() => expect(container.querySelector('[data-faces-decline="photo"]')).not.toBeNull());
    expect(posts[0].body).toEqual({ decline: true });
  });

  it("is one folded line, optional, a tile wherever it stands and never the page's main act (docs/DESIGN_RULE.md)", async () => {
    const { container } = render(<FacesAsk applicationRef={REF} token="" />);
    await waitFor(() => expect(container.querySelector('[data-faces-ask="socials"]')).not.toBeNull());
    const box = container.querySelector("[data-faces-ask]") as HTMLDetailsElement;
    expect(box.tagName).toBe("DETAILS");
    expect(box.open).toBe(false);
    expect(box.querySelector("summary")?.textContent).toBe("Add links or a photo (optional)");
    expect(box.className).toContain("rounded-xl");
    expect(box.className).not.toContain("shadow");
    expect(container.querySelectorAll(".bg-notice")).toHaveLength(0);
  });

  it("takes a link as people type it, adds the https:// it needs, and asks again only about what is no web address", async () => {
    const { container } = render(<FacesAsk applicationRef={REF} token="tok" />);
    await waitFor(() => expect(container.querySelector("[data-faces-social]")).not.toBeNull());
    const field = container.querySelector("[data-faces-social]") as HTMLInputElement;
    const save = container.querySelector("[data-faces-save]") as HTMLButtonElement;
    fireEvent.change(field, { target: { value: "@rowan.test" } });
    expect(screen.getByRole("alert").textContent).toBe("That does not look like a web address. Try one like instagram.com/yourname.");
    expect(save.disabled).toBe(true);
    fireEvent.change(field, { target: { value: "instagram.com/rowan.test" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(save);
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].body).toEqual({ socials: ["https://instagram.com/rowan.test"] });
  });

  it("shows nothing at all when there is nothing to ask", async () => {
    ask = null;
    const { container } = render(<FacesAsk applicationRef={REF} token="tok" />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.innerHTML).toBe("");
  });
});

describe("the Gate's starting letters", () => {
  it("fill the letter for a person to change and send; nothing goes until Send", () => {
    const { container } = render(<WriteLetter cardRef={REF} first="Rowan" />);
    fireEvent.click(container.querySelector('[data-gate-write-start="socials"]')!);
    expect((container.querySelector("[data-gate-write-subject]") as HTMLInputElement).value).toBe("Would you like to add your social media?");
    expect((container.querySelector("[data-gate-write-body]") as HTMLTextAreaElement).value).toContain("saying no never counts against you");
    fireEvent.click(container.querySelector('[data-gate-write-start="photo"]')!);
    expect((container.querySelector("[data-gate-write-subject]") as HTMLInputElement).value).toBe("Would you like to add a photo?");
    expect(gameFetch).not.toHaveBeenCalled();
  });

  it("are offered on an outside application only", () => {
    const { container } = render(<WriteLetter cardRef="sa-0123" first="Cal" />);
    expect(container.querySelector("[data-gate-write-starts]")).toBeNull();
    expect(screen.queryByText("Ask for a headshot")).toBeNull();
  });
});
