/**
 * A FOLD THAT LOOKS LIKE A FOLD (23 Dec 2026). A <summary> laid out as a row loses the browser's own triangle, so a folded
 * part read as a heading with nothing under it. This is the one heading for a fold: an arrow that turns when it opens, the
 * name, and what is inside, so nobody has to open it to know whether there is anything there.
 *
 * Its <details> carries `group`. Nested, each arrow answers to its own fold only: it turns by the summary's parent.
 */
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

export default function FoldHeading({ children, inside, end, className = "font-display text-xl font-bold" }: {
  children: ReactNode;
  /** What is inside, in a few words: "2 notes". */
  inside?: string | null;
  /** Drawn at the row's end: a chip. */
  end?: ReactNode;
  className?: string;
}) {
  return (
    <summary
      className={`flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 rounded-lg text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden ${className}`}
      data-fold-heading=""
    >
      <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none [details[open]>summary>&]:rotate-180" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {children}
        {inside ? <span className="text-sm font-normal text-muted-foreground"> · {inside}</span> : null}
      </span>
      {end}
    </summary>
  );
}
