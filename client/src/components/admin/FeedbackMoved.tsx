/**
 * THE OLD FEEDBACK TAB POINTS AT THE NEW BOARD (the live test of 1.4.47, 4 Dec 2026).
 *
 * An admin who chose the old admin dashboard on this device (`admin.gardenOldAdmin:<id>` = "1") found a new report under
 * Today's "Fixes & features", and "Open it" went to the old Feedback tab (FeedbackAdminTab in pages/Admin.tsx): its raw
 * status ladder and none of the board. The old admin goes away on 12 Dec 2026, so this is the small honest thing: one
 * plain notice at the top of that tab that the board lives in the Garden, and one button that goes there the way
 * "Return to the garden" does (`chooseOldAdmin(person, false)`, gardenMount/useGardenDial.ts), landing on The Fire's
 * Fixes & features view. Admin follows its address through the router, so the garden draws that view.
 *
 * Drawn only where the village's garden is on (the dial's answer Admin keeps on this device): with it off there is no
 * board to point at. Its own file because Admin.tsx's length is ratcheted; its classes are ones admin code already
 * draws, and it adds no icon.
 */
import { useLingui } from "@lingui/react/macro";
import { useLocation } from "wouter";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { storedText } from "@/lib/safeStorage";
import { chooseOldAdmin, GARDEN_DIAL_KEPT } from "@/components/admin/gardenMount/useGardenDial";

/** The Fire's Fixes & features view (the garden's address for it, gardenMount/placeKit.ts). */
export const FIXES_BOARD_ADDRESS = "/admin?place=fire&view=fixes";

export function FeedbackMoved() {
  const { t } = useLingui();
  const auth = useOptionalAuth();
  const [, navigate] = useLocation();
  if (storedText("local", GARDEN_DIAL_KEPT) !== "1") return null;
  const go = () => {
    navigate(FIXES_BOARD_ADDRESS);
    chooseOldAdmin(String(auth?.user?.id ?? ""), false);
  };
  return (
    <div className="mb-6 bg-white border border-gray-100 rounded-xl p-4" data-feedback-moved="">
      <p className="text-sm text-gray-900">
        {t({ message: "The board for these now lives in the Garden: The Fire, Fixes & features. There each report is sorted, shows where it stands, and keeps its conversation with the person who sent it. This old list goes away on 12 December.", context: "old admin, feedback tab: the notice that the fixes board lives in the garden" })}
      </p>
      <button type="button" onClick={go} className="mt-3 inline-flex min-h-[44px] items-center rounded-lg border border-border px-3 text-sm font-medium text-foreground">
        {t({ message: "Open the board in the Garden", context: "old admin, feedback tab: the button that returns to the garden on the fixes board" })}
      </button>
    </div>
  );
}
