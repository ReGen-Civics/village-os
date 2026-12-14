// @vitest-environment jsdom
/**
 * A VISITOR PICKS THEIR ROOTS ON THE MEMBER'S OWN PAGE (the lead, 7 Dec 2026: "in the profile section just like
 * other members"). /visitor/characters is client/src/pages/Characters.tsx with its four doors under
 * /api/visitor/me (server/routes/visitorLook.ts): never a member route, no portrait studio, and the way back is
 * their visitor profile.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }), useOptionalAuth: () => ({ user: null }) }));

import { VisitorCharacters } from "./Characters";
import { forgetEntranceStatusRead } from "@/lib/entranceStatus";

const archetypes = [
  { key: "building", name: "The Builder", subtitle: "Makes things stand", blurb: "", examples: [] },
  { key: "storytelling", name: "The Storyteller", subtitle: "Carries the words", blurb: "", examples: [] },
];
const ok = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

let calls: Array<{ path: string; method: string }> = [];
let visitor = true;
let party: any[] = [];

beforeEach(() => {
  calls = [];
  visitor = true;
  party = [{ id: "vr-building", archetypeKey: "building", presentation: "f", tone: "deep", avatar: "/images/avatars/building-f-deep.webp", stockAvatar: "/images/avatars/building-f-deep.webp", portrait: null, isPrimary: true, chosenAt: null }];
  window.history.pushState({}, "", "/visitor/characters?first=1");
  // Whether this device is a verified visitor is the entrance's own answer (lib/useVisitorSignedIn.ts).
  forgetEntranceStatusRead();
  document.cookie = "vos_gate=1; path=/";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (p: string, init?: RequestInit) => {
      const path = String(p);
      calls.push({ path, method: init?.method ?? "GET" });
      if (path === "/api/entrance") return ok({ required: true, entered: true, verifiedVisitor: visitor });
      if (path === "/api/visitor/me") return visitor ? ok({ profile: { name: "TEST Rowan" } }) : ok({ error: "visitor_required" }, 401);
      if (path === "/api/archetypes") return ok(archetypes);
      if (path.includes("/paths")) return ok({ roles: [], questCount: 0 });
      if (path === "/api/visitor/me/characters" && (init?.method ?? "GET") === "POST") {
        party = [...party, { ...party[0], id: "vr-storytelling", archetypeKey: "storytelling", isPrimary: false }];
        return ok({ success: true, character: party[1] });
      }
      if (path === "/api/visitor/me/characters") return ok({ party });
      return ok({});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = "vos_gate=; path=/; max-age=0";
});

describe("/visitor/characters", () => {
  it("reads and walks roots only through the visitor's own doors, with no portrait studio", async () => {
    render(<VisitorCharacters />);
    await waitFor(() => expect(calls.some((c) => c.path === "/api/visitor/me/characters")).toBe(true));
    fireEvent.click(await screen.findByRole("button", { name: /The Storyteller/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Grow from this root" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/api/visitor/me/characters" && c.method === "POST")).toBe(true));
    expect(calls.filter((c) => c.path.startsWith("/api/me/"))).toEqual([]);
    expect(document.querySelector("[data-portrait-studio]")).toBeNull();
    // The way out is their visitor profile, never a member's.
    const back = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(back).toContain("/visitor#about");
    expect(back).not.toContain("/profile");
  });

  it("asks a device that is not a verified visitor to sign in with their email, and reads nothing else", async () => {
    visitor = false;
    render(<VisitorCharacters />);
    const link = await screen.findByRole("link", { name: "Sign in with your email" });
    expect(link.getAttribute("href")).toBe("/visitor/sign-in");
    expect(calls.some((c) => c.path.includes("/characters"))).toBe(false);
    // And no refused read to find out (QA, 9 Dec 2026): the entrance's status said so.
    expect(calls.some((c) => c.path === "/api/visitor/me")).toBe(false);
  });
});
