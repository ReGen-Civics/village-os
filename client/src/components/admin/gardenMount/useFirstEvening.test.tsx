// @vitest-environment jsdom
/**
 * A NEW VILLAGE'S FIRST EVENING, ONCE: only where nobody has begun, only the first time this person opens the garden, and
 * never on an answer that did not arrive.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { GAME_CONFIG } from "@shared/gameConfig";
import { nobodyHasBegun } from "@shared/setupMeasure";
import { Garden } from "@/components/admin/garden";
import { forgetPageCopy } from "@/components/admin/garden/gardenMemory";
import { resetGuideSeatForTests, setGuidePresent, useFirstMeeting } from "@/components/admin/dock/guideSeat";
import { useGuideInGarden } from "@/components/admin/dock/GardenGuide";
import { GARDEN_MET_KEY, useFirstEvening } from "./useFirstEvening";

const NEW = structuredClone(GAME_CONFIG);
const BEGUN = { ...structuredClone(GAME_CONFIG), project: { ...GAME_CONFIG.project, name: "Fenmere" } };
const serve = (answer: { ok: boolean; body: unknown }) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: answer.ok, status: answer.ok ? 200 : 500, json: async () => answer.body })));

function Probe({ on = true }: { on?: boolean }) {
  const first = useFirstEvening(on, "t");
  const at = useGuideInGarden({ firstEvening: first });
  return <p data-testid="at">{at} {String(useFirstMeeting())}</p>;
}
const open = (on?: boolean) => render(<Garden personKey="7"><Probe on={on} /></Garden>);
const at = () => screen.getByTestId("at").textContent;
const settle = () => new Promise((r) => setTimeout(r, 15));

beforeEach(() => { localStorage.clear(); forgetPageCopy(); resetGuideSeatForTests(); setGuidePresent(true); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("a new village's first evening", () => {
  it("opens her wide with her welcome, once: the next visit finds her where she always is", async () => {
    serve({ ok: true, body: { brand: NEW } });
    const first = open();
    await waitFor(() => expect(at()).toBe("expanded true"));
    expect(localStorage.getItem(`${GARDEN_MET_KEY}:7`)).toBe("1");
    first.unmount();
    forgetPageCopy();
    open();
    await settle();
    expect(at()).toBe("docked false");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("never in a village that is running, and does not ask again", async () => {
    serve({ ok: true, body: { brand: BEGUN } });
    const first = open();
    await waitFor(() => expect(localStorage.getItem(`${GARDEN_MET_KEY}:7`)).toBe("1"));
    expect(at()).toBe("docked false");
    first.unmount();
    open();
    await settle();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("never for a person who gave her a place before, and never while a room is open or the guide is off", async () => {
    serve({ ok: true, body: { brand: NEW } });
    localStorage.setItem("garden.dock:7", "docked");
    const kept = open();
    await settle();
    expect(at()).toBe("docked false");
    kept.unmount();
    localStorage.clear();
    forgetPageCopy();
    open(false);
    await settle();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("assumes nothing from an answer that did not arrive, and asks again next time", async () => {
    serve({ ok: false, body: { error: "no" } });
    open();
    await settle();
    expect(at()).toBe("docked false");
    expect(localStorage.getItem(`${GARDEN_MET_KEY}:7`)).toBeNull();
  });
});

describe("nobodyHasBegun", () => {
  it("is a village under the platform's own name with no picture and no step ticked, and nothing else", () => {
    expect(nobodyHasBegun(NEW)).toBe(true);
    expect(nobodyHasBegun(BEGUN)).toBe(false);
    expect(nobodyHasBegun({ ...NEW, setup: { guide: true } } as never)).toBe(false);
    expect(nobodyHasBegun({ ...NEW, images: { ...NEW.images, hero: "/api/uploads/a.webp" } } as never)).toBe(false);
    expect(nobodyHasBegun(null)).toBe(false);
  });
});
