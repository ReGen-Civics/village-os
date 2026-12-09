/**
 * YOUR AGENTS, the sheet's Agents tab (B+, the lead's pick, 8 Dec 2026). The profile holds a short summary and one
 * door; everything an agent can be given, made or revoked lives in the Macaw Nest (/nest), which every member has.
 *
 *   the summary     Claude connected or not, tokens live, yeses waiting   GET /api/me/nest/summary
 *   the whole list  everything your agents did as you, newest first: the     GET /api/agent/nest/acts, paged
 *                   first page, then Show all loads the rest in place by
 *                   following `next` until it is null (the lead, 8 Dec 2026:
 *                   "the whole list of all agent actions that their agents
 *                   have made")
 *   the door        Open the Macaw Nest
 *
 * Both reads are the Nest's own, shipped with it (#2345), so the tab and the Nest can never tell a member two
 * different things. With no agent set up (`setUp: false`) the tab says how to start, in a line, and the door does
 * the rest. A read that fails says so; a figure that did not arrive is not drawn.
 */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import { ArrowRight } from "lucide-react";
import { authToken, gameFetch } from "@/lib/gameApi";
import { EYEBROW, HINT, TILE } from "@/components/journey/look";

export const NEST_HREF = "/nest";
/** The first page, then Show all reads the rest in pages this size, the same sizes the Nest uses. */
export const FIRST_PAGE = 20;
export const ALL_PAGE = 200;

export interface NestSummary {
  setUp: boolean;
  connected: boolean;
  liveTokens: number;
  waiting: number;
}

interface Act {
  id: string;
  what: string;
  at: string;
}

type Read<T> = T | null | "failed";

async function readActs(limit: number, before: string | null): Promise<{ acts: Act[]; next: string | null }> {
  const r = await gameFetch(`/api/agent/nest/acts?limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ""}`);
  if (!r.ok) throw new Error(String(r.status));
  const d = await r.json();
  return { acts: Array.isArray(d?.acts) ? (d.acts as Act[]) : [], next: typeof d?.next === "string" ? d.next : null };
}

