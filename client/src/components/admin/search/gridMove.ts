/**
 * WHERE AN ARROW KEY GOES IN A LIST LAID OUT IN COLUMNS (Find's list of every page). Up and Down go to the option drawn
 * nearest above or below, whatever its group; Left and Right to the one before or after; Page Up and Page Down to the
 * first page of the place before or after; Home and End to the ends. Pure: it is handed where each option is drawn.
 */
export interface Drawn {
  left: number;
  top: number;
  /** The group the option belongs to. */
  group: string;
}

export function moveInGrid(key: string, at: number, drawn: readonly Drawn[]): number | null {
  const last = drawn.length - 1;
  if (last < 0) return null;
  const here = drawn[at] ?? drawn[0];
  const firstOf = (group: string) => drawn.findIndex((d) => d.group === group);
  if (key === "Home") return 0;
  if (key === "End") return last;
  if (key === "ArrowRight") return at >= last ? 0 : at + 1;
  if (key === "ArrowLeft") return at <= 0 ? last : at - 1;
  if (key === "PageDown") {
    const next = drawn.findIndex((d, i) => i > at && d.group !== here.group);
    return next < 0 ? last : next;
  }
  if (key === "PageUp") {
    const start = firstOf(here.group);
    return start <= 0 ? 0 : at > start ? start : firstOf(drawn[start - 1].group);
  }
  if (key !== "ArrowDown" && key !== "ArrowUp") return null;
  const down = key === "ArrowDown";
  // The nearest row in that direction, then the option on it nearest to this column.
  const beyond = drawn.map((d, i) => ({ ...d, i })).filter((d) => (down ? d.top > here.top + 1 : d.top < here.top - 1));
  if (!beyond.length) return down ? (at >= last ? 0 : at + 1) : at <= 0 ? last : at - 1;
  const row = down ? Math.min(...beyond.map((d) => d.top)) : Math.max(...beyond.map((d) => d.top));
  return beyond.filter((d) => Math.abs(d.top - row) <= 1).sort((a, b) => Math.abs(a.left - here.left) - Math.abs(b.left - here.left))[0].i;
}
