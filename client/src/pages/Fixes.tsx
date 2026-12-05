/**
 * /fixes: WHAT PEOPLE'S REPORTS CHANGED (docs/FIX_DESK_SPEC.md section 7d).
 *
 * Rye, 4 Dec 2026: "everyday regular users will be using this game and giving feedback and helping co-create it." This
 * is where they see that it mattered: every fix and feature live on this village, newest first, in the judge's own
 * short words, with how many people reported it, and the first names of only those who chose to be named ("Show my
 * name beside fixes I reported", in Your reports). A fix in a careful area (money, sign-in, members' details) says so
 * and keeps its detail private.
 *
 * For signed-in people: a visitor gets the house's sign-in card. Read from `GET /api/feedback/changes`
 * (server/routes/fixDeskChanges.ts), a page at a time, with "Show older fixes" for the next. Its own lazy chunk.
 */
import { useCallback, useEffect, useState } from "react";
import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import Layout from "@/components/Layout";
import { SignInToSee } from "@/components/modules/ModuleGate";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, EYEBROW, H1, HINT, LEDE, NOTE, WORLD } from "@/components/journey/look";
import { useAuth } from "@/contexts/AuthContext";
import { gameFetch } from "@/lib/gameApi";
import { openGuideFeedback } from "@/lib/guideFeedback";
import { readChanges, SHOW_NAME_CHANGED, type ChangeItem } from "@shared/fixDeskChanges";

type Load = { phase: "loading" } | { phase: "out" } | { phase: "failed" } | { phase: "ok"; items: ChangeItem[]; older: string | null };

/** Read a page; `older` reads the page after that cursor. */
async function readPage(older: string | null): Promise<Load> {
  try {
    const r = await gameFetch(`/api/feedback/changes${older ? `?older=${encodeURIComponent(older)}` : ""}`);
    if (r.status === 401 || r.status === 403) return { phase: "out" };
    const answer = r.ok ? readChanges(await r.json().catch(() => null)) : null;
    return answer ? { phase: "ok", items: answer.items, older: answer.older } : { phase: "failed" };
  } catch {
    return { phase: "failed" };
  }
}

