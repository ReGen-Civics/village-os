/**
 * "PICK UP WHERE YOU LEFT OFF": every proposal this reader began here and has not sent, each with the way back to it, and
 * the way to take it out of this browser. Over the open roles on the form itself, on the roles page, and on a visitor's
 * and a member's own profile.
 *
 * It reads this browser alone (unfinished.ts): an unsent proposal is nobody's but theirs, and nothing here asks the
 * server for one. With none begun it draws nothing, or the line that says to sign in for the ones it may not show.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { ArrowRight } from "lucide-react";
import { CARD_FEATURED, DOOR, HINT } from "@/components/journey/look";
import { getFormattingLocale } from "@/i18n/i18n";
import { keptForSomebody, whose } from "./draftKeyStart";
import { IkigaiStart } from "./IkigaiStart";
import { forgetFiles, KeptFiles, RemoveKept, RestoredNote, takeOut } from "./RestoredNote";
import { unfinishedOnDevice, type Unfinished } from "./unfinished";
import { useReader } from "./useReader";
import { LAST_STONE, STONES } from "./stones";

export { forgetFiles, IkigaiStart, KeptFiles, RestoredNote }; // for the form, from this same file (keptPieces.ts)

/** The form, opened on one unfinished proposal. `early` opens a role that opens later; an open role ignores it. */
export function continueHref(u: Pick<Unfinished, "roleId" | "link">): string {
  return `/propose-a-role${u.link ? `/${encodeURIComponent(u.link)}` : ""}?role=${encodeURIComponent(u.roleId)}&early=1`;
}

export interface ListProps {
  list: readonly Unfinished[];
  /** Whose list it is (draftKeyStart.ts `whose`). */
  reader: string;
  /** The roles as they are named now, over the names written with the words. */
  roles?: ReadonlyArray<{ id: string; name: string }>;
  /** On the form itself: open it in place. */
  onPick?: (roleId: string) => void;
  /** On the form itself, whether the page may hold the words too: then it is read again once they are taken out. */
  opened?: () => boolean;
  className?: string;
}

export function UnfinishedList({ list, reader, roles, onPick, opened, className = "" }: ListProps) {
  const { t } = useLingui();
  const [removed, setRemoved] = useState<string[]>([]);
  const said = useRef<HTMLParagraphElement>(null);
  // The card pressed is gone, so the cursor goes to the line that says so.
  useEffect(() => said.current?.focus(), [removed]);
  const left = list.filter((u) => !removed.includes(u.key));
  const gone = removed.length > 0 && (
    <p ref={said} tabIndex={-1} className="text-sm font-semibold text-foreground outline-none" data-removed-here="">
      {t({ message: "Removed from this browser.", context: "unfinished proposals: one was taken out of this browser" })}
    </p>
  );
  if (left.length === 0) return gone ? <div className={className}>{gone}</div> : null;
  const steps = STONES.length;
  return (
    <section aria-labelledby="unfinished-h" className={`${CARD_FEATURED} grid gap-4 ${className}`} data-unfinished-proposals="">
      <div className="grid gap-1">
        <h2 id="unfinished-h" className="font-display text-2xl leading-tight text-card-foreground">{t({ message: "Pick up where you left off", context: "unfinished proposals: the heading" })}</h2>
        <p className={HINT} data-kept-where="">
          {left.every((u) => u.kept)
            ? t({ message: "Saved on this device. We see a proposal only once you send it.", context: "unfinished proposals: where they are kept" })
            : t({ message: "Only on this open page. It goes when you close it.", context: "unfinished proposals: this browser does not keep them" })}
        </p>
        {gone}
      </div>
      <ul className="grid gap-3">
        {left.map((u) => {
          const name = roles?.find((r) => r.id === u.roleId)?.name ?? u.draft.roleName;
          const step = u.draft.reached + 1;
          const day = new Date(u.draft.savedAt).toLocaleDateString(getFormattingLocale(), { dateStyle: "medium" });
          const inside = (
            <>
              <span className="grid min-w-0 flex-1 gap-1">
                <span className="break-words font-display text-xl leading-tight">
                  {name ? t({ message: `Continue: ${name}`, context: "unfinished proposals: the way back to one, with its role" }) : t({ message: "Continue your proposal", context: "unfinished proposals: the way back to one whose role has no name here" })}
                </span>
                <span className="text-sm font-normal text-muted-foreground">{t({ message: `Step ${step} of ${steps}. Last changed ${day}.`, context: "unfinished proposals: how far one got, and when" })}</span>
              </span>
              <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
            </>
          );
          return (
            <li key={u.key} className="grid gap-1">
              {onPick ? (
                <button type="button" onClick={() => onPick(u.roleId)} className={`${DOOR} w-full py-4 text-left`} data-continue-role={u.roleId}>{inside}</button>
              ) : (
                <a href={continueHref(u)} className={`${DOOR} w-full py-4 text-left`} data-continue-role={u.roleId}>{inside}</a>
              )}
              {u.kept && (
                <span className="text-sm text-muted-foreground">
                  <RemoveKept
                    ask={t({ message: "Not yours, or already sent? Remove it from this browser", context: "unfinished proposals: under each one" })}
                    onYes={() => {
                      setRemoved((r) => [...r, u.key]);
                      void takeOut([u.roleId], u.link, reader).then(() => opened?.() && window.location.reload());
                    }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The same list on another page, from what this browser keeps for whoever is reading. */
export default function UnfinishedProposals({ className }: { className?: string }) {
  const who = useReader();
  const reader = whose(who?.email);
  const list = useMemo(() => (who ? unfinishedOnDevice(LAST_STONE, reader) : []), [!who, reader]); // eslint-disable-line react-hooks/exhaustive-deps
  if (who && !reader && list.length === 0) return keptForSomebody() ? <div className={className}><RestoredNote /></div> : null;
  return <UnfinishedList list={list} reader={reader} className={className} />;
}
