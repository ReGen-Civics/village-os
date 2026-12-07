/**
 * NOW (design/SPRING.md 2.3): one honest picture of the village's health and the one thing to do next.
 *
 * Its first line is the verdict, "The village is well." only when every read behind it answered and said so. Then the
 * one thing to do next, the worst line, with its fix one press away. Then every other line that is not well, each with
 * its own door. Then what is well, small and quiet (folded on a phone). A read that failed says it could not be read
 * and counts as needing a look; a read refused names who it opens to. "Read at" is said once, at the foot.
 *
 * Nothing here moves value or writes anything: every press opens a room, a view or another place. No key and no part
 * of one is read or drawn here (the integrations read's `last4` is never touched).
 */
import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { BTN_NOTICE, BTN_SECONDARY, CARD_FEATURED, EYEBROW, HINT, LABEL, TILE } from "@/components/journey/look";
import { nextThing, springFacts, verdictOf, type Fact, type Fix, type NowReads } from "./springFacts";
import { useSpringWords, type SpringWords } from "./springWords";

const shapeOf = (f: Fact): string =>
  f.standing === "quiet" ? "spring-shape-none" : f.standing === "well" ? "spring-shape-well" : f.standing === "unknown" ? "spring-shape-unknown" : f.standing === "notWell" && f.detail?.kind === "dbDown" ? "spring-shape-broken" : "spring-shape-needs";

function lineWords(f: Fact, w: SpringWords): string[] {
  if (f.standing === "loading") return [w.loadingLine];
  if (f.standing === "unknown") return [w.unknown(f.read, f.status ?? 0)];
  if (f.standing === "refused") return [w.refused(f.power)];
  if (f.standing === "well") return [w.well[f.key], ...(f.detail ? w.detail(f.detail) : [])].filter(Boolean);
  if (f.key === "release" && !f.detail) return [w.noReleaseRead(f.status ?? 0)];
  return f.detail ? w.detail(f.detail) : [];
}

function Line({ fact, w, open, quiet = false }: { fact: Fact; w: SpringWords; open: (fix: Fix) => void; quiet?: boolean }) {
  const words = lineWords(fact, w);
  // A line that is well keeps its room's door where it has one (What is failing, Integrations): one press from Now.
  const roomDoor = fact.standing === "well" && fact.fix ? w.roomLabel[fact.key] : undefined;
  const door = fact.fix && fact.standing !== "loading" && (fact.standing !== "well" || roomDoor) ? fact.fix : null;
  const label = roomDoor ?? w.fixLabel[fact.key];
  return (
    <li className={`spring-line ${quiet ? "spring-quiet" : ""}`} data-spring-fact={fact.key} data-standing={fact.standing}>
      <span aria-hidden="true" className={`spring-shape ${shapeOf(fact)} ${fact.standing === "notWell" || fact.standing === "unknown" ? "text-notice" : "text-muted-foreground"}`} />
      <div className="min-w-0 space-y-1">
        <p className={quiet ? "font-semibold text-foreground" : LABEL}>{w.title[fact.key]}</p>
        {words.map((s, i) => (
          <p key={i} className={quiet ? "text-muted-foreground" : "text-sm text-foreground"}>
            {s}
          </p>
        ))}
        {fact.read !== "none" && fact.standing !== "loading" ? <p className="text-xs text-muted-foreground">{w.readFrom(fact.read)}</p> : null}
      </div>
      {door && label ? (
        <div className="spring-line-door">
          <button type="button" className={BTN_SECONDARY} onClick={() => open(door)} data-spring-door={fact.key}>
            {label}
          </button>
        </div>
      ) : null}
    </li>
  );
}

/** Whether the screen is wide enough to show the quiet lines open (a phone folds them, design 2.11). */
function useWide(): boolean {
  const [wide, setWide] = useState(() => typeof window === "undefined" || !window.matchMedia || window.matchMedia("(min-width: 768px)").matches);
  useEffect(() => {
    if (!window.matchMedia) return;
    const q = window.matchMedia("(min-width: 768px)");
    const on = () => setWide(q.matches);
    q.addEventListener?.("change", on);
    return () => q.removeEventListener?.("change", on);
  }, []);
  return wide;
}

