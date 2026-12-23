// @vitest-environment jsdom
/**
 * ONE ROLE, ONE PICTURE (23 Dec 2026): a role showed its painted animal on /roles and a person on /roles/select. The
 * board's card and the picked list show the painting too, and keep the character's art for a role that has none.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { ROLE_DRAFT_KEY } from "@shared/roleDraft";
import { castArt } from "@shared/archetypeRoots";
import { isNatureSlug, natureArtUrl } from "@shared/natureArt";
import { refreshRoleArt } from "@/lib/natureArt";
import { bannerCrop, PLACED } from "@/components/roleDraft/bannerCrop";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import RoleDraft from "./RoleDraft";

const role = (id: string) => ({ id, name: `Role ${id}`, circleId: "land", seats: 1, holderCount: 0, state: "open", archetypes: ["building"] });
const ORG = { people: { visible: true }, circles: [{ id: "land", name: "Land Circle" }], roles: [role("painted"), role("plain")] };

beforeEach(() => {
  refreshRoleArt();
  window.localStorage.setItem(ROLE_DRAFT_KEY, JSON.stringify({ chars: [], picks: ["painted", "plain"] }));
  vi.stubGlobal("fetch", vi.fn(async (url: unknown) => {
    const u = String(url);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    if (u.includes("/api/art/nature")) return json({ art: [], roles: { painted: "white-nosed-coati" } });
    if (u.includes("/api/org/founding-team")) return json({ on: false, roleIds: [] });
    if (u.includes("/api/org")) return json(ORG);
    if (u.includes("/api/open-proposals/form")) return json({ open: true, roles: ORG.roles.map((r) => ({ id: r.id, name: r.name })) });
    return json([]);
  }));
});
afterEach(() => {
  cleanup();
  refreshRoleArt();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

const card = (name: string) => Array.from(document.querySelectorAll("article")).find((a) => a.textContent?.includes(name)) as HTMLElement;
const pick = (name: string) => Array.from(document.querySelectorAll("ol li")).find((l) => l.textContent?.includes(name)) as HTMLElement;
const src = (el: HTMLElement) => el.querySelector("img")?.getAttribute("src");

describe("a role's picture on /roles/select", () => {
  it("is its painting on the card and beside its name in the picked list, the small copy there", async () => {
    render(<RoleDraft />);
    await waitFor(() => expect(src(card("Role painted"))).toBe(natureArtUrl("white-nosed-coati")));
    expect(src(pick("Role painted"))).toBe(natureArtUrl("white-nosed-coati", "sm"));
    // The coati's head is near the foot of its painting; the top of it is tail (bannerCrop.ts).
    expect(card("Role painted").querySelector("img")?.style.objectPosition).toBe(bannerCrop(natureArtUrl("white-nosed-coati")));
  });

  it("stays its first character's art for a role with no painting", async () => {
    render(<RoleDraft />);
    await waitFor(() => expect(src(card("Role plain"))).toBe(castArt("building")));
    expect(src(pick("Role plain"))).toBe(castArt("building"));
    // A person keeps the top of their picture, where the face is.
    expect(card("Role plain").querySelector("img")?.style.objectPosition).toBe("");
  });

  it("carries the role's name on deep green by night as by day, behind the words alone", async () => {
    render(<RoleDraft />);
    await waitFor(() => expect(src(card("Role painted"))).toBe(natureArtUrl("white-nosed-coati")));
    const words = card("Role painted").querySelector("h3")?.parentElement as HTMLElement;
    // Only behind the words, so the animal above them keeps its colour.
    expect(words.className).toMatch(/bg-gradient-to-t from-primary .*to-transparent/);
    // `primary` is gold at night, so on this strip the night takes the page's own green and cream. The mode is `data-mode`
    // on the root; nothing on this site sets `.dark`, so a `dark:` class would never apply.
    const strip = words.parentElement as HTMLElement;
    expect(strip.classList).toContain("[[data-mode=dark]_&]:[--primary:var(--background)]");
    expect(strip.classList).toContain("[[data-mode=dark]_&]:[--primary-foreground:var(--foreground)]");
    expect(strip.outerHTML).not.toMatch(/[\s"]dark:/);
  });

  it("keeps a height only for paintings the library holds, and one height for the rest", () => {
    expect(PLACED.filter((slug) => !isNatureSlug(slug))).toEqual([]);
    expect(bannerCrop(natureArtUrl("white-nosed-coati"))).toBe("50% 88%");
    expect(bannerCrop(natureArtUrl("white-tailed-deer"))).toBe("50% 14%");
    expect(bannerCrop(natureArtUrl("mango-tree"))).toBe("50% 20%");
  });
});
