/**
 * EVERY OLD DOOR LANDS ON ITS STONE.
 *
 * Each address the old launch page and the old setup game answered to, and
 * every place in the code that links to one of them, walked through
 * `roadDoorFor`. The list of addresses is read out of the repository, so a
 * new link to an old page is walked the day it is written.
 */
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { LAUNCH_REQUIREMENTS } from "./launchRequirements";
import { OLD_LAUNCH_PATH, OLD_LAUNCH_VIEWS, OLD_SETUP_PATH, OLD_SETUP_VIEWS, oldPageHref, roadDoorFor, roadHref } from "./roadDoors";
import { ROAD_PATH, isRoadStoneId, roadStonePath } from "./roadStones";

const ROOT = path.resolve(__dirname, "..");

describe("the old launch page's doors", () => {
  it("the page itself, and its launch view, land on the road", () => {
    expect(roadDoorFor({ pathname: "/journey-to-launch" })).toBe(ROAD_PATH);
    expect(roadDoorFor({ pathname: "/journey-to-launch/" })).toBe(ROAD_PATH);
    expect(roadDoorFor({ pathname: "/journey-to-launch", search: "?view=launch" })).toBe(ROAD_PATH);
    // A view this build does not know lands on the road, never nowhere.
    expect(roadDoorFor({ pathname: "/journey-to-launch", search: "?view=somethingelse" })).toBe(ROAD_PATH);
  });

  it("each of its views lands on the stone that holds it now", () => {
    expect(roadDoorFor({ pathname: "/journey-to-launch", search: "?view=economics" })).toBe(roadStonePath("money"));
    expect(roadDoorFor({ pathname: "/journey-to-launch", search: "view=canvas" })).toBe(roadStonePath("agreements"));
    for (const [view, stone] of Object.entries(OLD_LAUNCH_VIEWS)) {
      expect(roadDoorFor({ pathname: OLD_LAUNCH_PATH, search: `?view=${view}` })).toBe(stone ? roadStonePath(stone) : ROAD_PATH);
    }
  });

  it("a canvas block's own anchor is kept, and any other fragment is dropped", () => {
    expect(roadDoorFor({ pathname: "/journey-to-launch", search: "?view=canvas", hash: "#canvas-block-purpose" })).toBe(`${roadStonePath("agreements")}#canvas-block-purpose`);
    expect(roadDoorFor({ pathname: "/journey-to-launch", search: "?view=economics", hash: "#top" })).toBe(roadStonePath("money"));
  });

  it("?old=1 keeps a person on the old page", () => {
    expect(roadDoorFor({ pathname: "/journey-to-launch", search: "?old=1" })).toBeNull();
    expect(roadDoorFor({ pathname: "/journey-to-launch", search: "?view=canvas&old=1" })).toBeNull();
    expect(oldPageHref(OLD_LAUNCH_PATH)).toBe("/journey-to-launch?old=1");
  });
});

describe("the old setup game's doors", () => {
  it("the page lands on the road, or on the view this person last had open there", () => {
    expect(roadDoorFor({ pathname: "/setup-game" })).toBe(ROAD_PATH);
    expect(roadDoorFor({ pathname: "/setup-game", setupView: "journey" })).toBe(ROAD_PATH);
    expect(roadDoorFor({ pathname: "/setup-game", setupView: "spring" })).toBe(roadStonePath("connect"));
    expect(roadDoorFor({ pathname: "/setup-game", setupView: "notes" })).toBe(`${ROAD_PATH}?view=list`);
    expect(roadDoorFor({ pathname: "/setup-game", setupView: "unknown" })).toBe(ROAD_PATH);
    expect(Object.keys(OLD_SETUP_VIEWS).sort()).toEqual(["journey", "notes", "spring"]);
    expect(roadDoorFor({ pathname: "/setup-game", search: "?old=1" })).toBeNull();
  });

  it("an address that is no old door is left alone", () => {
    expect(roadDoorFor({ pathname: "/claim" })).toBeNull();
    expect(roadDoorFor({ pathname: "/admin" })).toBeNull();
    expect(roadHref("/admin?tab=players")).toBe("/admin?tab=players");
    expect(roadHref("https://example.test/docs")).toBe("https://example.test/docs");
  });
});

describe("every link the code writes to an old page lands on a stone", () => {
  it("every launch row's own link that points at an old page", () => {
    const old = LAUNCH_REQUIREMENTS.filter((r) => r.fixAt.startsWith(OLD_LAUNCH_PATH) || r.fixAt.startsWith(OLD_SETUP_PATH));
    expect(old.length).toBeGreaterThan(0);
    for (const r of old) {
      const to = roadHref(r.fixAt);
      expect(to.startsWith(ROAD_PATH), `${r.id}: ${r.fixAt} -> ${to}`).toBe(true);
    }
  });

  it("every literal address to an old page anywhere in shared, server or client code", () => {
    const found = new Set<string>();
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === "node_modules" || e.name.startsWith(".")) continue;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
          const text = fs.readFileSync(p, "utf8");
          for (const m of text.matchAll(/["'`](\/(?:journey-to-launch|setup-game)[^"'`\s$]*)["'`]/g)) found.add(m[1]);
        }
      }
    };
    for (const d of ["shared", "server", "client/src"]) walk(path.join(ROOT, d));
    expect(found.size, Array.from(found).join(" ")).toBeGreaterThanOrEqual(3);
    for (const href of Array.from(found)) {
      const to = roadHref(href);
      expect(to === href ? null : to.startsWith(ROAD_PATH), `${href} -> ${to}`).toBe(true);
      const stone = to.slice(ROAD_PATH.length + 1).split(/[?#]/)[0];
      if (stone) expect(isRoadStoneId(stone), `${href} -> ${to}`).toBe(true);
    }
  });
});
