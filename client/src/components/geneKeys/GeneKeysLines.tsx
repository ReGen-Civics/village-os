/**
 * THE LINES CARD: what the seal opens, and what the profile shows.
 *
 * The Activation Sequence (Life's Work, Evolution, Radiance, Purpose), each
 * sphere with its key, its line and the word genekeys.com gives that line in
 * that sphere; Love and Prosperity folded beneath it (opened 2026-10-30, after
 * their live test); then how this person works best (Human Design type,
 * strategy, authority); then the way to Richard Rudd's own work. Richard has agreed to
 * Amora using Gene Keys naming, and every card sends people to genekeys.com to
 * go deeper (Rye, 2026-10-22).
 *
 * The owner's copy adds their controls: show or hide, the guide's yes and
 * whether it talks plainly, share, find again, remove. Somebody else's copy
 * never shows a control.
 */
import { useState } from "react";
import { Link } from "wouter";
import { GENE_KEYS_SITE, MOON_SPHERES, SIGNS, withArticle, type GeneKeysView, type OwnGeneKeysView, type SphereView } from "@shared/geneKeys";
import { changeMyGeneKeys, removeMyGeneKeys, GeneKeysRefusal } from "@/lib/geneKeysApi";
import { useModuleOn } from "@/modules/ModuleProvider";
import { setMyGeneKeys } from "./useMyGeneKeys";
import { useGuideName } from "@/hooks/useGuideName";
import { guideNameAtSentenceStart } from "@shared/guideName";
import ShareLines from "./ShareLines";
import { BTN_LINK, BTN_PLAIN, EYEBROW, HINT, TILE } from "./ui";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";

function SphereTile({ s }: { s: SphereView }) {
  return (
    <div className={TILE}>
      <span className="text-sm font-medium text-foreground">{s.name}</span>
      {s.tagline ? <span className="text-xs text-muted-foreground">{s.tagline}</span> : null}
      <span className="font-display text-3xl text-notice">{s.keyLine}</span>
      <span className="text-xs text-foreground">
        <Trans context="GeneKeysLines, span">Line {s.line} · {s.word}</Trans>
      </span>
    </div>
  );
}

export function GeneKeysLines({ view, whose }: { view: GeneKeysView; whose: string | null }) {
  const { t } = useLingui();
  const typeWithArticle = withArticle(view.type);
  // A birth time picked between windows can misread the Moon-led sphere; say so to the owner only.
  const chosen = "source" in view && (view as OwnGeneKeysView).source === "chosen";
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {view.spheres.map((s) => (
          <SphereTile key={s.sphere} s={s} />
        ))}
      </div>
      {view.love?.length ? (
        <details className="group rounded-xl border border-border bg-background p-4">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium text-foreground"><Trans context="GeneKeysLines, summary">Love and Prosperity</Trans></summary>
          <p className={`${EYEBROW} mt-3`}><Trans context="GeneKeysLines, p">Love</Trans></p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {view.love.map((s) => (
              <SphereTile key={s.sphere} s={s} />
            ))}
          </div>
          {chosen && view.love.some((s) => MOON_SPHERES.has(s.sphere)) ? (
            <p className={`${HINT} mt-2`}><Trans context="GeneKeysLines, p">Attraction follows the Moon. With a chosen birth time it may read differently.</Trans></p>
          ) : null}
          <p className={`${EYEBROW} mt-4`}><Trans context="GeneKeysLines, p">Prosperity</Trans></p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {view.prosperity.map((s) => (
              <SphereTile key={s.sphere} s={s} />
            ))}
          </div>
        </details>
      ) : null}
      <div className="flex flex-col gap-1 rounded-xl border border-border bg-background p-4">
        <p className={EYEBROW}>{whose ? t({ message: `How ${whose} works best`, context: "gene keys lines card, heading of how someone else works best" }) : t({ message: "How you work best", context: "gene keys lines card, heading of how you work best" })}</p>
        <p className="font-display text-2xl text-foreground">{whose ? view.type : t({ message: `You're ${typeWithArticle}`, context: "gene keys lines card, what your type is" })}</p>
        <p className="text-sm leading-relaxed text-foreground">
          <span className="font-semibold text-notice">{view.strategy}.</span> {view.strategyLine}
        </p>
        <p className="text-sm leading-relaxed text-foreground">
          <span className="font-semibold text-notice"><Trans context="GeneKeysLines, span">{view.authorityName} authority.</Trans></span> {view.authorityLine}
        </p>
        <p className="mt-1 text-xs text-muted-foreground"><Trans context="GeneKeysLines, p">Type, strategy and authority come from Human Design.</Trans></p>
      </div>
      <a className={BTN_LINK} href={GENE_KEYS_SITE} target="_blank" rel="noopener noreferrer">
        <Trans context="GeneKeysLines, a">Explore more in depth on genekeys.com
      </Trans></a>
    </div>
  );
}

/** The owner's own controls, under their card. */
/**
 * A member's own Western signs, in words, for them alone (0309): the Sun and
 * Moon of their birth, read on their device when they found their lines. A sign
 * the page could not be sure of (the Moon changed sign that day and no birth
 * time was given) is said to be unknown, not guessed.
 */
