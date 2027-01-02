/**
 * THE LIST THE SAVE BAR'S NUMBER OPENS (components/SaveBar.tsx): every change waiting, under the part of the page it is
 * on, by its field, with what it was and what it is now. A press on one goes to it.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import type { ReactNode } from "react";
import type { DirtySurface } from "@/lib/unsavedChanges";

/**
 * What a field held and what it holds now, short enough for a list. A long text is cut to the words around the first
 * place the two differ, so a change in its middle still shows.
 */
export function shortly(was: string, now: string): [string, string] {
  const [a, b] = [was, now].map((v) => v.replace(/\s+/g, " ").trim());
  let same = 0;
  while (same < a.length && a[same] === b[same]) same++;
  const from = same > 40 ? a.lastIndexOf(" ", same - 16) + 1 : 0;
  const cut = (v: string) => (from ? "…" : "") + (v.length > from + 90 ? `${v.slice(from, from + 90).trimEnd()}…` : v.slice(from));
  return [a && cut(a), b && cut(b)];
}

type Find = () => Element | null | undefined;

function Row({ label, press, children }: { label: string; press?: () => void; children?: ReactNode }) {
  const words = <><span className="block font-semibold">{label}</span>{children}</>;
  return (
    <li>
      {press ? <button type="button" onClick={press} className="block min-h-11 w-full rounded-lg px-3 py-2 text-left hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-notice">{words}</button> : <div className="px-3 py-2">{words}</div>}
    </li>
  );
}

export default function SaveBarList({ id, dirty, onGo }: { id: string; dirty: DirtySurface[]; onGo: (find: Find, open?: () => void) => void }) {
  const { t } = useLingui();
  const nothing = t({ message: "empty", context: "save bar list, a field that held nothing" });
  return (
    <div id={id} data-save-bar-list="" role="group" aria-label={t({ message: "What is not saved yet", context: "save bar list" })} style={{ maxHeight: "min(45vh, calc(100vh - 17rem))" }} className="overflow-y-auto rounded-xl bg-background p-2 text-foreground">
      {dirty.map((one, i) => {
        const changes = one.changes?.() ?? [];
        const name = one.what ?? t({ message: "This section", context: "save bar, a part of the page that did not save" });
        if (!changes.length) {
          // Only a number: the row names the surface, and goes where it was last touched.
          const spot = one.trail?.find((el) => el.isConnected);
          return <ul key={i}><Row label={name} press={spot && (() => onGo(() => spot))}><span className="block text-sm text-muted-foreground">{plural(one.count, { one: "# change", other: "# changes" })}</span></Row></ul>;
        }
        return (
          <div key={i}>
            <p className="px-3 pt-2 text-sm text-muted-foreground">{name}</p>
            <ul>
              {changes.map(({ label, was, now, at, open }, j) => {
                const [before, after] = shortly(was ?? "", now ?? "");
                return (
                  <Row key={at ?? j} label={label} press={at || open ? () => onGo(() => (at ? document.getElementById(at) : null), open) : undefined}>
                    {was === undefined && now === undefined ? <span className="block text-sm text-muted-foreground"><Trans context="save bar list, a field whose words are not shown here">Changed</Trans></span> : (
                      <>
                        <span className="block break-words text-sm text-muted-foreground"><Trans context="save bar list, what a field held before">Was: {before || nothing}</Trans></span>
                        <span className="block break-words text-sm"><Trans context="save bar list, what a field holds now">Now: {after || nothing}</Trans></span>
                      </>
                    )}
                  </Row>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** The question Discard asks. Keeping comes first and holds the focus, so a second press or Enter loses nothing. */
export function SaveBarAsk({ by, quiet, loud, onKeep, onThrow }: { by: string; quiet: string; loud: string; onKeep: () => void; onThrow: () => void }) {
  return (
    <div className="flex w-full items-center gap-2 sm:w-auto" role="group" aria-labelledby={by}>
      <button type="button" autoFocus onClick={onKeep} className={`${loud} flex-1 sm:flex-none`}><Trans context="save bar, no to losing the unsaved changes">Keep them</Trans></button>
      <button type="button" onClick={onThrow} className={quiet}><Trans context="save bar, yes to losing every unsaved change">Throw away</Trans></button>
    </div>
  );
}

/** What did not land, by name, in the server's words. */
export function SaveBarTrouble({ reason, failed, away }: { reason?: string; failed?: { label: string; reason: string }[]; away?: boolean }) {
  const { t } = useLingui();
  return (
    <div role="alert" className="mt-2 rounded-lg border border-destructive bg-background px-3 py-2 text-sm text-destructive">
      {failed && failed.length > 0 ? (
        <>
          <p className="font-medium">
            {/* What went away cannot be tried again from here, so nothing says it can. */}
            {away ? plural(failed.length, { one: "# change did not save.", other: "# changes did not save." }) : plural(failed.length, { one: "# change did not save. It is still here to try again.", other: "# changes did not save. They are still here to try again." })}
          </p>
          <ul className="mt-1 list-disc pl-5">
            {failed.map((f, i) => (
              <li key={`${f.label}-${i}`}><span className="font-medium">{f.label}</span>: {f.reason}</li>
            ))}
          </ul>
        </>
      ) : (
        <p>{reason || t`That did not save. Your changes are still here.`}</p>
      )}
    </div>
  );
}
