/**
 * PULL A CARD, in the live room's drop in (Rye, 2026-10-30). Optional: the
 * card waits face down until somebody pulls it, and anyone in the room may,
 * as often as they like. Every screen in the room sees the new card within a
 * few seconds.
 *
 * WHAT A CARD SHOWS. The day's sky in two labelled panels, Human Design and
 * Gene Keys on one side and Western astrology on the other; the collective
 * reading, each paragraph marked with its system; the viewer's own line,
 * private to them until they share it; the lines others shared; who was
 * welcomed by name; and a few ways to hold the session today. For a tension
 * on the agenda, the facilitator can park an item for next time from here,
 * with the room's own item door, and nothing else changes on its own.
 *
 * A LENS, NEVER A FORECAST. The card says so under the button, and its words
 * invite rather than predict (shared/sessionCard.ts).
 *
 * Draws nothing while the module is off, for somebody not in the room, and
 * once the session has closed (its cards are deleted then).
 *
 * Every colour is a theme token, so on the room's night it reads in the
 * village's own gold and ink. With reduced motion asked for, the card appears
 * without turning over.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { m } from "framer-motion";
import { Link } from "wouter";
import { SYSTEM_LABELS, SIGNS, andList, dayMeaning, moonPhaseName, type CardView, type CardsAnswer, type CardSystem } from "@shared/sessionCard";
import type { SessionView } from "@shared/sessions";
import { useModuleOn } from "@/modules/ModuleProvider";
import { useReducedMotion } from "@/components/natural/useReducedMotion";
import MoonGlyph from "@/components/calendar/MoonGlyph";
import LineBars from "./LineBars";
import { CardRefusal, pullCard, shareMyLine } from "@/lib/sessionCardApi";
import { BTN_QUIET, BTN_SECONDARY, EYEBROW, H3, HINT, SOFT } from "@/components/sessions/roomUi";
import type { RoomActions } from "@/components/sessions/useSessionRoom";
import { useGuideName } from "@/hooks/useGuideName";
import { fillGuideName } from "@shared/guideName";
import { CARD_POLL_MS, publishCards, useSharedCards } from "./sharedCards";
// A value import of the runtime, so the build compiles these messages (client/src/config/navWords.ts says why).
import { i18n as appI18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { live } from "@/components/seasonPlaces/liveWords";

/** How often an open card reads the room's cards, so a card pulled on another phone arrives. */
export { CARD_POLL_MS };

