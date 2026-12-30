/**
 * THE CO-FOUNDER LINE, THE CROWDPOOL'S GATE AND THE INVESTOR DOOR (R16, R28, R32; research REC-02, REC-21, REC-24).
 *
 * Rye, 2026-12-12: "At the gate to mention those wanting to invest go a different route this is for those bringing
 * all forms of value and mandatory to bring a minimum amount of time so that everyone is a co-founder not passive
 * investors". R32 then put that at a gate of the crowdpool's own, in place of R29 item 8's pop-up.
 *
 * So three things live here:
 *   - `CofounderGate`: the acknowledgement before the campaign or the builder opens (below);
 *   - `CofounderLine`: the co-founder line, always on the page and again at Send, never inside a collapsed block;
 *   - `DoorPair`: the co-founder door and the investor door at exactly the same size (the UK regulator's review asks
 *     that going on and leaving carry equal weight, research REC-21). The investor door is never an error colour.
 *
 * The words are the village's own when it wrote them, the platform's default otherwise (words.ts).
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { needsAcknowledgement, type CofounderAcknowledgement } from "@shared/crowdpool";
import { Link } from "wouter";
import { useLingui } from "@lingui/react/macro";
import { CARD_FEATURED, EYEBROW, LINK, NOTE, STATEMENT, TICK } from "@/components/journey/look";
import { internalPath } from "@/lib/internalPath";
import { INVESTOR_ROUTE, crowdpoolApi, type GateRead } from "./api";
import { GATE_WORDS_VERSION, cofounderLine, disclaimerIn, gateTextIn, gateWords, routeCodeOf, routeCodeWords } from "./words";

/**
 * The two doors' shared size. Both buttons take exactly these classes for their box and type, and differ only in
 * fill: the co-founder door gold, the investor door edged in the same gold. Tested by `Cofounder.test.tsx`.
 */
export const DOOR_SIZE = "jw-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-5 py-2 text-base font-semibold";
export const DOOR_FILLED = `${DOOR_SIZE} bg-notice text-background hover:bg-notice/90 disabled:opacity-50`;
export const DOOR_EDGED = `${DOOR_SIZE} border border-notice/70 text-notice hover:bg-notice/10 disabled:opacity-50`;

export function investorHref(url: string | null | undefined): string {
  return url && url.trim() ? url.trim() : INVESTOR_ROUTE;
}

/** The investor door. An outside address opens as a link; the platform's own page through the router. */
export function InvestorDoor({ url, label }: { url: string | null | undefined; label?: string }) {
  const { t } = useLingui();
  const href = investorHref(url);
  const words = label ?? t({ message: "Go to the investor route", context: "crowdpool: the investor door, research section 13" });
  return /^https?:\/\//.test(href) ? (
    <a href={href} className={DOOR_EDGED} data-investor-door="">
      {words}
    </a>
  ) : (
    <Link href={href} className={DOOR_EDGED} data-investor-door="">
      {words}
    </Link>
  );
}

/** Two doors side by side on a wide screen, stacked on a phone, always the same size. */
export function DoorPair({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-door-pair="">
      {children}
    </div>
  );
}

/** The words, always on the page. */
export function CofounderLine({ text, investorUrl, atSend = false }: { text: string | null; investorUrl: string | null; atSend?: boolean }) {
  const { i18n } = useLingui();
  const own = cofounderLine(i18n);
  // Walk 3 W28: the platform's own line, served in English, reads in the reader's language; a village's own as written.
  const body = atSend ? own.atSend : text !== null && text.trim() !== "" ? disclaimerIn(i18n, text) : own.body;
  return (
    <p className={NOTE} data-cofounder-line={atSend ? "send" : "page"}>
      {body}
    </p>
  );
}

/**
 * THE CROWDPOOL'S OWN GATE (R32, replacing R29 item 8's pop-up). Rye, 12 Dec 2026: "keep the gate that's for all of our
 * Game adding an additional gate for the crowdpooling page where they acknowledge that this isn't an investment vehicle
 * with passive upside but rather a co-founder opportunity where you're going to be part of the mission of making it
 * succeed and sharing in the benefits of our success."
 *
 * Before the campaign or the builder opens, the person reads the words, ticks that they understand, and presses the
 * button; the investor door stands beside it at the same size. The acknowledgement is recorded with the version of the
 * words, and a new version asks again (`needsAcknowledgement`, contract checks.ts). The Game's visitor gate stays in
 * front of it.
 *
 * Where it is recorded: ENGINE's `/village/:slug/acknowledgement` (who, when, which version). While the server has no
 * such route, this browser keeps the record per campaign and version, so the gate still stands and still asks again
 * when the words change.
 */
const localKey = (slug: string) => `crowdpool-gate:${slug}`;

