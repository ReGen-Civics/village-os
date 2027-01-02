/**
 * Tokens (S35): every token the member holds, the buy-only exchange, and a
 * READ-ONLY window to Hypha-governed holdings (a deep link — this platform
 * never moves what Hypha governs). Buying rides the same trio as stays.
 *
 * Named "Wallet" until the nav regroup. Two things carried that one word: this
 * page, and /api/wallet, which is the on-chain ADDRESS binding behind
 * OnchainCard. The page is the village's token economy, so it took the plainer
 * name; "Wallet" now means one member's own holdings and lives on the profile.
 * The component and the /wallet route keep their old names on purpose, because
 * Stripe return URLs and order notifications in server/index.ts point at them.
 *
 * ONE PAGE CALLED WALLET (the lead, 25 Nov 2026: "make it the same page and call
 * it wallet, exchanging should be done in the wallet"). The page is "Wallet"
 * again, /wallet is its address, and /tokens, the Exchange's old address,
 * redirects here with its query and hash kept. Nothing about the exchange moved:
 * it is still buy-only, recognition tokens still never buy or swap, swapping
 * still waits on the legal card, and every movement still goes through the ledger.
 */
import { ContributionWord, useShareNames } from "@/components/ContributionWord";
import { CONTRIBUTION_MIRROR_SLUG, CONTRIBUTION_TOKEN_SLUG } from "@shared/contributionToken";
import Layout from "@/components/Layout";
import ModuleGate from "@/components/modules/ModuleGate";
import SwapCard from "@/components/SwapCard";
import RedemptionPanel from "@/components/RedemptionPanel";
import RedemptionQueue from "@/components/RedemptionQueue";
import { lazy, Suspense, useEffect, useState } from "react";
import { useModule, useModules, useHypha } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import { authToken, useGameConfig } from "@/lib/gameApi";
import { useTokenName, useTokensWord } from "@/hooks/useTokenNames";
import { formatMoney } from "@shared/money";
import { useTokenNameMap } from "@/hooks/useTokenNameFor";
import { CreditCard, ExternalLink, ReceiptText, Wallet as WalletIcon } from "lucide-react";
import { SeedPod } from "@/components/sacred/living";
import { ExamplesBanner } from "@/components/ExamplesBanner";
import { ExampleRefusal, readRefusal } from "@/components/ExampleRefusal";
import InfoTip from "@/components/InfoTip";
import { decimalsOf, formatTokenAmount } from "@/lib/tokenAmount";
import { failureWords } from "@/lib/failureWords";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";

/**
 * The one truth every token shares, behind a balance row: the ledger.
 *
 * It used to match the slug against three platform families and say what
 * each token DOES ("Thanks for work, never pay", "Nights at the village,
 * earned through work exchange", "The Material Library's deposit token").
 * Every village designs its own rules for its tokens, and the 2026-10-22
 * ruling is that no shipped sentence says what a token does (readiness R084),
 * so the row names the token and this says only where its movements live.
 */

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
};

/** The exchange charges in US dollars (Stripe is sent `usd`), so a price is shown in the currency it is charged in. */
const usd = (minor: number) => formatMoney(Number(minor || 0), "USD");

// An order's stored status stays English (the server's key); the line shows its words.
const ORDER_STATUS_WORD: Record<string, MessageDescriptor> = {
  pending: msg({ message: "pending", context: "wallet, an order line, status of an order still waiting" }),
  paid: msg({ message: "paid", context: "wallet, an order line, status of an order that was paid" }),
  disputed: msg({ message: "disputed", context: "wallet, an order line, status of an order under dispute" }),
  reversed: msg({ message: "reversed", context: "wallet, an order line, status of an order that was reversed" }),
  cancelled: msg({ message: "cancelled", context: "wallet, an order line, status of an order that was cancelled" }),
};
const orderStatusWord = (status: string): string => (ORDER_STATUS_WORD[status] ? i18n._(ORDER_STATUS_WORD[status]) : status);