export default function NowView({ reads, open, onReadAgain }: { reads: NowReads; open: (fix: Fix) => void; onReadAgain: () => void }) {
  const w = useSpringWords();
  const wide = useWide();
  const facts = useMemo(() => springFacts(reads), [reads]);
  const verdict = verdictOf(facts);
  const next = nextThing(facts);
  const needing = facts.filter((f) => f !== next && f.counts && (f.standing === "notWell" || f.standing === "unknown"));
  const refused = facts.filter((f) => f.standing === "refused");
  const loading = facts.filter((f) => f.standing === "loading");
  const wellLines = facts.filter((f) => f.standing === "well");
  // Doors and facts that are always true (the Macaw Nest, the release): never "well", never a fault.
  const always = facts.filter((f) => f.standing === "quiet");
  const times = facts.map((f) => f.at).filter((x): x is number => typeof x === "number");
  const readAt = times.length ? Math.max(...times) : null;

  return (
    <div className="space-y-6" data-spring-now="">
      <section aria-labelledby="spring-verdict" className={`${CARD_FEATURED} spring-status space-y-4`} data-verdict={verdict.kind}>
        <div className="space-y-2">
          <p className={EYEBROW}>{w.heading}</p>
          <h2 id="spring-verdict" className="spring-verdict font-display font-bold text-card-foreground" aria-live="polite">
            {w.verdict(verdict)}
          </h2>
          <p className={HINT}>{verdict.kind === "well" ? w.verdictWell : verdict.kind === "needs" ? w.verdictNeeds : verdict.kind === "wellAsFarAsRead" ? w.verdictPartial : w.lede}</p>
        </div>

        {next ? (
          <div className={`${TILE} space-y-3`} data-spring-next={next.key}>
            <p className={EYEBROW}>{w.nextHeading}</p>
            <p className={LABEL}>{w.title[next.key]}</p>
            {lineWords(next, w).map((s, i) => (
              <p key={i} className="text-sm text-foreground">
                {s}
              </p>
            ))}
            {next.read !== "none" ? <p className="text-xs text-muted-foreground">{w.readFrom(next.read)}</p> : null}
            {next.fix && w.fixLabel[next.key] ? (
              <button type="button" className={BTN_NOTICE} onClick={() => open(next.fix!)} data-spring-door={next.key}>
                {w.fixLabel[next.key]}
              </button>
            ) : null}
          </div>
        ) : null}

        {needing.length + refused.length + loading.length > 0 ? (
          <ul className="list-none" data-spring-needing="">
            {needing.map((f) => (
              <Line key={f.key} fact={f} w={w} open={open} />
            ))}
            {refused.map((f) => (
              <Line key={f.key} fact={f} w={w} open={open} />
            ))}
            {loading.map((f) => (
              <Line key={f.key} fact={f} w={w} open={open} quiet />
            ))}
          </ul>
        ) : null}

        {wellLines.length > 0 ? (
          <details open={wide || undefined} className="group" data-spring-quiet="">
            {/* A chevron that turns, so the line reads as something to press (mobile pass, 7 Dec 2026). */}
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 -rotate-90 transition-transform group-open:rotate-0" />
              <span>{w.wellHeading(wellLines.length)}</span>
            </summary>
            <ul className="list-none">
              {wellLines.map((f) => (
                <Line key={f.key} fact={f} w={w} open={open} quiet />
              ))}
            </ul>
          </details>
        ) : null}

        {always.length > 0 ? (
          <ul className="list-none" data-spring-always="">
            {always.map((f) => (
              <Line key={f.key} fact={f} w={w} open={open} quiet />
            ))}
          </ul>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          {readAt ? <p className={HINT}>{w.readAt(readAt)}</p> : null}
          <button type="button" className={BTN_SECONDARY} onClick={onReadAgain} data-spring-again="">
            {w.readAgain}
          </button>
        </div>
      </section>
    </div>
  );
}
