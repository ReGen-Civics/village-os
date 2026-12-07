/**
 * THE FIXES THIS CODE CARRIES (docs/FIX_DESK_SPEC.md section 8.4).
 *
 * One line is one report whose fix is in this code: the report's id, exactly as the village minted it (for example
 * `fb-1764842400000-1a2b3c4d`). A fix's own pull request adds exactly one line, for the report it fixes, and nothing
 * else in this file. A report that was reopened n times ("Not yet" said to a live fix) is entered again as
 * `<id>#<n>`, so the fix that lands after a reopening is a new line, and the line for the earlier fix never counts.
 *
 * The `fix-desk-live` job reads this list on the running village and marks a planned report live when its line is
 * here, then tells its reporters. So "live" is true exactly when the village runs code that holds the fix, on any
 * village, whoever built it, with no call to GitHub. An id belongs to the village that minted it: a line for another
 * village's report matches nothing on this one.
 *
 * `.gitattributes` gives this file `merge=union`, so two fixes that each add a line never conflict. Keep one entry
 * per line, each a plain string with a trailing comma, and never reorder or remove a line.
 */
export const FIX_DESK_LANDED: readonly string[] = [
  "fb-1796428334438-97172c20",
];
