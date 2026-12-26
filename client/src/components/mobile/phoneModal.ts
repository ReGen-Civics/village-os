/**
 * `aria-modal` FOR A SHEET DRAWN ONLY BELOW `md` (More, Paths, a role on the map).
 *
 * Such a sheet sits in an `md:hidden` wrapper and stays mounted when a tablet is turned or a window widened, with
 * whatever was typed in it. Out of sight it is no modal: the corner button steps aside for every `[aria-modal="true"]`
 * (index.css), so on a desk the sheet stops saying it is one. The style used to look for it with a `:not()` inside
 * `:has()`, which made every page pay whenever anything came or went (noStateInHas.test.ts).
 */
import { useEffect, useState } from "react";

/** Below `md`, in rem as the wrapper's own class has it: a px figure would part from it at a larger font size. */
const PHONE = "not all and (min-width: 48rem)";

export function usePhoneModal(): true | undefined {
  const [phone, setPhone] = useState(() => window.matchMedia?.(PHONE).matches ?? true);
  useEffect(() => {
    const mql = window.matchMedia?.(PHONE);
    if (!mql) return;
    const turned = () => setPhone(mql.matches);
    turned();
    mql.addEventListener?.("change", turned);
    return () => mql.removeEventListener?.("change", turned);
  }, []);
  return phone ? true : undefined;
}
