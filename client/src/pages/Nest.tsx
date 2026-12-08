/**
 * THE MACAW NEST, FOR EVERY MEMBER (the lead, 7 and 8 Dec 2026): "the macaws nest should be open to everyone to be able
 * to make their agent keys here ... and have an obvious button up top to 'make your token'", and every agent matter in
 * one place "for everyone to easily access".
 *
 * At /nest, for any signed-in member, in this order:
 *   1. Two buttons up top: Make your token (the mint, "What is it for?" first) and Connect Claude (the connector's card).
 *   2. Waiting for your yes: what your own agent asked to write (components/governance/work/AgentConfirmations.tsx).
 *   3. Your agent, unfolded: Connect Claude, your tokens with revoke, the mint, the inbox, your own key
 *      (components/YourAgentPanel.tsx, the same panel profile settings used to hold).
 *   4. What your agents did: your whole history, newest first, with Show all (GET /api/agent/nest/acts, paged); it
 *      opens on "Get your agent set up" while the member has no agent (GET /api/me/nest/summary `setUp`).
 *   5. For an admin only: the doors to the admin garden's Nest, where every agent's acts and rules are read.
 *
 * Nothing here changes who may do what: minting is the member's own act on their own account, a token's value is
 * shown once, and the admin views stay behind the admin's own door.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import { KeyRound, Plug } from "lucide-react";
import Layout from "@/components/Layout";
import { useAuth, useIsAdmin } from "@/contexts/AuthContext";
import { authToken } from "@/lib/gameApi";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, EYEBROW, H1, H2, HINT, LEDE, LINK, LINK_DOOR, TILE, WORLD } from "@/components/journey/look";
import { scrollBehavior } from "@/components/natural/scrollBehavior";
import AgentConfirmations from "@/components/governance/work/AgentConfirmations";
import YourAgentPanel from "@/components/YourAgentPanel";
import type { AgentActParts } from "@shared/agentActWords";
import { actWords } from "./nestActWords";

export const NEST_PATH = "/nest";

interface Act {
  id: string;
  kind: string;
  /** What was done, in plain words (shared/agentActWords.ts). */
  what: string;
  text: string;
  /** What it was, in parts, worded here in the reader's language (./nestActWords.ts); absent from an older server. */
  parts?: AgentActParts | null;
  at: string;
  by: { kind: "token"; name: string; prefix: string } | { kind: "connector"; name: string } | null;
}

/** The first page shows the newest; Show all loads every later page in place (the lead, 8 Dec 2026: "the whole list"). */
const FIRST_PAGE = 20;
const ALL_PAGE = 200;

/** Scroll to one of the panel's parts and put the keyboard there. */
function goTo(id: string) {
  const el = typeof document === "undefined" ? null : document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: scrollBehavior(), block: "start" }); // honours reduce motion (components/natural/scrollBehavior.ts)
  const first = el.querySelector<HTMLElement>("input, button, a, [tabindex]");
  window.setTimeout(() => first?.focus({ preventScroll: true }), 300);
}

