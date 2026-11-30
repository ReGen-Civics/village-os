/**
 * THE CRASH LIST (design/SPRING.md 2.7 and N6, D5): pages that crashed in members' browsers, kept inside the garden.
 * Today this list is on `/village-health`, a member page with an admin card; the Spring opens it from Now's crash
 * line in one press. The card is today's, reused unchanged (`BrowserCrashesCard`), fed from the Spring's own read so
 * the page can say what the card cannot: that the list could not be read, or that it is empty.
 */
import { useCallback } from "react";
import { BTN_SECONDARY, CARD, EYEBROW, H2, HINT, LEDE } from "@/components/journey/look";
import { BrowserCrashesCard, type BrowserCrashes } from "@/components/health/BrowserCrashesCard";
import type { CrashesBody, Read } from "./springFacts";
import { useSpringWords } from "./springWords";

export default function CrashesView({ read, onBack }: { read: Read<CrashesBody>; onBack: () => void }) {
  const w = useSpringWords();
  const body = read.phase === "ready" ? read.body : null;
  const load = useCallback(
    async (): Promise<BrowserCrashes | null> =>
      body
        ? { crashes: Array.isArray(body.crashes) ? (body.crashes as BrowserCrashes["crashes"]) : [], signatures: Array.isArray(body.signatures) ? (body.signatures as BrowserCrashes["signatures"]) : [] }
        : null,
    [body],
  );
  const empty = !!body && !(body.crashes ?? []).length && !(body.signatures ?? []).length;
  return (
    <section aria-labelledby="spring-crashes" className={`${CARD} spring-status space-y-4`} data-spring-crashes={read.phase}>
      <div className="space-y-1">
        <p className={EYEBROW}>{w.title.crashes}</p>
        <h2 id="spring-crashes" className={H2}>
          {w.crashesHeading}
        </h2>
        <p className={LEDE}>{w.crashesLede}</p>
      </div>
      {read.phase === "loading" ? (
        <p className={HINT} role="status">
          {w.loadingLine}
        </p>
      ) : read.phase === "failed" ? (
        <p className="text-sm text-foreground">{read.status === 401 || read.status === 403 ? w.refused(null) : w.unknown("crashes", read.status)}</p>
      ) : empty ? (
        <p className="text-sm text-foreground">{w.crashesNone}</p>
      ) : (
        <BrowserCrashesCard load={load} />
      )}
      {read.phase !== "loading" ? <p className="text-xs text-muted-foreground">{read.phase === "ready" ? w.readFromAt("crashes", read.at) : null}</p> : null}
      <button type="button" className={BTN_SECONDARY} onClick={onBack}>
        {w.backToNow}
      </button>
    </section>
  );
}
