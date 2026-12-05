/**
 * WHO HELPED (docs/FIX_DESK_SPEC.md section 7a, the tracking half), the Fixes & features view's second face, at
 * `&show=helpers`. Rye, 4 Dec 2026: "Also we want to track who's giving fixes/feature requests and which ones are
 * accepted so that we can give them tokens for helping evolve it."
 *
 * It shows what the desk already keeps, read by `GET /api/admin/feedback/helpers` over every report: per person, how
 * many they sent, and how many were accepted, went live, they said are fixed, repeated something accepted, or were
 * declined. The server's order (live, then accepted, then also reported, then name); nothing is re-sorted here.
 *
 * It moves no value and offers no button to: thanking people in tokens waits for the founder's own rules (7a, "Thanks
 * in tokens"), so one calm line says so. No download either: Admin has no shared helper for one (see the report).
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { useCallback, useEffect, useState } from "react";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { gardenRead, ReadLine, type GardenRead } from "@/components/admin/gardenMount/gardenRead";
import { BTN_SECONDARY, HINT } from "@/components/journey/look";

export interface Helper {
  userId: string | null;
  name: string | null;
  sent: number;
  accepted: number;
  live: number;
  confirmed: number;
  alsoReported: number;
  declined: number;
  lastAt: string | null;
  /** What they have been sent in thanks for fixes, per token (the Store's "Thanks for fixes"). */
  thanked: Array<{ token: string; amount: number }>;
}

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);

/** The route's answer, or null when it is not one (a failed read is never drawn as nobody). */
export function readHelpers(body: unknown): Helper[] | null {
  const people = (body as { people?: unknown } | null)?.people;
  if (!Array.isArray(people)) return null;
  return people.flatMap((x): Helper[] => {
    const p = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
    if (!p) return [];
    return [{
      userId: typeof p.userId === "string" ? p.userId : null,
      name: typeof p.name === "string" && p.name.trim() ? p.name : null,
      sent: num(p.sent),
      accepted: num(p.accepted),
      live: num(p.live),
      confirmed: num(p.confirmed),
      alsoReported: num(p.alsoReported),
      declined: num(p.declined),
      lastAt: typeof p.lastAt === "string" ? p.lastAt : null,
      thanked: Array.isArray(p.thanked)
        ? p.thanked.flatMap((x: unknown) => (x && typeof x === "object" && typeof (x as { token?: unknown }).token === "string" ? [{ token: (x as { token: string }).token, amount: num((x as { amount?: unknown }).amount) }] : []))
        : [],
    }];
  });
}

const COUNTS = ["sent", "accepted", "live", "confirmed", "alsoReported", "declined"] as const;
type Count = (typeof COUNTS)[number];

