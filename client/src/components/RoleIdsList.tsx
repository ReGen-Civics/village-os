/**
 * A value that holds role ids, shown as the roles' names (the lead, 8 Dec 2026: "need this to provide human readable
 * help"). One name per line; an id no role on the chart carries reads "Unknown role" and is flagged in words, never a
 * colour alone; the ids themselves wait behind a small "ids" disclosure for the person who needs to paste one. The
 * reading is shared/roleIdsValue.ts, so every card and page that shows such a value says the same thing.
 */
import { Trans } from "@lingui/react/macro";
import type { RoleIdsView } from "@shared/roleIdsValue";

export default function RoleIdsList({ view, testId }: { view: RoleIdsView; testId?: string }) {
  const nothing = !view.anchor && !view.every && view.roles.length === 0;
  return (
    <div className="flex flex-col gap-1" data-testid={testId}>
      {nothing ? (
        <p className="text-muted-foreground">
          <Trans context="role ids shown as names, an empty value">No role named</Trans>
        </p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {view.every && (
            <li>
              <Trans context="role ids shown as names, the word all">Every role</Trans>
            </li>
          )}
          {view.anchor && (
            <li>
              <Trans context="role ids shown as names, the anchor word">Every role seated in the anchor circle</Trans>
            </li>
          )}
          {view.roles.map((r) =>
            r.name !== null ? (
              <li key={r.id} className="break-words">{r.name}</li>
            ) : (
              <li key={r.id} className="flex flex-wrap items-center gap-2" data-unknown-role={r.id}>
                <span className="font-semibold text-destructive">
                  <Trans context="role ids shown as names, an id no role on the chart has">Unknown role</Trans>
                </span>
                <span className="text-xs text-muted-foreground">
                  <Trans context="role ids shown as names, why an id is flagged">No role on the org chart has this id.</Trans>
                </span>
              </li>
            ),
          )}
        </ul>
      )}
      {view.roles.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="inline-flex min-h-11 cursor-pointer items-center">
            <Trans context="role ids shown as names, the disclosure that shows the raw ids">ids</Trans>
          </summary>
          <ul className="mt-1 flex flex-col gap-0.5 font-mono [overflow-wrap:anywhere]">
            {view.roles.map((r) => (
              <li key={r.id}>{r.id}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
