/**
 * A FOLD THAT LOOKS LIKE A FOLD (23 Dec 2026). A <summary> laid out as a row loses the browser's own triangle, so a folded
 * part read as a heading with nothing under it. This is the one heading for a fold: the triangle "Cards and terms" and "Their
 * words" have on the same page, the name, and what is inside, so nobody has to open it to know whether there is anything there.
 *
 * KEEP IT A LIST ITEM. `flex`, `grid` or `block` on the summary takes the triangle away again.
 */
import type { ReactNode } from "react";

export default function FoldHeading({ children, inside, end, className = "font-display text-xl font-bold" }: {
  children: ReactNode;
  /** What is inside, in a few words: "2 notes". */
  inside?: string | null;
  /** Drawn after the name: a chip. */
  end?: ReactNode;
  className?: string;
}) {
  return (
    <summary className={`min-h-11 cursor-pointer py-2 text-foreground ${className}`} data-fold-heading="">
      {children}
      {/* Whole, on the name's line or on the next: "· 1" and "of 2 followed up" on two lines read as two things. The space
          before it stands outside it, so that is where the line breaks. */}
      {inside ? <> <span className="whitespace-nowrap text-sm font-normal text-muted-foreground">· {inside}</span></> : null}
      {end ? <> {end}</> : null}
    </summary>
  );
}