const CARD_MSGS = {
  title: msg({ message: "Pull a card", context: "session card, pull a card panel: heading" }),
  lede: msg({ message: "Optional. Today's sky and the people here, read together. A lens for being present: take what is useful.", context: "session card, pull a card panel: lede" }),
  pull: msg({ message: "Pull a card", context: "session card, pull a card panel: button that pulls the first card" }),
  again: msg({ message: "Pull another", context: "session card, pull a card panel: button that pulls another card" }),
  pulling: msg({ message: "Reading the sky", context: "session card, pull a card panel: pulling" }),
  forYou: msg({ message: "For you", context: "session card, pull a card panel: label over the reading for the member" }),
  shareMine: msg({ message: "Share mine with the room", context: "session card, pull a card panel: share mine" }),
  keepMine: msg({ message: "Keep mine private", context: "session card, pull a card panel: keep mine" }),
  sharedMine: msg({ message: "Shared with the room.", context: "session card, pull a card panel: shared mine" }),
  privateMine: msg({ message: "Only you see this.", context: "session card, pull a card panel: private mine" }),
  fromOthers: msg({ message: "Shared by", context: "session card, pull a card panel: label before the names of the people who shared" }),
  waysToHold: msg({ message: "Ways to hold today", context: "session card, pull a card panel: ways to hold" }),
  park: msg({ message: "Park for next time", context: "session card, pull a card panel: button that parks a way to hold for next time" }),
  parked: msg({ message: "Parked for next time.", context: "session card, pull a card panel: shown once ways are parked" }),
  earlier: msg({ message: "Earlier card", context: "session card, pull a card panel: button to the earlier card" }),
  newer: msg({ message: "Newer card", context: "session card, pull a card panel: button to the newer card" }),
  // {name} is the village's own guide (shared/guideName.ts), filled where the card is drawn.
  maia: msg({ message: "Woven by {name} from today's sky and the lines of the people here.", context: "session card, pull a card panel: under a card the village guide wove, said with the guide's name" }),
  plain: msg({ message: "Read from today's sky and the lines of the people here.", context: "session card, pull a card panel: plain" }),
  readNext: msg({ message: "This card was read before you joined in. The next card reads you.", context: "session card, pull a card panel: read next" }),
  notRead: {
    "no-lines": msg({ message: "Find your Gene Keys, Human Design and astrology, and the next card will read you too.", context: "session card, pull a card panel: why the card did not read the member, no lines yet" }),
    hidden: msg({ message: "Your lines are hidden, so the card welcomes you by name and reads nothing of yours.", context: "session card, pull a card panel: why the card did not read the member, lines hidden" }),
    "no-maia": msg({ message: "Let {name} use your lines and the next card will read you too.", context: "session card, pull a card panel: why the card did not read the member, the guide is not allowed to use the lines, said with the guide's name" }),
    "left-out": msg({ message: "You asked to be left out of cards, so the card welcomes you by name.", context: "session card, pull a card panel: why the card did not read the member, the member left cards off" }),
    "not-asked": msg({ message: "Say yes to session cards in your Gene Keys controls and the next card will read you too.", context: "session card, pull a card panel: why the card did not read the member, cards never asked" }),
  },
};

/** The words, drawn when read. A `{name}` stays literal for `fillGuideName` to fill (liveWords.ts). */
export const CARD_WORDS = live(CARD_MSGS, appI18n, { name: "{name}" });

const SYSTEM_TAG = "font-body text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground";

function SystemTag({ system }: { system: CardSystem }) {
  return <span className={SYSTEM_TAG}>{SYSTEM_LABELS[system]}</span>;
}

/** The Sun's line, in the bars the daily card draws too (LineBars.tsx). */
function SunLine({ line }: { line: number }) {
  const { t } = useLingui();
  return <LineBars line={line} className="h-7 w-6" label={t({ message: `Line ${line} of 6`, context: "PullACard, aria-label" })} />;
}

function timeWords(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", weekday: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/**
 * The sky's numbers, folded away (the lead, 7 Dec 2026: "We just need the meaning"). Closed until somebody
 * opens it; the reading above never needs it.
 */
function Sky({ card }: { card: CardView }) {
  const s = card.sky;
  return (
    <details className="group">
      <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring">
        <Trans context="PullACard: the fold that holds the day's gate, line and sign numbers">Details: today's sky, in numbers</Trans>
      </summary>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div className={SOFT}>
          <div className="flex items-center justify-between gap-2">
            <SystemTag system="human-design" />
            <SunLine line={s.gates.Sun.line} />
          </div>
          <ul className="mt-1.5 space-y-0.5 text-sm text-foreground">
            <li><Trans context="PullACard, li">Sun in gate {s.gates.Sun.gate}, line {s.gates.Sun.line}</Trans></li>
            <li><Trans context="PullACard, li">Earth in gate {s.gates.Earth.gate}, line {s.gates.Earth.line}</Trans></li>
            <li><Trans context="PullACard, li">Moon in gate {s.gates.Moon.gate}</Trans></li>
          </ul>
        </div>
        <div className={SOFT}>
          <SystemTag system="western" />
          <ul className="mt-1.5 space-y-0.5 text-sm text-foreground">
            <li><Trans context="PullACard, li">Sun in {SIGNS[s.signs.Sun]}</Trans></li>
            <li>
              <Trans context="PullACard, li">{moonPhaseName(s.moonPhase)} in {SIGNS[s.signs.Moon]}</Trans>
            </li>
            {s.retro.length ? <li><Trans context="PullACard, li">Retrograde: {andList(s.retro)}</Trans></li> : null}
            {s.moonVoidUntil ? <li><Trans context="PullACard, li">Moon void of course until {timeWords(s.moonVoidUntil)}</Trans></li> : null}
          </ul>
        </div>
      </div>
    </details>
  );
}

function ParkItems({ view, actions }: { view: SessionView; actions: RoomActions }) {
  const [done, setDone] = useState<Set<number>>(new Set());
  const waiting = view.items.filter((i) => i.status === "waiting" && !done.has(i.id));
  if (!waiting.length) return done.size ? <p className={HINT}>{CARD_WORDS.parked}</p> : null;
  return (
    <ul className="mt-2 space-y-1">
      {waiting.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 break-words text-sm text-foreground">{item.title}</span>
          <button
            type="button"
            className={BTN_QUIET}
            onClick={async () => {
              const r = await actions.patchItem(item.id, { status: "parked" });
              if (r.ok) setDone((d) => new Set(d).add(item.id));
            }}
          >
            {CARD_WORDS.park}
          </button>
        </li>
      ))}
    </ul>
  );
}