// Its own file, fetched after the page: most villages never open the bridge.
const HyphaBridgeCard = lazy(() => import("@/components/hypha/HyphaBridgeCard"));
const MyLinesCheck = lazy(() => import("@/components/hypha/MyLinesCheck"));

export default function Wallet() {
  const { t } = useLingui();
  const shareNames = useShareNames();
  const tokenName = useTokenName("Recognition"); // i18n-ok: token kind key
  const tokensWord = useTokensWord();
  // Every registry name by slug (R084), for a token an order names that the
  // member no longer holds, which `mine.tokenNames` cannot carry.
  const registryNames = useTokenNameMap();
  const modules = useModules();
  const exchangeModule = useModule("exchange");
  // Redemption is its own module (ruling 22). Read above the early return
  // below, so the hook count never changes when the catalogue loads.
  const redemptionModule = useModule("redemption");
  const hypha = useHypha();
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // The refusal, keyed to the listing. Declared with the other state, ABOVE
  // the early return below: a hook after a conditional return changes the
  // hook count between renders the moment the module catalogue loads.
  const [refusedSlug, setRefusedSlug] = useState<{ slug: string; message: string } | null>(null);

  // "Loading", "loaded and genuinely empty" and "the request failed" are
  // three different facts. Collapsing them made a 500 or a dropped connection
  // render as "Nothing yet" — telling a member who holds tokens that they
  // hold none, in the one place they come to check.
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  /*
   * WHICH RUNG OPENS BUYING, FROM THE VILLAGE AND NEVER FROM THIS FILE.
   *
   * `progression.unlock.exchange.buy` is an open-ring dial: any member may put
   * it on a ballot, and moving it to Co-Creator or to "none" is a decision the
   * village makes. This caption used to read "Buying opens at the member
   * stage" as a literal, so a village that moved the rung published a rule it
   * had voted against. `GET /api/game/rules` is the whitelist that exists for
   * exactly this ("so the UI can render the game's actual rules"), it is
   * anonymous, and it already carried the quest cap mode.
   *
   * NULL UNTIL IT ARRIVES, and the caption says less while it is null. An
   * absent payload is not the same fact as a rung of "none", and a page that
   * printed a stage name it had not yet been told would be back to guessing.
   */
  const [rules, setRules] = useState<{ exchange?: { buyOpensAt?: string } } | null>(null);
  const cfg = useGameConfig();

  const load = () => {
    setStatus("loading");
    fetch("/api/exchange", { headers: headers() })
      .then((r) => {
        if (!r.ok) throw new Error(`exchange ${r.status}`);
        return r.json();
      })
      .then((d) => {
        setData(d);
        setStatus("ready");
      })
      .catch(() => setStatus("failed"));
  };
  useEffect(() => {
    let alive = true;
    fetch("/api/game/rules")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d) setRules(d); })
      .catch(() => { /* the caption falls back to saying less, never to a literal */ });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (exchangeModule) load();
    const q = new URLSearchParams(window.location.search).get("purchase");
    if (q === "success") setNotice(t({ message: "Payment received. Your tokens usually arrive within seconds.", context: "wallet, notice after paying for tokens" }));
    if (q === "cancelled") setNotice(t({ message: "Checkout cancelled. Nothing was charged.", context: "wallet, notice after cancelling checkout" }));
  }, [exchangeModule?.id]);

  if (modules.loaded && !exchangeModule) return <ModuleGate moduleId="exchange" name="Wallet" />;

  const buy = (slug: string) => {
    setError(""); setRefusedSlug(null);
    fetch("/api/exchange/buy", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ tokenSlug: slug, quantity: qty[slug] ?? 1 }),
    })
      .then(async (r) => {
        const { ok, data: d, refusal } = await readRefusal(r);
        if (refusal) { setRefusedSlug({ slug, message: refusal }); return; }
        if (!ok) throw new Error(d?.error || t({ message: "Checkout didn't start. Try again.", context: "wallet, error when checkout would not start" }));
        window.location.href = d.url;
      })
      .catch((e) => setError(failureWords(e)));
  };

  const balances: Record<string, number> = data?.mine?.balances ?? {};
  /*
   * The village's own word for each token, from the registry, read live on
   * every request. The slug is history's identity and never changes, so it is
   * the wrong thing to show a member: a village that renamed its currency saw
   * the old machine name here. Falls back to the slug for a token with no
   * registry row, which is a drift worth seeing.
   */
  const tokenNames: Record<string, string> = data?.mine?.tokenNames ?? {};
  /*
   * And the SCALE of each. `mine.balances` is `token_balances.balance`
   * verbatim, which is an INT of MINOR units: Village Voice carries decimals
   * 3, so a member who earned 10 arrives here as 10000. This page printed that
   * number while the Standing chip on their own profile, off the same ledger
   * through `loadStanding`, said 10. The wallet is the one they believe.
   *
   * Absent map means every token is whole, which is the safe reading and not
   * the true one since the 2026-09-04 scale ruling: four of the seven tokens
   * carry two decimals now. See client/src/lib/tokenAmount.ts.
   */
  const tokenDecimals: Record<string, number> = data?.mine?.tokenDecimals ?? {};
  /*
   * The caption under a listing a member cannot buy yet. Three facts, three
   * sentences: the rung has not arrived, the village opened buying by role
   * alone, or buying opens at a named rung. `gateLabel` in lib/questBoard.ts
   * words a quest's own stage gate the same way, down to the capitalised
   * stage name off the live config.
   */
  const buyRung = rules?.exchange?.buyOpensAt ?? null;
  const buyOpensCaption =
    buyRung === null
      ? t({ message: "Buying is not open to you yet", context: "wallet, caption by the buy button" })
      : buyRung === "none"
        ? t({ message: "Buying opens by role here, never by stage", context: "wallet, caption by the buy button" })
        : t({ message: `Buying opens at ${(cfg?.stages ?? []).find((s) => s.id === buyRung)?.name ?? buyRung}`, context: "wallet, caption by the buy button: the stage that opens buying" });

  /**
   * ONE QUANTITY ON A RECEIPT, in the village's own word for the token.
   *
   * The slug is history's identity and a machine name. Every other line on
   * this page already says "Village Voice"; the receipts said "village-voice",
   * so the one place a member goes to check what happened was the one place
   * that named things differently.
   *
   * THE QUANTITY STAYS IN LEDGER UNITS, DELIBERATELY, and that is the harder
   * half. `exchange_orders.quantity` and `pay_quantity` go into the ledger as
   * the transfer amount, so they are MINOR units like the balance grid a
   * hundred lines above. Dividing them HERE alone would have made this page
   * contradict itself in three directions at once:
   *
   *   - SwapCard prints the same order back as a receipt banner the moment it
   *     lands, from `payQuantity`/`receiveQuantity`, raw.
   *   - Its quote sentence is composed on the server
   *     (`quoteSwap` in server/lib/exchange.ts) with raw quantities in it, and
   *     that sentence is the text a member consents to.
   *   - The "How many" box beside it, and the Buy quantity box above, post
   *     ledger units. A member who typed 1 would read a receipt saying 0.01.
   *
   * That last one is exactly the failure the send card shipped and had to be
   * fixed for: a surface that divides at the display and not at the input is
   * WORSE than one that divides at neither, because both-raw at least agree.
   * The exchange is all-raw and therefore agrees with itself end to end today.
   *
   * Making it read in human units is a units pass over the exchange, not a
   * render fix: `price_minor_each` is a price PER MINOR UNIT, and the ceiling
   * that makes A->B->A unprofitable is proved over whole minor units. Six of
   * the seven tokens sit at decimals 0 (drizzle/0126), and nothing decimal is
   * swappable, so nothing on this page is wrong today. It goes wrong the day
   * Village Credits moves to 2 (docs/ECONOMICS.md section 11), and it goes
   * wrong on the server first: that is why the ruling tells the economics
   * session to do the caller sweep and the display pass BEFORE the column.
   */
  // The contribution token and its Hypha mirror read by the village's own word (the lead, 19 Nov 2026).
  const contributionSlug = (slug: string) => slug === CONTRIBUTION_TOKEN_SLUG || slug === CONTRIBUTION_MIRROR_SLUG;
  const tokenOf = (slug: string): string => (contributionSlug(slug) ? shareNames.equity : (tokenNames[slug] ?? registryNames[slug] ?? slug));

  return (
    <Layout>
      <section className="py-12 bg-gradient-to-b from-teal-deep/5 to-background">
        <div className="container text-center">
          <h1 className="font-display text-4xl font-bold text-foreground mb-3"><Trans context="Wallet, h1">Wallet</Trans></h1>
          {/* R47: the Trail line leads. It used to define three token words
              in tooltips, by what each one does; it names the umbrella word
              now (R084, the 2026-10-22 token ruling). The roots line is the
              Lore, last and quiet. */}
          <p className="text-muted-foreground max-w-xl mx-auto">
            <Trans context="Wallet, p">Buy {tokensWord} and check your balances. Everything you hold shows here and on{" "}
            <a href="/profile#wallet" className="text-teal-deep font-medium hover:underline">your profile</a>.
          </Trans></p>
          <ExamplesBanner moduleId="exchange" noun="listing" />
          <p className="mt-2 text-sm italic text-muted-foreground max-w-xl mx-auto">
            <Trans context="Wallet, p">One room, one ledger: every token the village lives by leaves its
            thread here, the way roots share water under a forest floor.
          </Trans></p>
        </div>
      </section>

      <section className="py-8 bg-background">
        <div className="container max-w-2xl space-y-6">
          {notice && <p role="status" className="text-sm text-teal-deep bg-teal-deep/10 rounded-lg px-4 py-2.5">{notice}</p>}
          {error && <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2.5">{error}</p>}

          {user && (
            <div className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-center gap-2 mb-3">
                <WalletIcon className="w-4 h-4 text-teal-deep" />
                <p className="font-semibold text-foreground text-sm"><Trans context="Wallet, p">Your balances</Trans></p>
              </div>
              {status === "loading" ? (
                <p className="text-sm text-muted-foreground"><Trans context="Wallet, p">Loading your balances…</Trans></p>
              ) : status === "failed" ? (
                <p className="text-sm text-muted-foreground">
                  <Trans context="wallet, when balances would not load">Your balances didn't load.</Trans>{" "}
                  <button type="button" onClick={load} className="text-teal-deep font-medium hover:underline">
                    <Trans context="Wallet, button">Retry
                  </Trans></button>
                </p>
              ) : Object.keys(balances).length === 0 ? (
                <p className="text-sm text-muted-foreground"><Trans context="Wallet, p">No balances yet.</Trans></p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {Object.entries(balances).map(([slug, bal]) => (
                    <div key={slug} className="border border-border rounded-lg px-3 py-2">
                      <p className={`text-lg font-bold ${Number(bal) < 0 ? "text-red-600" : "text-foreground"}`}>
                        {formatTokenAmount(Number(bal), decimalsOf(tokenDecimals, slug))}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {/* The contribution token's name already carries its own tip (ContributionWord.tsx), and a tip never holds another. */}
                        {contributionSlug(slug) ? <ContributionWord short /> : <InfoTip tip={t({ message: "A village token. Every movement it makes is written on the shared ledger.", context: "wallet, hover tip on a token name" })}>{tokenNames[slug] ?? slug}</InfoTip>}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/*
            * REDEEMING SITS UNDER THE BALANCES AND ABOVE BUYING, and the order
            * is the point: a member whose balance reads short because tokens
            * are held against a redemption meets the sentence that explains it
            * in the next card down.
            *
            * WHAT THIS PAGE COSTS THE FEATURE, said rather than hidden: the
            * whole page is behind `ModuleGate moduleId="exchange"`, so a
            * village running with the exchange module off has no member-facing
            * door onto redemption even though the routes and the ledger work.
            * The fix is one line in whichever page a fork puts balances on, and
            * the profile's own Wallet section is the natural second home. It
            * was left alone here because another lane is in that file.
            */}
          {user && redemptionModule && <RedemptionPanel />}
          {redemptionModule && <RedemptionQueue />}
          {user && <Suspense fallback={null}><HyphaBridgeCard onMoved={load} /></Suspense>}
          {user && <Suspense fallback={null}><MyLinesCheck /></Suspense>}

          <div className="bg-card border border-border rounded-xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <SeedPod className="w-4 h-4 text-teal-deep" />
              <p className="font-semibold text-foreground text-sm">
                <Trans context="Wallet, p"><InfoTip tip={`Money flows in and never back out: the village sells its own credit tokens and never buys them back. Nothing puts ${tokenName} up for sale.`}>Buy tokens</InfoTip></Trans>
              </p>
            </div>
            {status === "failed" ? (
              <p className="text-sm text-muted-foreground"><Trans context="Wallet, p">The listings didn't load. Reload to try again.</Trans></p>
            ) : status === "ready" && (data?.listings ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground"><Trans context="Wallet, p">No listings yet.</Trans></p>
            ) : null}
            <div className="space-y-3">
              {(data?.listings ?? []).map((l: any) => (
                <div key={l.slug} className="border border-border rounded-lg px-4 py-3">
                  <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">{l.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {l.priceMinor != null ? t({ message: `${usd(l.priceMinor)} each`, context: "wallet, a shop listing, price of one" }) : t({ message: "price coming soon", context: "wallet, a shop listing with no price yet" })}
                      {!l.inStock && <span className="text-amber-600"> <Trans context="Wallet, span">· out of stock</Trans></span>}
                      {l.stockCount != null && l.stockCount > 0 && <span> <Trans context="Wallet, span">· {l.stockCount} in stock</Trans></span>}
                    </p>
                  </div>
                  {/* An EXAMPLE listing offers Buy even where Stripe is not
                      connected. The refusal is the whole lesson, it fires
                      long before any payment code, and a demo market whose
                      only button is missing teaches nothing. */}
                  {user && data?.mine?.canBuy && (data?.stripeConfigured || l.isExample) && l.priceMinor != null && l.inStock && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number" min={1} value={qty[l.slug] ?? 1}
                        onChange={(e) => setQty({ ...qty, [l.slug]: Math.max(1, Number(e.target.value) || 1) })}
                        className="w-16 text-sm border border-border rounded-lg px-2 py-1.5"
                      />
                      <button onClick={() => buy(l.slug)}
                        className="inline-flex items-center gap-1.5 text-sm bg-teal-deep text-white rounded-lg px-3 py-2 font-medium">
                        <Trans context="Wallet, button"><CreditCard className="w-3.5 h-3.5" /> Buy
                      </Trans></button>
                    </div>
                  )}
                  {/* A REAL listing with no card processor shows a price and
                      no way to act on it, which reads as broken. Say which
                      of the three reasons it is, to the person who can fix
                      it and to the person who cannot. */}
                  {user && !l.isExample && l.priceMinor != null && l.inStock && !data?.stripeConfigured && (
                    <span className="text-xs text-muted-foreground"><Trans context="Wallet, span">Card payments aren't connected yet</Trans></span>
                  )}
                  {user && !l.isExample && l.priceMinor != null && l.inStock && data?.stripeConfigured && !data?.mine?.canBuy && (
                    <span className="text-xs text-muted-foreground">{buyOpensCaption}</span>
                  )}
                  </div>
                  {refusedSlug && refusedSlug.slug === l.slug && (
                    <ExampleRefusal message={refusedSlug.message} className="mt-2" />
                  )}
                </div>
              ))}
            </div>
            {!user && (data?.listings ?? []).length > 0 && (
              <p className="text-xs text-muted-foreground mt-3"><Trans context="Wallet, p">Sign in to buy.</Trans></p>
            )}
          </div>

          {/* Swapping only appears when the village turned it on, the member
              can swap, and there is at least one pair they could actually
              execute — a greyed-out grid teaches nobody anything. */}
          {user && data?.swap?.enabled && (data.swap.myPairs ?? []).length > 0 && (
            <SwapCard pairs={data.swap.myPairs} onDone={load} />
          )}
          {/* Why a token you hold isn't in the swap card — in the same words
              the server refuses with, so the answer is never just absence. */}
          {user && data?.swap?.enabled && (data.swap.notSwappable ?? []).length > 0 && (
            <div className="bg-card border border-border rounded-xl p-5">
              <p className="font-semibold text-foreground text-sm mb-2"><Trans context="Wallet, p">Not everything trades</Trans></p>
              <ul className="space-y-1.5">
                {data.swap.notSwappable.map((n: any) => (
                  <li key={n.slug} className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{n.name}</span>: {n.reason}.
                  </li>
                ))}
              </ul>
            </div>
          )}

          {user && data?.swap?.enabled && (data.swap.halted ?? []).length > 0 && (
            <p className="text-sm text-amber-800 bg-amber-50 rounded-lg px-4 py-2.5">
              <Trans context="wallet, swap notice, followed by the tokens that are halted">Swapping is paused for</Trans>{" "}
              {data.swap.halted.map((h: any) => h.slug).join(", ")}
              {data.swap.halted[0]?.reason ? `: ${data.swap.halted[0].reason}` : ""}.
            </p>
          )}

          {user && (data?.mine?.orders ?? []).length > 0 && (
            <div className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-center gap-2 mb-3">
                <ReceiptText className="w-4 h-4 text-teal-deep" />
                <p className="font-semibold text-foreground text-sm"><Trans context="Wallet, p">Receipts</Trans></p>
              </div>
              <div className="space-y-1.5">
                {data.mine.orders.map((o: any) => (
                  <p key={o.id} className="text-sm text-muted-foreground">
                    {/* A swap has a fiat VALUATION, never a charge — printing a
                        dollar figure beside it would read as money taken. */}
                    #{o.receipt_no}:{" "}
                    {o.kind === "swap"
                      ? `${o.pay_quantity} ${tokenOf(o.pay_token_slug)} → ${o.quantity} ${tokenOf(o.token_slug)}`
                      : `${o.quantity} ${tokenOf(o.token_slug)} · ${usd(o.amount_minor)}`}{" "}
                    ·{" "}
                    <span className={["disputed", "reversed"].includes(o.status) ? "text-red-600" : o.status === "paid" ? "text-emerald-600" : ""}>
                      {o.kind === "swap" && o.status === "paid" ? t({ message: "swapped", context: "wallet, an order line, status of a completed swap" }) : orderStatusWord(o.status)}
                    </span>
                  </p>
                ))}
              </div>
            </div>
          )}

          {hypha.configured && (
            <div className="bg-card border border-border rounded-xl p-5">
              <p className="font-semibold text-foreground text-sm mb-1">
                <Trans context="Wallet, p"><InfoTip tip={`Hypha is the outside network where governance tokens and ${shareNames.equity} live. This page is a door to it; nothing here moves those holdings.`}>Hypha holdings</InfoTip></Trans>
              </p>
              <p className="text-xs text-muted-foreground mb-3">
                {/* The lead's ruling, 19 Nov 2026: the Hypha token is the village's contribution token itself, so it is
                    named as one token; the rest of the wording stands. */}
                <Trans context="wallet, Hypha card">Governance tokens and <ContributionWord /> live on your Hypha DHO. This platform
                shows the door, never moves what's behind it.</Trans>
              </p>
              <a href={hypha.links?.treasury} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-teal-deep font-medium hover:underline">
                <Trans context="Wallet, a">Open the Hypha treasury <ExternalLink className="w-3.5 h-3.5" /></Trans>
              </a>
            </div>
          )}
        </div>
      </section>
    </Layout>
  );
}
