// @vitest-environment jsdom
/**
 * ABOUT YOU ON A VISITOR'S PROFILE (the lead, 7 Dec 2026): their roots, a photo and a few words, kept on their
 * visit (shared/visitorLook.ts) and sent only to /api/visitor/me (server/routes/visitorLook.ts).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import VisitorAboutYou from "./VisitorAboutYou";

const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const LOOK = { bio: null, photo: null, roots: [], geneKeysOn: false, geneKeys: null };
let sent: Array<{ path: string; method: string; body: unknown }> = [];
let look: any = LOOK;

beforeEach(() => {
  sent = [];
  look = { ...LOOK };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (p: string, init?: RequestInit) => {
      const path = String(p);
      const method = init?.method ?? "GET";
      if (method !== "GET") sent.push({ path, method, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
      if (path === "/api/archetypes") return ok([{ key: "building", name: "The Builder" }]);
      if (path === "/api/visitor/me/look" && method === "PATCH") {
        look = { ...look, bio: (sent.at(-1)?.body as any)?.bio ?? null };
        return ok({ look });
      }
      if (path === "/api/visitor/me/look") return ok({ look });
      return ok({});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("About you, for a visitor", () => {
  it("offers to choose roots, add a photo and write a few words when there is nothing yet", async () => {
    render(<VisitorAboutYou />);
    expect((await screen.findByRole("link", { name: "Choose your roots" })).getAttribute("href")).toBe("/visitor/characters");
    expect(screen.getByText("Add a photo")).toBeTruthy();
    expect(document.getElementById("about")?.querySelector("h2")?.textContent).toBe("About you");
    expect(document.querySelector("[data-visitor-face]")?.getAttribute("data-visitor-face")).toBe("none");
  });

  it("shows their roots with the lead first and their photo in front, and saves the words to their visit only", async () => {
    look = { ...LOOK, photo: "/api/uploads/portrait-x.webp", roots: [{ archetypeKey: "building", presentation: "f", tone: "deep" }] };
    render(<VisitorAboutYou />);
    expect(await screen.findByRole("link", { name: "Change your roots" })).toBeTruthy();
    await screen.findByText("The Builder");
    expect((screen.getByAltText("Your photo") as HTMLImageElement).getAttribute("src")).toBe("/api/uploads/portrait-x.webp");
    fireEvent.change(screen.getByLabelText("A few words about you"), { target: { value: "I grow food." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent).toEqual([{ path: "/api/visitor/me/look", method: "PATCH", body: { bio: "I grow food." } }]));
    expect(await screen.findByRole("status")).toBeTruthy();
  });

  it("keeps Human Design and Gene Keys out of sight while the module is closed to visitors", async () => {
    render(<VisitorAboutYou />);
    await screen.findByRole("link", { name: "Choose your roots" });
    expect(document.querySelector("[data-visitor-gene-keys]")).toBeNull();
  });

  it("offers to find their lines when the module is open, and shows type, authority and profile once saved", async () => {
    look = { ...LOOK, geneKeysOn: true };
    render(<VisitorAboutYou />);
    expect((await screen.findByRole("link", { name: "Find your lines" })).getAttribute("href")).toBe("/visitor/gene-keys");
    cleanup();
    look = { ...LOOK, geneKeysOn: true, geneKeys: { profile: "2/5", hdType: "Manifestor", hdAuthority: "Emotional", savedAt: "2026-12-07T00:00:00.000Z" } };
    render(<VisitorAboutYou />);
    expect(await screen.findByText("Manifestor · Emotional authority · Profile 2/5")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Find them again" }).getAttribute("href")).toBe("/visitor/gene-keys");
  });
});