function CardFace({
  card,
  answer,
  view,
  actions,
  onShare,
  busy,
}: {
  card: CardView;
  answer: CardsAnswer;
  view: SessionView;
  actions?: RoomActions;
  onShare(shared: boolean): void;
  busy: boolean;
}) {
  const guide = useGuideName().name;
  return (
    <div className="space-y-5">
      <div className="min-w-0">
        <p className={EYEBROW}>
          <Trans context="PullACard, p">Card {card.n} · pulled by {card.pulledByName}</Trans>
        </p>
        <p className="font-display text-3xl leading-tight text-foreground">{dayMeaning(card.sky).theme}</p>
        <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <Trans context="PullACard, p"><MoonGlyph phase={card.sky.moonPhase} size={16} />
          {moonPhaseName(card.sky.moonPhase)} in {SIGNS[card.sky.signs.Moon]}</Trans>
        </p>
      </div>

      <div className="space-y-3">
        {card.collective.map((c, i) => (
          <div key={i}>
            <SystemTag system={c.system} />
            <p className="mt-0.5 text-base leading-relaxed text-foreground">{c.text}</p>
          </div>
        ))}
        {card.welcomed.length ? <p className="text-base text-foreground"><Trans context="PullACard, p">Welcome too, {andList(card.welcomed)}.</Trans></p> : null}
      </div>

      <section className={SOFT} aria-labelledby={`card-${card.id}-mine`}>
        <h4 id={`card-${card.id}-mine`} className={H3}>
          {CARD_WORDS.forYou}
        </h4>
        {card.mine ? (
          <>
            <p className="mt-1.5 text-base leading-relaxed text-foreground">{card.mine}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => onShare(!card.mineShared)}>
                {card.mineShared ? CARD_WORDS.keepMine : CARD_WORDS.shareMine}
              </button>
              <span className={HINT}>{card.mineShared ? CARD_WORDS.sharedMine : CARD_WORDS.privateMine}</span>
            </div>
          </>
        ) : (
          <p className="mt-1.5 text-sm text-muted-foreground">
            {/* Read now but not on this card (a yes, or an arrival, after it was pulled): the next one reads them. */}
            {answer.notRead === null ? CARD_WORDS.readNext : fillGuideName(CARD_WORDS.notRead[answer.notRead], guide)}{" "}
            {answer.notRead && answer.notRead !== "left-out" ? (
              <Link href="/profile/gene-keys" className="text-notice underline underline-offset-2">
                <Trans context="PullACard, Link">Your Gene Keys
              </Trans></Link>
            ) : null}
          </p>
        )}
      </section>

      {card.shared.length ? (
        <ul className="space-y-2">
          {card.shared.map((s, i) => (
            <li key={i} className="text-base leading-relaxed text-foreground">
              <span className="font-semibold">{s.name}:</span> {s.line}
            </li>
          ))}
        </ul>
      ) : null}

      {card.suggestions.length ? (
        <section aria-labelledby={`card-${card.id}-ways`}>
          <h4 id={`card-${card.id}-ways`} className={H3}>
            {CARD_WORDS.waysToHold}
          </h4>
          <ul className="mt-2 space-y-2">
            {card.suggestions.map((s) => (
              <li key={s.kind} className={SOFT}>
                <SystemTag system={s.system} />
                <p className="mt-0.5 text-sm leading-relaxed text-foreground">{s.words}</p>
                {s.kind === "hold-conflict" && view.me.facilitates && actions ? <ParkItems view={view} actions={actions} /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Sky card={card} />

      <p className={HINT}>{card.source === "maia" ? fillGuideName(CARD_WORDS.maia, guide) : CARD_WORDS.plain}</p>
    </div>
  );
}

export default function PullACard({ view, actions, className = "" }: { view: SessionView; actions?: RoomActions; className?: string }) {
  const on = useModuleOn("session-card");
  const reduced = useReducedMotion();
  const live = on && view.me.joined && view.status === "open";
  const [answer, setAnswer] = useState<CardsAnswer | null>(null);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const newest = useRef<number | null>(null);
  const { t } = useLingui();

  const take = useCallback((a: CardsAnswer) => {
    setAnswer(a);
    const top = a.cards[0]?.id ?? null;
    // A new card, from this phone or another, comes to the front.
    if (top !== newest.current) setAt(0);
    newest.current = top;
  }, []);

  // The room's one card poll, shared with the invitation that follows a member through every stage.
  const polled = useSharedCards(view.id, live);
  useEffect(() => {
    if (polled) take(polled);
  }, [polled, take]);

  if (!live) return null;

  const act = async (fn: () => Promise<CardsAnswer>) => {
    setBusy(true);
    setProblem(null);
    try {
      const a = await fn();
      take(a);
      publishCards(view.id, a);
    } catch (e) {
      setProblem(e instanceof CardRefusal ? e.message : t({ message: "That did not work. Try again.", context: "pull a card panel: pulling or sharing a card failed" }));
    } finally {
      setBusy(false);
    }
  };

  const cards = answer?.cards ?? [];
  const card = cards[at] ?? null;
  const mayPull = answer ? answer.mayPull : true;

  return (
    <section aria-labelledby="pull-a-card" aria-busy={busy} className={className}>
      <h3 id="pull-a-card" className={`${H3} mb-2`}>
        {CARD_WORDS.title}
      </h3>
      {card && answer ? (
        <m.div
          key={card.id}
          initial={reduced ? false : { rotateY: 90, opacity: 0 }}
          animate={{ rotateY: 0, opacity: 1 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          style={{ transformPerspective: 900 }}
        >
          <CardFace card={card} answer={answer} view={view} actions={actions} busy={busy} onShare={(shared) => act(() => shareMyLine(view.id, card.id, shared))} />
        </m.div>
      ) : (
        <p className={HINT}>{CARD_WORDS.lede}</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {mayPull ? (
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => act(() => pullCard(view.id))}>
            {busy ? CARD_WORDS.pulling : card ? CARD_WORDS.again : CARD_WORDS.pull}
          </button>
        ) : null}
        {cards.length > 1 ? (
          <>
            <button type="button" className={BTN_QUIET} disabled={at >= cards.length - 1} onClick={() => setAt((i) => Math.min(cards.length - 1, i + 1))}>
              {CARD_WORDS.earlier}
            </button>
            <button type="button" className={BTN_QUIET} disabled={at === 0} onClick={() => setAt((i) => Math.max(0, i - 1))}>
              {CARD_WORDS.newer}
            </button>
          </>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