/** The two ways in for a reader nobody is signed in as: a member's sign-in, and a visitor's code. Each comes back here. */
function WaysIn() {
  const { t } = useLingui();
  const here = encodeURIComponent(internalPath(`${window.location.pathname}${window.location.search}`) ?? "/crowdpool");
  return (
    <p className={`${NOTE} mt-2 flex flex-wrap gap-x-6 gap-y-2`} data-gate-ways-in="">
      <a href={`/login?next=${here}`} className={`${LINK} inline-flex min-h-11 items-center`} data-gate-sign-in="">
        {t({ message: "Sign in", context: "crowdpool gate: the member's way in, under the sign-in-first answer" })}
      </a>
      <a href={`/visitor/sign-in?next=${here}`} className={`${LINK} inline-flex min-h-11 items-center`} data-gate-visitor-code="">
        {t({ message: "Sign back in with a code, if you came in through the Portal", context: "crowdpool gate: a visitor's way back in, under the sign-in-first answer" })}
      </a>
    </p>
  );
}

function localGate(slug: string): GateRead {
  let acknowledgement: CofounderAcknowledgement | null = null;
  try {
    const raw = window.localStorage.getItem(localKey(slug));
    acknowledgement = raw ? (JSON.parse(raw) as CofounderAcknowledgement) : null;
  } catch {
    acknowledgement = null;
  }
  return { text: null, textVersion: GATE_WORDS_VERSION, personRef: LOCAL_PERSON, acknowledgement };
}

/** The ref this browser's own record carries while the server keeps none. */
const LOCAL_PERSON = "this-browser";

export function CofounderGate({ slug, disclaimer, children, above, pageHeading = false }: { slug: string; disclaimer: { text: string | null; investorUrl: string | null }; children: ReactNode; /** K66: what a reader the server knows sees above the gate while it stands, and only then. */ above?: ReactNode; /** The gate is the whole page while it stands, so its heading is the page's first. */ pageHeading?: boolean }) {
  const Heading = pageHeading ? "h1" : "h2";
  const { t, i18n } = useLingui();
  const ids = useId();
  const [gate, setGate] = useState<{ read: GateRead; server: boolean } | null>(null);
  const [passed, setPassed] = useState(false);
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The refusal that means "nobody is signed in here": its words carry the two ways in, each coming back to this page.
  const [signInFirst, setSignInFirst] = useState(false);
  useEffect(() => {
    let live = true;
    crowdpoolApi
      .gate(slug)
      .then((r) => live && setGate(r.ok ? { read: r.data, server: true } : { read: localGate(slug), server: false }))
      .catch(() => live && setGate({ read: localGate(slug), server: false }));
    return () => {
      live = false;
    };
  }, [slug]);

  if (gate === null) return null;
  const g = gate.read;
  if (passed || !needsAcknowledgement({ ref: g.personRef, acknowledgement: g.acknowledgement }, g.textVersion)) return <>{children}</>;

  const words = gateWords(i18n);
  const own = cofounderLine(i18n);
  const acknowledge = async () => {
    if (!ticked) return;
    setBusy(true);
    setError(null);
    setSignInFirst(false);
    try {
      if (!gate.server) {
        try {
          window.localStorage.setItem(localKey(slug), JSON.stringify({ personRef: LOCAL_PERSON, at: new Date().toISOString(), textVersion: g.textVersion }));
        } catch {
          /* private mode: the gate asks again next time, which is the safe side */
        }
        setPassed(true);
        return;
      }
      const r = await crowdpoolApi.acknowledge(slug, g.textVersion);
      if (r.ok) setPassed(true);
      else {
        const code = routeCodeOf(r.refusal?.error);
        setSignInFirst(code === "SIGN_IN_FIRST");
        setError(code ? routeCodeWords(i18n, code) : t({ message: "That did not go through. Try again in a moment.", context: "crowdpool status: an act failed" }));
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
    {g.known && above}
    <section className={CARD_FEATURED} aria-labelledby="cp-gate-heading" data-cofounder-gate={g.textVersion}>
      <p className={EYEBROW}>{t({ message: "Crowdpooling", context: "crowdpool campaign: eyebrow" })}</p>
      {/* Where the gate is the whole page while it stands, its heading is the page's first. */}
      <Heading id="cp-gate-heading" className={`${STATEMENT} mt-2`}>
        {words.heading}
      </Heading>
      <p className={`${NOTE} mt-3 text-card-foreground`} data-cofounder-lead="">
        {own.lead}
      </p>
      <p className={`${NOTE} mt-3`} data-gate-text="">
        {g.text && g.text.trim() ? gateTextIn(i18n, g.text) : words.text}
      </p>
      <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3" data-gate-tick="">
        <input id={`${ids}-tick`} type="checkbox" className={`${TICK} mt-0.5`} checked={ticked} onChange={(e) => setTicked(e.target.checked)} aria-labelledby={`${ids}-tick-words`} />
        <span id={`${ids}-tick-words`} className={NOTE}>{words.tick}</span>
      </label>
      <div className="mt-4">
        <DoorPair>
          <button type="button" className={DOOR_FILLED} disabled={busy || !ticked} onClick={() => void acknowledge()} data-gate-acknowledge="">
            {words.acknowledge}
          </button>
          <InvestorDoor url={disclaimer.investorUrl} />
        </DoorPair>
      </div>
      {error && (
        <p className={`${NOTE} mt-3`} role="alert">
          {error}
        </p>
      )}
      {signInFirst && <WaysIn />}
    </section>
    </>
  );
}
