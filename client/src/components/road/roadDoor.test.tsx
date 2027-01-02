// @vitest-environment jsdom
/**
 * THE ONE DOOR (the lead, 2 Dec 2026, items 40 and 40c): the old Setup tab's address opens the road at the right stone,
 * in the garden, and every old link still lands.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { viewAddress, viewForTab } from "@/components/admin/gardenMount/placeKit";
import { PLACE } from "@/components/admin/ceiba/place";
import { navGroups, setupRowLabel } from "@/components/admin/adminNavGroups";
import { stoneOfWizardField } from "@shared/roadStones";
import {
  LAST_STONE_KEY,
  SETUP_DOOR_PARAM,
  SETUP_DOOR_VALUE,
  cameThroughSetupDoor,
  doorStone,
  paramsPastDoor,
  rememberStone,
  rememberedStone,
} from "./roadDoor";

// RoadFrame reads the road through useRoad; the door only needs `current` and the vote.
const roadNow: { view: any } = { view: null };
vi.mock("./roadData", () => ({ useRoad: () => ({ view: roadNow.view, failed: false, reload: () => {} }) }));
vi.mock("./StonePage", () => ({ default: ({ stone }: { stone: string }) => <p data-stone-page={stone}>stone {stone}</p> }));
vi.mock("./RoadDock", () => ({ default: () => null }));
vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));

import RoadFrame from "./RoadFrame";

i18n.loadAndActivate({ locale: "en", messages: {} });
beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState({}, "", "/admin");
});
afterEach(cleanup);

const facts = { setting: null, current: null, launched: false, remembered: null } as const;

describe("where the door opens", () => {
  it("a field's link opens the stone that holds the field, before anything else", () => {
    expect(doorStone({ ...facts, setting: "project.fiatCurrency", current: "host", launched: true, remembered: "money" })).toBe(
      stoneOfWizardField("project.fiatCurrency").stone,
    );
    expect(doorStone({ ...facts, setting: "images.hero", current: "host" })).toBe("name");
  });

  it("a field the road does not hold is not guessed at", () => {
    expect(doorStone({ ...facts, setting: "menu.module-name", current: "purpose" })).toBe("purpose");
  });

  it("a setup step's link opens the stone that holds the step, launched or not", () => {
    expect(doorStone({ ...facts, setting: "step.needs", current: "host" })).toBe("purpose");
    expect(doorStone({ ...facts, setting: "step.technical", launched: true, remembered: "money" })).toBe("host");
    expect(doorStone({ ...facts, setting: "step.nothing", current: "host" })).toBe("host");
  });

  it("before launch, the first stone not yet walked, whatever this browser kept", () => {
    expect(doorStone({ ...facts, current: "purpose", remembered: "money" })).toBe("purpose");
  });

  it("after launch, the stone last worked on (40c), or the road when none was kept", () => {
    expect(doorStone({ ...facts, launched: true, remembered: "money" })).toBe("money");
    expect(doorStone({ ...facts, launched: true })).toBeNull();
  });

  it("carries the address on without the door's own mark", () => {
    expect(cameThroughSetupDoor({ [SETUP_DOOR_PARAM]: SETUP_DOOR_VALUE })).toBe(true);
    expect(cameThroughSetupDoor({})).toBe(false);
    expect(paramsPastDoor({ [SETUP_DOOR_PARAM]: SETUP_DOOR_VALUE, setting: "project.name" })).toEqual({ setting: "project.name" });
  });
});

describe("the stone last worked on", () => {
  it("is kept in this browser, and only a real stone", () => {
    expect(rememberedStone()).toBeNull();
    rememberStone("money");
    expect(rememberedStone()).toBe("money");
    window.localStorage.setItem(LAST_STONE_KEY, "nowhere");
    expect(rememberedStone()).toBeNull();
  });

  it("never throws when the browser keeps nothing", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(() => rememberStone("host")).not.toThrow();
    expect(rememberedStone()).toBeNull();
    get.mockRestore();
    set.mockRestore();
  });
});

describe("the old Setup tab in the garden", () => {
  it("is served by the Ceiba's road, marked as the door, keeping what the link asked for", () => {
    expect(PLACE.serves?.setup).toEqual({ view: "road", params: { [SETUP_DOOR_PARAM]: SETUP_DOOR_VALUE } });
    expect(viewForTab("setup", "?tab=setup&setting=project.fiatCurrency")).toEqual({
      place: "ceiba",
      view: "road",
      params: { setting: "project.fiatCurrency", [SETUP_DOOR_PARAM]: SETUP_DOOR_VALUE },
    });
  });

  it("is named for the road before setup, and for settings after; the old admin keeps its name", () => {
    expect(setupRowLabel(false, true)).toBe("The road to launch");
    expect(setupRowLabel(false, false)).toBe("Make This Yours");
    expect(setupRowLabel(true, true)).toBe("Project Settings");
    const row = (complete: boolean, garden: boolean) => navGroups(complete, garden).flatMap((g) => g.items).find((i) => i.key === "setup")?.label;
    expect(row(false, true)).toBe("The road to launch");
    expect(row(true, true)).toBe("Project Settings");
    expect(row(false, false)).toBe("Make This Yours");
  });
});

const drawDoor = (params: Record<string, string>) =>
  render(
    <I18nProvider i18n={i18n}>
      <RoadFrame token="t" stone={null} params={params} go={() => {}} isFounder />
    </I18nProvider>,
  );
const road = (current: string | null, carried = false) => ({
  stones: [],
  current,
  vote: { carried, open: false, canOpen: false },
  counts: {},
});

describe("the road opened through the door", () => {
  it("rewrites the address, in place, to the first stone not yet walked", () => {
    roadNow.view = road("purpose");
    const before = window.history.length;
    drawDoor({ [SETUP_DOOR_PARAM]: SETUP_DOOR_VALUE });
    expect(window.location.pathname + window.location.search).toBe(viewAddress("ceiba", "purpose"));
    expect(window.history.length).toBe(before);
  });

  it("opens a field's stone with the field still named, so it takes focus", () => {
    roadNow.view = road("host");
    drawDoor({ [SETUP_DOOR_PARAM]: SETUP_DOOR_VALUE, setting: "images.hero" });
    expect(window.location.pathname + window.location.search).toBe(viewAddress("ceiba", "name", { setting: "images.hero" }));
  });

  it("after launch opens the stone last worked on, or the road itself", () => {
    roadNow.view = road(null, true);
    drawDoor({ [SETUP_DOOR_PARAM]: SETUP_DOOR_VALUE });
    expect(window.location.pathname + window.location.search).toBe(viewAddress("ceiba", "road"));
    cleanup();
    rememberStone("money");
    drawDoor({ [SETUP_DOOR_PARAM]: SETUP_DOOR_VALUE });
    expect(window.location.pathname + window.location.search).toBe(viewAddress("ceiba", "money"));
  });

  it("waits for the road before choosing, and the road's own address is left alone", () => {
    roadNow.view = null;
    drawDoor({ [SETUP_DOOR_PARAM]: SETUP_DOOR_VALUE });
    expect(window.location.pathname + window.location.search).toBe("/admin");
    cleanup();
    roadNow.view = road("purpose");
    drawDoor({});
    expect(window.location.pathname + window.location.search).toBe("/admin");
    expect(screen.queryByText(/Reading the road/)).toBeNull();
  });
});