/** "Ana, Ben and Cy", in the reader's language where the browser knows how; plain commas where it does not. */
function joinNames(names: readonly string[], locale: string): string {
  try {
    return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}

/** One fix, as a member reads it. */
function Fix({ item }: { item: ChangeItem }) {
  const { t, i18n } = useLingui();
  const d = new Date(item.liveAt);
  const day = Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(i18n.locale, { year: "numeric", month: "long", day: "numeric" });
  const feature = item.kind === "idea";
  const title = item.guarded
    ? feature
      ? t({ message: "A change in a careful part of the village", context: "fixes page: a feature in money, sign-in or members' details, its detail kept private" })
      : t({ message: "A fix in a careful part of the village", context: "fixes page: a fix in money, sign-in or members' details, its detail kept private" })
    : item.title ??
      (feature
        ? t({ message: "A feature people asked for", context: "fixes page: a live feature with no words to show" })
        : t({ message: "A fix people asked for", context: "fixes page: a live fix with no words to show" }));
  const rest = Math.max(0, item.people - item.names.length);
  // "Ana, Ben and Cy" when they are everyone; "Ana, Ben and 3 others" when more people reported it.
  const list = rest === 0 ? joinNames(item.names, i18n.locale) : item.names.join(", ");
  const who =
    item.names.length === 0
      ? t({ message: plural(item.people, { one: "One person reported this", other: "# people reported this" }), context: "fixes page: how many people reported a fix, none of them named" })
      : rest === 0
        ? t({ message: `Reported by ${list}`, context: "fixes page: the people who chose to be named beside a fix, and nobody else reported it" })
        : t({ message: plural(rest, { one: `Reported by ${list} and one other person`, other: `Reported by ${list} and # others` }), context: "fixes page: the people who chose to be named beside a fix, and how many others" });
  return (
    <li className={`${CARD} space-y-2`} data-fix={item.id}>
      <p className="flex flex-wrap items-center gap-2">
        <span className={CHIP_SOFT}>{feature ? t({ message: "A new feature", context: "fixes page: the kind, a feature" }) : t({ message: "A fix", context: "fixes page: the kind, a fix" })}</span>
        <span className={HINT}>
          <Trans context="fixes page: when a fix went live, then a date">
            Live since <time dateTime={item.liveAt}>{day}</time>
          </Trans>
        </span>
      </p>
      <h2 className="font-display text-xl leading-snug text-card-foreground">{title}</h2>
      {item.guarded ? (
        <p className={HINT} data-fix-guarded="">
          {t({ message: "It touched money, signing in or members' details, so how it worked stays private.", context: "fixes page: why a careful fix shows no detail" })}
        </p>
      ) : null}
      <p className={NOTE}>{who}</p>
    </li>
  );
}

/** Nothing live yet: plain and kind, with the way to send the first one. */
function Empty() {
  return (
    <div className={`${CARD} space-y-3`} data-fixes-empty="">
      <p className="font-display text-xl text-card-foreground">
        <Trans context="fixes page: the empty state's first line">Nothing has gone live from people's reports yet.</Trans>
      </p>
      <p className={NOTE}>
        <Trans context="fixes page: the empty state">When something on this site is broken or could be better, tell us. Each fix that goes live shows here, with how many people asked for it.</Trans>
      </p>
      <button type="button" onClick={openGuideFeedback} className={BTN_PRIMARY}>
        <Trans context="fixes page: opens the Fixes & features form">Tell us about a fix or a feature</Trans>
      </button>
    </div>
  );
}

export default function Fixes() {
  const { t } = useLingui();
  const { user, loading } = useAuth();
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const [more, setMore] = useState<"idle" | "busy" | "failed">("idle");

  const read = useCallback(() => {
    setLoad({ phase: "loading" });
    void readPage(null).then(setLoad);
  }, []);
  useEffect(() => {
    if (user) read();
  }, [user, read]);
  // The name switch in Your reports saved: read again, so the reader's own name appears or goes without a reload.
  useEffect(() => {
    if (!user) return;
    const again = () => void readPage(null).then(setLoad);
    window.addEventListener(SHOW_NAME_CHANGED, again);
    return () => window.removeEventListener(SHOW_NAME_CHANGED, again);
  }, [user]);

  const name = t({ message: "What people's reports changed", context: "fixes page: the title" });
  if (!loading && (!user || load.phase === "out")) {
    return <SignInToSee name={name} behind={t({ message: "Every fix and feature that went live because someone reported it.", context: "fixes page: the sign-in card's line" })} />;
  }

  const older = async () => {
    if (load.phase !== "ok" || !load.older) return;
    setMore("busy");
    const next = await readPage(load.older);
    if (next.phase !== "ok") return setMore("failed");
    setMore("idle");
    setLoad({ phase: "ok", items: [...load.items, ...next.items.filter((i) => !load.items.some((x) => x.id === i.id))], older: next.older });
  };

  return (
    <Layout>
      <div className={WORLD}>
        <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:py-12">
          <header className="space-y-2">
            <p className={EYEBROW}>
              <Trans context="fixes page: the eyebrow">Fixes & features</Trans>
            </p>
            <h1 className={H1}>{name}</h1>
            <p className={LEDE}>
              <Trans context="fixes page: the lede">Every fix and feature here is live in the village because someone took the time to report it. Thank you to everyone who did.</Trans>
            </p>
          </header>
          {load.phase === "loading" || loading ? (
            <BreathingLoader label={t({ message: "Gathering the fixes", context: "fixes page: while the list loads" })} />
          ) : load.phase === "failed" ? (
            <div className={`${CARD} space-y-3`} role="alert">
              <p className="text-base text-foreground">
                <Trans context="fixes page: the list did not load">The fixes could not be read just now.</Trans>
              </p>
              <button type="button" className={BTN_SECONDARY} onClick={read}>
                <Trans context="fixes page: read the list again">Try again</Trans>
              </button>
            </div>
          ) : load.phase === "ok" && load.items.length === 0 ? (
            <Empty />
          ) : load.phase === "ok" ? (
            <>
              <ul className="grid list-none gap-4 p-0" aria-label={name}>
                {load.items.map((item) => (
                  <Fix key={item.id} item={item} />
                ))}
              </ul>
              {load.older ? (
                <div className="space-y-2">
                  <button type="button" className={BTN_SECONDARY} disabled={more === "busy"} onClick={() => void older()}>
                    <Trans context="fixes page: reads the next, older page of fixes">Show older fixes</Trans>
                  </button>
                  {more === "failed" ? (
                    <p role="alert" className={HINT}>
                      <Trans context="fixes page: the older fixes did not load">The older fixes could not be read just now. Try again.</Trans>
                    </p>
                  ) : null}
                </div>
              ) : null}
              <p className={HINT}>
                <Trans context="fixes page: how a name comes to show beside a fix">A name shows beside a fix only when that person chose it, in Your reports. Everyone else is counted, never named.</Trans>
              </p>
            </>
          ) : null}
        </div>
      </div>
    </Layout>
  );
}
