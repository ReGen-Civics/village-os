// @vitest-environment jsdom
/**
 * THE ROAD ON A PHONE (mobile pass, 7 Dec 2026): each thing said once, and nothing drawn that holds nothing.
 *
 *   - Under the kit's one-column width the rail's trail folds to one line, because the road's own Stones list stands
 *     right under it and names the same fourteen. From 1024 wide, and where the browser cannot say, it is whole.
 *   - The keys waiting for a second person bring their forest frame with them: no key waiting, no frame (it stood a
 *     screen tall and empty at the foot of the Host stone).
 *   - A key with its own launch row on the stone is said by the row, once.
 *   - The hosting variables are listed once; the block to paste is folded under them.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import type { RoadItem } from "@shared/roadView";

const calls: { answer: (path: string) => unknown } = { answer: () => ({ ok: false, data: {} }) };
vi.mock("@/components/admin/comms/commsSettingsApi", () => ({
  commsCall: vi.fn(async (path: string) => calls.answer(path)),
}));
vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));

import { Rail } from "./panel";
import { WaitingKeysHere } from "./StoneControls";
import { sayItOnce } from "./StonePage";
import HostHere from "./HostHere";

i18n.loadAndActivate({ locale: "en", messages: {} });
const original = window.matchMedia;
afterEach(() => {
  cleanup();
  window.matchMedia = original;
  calls.answer = () => ({ ok: false, data: {} });
});

/** A browser that answers the one-column question with `narrow`, and listens for a change like a real one. */
function screenIs(narrow: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: narrow,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

const wrap = (node: React.ReactNode) => render(<I18nProvider i18n={i18n}>{node}</I18nProvider>);
const trail = [
  { key: "host", label: "Host", state: "walked" as const },
  { key: "claim", label: "Claim", state: "current" as const },
  { key: "name", label: "Name it", state: "ahead" as const },
];

describe("the trail on the rail", () => {
  it("folds to the stone you stand on under the one-column width", () => {
    screenIs(true);
    const { container } = wrap(<Rail trail={trail} />);
    const fold = container.querySelector("details[data-road-trail='folded']") as HTMLDetailsElement;
    expect(fold).toBeTruthy();
    expect(fold.open).toBe(false);
    expect(fold.querySelector("summary")?.textContent).toBe("Stone 2 of 3: Claim");
    // The whole trail is still a press away, inside the fold.
    expect(fold.querySelector("ol[data-kit-stones]")?.querySelectorAll("li")).toHaveLength(3);
  });

  it("is whole beside the work (control)", () => {
    screenIs(false);
    const { container } = wrap(<Rail trail={trail} />);
    expect(container.querySelector("details")).toBeNull();
    expect(container.querySelectorAll("ol[data-kit-stones] li")).toHaveLength(3);
  });

  it("is whole where the browser cannot say how wide it is", () => {
    // @ts-expect-error a browser with no matchMedia
    window.matchMedia = undefined;
    const { container } = wrap(<Rail trail={trail} />);
    expect(container.querySelector("details")).toBeNull();
    expect(container.querySelectorAll("ol[data-kit-stones] li")).toHaveLength(3);
  });
});

describe("the keys waiting for a second person", () => {
  it("draws no frame when nothing waits", async () => {
    let asked = false;
    calls.answer = (path) => {
      if (path === "/admin/planting-requests") asked = true;
      return { ok: true, data: { waiting: [], me: "a" } };
    };
    const { container } = wrap(<WaitingKeysHere />);
    await waitFor(() => expect(asked).toBe(true));
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector("[data-road-control='waiting-keys']")).toBeNull();
    expect(container.querySelector(".sg-world")).toBeNull();
  });

  it("draws the card in its frame, as tall as the card, when a key waits (control)", async () => {
    calls.answer = () => ({
      ok: true,
      data: { waiting: [{ id: "w1", slot: "s", title: "The email key", last4: "abcd", requestedBy: "b", mode: "cosign", appliesAt: null, expiresAt: 2_000_000_000 }], me: "a" },
    });
    const { container } = wrap(<WaitingKeysHere />);
    await screen.findByText(/The email key/);
    const frame = container.querySelector("[data-road-control='waiting-keys']") as HTMLElement;
    expect(frame).toBeTruthy();
    expect(frame.className).toContain("sg-world");
    expect(frame.className).toContain("sg-inline");
  });
});

describe("a key that has its own launch row", () => {
  const item = (over: Partial<RoadItem>): RoadItem =>
    ({ source: "launch", id: "x", stone: "host", placed: "row", title: "x", state: "open", blocks: false, detail: "", fixAt: null, weight: "required", ...over }) as RoadItem;
  const grants = { grants: "Integrations can save keys", cost: "none", undo: "unset it", byHand: null, keystone: false, hosting: true };

  it("is said by the row: the row carries what it grants, and the key leaves Keys and accounts", () => {
    const { rows, seeds } = sayItOnce([
      item({ id: "secrets-key", title: "Set the sealing key" }),
      item({ source: "seed", id: "village-secrets-key", title: "The secrets store's sealing key", row: "secrets-key", seed: grants }),
      item({ source: "seed", id: "railway-token", title: "One scoped Railway token", seed: grants }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["secrets-key"]);
    expect(rows[0].seed?.grants).toBe("Integrations can save keys");
    expect(seeds.map((s) => s.id)).toEqual(["railway-token"]);
  });

  it("keeps its own line when its row is on another stone (control)", () => {
    const { rows, seeds } = sayItOnce([
      item({ id: "frontend-url" }),
      item({ source: "seed", id: "resend-api-key", row: "resend-key", seed: grants }),
    ]);
    expect(rows[0].seed).toBeUndefined();
    expect(seeds.map((s) => s.id)).toEqual(["resend-api-key"]);
  });
});

describe("hosting in one sitting", () => {
  it("lists each variable once, and folds the block to paste", async () => {
    calls.answer = () => ({
      ok: true,
      data: {
        seeds: {
          a: { title: "The sealing key", need: "required", handles: [{ store: "env", name: "VILLAGE_SECRETS_KEY", planted: false }] },
          b: { title: "The address", need: "required", handles: [{ store: "env", name: "FRONTEND_URL", planted: true }] },
        },
      },
    });
    const { container } = wrap(<HostHere />);
    await screen.findByText("1 of 2 hosting variables are set");
    const paste = container.querySelector("details[data-road-host-paste]") as HTMLDetailsElement;
    expect(paste).toBeTruthy();
    expect(paste.open).toBe(false);
    expect(paste.querySelector("pre")?.textContent).toBe("VILLAGE_SECRETS_KEY=");
    expect(container.querySelectorAll("[data-road-host-var='VILLAGE_SECRETS_KEY']")).toHaveLength(1);
  });
});
