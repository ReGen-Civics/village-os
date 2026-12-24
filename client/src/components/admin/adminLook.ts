/**
 * ADMIN'S LOOK: night, or the light look a person asked for on this device.
 *
 * Night is how Admin opens, for everybody, whatever the rest of the site is set to. The light look is a switch in the
 * You menu (AdminHeader.tsx) and, for a member, in the garden's band (MemberGarden.tsx). The choice stays in this
 * browser; nothing is sent to the server.
 *
 * WHILE ADMIN IS OPEN, `<html>` WEARS IT (`useAdminPageLook`, called once, by the page). Two attributes, and between them
 * everything on the page follows, the pop-ups drawn at the end of the body included:
 *
 *   data-mode         the site's own light or dark (client/src/lib/colourMode.ts), so the rooms, the helper, the dialogs
 *                     and the waiting screen take the palettes index.css already measures.
 *   data-admin-look   "day" for the light look, absent at night: the garden's own tokens turn on it (garden/gardenScope.css).
 *
 * Leaving Admin puts the person's own light or dark back. Their choice for the site is never written here. A village's
 * light PAPER (client/src/lib/paperLook.ts, `data-paper`) is for its member pages: it tears and stains every card. Admin's
 * light look is the plain day, so the paper steps aside while Admin is open, whenever it arrives, and comes back after.
 * The first-paint script in client/index.html reads the same key, so /admin never flashes the other look first.
 *
 * TWO MORE PLACES A LOOK SHOWS. The phone's own bar (the theme-color tag) and the strip outside the page wear the look's
 * ground, the village's own where it set one. And PAPER is always the light look: a browser leaves the grounds out when it
 * prints, and the night's words are cream.
 */
import { useEffect, useLayoutEffect, useState } from "react";
import { DEFAULT_MODE, applyMode, resolveMode } from "@/lib/colourMode";
import { storedText, writeStored } from "@/lib/safeStorage";

export type AdminLook = "night" | "day";

/** The localStorage key. client/index.html names the same string. "day" is the light look; anything else is night. */
export const ADMIN_LOOK_KEY = "admin.look";
const CHANGED = "admin-look-changed";

/** A browser that refuses to store it keeps the choice until the page is left. */
let unsaved: AdminLook | null = null;

export function readAdminLook(): AdminLook {
  return unsaved ?? (storedText("local", ADMIN_LOOK_KEY) === "day" ? "day" : "night");
}

export function setAdminLook(look: AdminLook): void {
  unsaved = writeStored("local", ADMIN_LOOK_KEY, look).status === "saved" ? null : look;
  window.dispatchEvent(new Event(CHANGED));
}

/** The look now, for a piece that draws differently in it (the painted ground, the switch). Follows another tab too. */
export function useAdminLook(): AdminLook {
  const [look, setLook] = useState(readAdminLook);
  useEffect(() => {
    const heard = () => setLook(readAdminLook());
    window.addEventListener(CHANGED, heard);
    window.addEventListener("storage", heard);
    return () => {
      window.removeEventListener(CHANGED, heard);
      window.removeEventListener("storage", heard);
    };
  }, []);
  return look;
}

/** The phone's own bar in a colour said in full: the tag takes no variable. A clear one says nothing. */
function tintBar(colour: string): void {
  if (colour && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(colour)) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colour);
}

function wear(look: AdminLook): void {
  const root = document.documentElement;
  applyMode(look === "day" ? "light" : "dark", false);
  if (look === "day") root.dataset.adminLook = "day";
  else delete root.dataset.adminLook;
  // The first-paint script paints the ground on <html> itself, for the overscroll; it follows the look too.
  root.style.backgroundColor = look === "day" ? "var(--day-ground, var(--pal-day-ground))" : "var(--night-ground, var(--pal-night-ground))";
  tintBar(getComputedStyle(root).backgroundColor);
}

/** Puts the look on the page for as long as the caller is drawn. Before paint, so a switch is one frame. */
export function useAdminPageLook(): void {
  const look = useAdminLook();
  useLayoutEffect(() => {
    wear(look);
    const toPaper = () => wear("day");
    const back = () => wear(look);
    window.addEventListener("beforeprint", toPaper);
    window.addEventListener("afterprint", back);
    return () => {
      window.removeEventListener("beforeprint", toPaper);
      window.removeEventListener("afterprint", back);
    };
  }, [look]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    let paper: string | null = null;
    const aside = () => {
      const now = root.getAttribute("data-paper");
      if (!now) return;
      paper = now;
      root.removeAttribute("data-paper");
    };
    aside();
    const watch = new MutationObserver(aside);
    watch.observe(root, { attributeFilter: ["data-paper"] });
    return () => {
      watch.disconnect();
      if (paper) root.setAttribute("data-paper", paper);
      delete root.dataset.adminLook;
      root.style.backgroundColor = "";
      applyMode(resolveMode() ?? DEFAULT_MODE, false);
      tintBar(getComputedStyle(document.body).backgroundColor);
    };
  }, []);
}
