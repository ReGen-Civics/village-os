/**
 * K16: the page a person named on an offer opens from their letter (lane FLOW's link,
 * `/crowdpool/holders/confirm?token=...`). Somebody named them as part of their household or group; their yes
 * confirms the address the offer gave for them, and until everyone named has confirmed, the stewards cannot move
 * the offer.
 *
 * The yes is a press, never the page opening: mail scanners open links, and the letter promises that nothing is
 * recorded in this person's name without their yes. The token leaves the address bar as soon as it is read, so it is
 * not kept in history or handed on as a referrer. No sign-in: the token is the key (ENGINE's
 * POST /api/crowdpool/holders/confirm, one answer for a wrong token and a used one).
 */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import Layout from "@/components/Layout";
import ModuleGate from "@/components/modules/ModuleGate";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { CARD, H1, HINT, LINK, NOTE, QUIET, STATEMENT, WORLD } from "@/components/journey/look";
import { DOOR_FILLED } from "@/components/crowdpool/Cofounder";
import { TestBanner } from "@/components/crowdpool/TestBanner";
import { crowdpoolApi, type HolderConfirmed } from "@/components/crowdpool/api";
import { routeCodeOf, routeCodeWords } from "@/components/crowdpool/words";

/** The token as ENGINE accepts it; anything else is not a link we sent. */
const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

/** The token from the address bar, read once when the page opens. */
function readToken(): string | null {
  if (typeof window === "undefined") return null;
  return new URL(window.location.href).searchParams.get("token");
}

/** Take the token out of the address bar, so it is not kept in history or sent on as a referrer. */
function stripToken(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("token")) return;
  url.searchParams.delete("token");
  try {
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* the page still works with the token left in place */
  }
}

type Stage = { kind: "ask" } | { kind: "done"; answer: HolderConfirmed } | { kind: "refused"; words: string; used: boolean };

export default function CrowdpoolHolderConfirm() {
  const { t, i18n } = useLingui();
  const modules = useModules();
  const crowdpool = useModule("crowdpool");
  const [token] = useState<string | null>(readToken);
  const [stage, setStage] = useState<Stage>({ kind: "ask" });
  const [busy, setBusy] = useState(false);
  useEffect(stripToken, []);

  // The person confirming usually has no account (K16). A members-only module is left out of a signed-out visitor's
  // manifest and listed in `signInToSee`, and ENGINE's confirm route answers them all the same (49f5b6f9): so the
  // page opens for them too, and the gate shows only when the module is off or in preview.
  const open = !!crowdpool || modules.signInToSee.includes("crowdpool");
  if (modules.loaded && !open) return <ModuleGate moduleId="crowdpool" name="Crowdpool" />;

  const whole = token !== null && TOKEN.test(token);

  const confirm = async () => {
    if (!whole || busy) return;
    setBusy(true);
    try {
      const r = await crowdpoolApi.confirmHolder(token);
      if (r.ok) setStage({ kind: "done", answer: r.data });
      else if (r.status === 404) {
        setStage({
          kind: "refused",
          used: true,
          words: t({ message: "This link has been used already, or it is not one we sent. If you confirmed before, there is nothing more to do. If not, ask the person who named you to check the email address on their offer.", context: "crowdpool holder confirm: a used or unknown link, K16" }),
        });
      } else {
        const code = routeCodeOf(r.refusal?.error);
        setStage({ kind: "refused", used: false, words: code ? routeCodeWords(i18n, code) : t({ message: "That did not go through. Try again in a moment.", context: "crowdpool status: an act failed" }) });
      }
    } catch {
      setStage({ kind: "refused", used: false, words: t({ message: "That did not go through. Try again in a moment.", context: "crowdpool status: an act failed" }) });
    } finally {
      setBusy(false);
    }
  };

  const done = stage.kind === "done" ? stage.answer : null;
  const who = done?.name?.trim() || null;
  const campaign = done?.campaign ?? null;

  return (
    <Layout>
      <div className={WORLD}>
        <div className="container flex max-w-2xl flex-col gap-6 py-8 sm:py-12">
          {/* K46: the link carries no campaign, so the banner shows once ENGINE's answer marks it TEST. */}
          <TestBanner test={done?.campaign?.test === true} />
          <h1 className={H1}>{t({ message: "Confirm you are part of an offer", context: "crowdpool holder confirm: heading, K16" })}</h1>

          {!whole && (
            <section className={CARD} data-holder-confirm="no-token">
              <p className={STATEMENT}>{t({ message: "This link is missing part of its key.", context: "crowdpool holder confirm: no token or a cut one, K16" })}</p>
              <p className={`${NOTE} mt-2`}>{t({ message: "Open the link from your email again. If your email program split it across two lines, copy the whole of it into your browser.", context: "crowdpool holder confirm: what to do with a cut link, K16" })}</p>
            </section>
          )}

          {whole && stage.kind !== "done" && (
            <section className={CARD} data-holder-confirm="ask">
              <p className={STATEMENT}>{t({ message: "Someone named you on their offer to become a co-founder, as part of their household or group.", context: "crowdpool holder confirm: why this page, K16" })}</p>
              <p className={`${NOTE} mt-2`}>{t({ message: "If that is right, confirm below. The stewards can consider the offer once everyone named on it has confirmed.", context: "crowdpool holder confirm: what the yes does, K16" })}</p>
              <p className={`${HINT} mt-2`}>{t({ message: "If you know nothing of this offer, close this page. Nothing is recorded in your name without your yes.", context: "crowdpool holder confirm: no yes, nothing recorded, K16" })}</p>
              {stage.kind === "refused" && (
                <p className={`${QUIET} mt-4 text-foreground`} role="alert" data-holder-confirm-refused={stage.used ? "used" : "other"}>
                  {stage.words}
                </p>
              )}
              {!(stage.kind === "refused" && stage.used) && (
                <button type="button" className={`${DOOR_FILLED} mt-4`} disabled={busy} onClick={() => void confirm()} data-holder-confirm-button="">
                  {t({ message: "Yes, I am part of this offer", context: "crowdpool holder confirm: the yes, K16" })}
                </button>
              )}
            </section>
          )}

          {done && (
            <section className={CARD} role="status" data-holder-confirm="done">
              <p className={STATEMENT}>
                {who
                  ? t({ message: `Thank you, ${who}. Your address is confirmed.`, context: "crowdpool holder confirm: confirmed, with their name, K16" })
                  : t({ message: "Thank you. Your address is confirmed.", context: "crowdpool holder confirm: confirmed, K16" })}
              </p>
              <p className={`${NOTE} mt-2`}>
                {campaign
                  ? t({ message: `You are confirmed on the offer that named you, in ${campaign.title}. The person who named you sees it on their offer's page.`, context: "crowdpool holder confirm: which offer, K16" })
                  : t({ message: "You are confirmed on the offer that named you. The person who named you sees it on their offer's page.", context: "crowdpool holder confirm: the offer, no campaign named, K16" })}
              </p>
              {campaign && (
                <Link href={`/crowdpool/${encodeURIComponent(campaign.slug)}`} className={`${LINK} mt-4 inline-block`}>
                  {t({ message: "Read about the campaign", context: "crowdpool holder confirm: link to the campaign, K16" })}
                </Link>
              )}
            </section>
          )}
        </div>
      </div>
    </Layout>
  );
}