async function readActs(limit: number, before: string | null): Promise<{ acts: Act[]; next: string | null }> {
  const token = authToken();
  const q = `limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ""}`;
  const r = await fetch(`/api/agent/nest/acts?${q}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!r.ok) throw new Error(String(r.status));
  const d = (await r.json()) as { acts?: Act[]; next?: string | null };
  return { acts: Array.isArray(d.acts) ? d.acts : [], next: typeof d.next === "string" ? d.next : null };
}

/**
 * GET YOUR AGENT SET UP (the lead, 8 Dec 2026: "if they don't have it set up then this section starts with a 'get your
 * agent set up' guide"). Shown while the member holds no live token (`setUp: false` from /api/me/nest/summary).
 */
function SetUpGuide() {
  const { t } = useLingui();
  return (
    <div className={`${TILE} space-y-3`} data-testid="nest-setup-guide">
      <h3 className="font-display text-xl text-foreground">{t({ message: "Get your agent set up", context: "the Macaw Nest: the guide for a member with no agent yet" })}</h3>
      <ol className="list-decimal space-y-2 pl-5 text-sm text-foreground">
        <li>{t({ message: "Connect Claude: add the village connector in Claude, and Claude signs you in here. There is no secret to copy.", context: "the Macaw Nest guide, step one" })}</li>
        <li>{t({ message: "Or make a token, for Claude Code or another tool that asks for one. Choose what it may do.", context: "the Macaw Nest guide, step two" })}</li>
        <li>{t({ message: "Ask your agent about your moon. Anything it would write waits here for your yes.", context: "the Macaw Nest guide, step three" })}</li>
      </ol>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className={`${BTN_PRIMARY} justify-center`} onClick={() => goTo("connect-claude")}>
          {t({ message: "Connect Claude", context: "the Macaw Nest guide: a button" })}
        </button>
        <button type="button" className={`${BTN_SECONDARY} justify-center`} onClick={() => goTo("make-your-token")}>
          {t({ message: "Make your token", context: "the Macaw Nest guide: a button" })}
        </button>
      </div>
    </div>
  );
}

function YourAgentsActs({ setUp }: { setUp: boolean | null }) {
  const { t, i18n } = useLingui();
  const [acts, setActs] = useState<Act[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingAll, setLoadingAll] = useState(false);
  useEffect(() => {
    if (!authToken()) return;
    let live = true;
    void (async () => {
      try {
        const page = await readActs(FIRST_PAGE, null);
        if (!live) return;
        setActs(page.acts);
        setNext(page.next);
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  const showAll = async () => {
    setLoadingAll(true);
    try {
      let cursor = next;
      while (cursor) {
        const page = await readActs(ALL_PAGE, cursor);
        setActs((have) => [...(have ?? []), ...page.acts]);
        cursor = page.next;
        setNext(cursor);
      }
    } catch {
      setFailed(true);
    } finally {
      setLoadingAll(false);
    }
  };
  const when = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(i18n.locale);
  };
  const byWords = (a: Act) =>
    a.by?.kind === "token"
      ? t({ message: `By your token ${a.by.name} (${a.by.prefix})`, context: "the Macaw Nest: which of your tokens did an act" })
      : a.by?.kind === "connector"
        ? t({ message: `By the connector ${a.by.name}`, context: "the Macaw Nest: which connector did an act" })
        : null;
  return (
    <section id="what-your-agents-did" aria-labelledby="nest-acts-heading" className={`${CARD} scroll-mt-24 space-y-4`}>
      <div>
        <p className={EYEBROW}>{t({ message: "Only you see this", context: "the Macaw Nest: eyebrow over what your agents did" })}</p>
        <h2 id="nest-acts-heading" className={`${H2} mt-1`}>{t({ message: "What your agents did", context: "the Macaw Nest: heading" })}</h2>
        <p className={`${HINT} mt-1`}>{t({ message: "Every change an agent made as you, every token you made and every connector you allowed, newest first.", context: "the Macaw Nest: what the list of your agents' acts holds" })}</p>
      </div>
      {setUp === false ? <SetUpGuide /> : null}
      {failed ? (
        <p className={HINT} role="status">{t({ message: "This list did not load. Reload the page to try again.", context: "the Macaw Nest: the acts list failed" })}</p>
      ) : acts === null ? (
        <p className={HINT}>{t({ message: "Reading your agents' acts.", context: "the Macaw Nest: the acts list is loading" })}</p>
      ) : acts.length === 0 ? (
        <p className={HINT} data-testid="nest-acts-empty">{t({ message: "Nothing yet. When you make a token or connect Claude, it shows here.", context: "the Macaw Nest: no acts yet" })}</p>
      ) : (
        <>
          <ul className="space-y-2" data-testid="nest-acts">
            {acts.map((a) => (
              <li key={a.id} className={`${TILE} space-y-1`}>
                <p className="break-words text-sm text-foreground">{actWords(i18n, a.parts) ?? a.what}</p>
                <p className="text-xs text-muted-foreground">
                  {when(a.at)}
                  {byWords(a) ? ` · ${byWords(a)}` : ""}
                </p>
              </li>
            ))}
          </ul>
          {next ? (
            <button type="button" className={BTN_SECONDARY} onClick={() => void showAll()} disabled={loadingAll} data-testid="nest-acts-all">
              {loadingAll
                ? t({ message: "Loading the rest…", context: "the Macaw Nest: Show all, while it loads" })
                : t({ message: "Show all", context: "the Macaw Nest: load the whole list of your agents' acts" })}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}

/** Whether this member has any agent set up yet (/api/me/nest/summary `setUp`); null until it answers. */
function useSetUp(signedIn: boolean, version: number): boolean | null {
  const [setUp, setSetUp] = useState<boolean | null>(null);
  useEffect(() => {
    const token = authToken();
    if (!signedIn || !token) return;
    let live = true;
    void (async () => {
      try {
        const r = await fetch("/api/me/nest/summary", { headers: { Authorization: `Bearer ${token}` } });
        const d = r.ok ? ((await r.json()) as { setUp?: unknown }) : null;
        if (live && d && typeof d.setUp === "boolean") setSetUp(d.setUp);
      } catch {
        /* the guide waits for an answer rather than guess */
      }
    })();
    return () => {
      live = false;
    };
  }, [signedIn, version]);
  return setUp;
}

function AdminShelves() {
  const { t } = useLingui();
  const views: Array<[string, string]> = [
    ["did", t({ message: "What every agent did", context: "the Macaw Nest, for an admin: a door to the admin view" })],
    ["agents", t({ message: "Each agent and connector", context: "the Macaw Nest, for an admin: a door to the admin view" })],
    ["may", t({ message: "What agents may do", context: "the Macaw Nest, for an admin: a door to the admin view" })],
  ];
  return (
    <section aria-labelledby="nest-admin-heading" className={`${CARD} space-y-3`} data-testid="nest-admin">
      <p className={EYEBROW}>{t({ message: "For admins", context: "the Macaw Nest: eyebrow over the admin doors" })}</p>
      <h2 id="nest-admin-heading" className={H2}>{t({ message: "The village's agents", context: "the Macaw Nest: heading over the admin doors" })}</h2>
      <ul className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-6">
        {views.map(([view, label]) => (
          <li key={view}>
            <a className={LINK_DOOR} href={`/admin?place=nest&view=${view}`}>{label}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Nest() {
  const { t } = useLingui();
  const { user, loading } = useAuth();
  const isAdmin = useIsAdmin("account-role");
  // Bumped when the panel mints or revokes a token: the guide and the list of acts read themselves again, so a
  // member who has just made their first token is not still told to get their agent set up.
  const [version, setVersion] = useState(0);
  const tokensChanged = useCallback(() => setVersion((v) => v + 1), []);
  const setUp = useSetUp(!!user, version);
  const headers = useCallback((): Record<string, string> => {
    const token = authToken();
    return token ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
  }, []);

  // Arriving at /nest#make-your-token (the admin Nest's button) or #connect-claude goes straight there.
  useEffect(() => {
    if (!user) return;
    const hash = window.location.hash.replace(/^#/, "");
    if (hash !== "make-your-token" && hash !== "connect-claude") return;
    const timer = window.setTimeout(() => goTo(hash), 400);
    return () => window.clearTimeout(timer);
  }, [user]);

  if (loading) return null;
  return (
    <Layout>
      <div className={`${WORLD} pb-32 pt-4 sm:py-10`}>
        <div className="mx-auto max-w-[900px] space-y-6 px-4 sm:px-10">
          <header className="space-y-3">
            <p className={EYEBROW}>{t({ message: "Your agents", context: "the Macaw Nest: eyebrow over the page name" })}</p>
            <h1 className={H1}>{t({ message: "The Macaw Nest", context: "the Macaw Nest: the page's name" })}</h1>
            <p className={LEDE}>{t({ message: "Make a token for your agent, connect Claude, answer what your agent asks, and see what your agents did. Nothing an agent writes for you happens until you say yes.", context: "the Macaw Nest: what the page is for" })}</p>
            {user ? (
              <div className="flex flex-col gap-3 pt-1 sm:flex-row">
                <button type="button" className={`${BTN_PRIMARY} justify-center`} onClick={() => goTo("make-your-token")} data-testid="nest-make-token">
                  <KeyRound className="h-5 w-5" aria-hidden="true" />
                  {t({ message: "Make your token", context: "the Macaw Nest: the main button up top" })}
                </button>
                <button type="button" className={`${BTN_SECONDARY} justify-center`} onClick={() => goTo("connect-claude")} data-testid="nest-connect">
                  <Plug className="h-5 w-5" aria-hidden="true" />
                  {t({ message: "Connect Claude", context: "the Macaw Nest: the second button up top" })}
                </button>
              </div>
            ) : null}
          </header>

          {user ? (
            <>
              <AgentConfirmations headers={headers} />
              <YourAgentPanel person={String(user.id)} startOpen onTokensChange={tokensChanged} />
              <YourAgentsActs key={version} setUp={setUp} />
              {isAdmin ? <AdminShelves /> : null}
            </>
          ) : (
            <div className={CARD}>
              <p className={LEDE}>{t({ message: "Sign in to make a token or connect your agent.", context: "the Macaw Nest: signed out" })}</p>
              <Link href={`/login?next=${encodeURIComponent(NEST_PATH)}`} className={`${LINK} mt-3 inline-flex min-h-11 items-center`}>
                {t({ message: "Sign in", context: "the Macaw Nest: signed out, the way in" })}
              </Link>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
