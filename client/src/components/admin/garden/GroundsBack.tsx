/**
 * THE WAY BACK TO THE GROUNDS, the same on every place (the lead, 1 Dec 2026: "the button back to the grounds should be
 * more obvious with an <- showing going back and maybe make it a solid different color than other buttons and in the
 * corner in all the places the same to make it easy to go back").
 *
 * One control, drawn by both homes of a place (gardenMount/AdminGardenShell.tsx for an admin, MemberGarden.tsx for a
 * member): an arrow and "The grounds", in a solid fill no other button uses (`--garden-way`, the garden's living green;
 * gardenTokens.test.ts measures its words on it), first in the place's section so it is the first stop for the keyboard,
 * and in that section's top-left corner at every width. It never moves with the place's own row.
 *
 * A button where the host moves the page itself (`onHome`), a link where the address is the way (`href`).
 */
import { Trans, useLingui } from "@lingui/react/macro";

export const GROUNDS_BACK = "gd-back";

export default function GroundsBack({ arrow = false, ...props }: ({ onHome: () => void } | { href: string }) & { /** The arrow alone, for a phone's one-row header: the same solid fill, a finger square, its name read aloud. */ arrow?: boolean }) {
  const { t } = useLingui();
  const label = t({ message: "Back to the grounds", context: "garden, the way back from any place: its name for a screen reader" });
  const inner = (
    <>
      <span aria-hidden="true" className="gd-back-arrow">
        {"←"}
      </span>
      {arrow ? null : (
        <span>
          <Trans context="garden, the way back from any place">The grounds</Trans>
        </span>
      )}
    </>
  );
  return "href" in props ? (
    <a href={props.href} className={GROUNDS_BACK} data-arrow={arrow ? "" : undefined} aria-label={label} data-garden-home-door="">
      {inner}
    </a>
  ) : (
    <button type="button" onClick={props.onHome} className={GROUNDS_BACK} data-arrow={arrow ? "" : undefined} aria-label={label} data-garden-home-door="">
      {inner}
    </button>
  );
}