export function natalLine(signs: OwnGeneKeysView["signs"] | undefined): string | null {
  if (!signs || (signs.sun === null && signs.moon === null)) return null;
  const parts: string[] = [];
  if (signs.sun !== null) {
    const sunSign = SIGNS[signs.sun];
    parts.push(i18n._(msg({ message: `Sun in ${sunSign}`, context: "gene keys lines card, your Western sun sign" })));
  }
  if (signs.moon !== null) {
    const moonSign = SIGNS[signs.moon];
    parts.push(i18n._(msg({ message: `Moon in ${moonSign}`, context: "gene keys lines card, your Western moon sign" })));
  }
  if (signs.rising !== null) {
    const risingSign = SIGNS[signs.rising];
    parts.push(i18n._(msg({ message: `${risingSign} rising`, context: "gene keys lines card, your Western rising sign" })));
  }
  const unsure = signs.moon === null ? ` ${i18n._(msg({ message: "Your Moon changed sign on your birth day, so it needs your birth time to say which.", context: "gene keys lines card, why the moon sign is not given" }))}` : "";
  const signList = parts.join(", ");
  return i18n._(msg({ message: `Western astrology, yours alone to see: ${signList}.${unsure}`, context: "gene keys lines card, your Western signs, for you alone" }));
}

export function GeneKeysOwnerControls({ mine }: { mine: OwnGeneKeysView }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The village's own guide, or "the village guide" while it has no name.
  const guide = useGuideName().name;

  const act = async (fn: () => Promise<OwnGeneKeysView | null>) => {
    setBusy(true);
    setProblem(null);
    try {
      setMyGeneKeys(await fn());
    } catch (e) {
      setProblem(e instanceof GeneKeysRefusal ? e.message : t({ message: "That did not save. Try again.", context: "gene keys lines card, a save was refused" }));
    } finally {
      setBusy(false);
    }
  };

  const shown = mine.visibility === "show";
  const signs = natalLine(mine.signs);
  const cards = useModuleOn("session-card");
  const guideStart = guideNameAtSentenceStart(guide);
  const shownLine = shown
    ? t({ message: "Shown on your profile, in your circle and on your role applications.", context: "gene keys lines card, controls, where your lines are shown" })
    : t({ message: "Hidden. Only you see your lines.", context: "gene keys lines card, controls, your lines are hidden" });
  const guideLine = mine.maia
    ? mine.maiaPlain
      ? t({ message: `${guideStart} uses your lines to choose its suggestions, and talks to you plainly.`, context: "gene keys lines card, controls, the guide uses your lines and talks plainly" })
      : t({ message: `${guideStart} uses your lines to shape its suggestions, and says when it does.`, context: "gene keys lines card, controls, the guide uses your lines" })
    : t({ message: `${guideStart} does not use your lines.`, context: "gene keys lines card, controls, the guide does not use your lines" });
  const cardsLine = mine.inCards
    ? mine.maia && shown
      ? t({ message: "Session cards can read your lines.", context: "gene keys lines card, controls, session cards may read your lines" })
      : t({ message: `Session cards read your lines only while they are shown and ${guide} may use them.`, context: "gene keys lines card, controls, session cards read your lines under two conditions" })
    : t({ message: "Session cards welcome you by name and leave your lines out.", context: "gene keys lines card, controls, session cards leave your lines out" });
  const cardsOffLine = t({ message: "Your village has not turned session cards on, so this choice waits for when it does.", context: "gene keys lines card, controls, the village has session cards off" });
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <p className={HINT}>
        {shownLine}{" "}
        {guideLine}{" "}
        {cardsLine}
        {cards ? "" : ` ${cardsOffLine}`}
      </p>
      {signs ? <p className={HINT}>{signs}</p> : null}
      {mine.stale ? (
        <p className="text-sm text-notice"><Trans context="GeneKeysLines, p">Your lines were found with an older calculator. Find them again to be sure they are right.</Trans></p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={BTN_PLAIN} disabled={busy} onClick={() => act(() => changeMyGeneKeys({ visibility: shown ? "hide" : "show" }))}>
          {shown ? t({ message: "Hide my lines", context: "gene keys lines card, controls, button that hides your lines" }) : t({ message: "Show my lines", context: "gene keys lines card, controls, button that shows your lines" })}
        </button>
        <button type="button" className={BTN_PLAIN} disabled={busy} onClick={() => act(() => changeMyGeneKeys({ maia: !mine.maia }))}>
          {mine.maia ? t({ message: `Stop ${guide} using them`, context: "gene keys lines card, controls, button that stops the guide using your lines" }) : t({ message: `Let ${guide} use them`, context: "gene keys lines card, controls, button that lets the guide use your lines" })}
        </button>
        {mine.maia ? (
          <button type="button" className={BTN_PLAIN} disabled={busy} onClick={() => act(() => changeMyGeneKeys({ maiaPlain: !mine.maiaPlain }))}>
            {mine.maiaPlain ? t({ message: `Let ${guide} speak to my type`, context: "gene keys lines card, controls, button that lets the guide speak to your type" }) : t({ message: "Talk to me plainly", context: "gene keys lines card, controls, button that asks the guide to talk plainly" })}
          </button>
        ) : null}
        {/* Shown whether or not the village has session cards on, so a member decides before a card ever reads them. */}
        <button type="button" className={BTN_PLAIN} disabled={busy} onClick={() => act(() => changeMyGeneKeys({ cards: !mine.inCards }))}>
          {mine.inCards ? t({ message: "Leave me out of session cards", context: "gene keys lines card, controls, button that leaves you out of session cards" }) : t({ message: "Read me on session cards", context: "gene keys lines card, controls, button that lets session cards read you" })}
        </button>
        <ShareLines view={mine} />
        <Link href="/profile/gene-keys" className={BTN_PLAIN}>
          <Trans context="GeneKeysLines, Link">Find them again
        </Trans></Link>
        <button
          type="button"
          className={BTN_LINK}
          disabled={busy}
          onClick={() => act(async () => ((await removeMyGeneKeys()) ? null : mine))}
        >
          <Trans context="GeneKeysLines, button">Remove my Gene Keys
        </Trans></button>
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