export default function AgentsPanel() {
  const { t, i18n } = useLingui();
  const [summary, setSummary] = useState<Read<NestSummary>>(null);
  const [acts, setActs] = useState<Read<Act[]>>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loadingAll, setLoadingAll] = useState(false);
  const [allFailed, setAllFailed] = useState(false);

  useEffect(() => {
    if (!authToken()) return;
    let live = true;
    gameFetch("/api/me/nest/summary")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        if (!live) return;
        setSummary({ setUp: d?.setUp === true, connected: d?.connected === true, liveTokens: Number(d?.liveTokens) || 0, waiting: Number(d?.waiting) || 0 });
      })
      .catch(() => live && setSummary("failed"));
    readActs(FIRST_PAGE, null)
      .then((page) => {
        if (!live) return;
        setActs(page.acts);
        setNext(page.next);
      })
      .catch(() => live && setActs("failed"));
    return () => {
      live = false;
    };
  }, []);

  /** Show all: every later page, in place, until the list says there is no more. */
  const showAll = async () => {
    setLoadingAll(true);
    setAllFailed(false);
    try {
      let cursor = next;
      while (cursor) {
        const page = await readActs(ALL_PAGE, cursor);
        setActs((have) => [...(Array.isArray(have) ? have : []), ...page.acts]);
        cursor = page.next;
        setNext(cursor);
      }
    } catch {
      setAllFailed(true);
    } finally {
      setLoadingAll(false);
    }
  };

  const when = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d);
    } catch {
      return "";
    }
  };

  const figure = (value: string, words: string, key: string) => (
    <div key={key} className={`${TILE} flex min-h-20 flex-col justify-center`}>
      <span className="font-display text-2xl leading-none text-foreground">{value}</span>
      <span className="mt-1.5 text-sm text-muted-foreground">{words}</span>
    </div>
  );

  const s = summary && summary !== "failed" ? summary : null;

  return (
    <section aria-labelledby="sheet-agents-h" className="rounded-2xl border border-dash-gold/50 bg-card p-5 shadow-sm sm:p-7" data-sheet-agents="">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={`${EYEBROW} m-0 text-dash-gold-lit`}>{t({ message: "Your agents", context: "Profile agents tab: eyebrow" })}</p>
          <h2 id="sheet-agents-h" className="m-0 mt-1 font-display text-[28px] leading-tight text-card-foreground">
            {s && !s.setUp
              ? t({ message: "No agent set up yet", context: "Profile agents tab: heading with no agent" })
              : t({ message: "What your agents do as you", context: "Profile agents tab: heading" })}
          </h2>
        </div>
        <Link
          href={NEST_HREF}
          className="jw-btn inline-flex min-h-11 items-center gap-2 rounded-xl bg-dash-gold px-4 text-sm font-semibold text-dash-gold-ink"
          data-nest-door=""
        >
          {t({ message: "Open the Macaw Nest", context: "Profile agents tab: the door to /nest" })}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {summary === "failed" ? (
        <p role="status" className={`mt-4 ${HINT}`}>{t({ message: "Your agents' summary did not load. The Macaw Nest has everything.", context: "Profile agents tab: the summary failed" })}</p>
      ) : s ? (
        s.setUp ? (
          <div className="mt-5 grid gap-2 sm:grid-cols-3" data-agents-summary="">
            {figure(
              s.connected ? t({ message: "Connected", context: "Profile agents tab: Claude is connected" }) : t({ message: "Not yet", context: "Profile agents tab: Claude is not connected" }),
              t({ message: "Claude", context: "Profile agents tab: the figure for the Claude connector" }),
              "claude",
            )}
            {figure(String(s.liveTokens), t({ message: "tokens live", context: "Profile agents tab: how many agent tokens are live" }), "tokens")}
            {figure(String(s.waiting), t({ message: "waiting for your yes", context: "Profile agents tab: how many agent drafts wait for a yes" }), "waiting")}
          </div>
        ) : (
          <p className="m-0 mt-3 max-w-2xl text-[15px] text-muted-foreground" data-agents-setup="">
            {t({ message: "Connect Claude, or make a token for another tool, in the Macaw Nest. Anything your agent would write waits there for your yes.", context: "Profile agents tab: how to start with no agent" })}
          </p>
        )
      ) : null}

      {s?.setUp ? (
        <div className="mt-6">
          <h3 className="m-0 mb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            {t({ message: "Everything your agents did, newest first", context: "Profile agents tab: the whole list of acts" })}
          </h3>
          {acts === "failed" ? (
            <p role="status" className={HINT}>{t({ message: "This list did not load. The Macaw Nest has the whole history.", context: "Profile agents tab: the acts failed" })}</p>
          ) : acts === null ? null : acts.length === 0 ? (
            <p className={HINT}>{t({ message: "Nothing yet. What your agents do as you shows here.", context: "Profile agents tab: no acts yet" })}</p>
          ) : (
            <ul className="m-0 list-none p-0" data-agents-acts="">
              {acts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-border/60 py-2.5 last:border-b-0">
                  <span className="min-w-0 break-words text-[15px] text-foreground">{a.what}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{when(a.at)}</span>
                </li>
              ))}
            </ul>
          )}
          {Array.isArray(acts) && next ? (
            <button
              type="button"
              onClick={() => void showAll()}
              disabled={loadingAll}
              className="jw-btn mt-3 inline-flex min-h-11 items-center rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-60"
              data-agents-all=""
            >
              {loadingAll
                ? t({ message: "Loading the rest…", context: "Profile agents tab: Show all, while it loads" })
                : t({ message: "Show all", context: "Profile agents tab: load the whole list of acts" })}
            </button>
          ) : null}
          {allFailed ? (
            <p role="status" className={`mt-2 ${HINT}`}>{t({ message: "The rest did not load. Try Show all again.", context: "Profile agents tab: a later page failed" })}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
