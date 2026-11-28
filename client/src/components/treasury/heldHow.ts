/**
 * HOW THE READER HOLDS THE POWERS BEHIND THEIR TREASURY DESKS (the coordinator, 28 Nov 2026). The Treasury said
 * "The village gave you the power behind this desk by its vote" to every holder, a founder before launch included,
 * who holds them as an admin and by no vote. `GET /api/treasury/doors` now answers how each open door is held, in the
 * gate's own terms (`heldHow`, server/routes/treasury.ts), and the page says the one way they share.
 *
 * Read here and not in the shell's hook (useTreasuryDoors.ts, which the menu of every page runs): the page is the only
 * reader of the answer, and the shell's first view carries nothing more for it.
 */
import { useEffect, useState } from "react";
import { TREASURY_DOORS_URL } from "./useTreasuryDoors";

export type HeldHow = "admin" | "vote" | "seat" | "badge";
/** How each door is held, as the doors read answers it. */
export type HeldHowByDoor = Partial<Record<"mint" | "cashPay" | "pay" | "prices", HeldHow | null>>;
/** The page's desks, by the door each is opened by. */
const DOOR_OF = { endOfMoon: "pay", cash: "cashPay", prices: "prices", mint: "mint" } as const;
export type HeldDesk = keyof typeof DOOR_OF;

const KINDS: readonly HeldHow[] = ["admin", "vote", "seat", "badge"];

/** How the doors read says each door is held, or null when it could not be read. Undefined while it is asked. */
export function useHeldHow(token: string | null | undefined): HeldHowByDoor | null | undefined {
  const [how, setHow] = useState<HeldHowByDoor | null | undefined>(undefined);
  useEffect(() => {
    if (!token) {
      setHow(null);
      return;
    }
    let live = true;
    fetch(TREASURY_DOORS_URL, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => (r.ok ? (await r.json())?.how ?? null : null))
      .catch(() => null)
      .then((h) => {
        if (live) setHow(h && typeof h === "object" ? h : null);
      });
    return () => {
      live = false;
    };
  }, [token]);
  return how;
}

/** The one way every held desk is held, or null when they differ, when one is unknown, or when nothing is held. */
export function sharedHeldHow(desks: readonly HeldDesk[], how: HeldHowByDoor | null | undefined): HeldHow | null {
  if (!how || desks.length === 0) return null;
  const ways = new Set(desks.map((d) => how[DOOR_OF[d]] ?? null));
  if (ways.size !== 1) return null;
  const [way] = Array.from(ways);
  return way && KINDS.includes(way) ? way : null;
}
