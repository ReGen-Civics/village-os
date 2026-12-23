/**
 * "PICK UP WHERE YOU LEFT OFF": every proposal somebody began here and has not sent, each with the way back to it (the
 * ops report of 23 Dec 2026: hours of writing could not be found again). Over the open roles on the form itself, on
 * the roles page, and on a visitor's and a member's own profile.
 *
 * It reads this browser alone (unfinished.ts): an unsent proposal is nobody's but theirs, and nothing here asks the
 * server for one. With none begun it draws nothing.
 */
import { useMemo } from "react";
import { useLingui } from "@lingui/react/macro";
import { ArrowRight } from "lucide-react";
import { CARD_FEATURED, DOOR, HINT } from "@/components/journey/look";
import { getFormattingLocale } from "@/i18n/i18n";
import { unfinishedOnDevice, type Unfinished } from "./unfinished";
import { LAST_STONE, STONES } from "./stones";

/** The form, opened on one unfinished proposal. */
export function continueHref(u: Pick<Unfinished, "roleId" | "link">): string {
  return `/propose-a-role${u.link ? `/${encodeURIComponent(u.link)}` : ""}?role=${encodeURIComponent(u.roleId)}`;
}

export function UnfinishedList({ list, names, onPick, className = "" }: { list: readonly Unfinished[]; /** The roles' names now, over the ones written with the words. */ names?: ReadonlyMap<string, string>; /** On the form itself: open it in place. */ onPick?: (roleId: string) => void; className?: string }) {
  const { t } = useLingui();
  const rows = list.map((u) => ({ u, name: names?.get(u.roleId) ?? u.draft.roleName ?? "" })).filter((r) => r.name);
  if (rows.length === 0) return null;
  const steps = STONES.length;
  return (
    <section aria-labelledby="unfinished-h" className={`${CARD_FEATURED} grid gap-4 ${className}`} data-unfinished-proposals="">
      <div className="grid gap-1">
        <h2 id="unfinished-h" className="font-display text-2xl leading-tight text-card-foreground">{t({ message: "Pick up where you left off", context: "unfinished proposals: the heading" })}</h2>
        <p className={HINT}>{t({ message: "Kept in this browser only. We see a proposal once you send it.", context: "unfinished proposals: where they are kept" })}</p>
      </div>
      <ul className="grid gap-3">
        {rows.map(({ u, name }) => {
          const step = u.draft.reached + 1;
          const day = new Date(u.draft.savedAt).toLocaleDateString(getFormattingLocale(), { dateStyle: "medium" });
          const inside = (
            <>
              <span className="grid min-w-0 flex-1 gap-1">
                <span className="break-words font-display text-xl leading-tight">{t({ message: `Continue: ${name}`, context: "unfinished proposals: the way back to one, with its role" })}</span>
                <span className="text-sm font-normal text-muted-foreground">{t({ message: `Step ${step} of ${steps}. Last changed ${day}.`, context: "unfinished proposals: how far one got, and when" })}</span>
              </span>
              <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
            </>
          );
          return (
            <li key={`${u.link}:${u.roleId}`}>
              {onPick ? (
                <button type="button" onClick={() => onPick(u.roleId)} className={`${DOOR} w-full py-4 text-left`} data-continue-role={u.roleId}>{inside}</button>
              ) : (
                <a href={continueHref(u)} className={`${DOOR} w-full py-4 text-left`} data-continue-role={u.roleId}>{inside}</a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The same list on another page, from what this browser keeps. */
export default function UnfinishedProposals({ className }: { className?: string }) {
  const list = useMemo(() => unfinishedOnDevice(LAST_STONE), []);
  return <UnfinishedList list={list} className={className} />;
}
