/**
 * THE OLD DOORS' ONE QUESTION, ASKED FROM A PAGE A MEMBER CAN OPEN: does this
 * person go to the road?
 *
 * `/journey-to-launch` and `/setup-game` are pages a member's browser can
 * fetch, so nothing they import may come from client/src/components/admin/
 * (the admin-on-member guard, scripts/admin-on-member.json). This file is the
 * old pages' whole reach into the garden, and it imports nothing from there.
 *
 * It reads the same three facts the garden lane's reader reads
 * (client/src/components/admin/gardenMount/useGardenDial.ts, `useInGarden`),
 * under the same keys, and defines no dial of its own:
 *
 *   the village's switch    `platform.admin_garden`, from GET /api/admin/variables
 *                           (an admin's read; a member is never asked), with the
 *                           last answer the garden kept on this device so a
 *                           person already in the garden moves at once
 *   this person's choice    "See the old admin dashboard", kept on this device
 *   who they are            an admin or a founder (`hasAdminAccess`)
 *
 * client/src/lib/roadDoor.test.ts holds the keys and the reading equal to the
 * garden lane's, so the two cannot drift.
 *
 * DIAL OFF IS EXACTLY TODAY. Until the answer is known, and for a member or a
 * stranger always, the old page draws as it does now.
 */
import { useEffect, useState } from "react";
import { hasAdminAccess } from "@/lib/adminAccess";
import { authToken } from "@/lib/gameApi";
import { storedText, writeStored } from "@/lib/safeStorage";
import { roadDoorFor } from "@shared/roadDoors";

/** The garden lane's keys and dial, read here by name (equal to theirs: roadDoor.test.ts). */
export const DOOR_DIAL = "platform.admin_garden";
export const DOOR_DIAL_KEPT = "admin.gardenDial";
export const DOOR_OLD_ADMIN_KEY = "admin.gardenOldAdmin";

/** The dial's value in the variables answer, read the way the garden lane reads it. */
export function doorDialFrom(body: unknown): boolean | null {
  const categories = (body as { categories?: unknown } | null)?.categories;
  if (!Array.isArray(categories)) return null;
  for (const c of categories) {
    const variables = (c as { variables?: unknown } | null)?.variables;
    if (!Array.isArray(variables)) continue;
    for (const v of variables) {
      const row = v as { key?: unknown; value?: unknown; default?: unknown } | null;
      if (row?.key !== DOOR_DIAL) continue;
      const value = row.value ?? row.default;
      return value === true || String(value) === "true";
    }
  }
  return null;
}

/** The key one person's old-admin choice is kept under: per person, as the garden keeps it (`oldAdminKey`). */
export function doorOldAdminKey(personKey?: string): string {
  return personKey ? `${DOOR_OLD_ADMIN_KEY}:${personKey}` : DOOR_OLD_ADMIN_KEY;
}

function choseOld(personKey: string): boolean {
  return storedText("local", doorOldAdminKey(personKey)) === "1";
}

export type DoorDial = "on" | "off" | "unknown";

/**
 * The village's switch for an admin: "unknown" until the read answers on a device that never kept one. The answer is
 * kept under the garden's own key, as the garden's reader keeps it, so the next page opens on it at once.
 */
export function useDoorDial(admin: boolean, opts: { trustKeptOff?: boolean } = {}): DoorDial {
  // A kept "off" is trusted by the old pages (they draw as today either way) and not by the road, which would
  // otherwise send a person away on yesterday's answer: the road waits for the read.
  const trustKeptOff = opts.trustKeptOff !== false;
  const [dial, setDial] = useState<DoorDial>(() => {
    const kept = storedText("local", DOOR_DIAL_KEPT);
    return kept === "1" ? "on" : kept === "0" && trustKeptOff ? "off" : "unknown";
  });
  useEffect(() => {
    if (!admin) return;
    const token = authToken();
    if (!token) return;
    let live = true;
    fetch("/api/admin/variables", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!live) return;
        const on = doorDialFrom(body) === true;
        // Only an answer is kept: a refused read says nothing about the switch, for this page or the next.
        if (body) writeStored("local", DOOR_DIAL_KEPT, on ? "1" : "0");
        setDial(on ? "on" : "off");
      })
      .catch(() => {
        if (live) setDial("off");
      });
    return () => {
      live = false;
    };
  }, [admin]);
  return dial;
}

/** Where an old page sends this person on the road, or null to stay. */
export function useOldDoor(user: { id?: unknown; role?: string | null; adminAccess?: boolean | null } | null | undefined, loading: boolean): string | null {
  const admin = !loading && hasAdminAccess(user as never);
  const dial = useDoorDial(admin);
  if (!admin || dial !== "on" || choseOld(String(user?.id ?? ""))) return null;
  try {
    return roadDoorFor({
      pathname: window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
      setupView: storedText("local", "setup-game:view"),
    });
  } catch {
    return null;
  }
}
