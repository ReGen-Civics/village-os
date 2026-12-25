/**
 * The waiting role applications as rows, each a link to the application's own
 * page. Today and the Inbox both draw it (roleApplicationsWaiting.ts). A read
 * that did not load is said here, so it never passes for nobody waiting.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import type { RoleApplicationRow, RoleApplicationsRead } from "./roleApplicationsWaiting";
import { roleApplicationsSentence } from "./roleApplicationsWaiting";

export default function RoleApplicationsList({ rows, unread = 0, onRetry, heading }: { rows: RoleApplicationRow[]; unread?: RoleApplicationsRead["unread"]; onRetry?: () => void; heading?: string }) {
  const { t } = useLingui();
  if (rows.length === 0 && unread === 0) return null;
  const title = heading ?? t({ message: "Role proposals", context: "admin role applications waiting" });
  return (
    <section aria-label={title} className="rounded-xl border border-border bg-card p-4 text-card-foreground" data-role-applications-waiting={rows.length}>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      {rows.length > 0 && <p className="mt-1 text-sm text-muted-foreground">{roleApplicationsSentence(rows.length)}</p>}
      {unread > 0 && (
        <div role="alert" data-role-applications-unread={unread}>
          <p className="mt-1 text-sm text-foreground">
            {unread === 2 ? (
              <Trans context="admin role applications waiting, neither list loaded">Role proposals did not load.</Trans>
            ) : (
              <Trans context="admin role applications waiting, one of the two lists did not load">Some role proposals did not load, so more may be waiting.</Trans>
            )}
          </p>
          {onRetry && (
            <button type="button" onClick={onRetry} className="mt-2 inline-flex min-h-[44px] items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Trans context="admin role applications waiting, read the lists again">Try again</Trans>
            </button>
          )}
        </div>
      )}
      {rows.length > 0 && <ul className="mt-3 space-y-2">
        {rows.map((row) => (
          <li key={row.id}>
            <a
              href={row.href}
              data-role-application-row={row.id}
              className="flex min-h-[44px] w-full flex-col items-start rounded-xl border border-border bg-card px-3 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="text-base font-medium text-foreground">{row.who}</span>
              <span className="text-sm text-foreground">{row.role}</span>
              <span className="text-sm text-muted-foreground">{row.when} · {row.status}</span>
              <span className="text-sm font-medium text-teal-deep underline underline-offset-2">
                {t({ message: "Open the role proposal", context: "admin role applications waiting" })}
              </span>
            </a>
          </li>
        ))}
      </ul>}
    </section>
  );
}