export default function FixHelpers({ token }: { token: string }) {
  const { t } = useLingui();
  const [read, setRead] = useState<GardenRead<Helper[]>>({ phase: "loading" });
  const load = useCallback(async () => {
    setRead(await gardenRead(`${API_BASE}/admin/feedback/helpers`, authHeaders(token), readHelpers));
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);

  const heading: Record<Count, string> = {
    sent: t({ message: "Sent", context: "the Fire, who helped: a column, reports sent" }),
    accepted: t({ message: "Accepted", context: "the Fire, who helped: a column, reports accepted" }),
    live: t({ message: "Live", context: "the Fire, who helped: a column, fixes live" }),
    confirmed: t({ message: "Said it is fixed", context: "the Fire, who helped: a column, reports they said are fixed" }),
    alsoReported: t({ message: "Also reported", context: "the Fire, who helped: a column, repeats of an accepted report" }),
    declined: t({ message: "Declined", context: "the Fire, who helped: a column, reports declined" }),
  };
  const who = (h: Helper): string =>
    h.userId === null
      ? t({ message: "Not signed in", context: "the Fire, who helped: the reports nobody signed" })
      : h.name ?? t({ message: "No name on the account", context: "the Fire, who helped: an account with no name" });
  const last = (h: Helper): string => {
    const at = h.lastAt ? Date.parse(h.lastAt) : NaN;
    return Number.isFinite(at) ? new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  };
  const people = read.phase === "ready" ? read.data : null;
  const thanked = (h: Helper): string => h.thanked.map((x) => `${x.amount} ${x.token}`).join(", ");

  return (
    <section className="fx-helpers" data-fixes-helpers="" aria-labelledby="fx-helpers-title">
      <h3 id="fx-helpers-title" className="fx-section-head">
        <Trans context="the Fire, who helped: the face's heading">Who helped</Trans>
      </h3>
      <p className="fx-relay-lead">
        <Trans context="the Fire, who helped: the plain lead">Who sent the reports this village acted on. Only admins see this.</Trans>
      </p>
      <p className={HINT} data-fixes-thanks-later="">
        <Trans context="the Fire, who helped: where thanks are sent">Thanks for fixes are sent from the Store, under Thanks for fixes.</Trans>
      </p>
      {read.phase === "loading" ? (
        <p className={HINT}>
          <Trans context="the Fire, who helped: loading">Loading who helped...</Trans>
        </p>
      ) : read.phase === "refused" ? (
        <p className="fx-calm" data-fixes-closed="">
          <Trans context="the Fire, fixes board: closed to this reader, in plain words">
            Only an admin of this village can read these reports, because they hold people's own words and pictures. If you need to see them, ask a founder.
          </Trans>
        </p>
      ) : (
        <ReadLine read={read} thing={t({ message: "Who helped", context: "the Fire, who helped: what failed to load" })} onRetry={() => void load()} className="fx-calm" retryClassName={BTN_SECONDARY} />
      )}
      {people && people.length === 0 ? (
        <p className="fx-calm" data-fixes-helpers-empty="">
          <Trans context="the Fire, who helped: no reports yet">Nobody has sent a report yet. When people do, you will see here who sent them and what came of each.</Trans>
        </p>
      ) : null}
      {people && people.length > 0 ? (
        <>
          <div className="fx-helpers-wide">
            <table className="fx-table" data-fixes-helpers-table="">
              <thead>
                <tr>
                  <th scope="col">
                    <Trans context="the Fire, who helped: the column of names">Who</Trans>
                  </th>
                  {COUNTS.map((c) => (
                    <th key={c} scope="col" className="fx-num">
                      {heading[c]}
                    </th>
                  ))}
                  <th scope="col">
                    <Trans context="the Fire, who helped: the column of what each was sent in thanks">Thanked</Trans>
                  </th>
                  <th scope="col">
                    <Trans context="the Fire, who helped: the column of the last report's date">Last sent</Trans>
                  </th>
                </tr>
              </thead>
              <tbody>
                {people.map((h, i) => (
                  <tr key={h.userId ?? `unsigned-${i}`} data-fixes-helper={h.userId ?? "unsigned"}>
                    <th scope="row">{who(h)}</th>
                    {COUNTS.map((c) => (
                      <td key={c} className="fx-num" data-count={c}>
                        {h[c]}
                      </td>
                    ))}
                    <td data-count="thanked">{thanked(h)}</td>
                    <td>{last(h)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="fx-helpers-narrow" aria-label={t({ message: "Who helped", context: "the Fire, who helped: what failed to load" })}>
            {people.map((h, i) => (
              <li key={h.userId ?? `unsigned-${i}`} className="fx-helper-card" data-fixes-helper-card={h.userId ?? "unsigned"}>
                <p className="fx-face-title">{who(h)}</p>
                <dl className="fx-helper-counts">
                  {COUNTS.map((c) => (
                    <div key={c}>
                      <dt>{heading[c]}</dt>
                      <dd>{h[c]}</dd>
                    </div>
                  ))}
                </dl>
                {thanked(h) ? (
                  <p className="fx-face-line">
                    <Trans context="the Fire, who helped: on a phone, what they were sent in thanks">Thanked {thanked(h)}</Trans>
                  </p>
                ) : null}
                {last(h) ? (
                  <p className="fx-face-line">
                    <Trans context="the Fire, who helped: on a phone, the last report's date">Last sent {last(h)}</Trans>
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
