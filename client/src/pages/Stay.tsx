/**
 * Stays (S30-S31): the member-facing page. Rooms post their prices in stay
 * credits (and optionally USD); one credit hosts one night. Credits are
 * bought with real money or EARNED through work-exchange quests — the same
 * consent gate as every other reward.
 */
import WorkPayBlock from "@/components/WorkPayBlock";
import LoadFailed from "@/components/LoadFailed";
import Layout from "@/components/Layout";
import ModuleGate from "@/components/modules/ModuleGate";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import { authToken } from "@/lib/gameApi";
import { BedDouble, CreditCard, Moon, Send } from "lucide-react";
import { TendingHands } from "@/components/sacred/living";
import { Image } from "@/components/Image";
import { ExamplesBanner } from "@/components/ExamplesBanner";
import { ExampleRefusal, readRefusal } from "@/components/ExampleRefusal";
import { formatHumanAmount, formatTokenAmount } from "@/lib/tokenAmount";
import { useTokenNameFor, useTokenNameMap } from "@/hooks/useTokenNameFor";
import { formatMoney } from "@shared/money";
import VoiceArea from "@/components/voice/VoiceArea";
import { failureWords } from "@/lib/failureWords";
import { Trans, useLingui } from "@lingui/react/macro";

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
};

export default function Stay() {
  const { t } = useLingui();
  const modules = useModules();
  const staysModule = useModule("stays");
  // The village's own word for its stay token (R084), from the registry, above
  // the early return so the hook count never changes when the catalogue loads.
  const stayRegistryName = useTokenNameFor("stay-credit");
  const registryNames = useTokenNameMap();
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  // A failed read is said as one (whole-app QA, 25 Nov 2026): it used to leave this page empty, blank or loading.
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [requesting, setRequesting] = useState<string>("");
  const [arriveOn, setArriveOn] = useState("");
  const [notes, setNotes] = useState("");
  const [buyNights, setBuyNights] = useState(7);
  // The refusal, keyed to the room: the page-top error slot sits above the
  // whole grid, and the request composer stays open, so nothing near the
  // button moved. Declared with the other state, ABOVE the early return
  // below: a hook after a conditional return changes the hook count between
  // renders the moment the module catalogue loads.
  const [refusedRoom, setRefusedRoom] = useState<{ id: string; message: string } | null>(null);

  const load = () => {
    fetch("/api/stays", { headers: headers() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { setData(d); setLoadFailed(false); })
      .catch(() => setLoadFailed(true));
  };
  useEffect(() => {
    if (staysModule) load();
    const q = new URLSearchParams(window.location.search).get("purchase");
    if (q === "success") setNotice(t({ message: "Payment received. Your tokens arrive as soon as Stripe confirms (usually seconds).", context: "stay page, notice after paying for tokens" }));
    if (q === "cancelled") setNotice(t({ message: "Checkout cancelled. Nothing was charged.", context: "stay page, notice after cancelling checkout" }));
  }, [staysModule?.id]);

  if (modules.loaded && !staysModule) return <ModuleGate moduleId="stays" name="Stays" />;

  const request = (accommodationId: string) => {
    setError(""); setRefusedRoom(null);
    fetch("/api/stays/request", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ accommodationId, arriveOn: arriveOn || undefined, notes }),
    })
      .then(async (r) => {
        const { ok, data: d, refusal } = await readRefusal(r);
        if (refusal) { setRefusedRoom({ id: accommodationId, message: refusal }); return; }
        if (!ok) throw new Error(d?.error || t({ message: "Could not request", context: "stay page, error when the stay request failed" }));
        setRequesting("");
        setNotes("");
        setNotice(t({ message: "Request sent. The stewards will be in touch.", context: "stay page, notice after requesting a stay" }));
        load();
      })
      .catch((e) => setError(failureWords(e)));
  };

  const checkout = (accommodationId: string) => {
    setError(""); setRefusedRoom(null);
    fetch("/api/stays/checkout", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ accommodationId, nights: buyNights }),
    })
      .then(async (r) => {
        const { ok, data: d, refusal } = await readRefusal(r);
        if (refusal) { setRefusedRoom({ id: accommodationId, message: refusal }); return; }
        if (!ok) throw new Error(d?.error || t({ message: "Could not start checkout", context: "stay page, error when checkout would not start" }));
        window.location.href = d.url;
      })
      .catch((e) => setError(failureWords(e)));
  };

  const audience = data?.audience ?? "guest";
  /**
   * THE VILLAGE'S WORD FOR A PRICED TOKEN, AND ITS SCALE, off `priceTokens`.
   *
   * TWO UNITS ON THIS PAGE, AND EACH LINE HAS TO KNOW WHICH IT HOLDS.
   *
   * HUMAN: every number in `a.prices` (`listAccommodations` sends
   * `priceFromStored`, server/lib/stays.ts) and every quest's
   * `stayCreditReward` (stored human, sent as stored). These go through
   * `formatHumanAmount` and are never divided. Dividing them once more is how
   * a ten-credit night read as 0.1.
   *
   * MINOR: `mine.balance` and a stay's `rateSnapshotCredits`, which mirror
   * ledger and stay columns. These go through `formatTokenAmount`.
   *
   * `priceTokens` covers every token any room posts a rate in, including stay
   * credits, and reaches a signed-out visitor. `mine.balances`, where the name
   * used to come from, reaches neither. Falls back to the slug and to whole
   * units, which is what an unregistered token honestly means.
   */
  const priceTokens: Record<string, { name?: string; decimals?: number }> = data?.priceTokens ?? {};
  // The registry's name next (R084): a stay activated in a token no room
  // prices any more is still named as the village names it, never by slug.
  const tokenName = (slug: string): string => priceTokens[slug]?.name ?? registryNames[slug] ?? slug;
  const tokenScale = (slug: string): number => Number(priceTokens[slug]?.decimals ?? 0) || 0;
  /**
   * Stay credits' own scale. It is the SAME token as `mine.balanceDecimals` on
   * the balance line above, read from `priceTokens` so a signed-out visitor
   * reading a nightly rate gets the number a member gets.
   */
  const stayScale = tokenScale("stay-credit");
  /**
   * What this village calls its stay token, in every sentence that used to say
   * "stay credit(s)" or "credit(s)" whatever the registry said (readiness
   * R084). `priceTokens` always carries it; the registry name from the config
   * covers the moment before this page's own read lands.
   */
  const stayName = priceTokens["stay-credit"]?.name || stayRegistryName;
  /**
   * 0092: every nightly rate a room posts that is neither stay credits nor
   * money, with the village's own name for each token.
   *
   * Derived from the room's posted prices and the balances the payload already
   * carries, so a village that renamed its credits sees its own word here with
   * nothing extra to configure. Written as a helper rather than inline because
   * "the prices that are not the two we already handle" is a rule, and a rule
   * spelled out once is a rule that stays true when a third one appears.
   */
  const villagePrices = (a: any): Array<{ slug: string; name: string; amount: string; value: number }> =>
    Object.entries(a.prices ?? {})
      .filter(([slug]) => slug !== "stay-credit" && slug !== "usd")
      .map(([slug, tiers]: [string, any]) => {
        // HUMAN already, see above: formatted at the token's scale, never divided.
        const value = Number(tiers?.[audience] ?? tiers?.guest ?? 0);
        return { slug, name: tokenName(slug), amount: formatHumanAmount(value, tokenScale(slug)), value };
      })
      // Filtered on the NUMBER, not on the rendered string: "0.01" is truthy
      // and a room posting the smallest amount a token holds still has a rate.
      .filter((v) => v.value > 0);

  return (
    <Layout>
      <section className="py-12 bg-gradient-to-b from-teal-deep/5 to-background">
        <div className="container text-center">
          <h1 className="font-display text-4xl font-bold text-foreground mb-3"><Trans context="Stay, h1">Stay With Us</Trans></h1>
          <p className="text-muted-foreground max-w-xl mx-auto">
            <Trans context="Stay, p">Each room shows what a night costs. Request a stay, and the
            stewards reply.
          </Trans></p>
          <ExamplesBanner moduleId="stays" noun="room" />
        </div>
      </section>

      <section className="py-8 bg-background">
        <div className="container max-w-3xl space-y-6">
          {notice && <p role="status" className="text-sm text-teal-deep bg-teal-deep/10 rounded-lg px-4 py-2.5">{notice}</p>}
          {error && <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2.5">{error}</p>}

          {user && data?.mine && (
            <div className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-center gap-3">
                <Moon className="w-5 h-5 text-teal-deep" />
                <p className="text-sm text-foreground">
                  {/* Stay credits are a credit token, so since the
                      2026-09-04 scale ruling they carry two decimals and this
                      number MUST be divided. Through the shared formatter for
                      the reason in client/src/lib/tokenAmount.ts. */}
                  <Trans context="stay page, balance line">Your balance: <span className="font-bold">{formatTokenAmount(Number(data.mine.balance ?? 0), Number(data.mine.balanceDecimals ?? 0))}</span> {stayName}</Trans>
                  {data.mine.balance < 0 && <span className="text-red-600"><Trans context="Stay, span">, please settle up with the stewards</Trans></span>}
                </p>
              </div>
              {data.mine.stays.filter((s: any) => s.status === "requested" || s.status === "active").map((s: any) => (
                <div key={s.id} className="mt-3 text-sm text-muted-foreground border-t border-border pt-3">
                  {s.status === "requested" ? (
                    <Trans context="stay page, a stay that was requested">Your stay request is with the stewards.</Trans>
                  ) : (
                    <>
                      {/* The snapshot is MINOR units of the token the stay was
                          ACTIVATED in, and the route sends that token's scale
                          beside it as `rateSnapshotDecimals`. It used to read
                          the scale off `priceTokens`, which lists only tokens a
                          room still posts, so a stay activated in a token no
                          room prices any more read 850 for 8.5. The fallback
                          is for a payload without the field. */}
                      {s.nightsRemaining != null ? (
                        <Trans context="stay page, an active stay, with the nights still covered">Your stay is active at <b>{formatTokenAmount(Number(s.rateSnapshotCredits ?? 0), Number(s.rateSnapshotDecimals ?? tokenScale(s.rateSnapshotToken ?? "stay-credit")))}</b> {tokenName(s.rateSnapshotToken ?? "stay-credit")} a night, about <b>{Math.max(0, s.nightsRemaining)}</b> night(s) covered.</Trans>
                      ) : (
                        <Trans context="stay page, an active stay">Your stay is active at <b>{formatTokenAmount(Number(s.rateSnapshotCredits ?? 0), Number(s.rateSnapshotDecimals ?? tokenScale(s.rateSnapshotToken ?? "stay-credit")))}</b> {tokenName(s.rateSnapshotToken ?? "stay-credit")} a night.</Trans>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {(data?.accommodations ?? []).map((a: any) => {
              const credit = a.prices?.["stay-credit"]?.[audience] ?? a.prices?.["stay-credit"]?.guest;
              const money = a.prices?.usd?.[audience] ?? a.prices?.usd?.guest;
              // Both tiers ship to every viewer, and the page kept only the
              // one it was standing in. A visitor never learned a member rate
              // existed, and a member had nothing to compare theirs against.
              //
              // A room may genuinely post one price for everyone, and one of
              // the seeded rooms charges the same credits either way while
              // its dollar rates differ. Show the second number only where
              // there IS a second number.
              const memberCredit = a.prices?.["stay-credit"]?.member;
              const guestCredit = a.prices?.["stay-credit"]?.guest;
              const tiered = memberCredit != null && guestCredit != null && memberCredit !== guestCredit;
              return (
                <div key={a.id} className="bg-card border border-border rounded-xl overflow-hidden flex flex-col">
                  {a.photoUrl && <Image src={a.photoUrl} alt={a.name} className="h-40 w-full" />}
                  <div className="p-4 flex-1 flex flex-col">
                    <div className="flex items-center gap-2 mb-1">
                      <BedDouble className="w-4 h-4 text-teal-deep" />
                      <p className="font-semibold text-foreground">{a.name}</p>
                    </div>
                    {/* Recorded on every room since stays shipped, clamped to
                        at least 1 server-side, and shown only to admins. */}
                    {a.capacity > 0 && (
                      <p className="text-xs text-muted-foreground mb-2"><Trans context="Stay, p">Sleeps {a.capacity}</Trans></p>
                    )}
                    {a.description && <p className="text-sm text-muted-foreground mb-3">{a.description}</p>}
                    <div className="mt-auto space-y-2">
                      <p className="text-sm text-foreground">
                        {/* The rate arrives HUMAN and the balance line above
                            arrives MINOR and is divided, so the two a member
                            compares land on one scale. Dividing the rate as
                            well printed a ten-credit night as 0.1. */}
                        {credit ? <Trans context="stay page, a room's nightly rate"><b>{formatHumanAmount(credit, stayScale)}</b> {stayName} a night</Trans> : <span className="text-muted-foreground"><Trans context="Stay, span">rate coming soon</Trans></span>}
                        {money ? <span className="text-muted-foreground"> <Trans context="Stay, span">· {formatMoney(money, "USD")} a night</Trans></span> : null}
                        {/* 0092: a room can also post a nightly rate in the
                            village's own credits, which is where the cycle
                            pool's value finally buys something. Either
                            accepted, never a rate between them: the stewards
                            activate the stay in one of the two. */}
                        {villagePrices(a).map((v) => (
                          <span key={v.slug} className="text-muted-foreground"> <Trans context="Stay, span">· {v.amount} {v.name} a night</Trans></span>
                        ))}
                        {tiered && audience === "member" && (
                          <span className="ml-1 text-[10px] bg-teal-deep/10 text-teal-deep px-1.5 py-0.5 rounded-full"><Trans context="Stay, span">member rate</Trans></span>
                        )}
                      </p>
                      {tiered && (
                        <p className="text-xs text-muted-foreground">
                          {audience === "member"
                            ? <Trans context="stay page, what visitors pay">Visitors pay {formatHumanAmount(guestCredit, stayScale)} {stayName} a night.</Trans>
                            : <Trans context="stay page, what members pay">Members pay {formatHumanAmount(memberCredit, stayScale)} {stayName} a night.</Trans>}
                        </p>
                      )}
                      {user ? (
                        requesting === a.id ? (
                          <div className="space-y-2">
                            <input type="date" value={arriveOn} onChange={(e) => setArriveOn(e.target.value)}
                              className="w-full text-sm border border-border rounded-lg px-3 py-2" />
                            <VoiceArea value={notes} onValue={setNotes}>
                            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2}
                              placeholder={t({ message: "Anything the stewards should know?", context: "Stay, placeholder" })}
                              className="w-full text-sm border border-border rounded-lg px-3 py-2" />
                            </VoiceArea>
                            <div className="flex gap-2">
                              <button onClick={() => request(a.id)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 text-sm bg-teal-deep text-white rounded-lg px-3 py-2 font-medium">
                                <Trans context="Stay, button"><Send className="w-3.5 h-3.5" /> Send request
                              </Trans></button>
                              <button onClick={() => setRequesting("")} className="text-sm text-muted-foreground px-2"><Trans context="Stay, button">Cancel</Trans></button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex gap-2">
                            <button onClick={() => setRequesting(a.id)}
                              className="flex-1 text-sm bg-teal-deep text-white rounded-lg px-3 py-2 font-medium">
                              <Trans context="Stay, button">Request a stay
                            </Trans></button>
                            {data?.stripeConfigured && credit && money ? (
                              <div className="flex items-center gap-1">
                                {/* Clamp BOTH ends here: the max attribute
                                    only bounds the spinner, so typing 999
                                    used to fail after the click instead of
                                    before it. */}
                                <input type="number" min={1} max={data?.maxPurchaseNights ?? 60} value={buyNights}
                                  aria-label={t({ message: `Nights of ${stayName} to buy`, context: "Stay, aria-label" })}
                                  onChange={(e) => setBuyNights(Math.min(data?.maxPurchaseNights ?? 60, Math.max(1, Number(e.target.value) || 1)))}
                                  className="w-14 text-sm border border-border rounded-lg px-2 py-2" title={t({ message: "Nights", context: "Stay, title" })} />
                                <button onClick={() => checkout(a.id)} title={t({ message: `Buy ${buyNights} night(s) of ${stayName}`, context: "Stay, title" })}
                                  className="inline-flex items-center gap-1.5 text-sm border border-teal-deep text-teal-deep rounded-lg px-3 py-2 font-medium hover:bg-teal-deep/5">
                                  <Trans context="Stay, button"><CreditCard className="w-3.5 h-3.5" /> Buy
                                </Trans></button>
                              </div>
                            ) : null}
                          </div>
                        )
                      ) : (
                        <p className="text-xs text-muted-foreground"><Trans context="Stay, p">Sign in to request a stay or buy {stayName}.</Trans></p>
                      )}
                      {refusedRoom && refusedRoom.id === a.id && (
                        <ExampleRefusal message={refusedRoom.message} className="mt-2" />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {loadFailed && !data && <LoadFailed onRetry={load} />}
          {data && data.accommodations.length === 0 && (
            <p className="text-center text-sm text-muted-foreground py-12"><Trans context="Stay, p">No rooms posted yet. Check back soon.</Trans></p>
          )}

          {(data?.earnQuests ?? []).length > 0 && (
            <div className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-center gap-2 mb-3">
                <TendingHands className="w-4 h-4 text-teal-deep" />
                <p className="font-semibold text-foreground text-sm"><Trans context="Stay, p">Earn your nights</Trans></p>
              </div>
              <div className="space-y-2">
                {data.earnQuests.map((q: any) => (
                  <Link key={q.id} href={`/quests/${encodeURIComponent(q.id)}`} className="block text-sm text-muted-foreground hover:text-foreground">
                    <span className="font-medium text-foreground">{q.title}</span>
                    {/* The whole of what it pays (Rye, 2026-10-30); an older server sends the nights alone. */}
                    {q.pay ? (
                      <span className="mt-1 block text-xs">
                        <WorkPayBlock pay={q.pay} />
                      </span>
                    ) : (
                      q.stayCreditReward > 0 && <Trans context="stay page, what a quest pays in nights">: {formatHumanAmount(q.stayCreditReward, stayScale)} {stayName} on consent</Trans>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </Layout>
  );
}
