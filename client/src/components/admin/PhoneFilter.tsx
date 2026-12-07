/**
 * FILTERS BEHIND ONE BUTTON ON A PHONE (the admin phone pass's rule: "filters sit behind one Filter button on a phone").
 * Under 640px the filters fold behind "Filter", closed at first, and the button says how many are chosen; from 640px up
 * they sit open and the button is not drawn. Used by the Store's record and the Tower's record.
 */
import { useId, useState, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { BTN_SECONDARY } from "@/components/journey/look";

export function PhoneFilter({ chosen = 0, children, className = "" }: { chosen?: number; children: ReactNode; className?: string }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const id = useId();
  const label =
    chosen > 0
      ? t({ message: `Filter, ${chosen} chosen`, context: "admin, a record's filters folded behind one button on a phone: how many are chosen" })
      : t({ message: "Filter", context: "admin, a record's filters folded behind one button on a phone" });
  return (
    <div className="space-y-3" data-phone-filter={open ? "open" : "closed"}>
      <button type="button" className={`${BTN_SECONDARY} sm:hidden`} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} data-phone-filter-toggle="">
        {label}
      </button>
      <div id={id} className={`${open ? "flex" : "hidden"} flex-col gap-3 sm:flex ${className}`} data-phone-filter-body="">
        {children}
      </div>
    </div>
  );
}
