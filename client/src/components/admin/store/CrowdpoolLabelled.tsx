/**
 * A field under its label, as every crowdpool room form writes one (K60 point 8: the room's file stood 319 bytes past
 * its 4 KB step). Written once here, it draws exactly what each form wrote out by hand: the label, its words in a span,
 * then the field and any hint.
 */
import type { ReactNode } from "react";
import { LABEL } from "@/components/journey/look";

export function Labelled({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className={LABEL}>{label}</span>
      {children}
    </label>
  );
}
