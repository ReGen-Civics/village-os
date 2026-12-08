import Layout from "@/components/Layout";
import { useGlossary } from "@/hooks/useGlossary";
import { readerLanguage } from "@/lib/readerLanguage";
import { useLocale } from "@/i18n/LocaleProvider";
import { BTN_PRIMARY, WORLD } from "@/components/journey/look";
import CircleName from "@/components/circles/CircleName";
import { anchorCircleId } from "@shared/circlePicker";
import { Link } from "wouter";
import { m, AnimatePresence } from "framer-motion";
import { ArrowRight, ChevronDown } from "lucide-react";
import { MushroomNetwork } from "@/components/sacred/living";
import { iconFor } from "@/lib/circleIcons";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import CircleScene from "@/components/CircleScene";
import CirclesMiniMap from "@/components/CirclesMiniMap";
import { cssColourForCircle } from "@shared/circleView";
import InfoTip from "@/components/InfoTip";
import { gameFetch, useSeason } from "@/lib/gameApi";
import { PeopleLockNote, type PeopleTier } from "@/components/PeopleLock";
import SeatAction from "@/components/power/SeatAction";
import { ComingSoonChip } from "@/components/ComingSoon";
import { applyHrefFor, guardedAction, termsSlotFor } from "@/components/power/SeatTermsSlot";
import SeatHistory from "@/components/power/SeatHistory";
import SeatSheet from "@/components/power/SeatSheet";
import SeatTradingCard from "@/components/power/SeatTradingCard";
import { useClassNames } from "@/components/power/useClassNames";
import { useModule } from "@/modules/ModuleProvider";
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { useUserOrVisitor } from "@/lib/newcomer";
import { fromOrgSeat, orgHolderName, seasonForSheet, seatHistoryShown } from "@shared/roleSheetInputs";
import { roleSheetWords } from "@/components/power/roleSheetMirror";
import CircleLines, { type CircleHolder } from "@/components/geneKeys/CircleLines";
import { coordinatingCircle } from "@shared/coordinatingCircle";
import { usePageContent } from "@/hooks/usePageContent";
import { Emphasized } from "@/components/PageText";
import { fillVars } from "@shared/pageContent/resolve";
import { CIRCLES_PAGE, COORDINATOR_WORD } from "@shared/pageContent/circles";
import { Trans } from "@lingui/react/macro";

// The living network behind the heading: lazy, and only once the circles have arrived (LIVING MOTION).

/**
 * How roles are going has its own page since 27 Nov 2026 (/admin/role-progress, the lead: "take it away from the end
 * of circles"). A link already sent to /circles#role-measures still lands there, on the page's title.
 */
export const MOVED_MEASURES = { hash: "#role-measures", to: "/admin/role-progress#role-measures" } as const;

/** Sentences a village left blank are not drawn. */
const filled = (...texts: string[]) => texts.filter((t) => t.trim() !== "");

/**
 * A paragraph with up to two of its words given an explanation. Each word is
 * found as typed, its first time in the paragraph, and becomes an InfoTip
 * trigger; a word the paragraph does not contain, or one with no explanation,
 * is simply not given one.
 */
function Tipped({ text, tips }: { text: string; tips: Array<{ term: string; tip: string }> }) {
  const live = tips.filter((t) => t.term.trim() !== "" && t.tip.trim() !== "");
  const out: ReactNode[] = [];
  const used = new Set<number>();
  let rest = text;
  while (rest) {
    let best = -1;
    let at = -1;
    live.forEach((t, i) => {
      const found = used.has(i) ? -1 : rest.indexOf(t.term);
      if (found >= 0 && (at < 0 || found < at)) [best, at] = [i, found];
    });
    if (best < 0) {
      out.push(<Fragment key={out.length}>{rest}</Fragment>);
      break;
    }
    used.add(best);
    out.push(<Fragment key={out.length}>{rest.slice(0, at)}</Fragment>);
    out.push(
      <InfoTip key={out.length} tip={live[best].tip}>
        {live[best].term}
      </InfoTip>,
    );
    rest = rest.slice(at + live[best].term.length);
  }
  return <>{out}</>;
}

/** The line at the foot of an opened circle's panel, or null when the village hid it. */
interface CardWords {
  label: string;
  /** For a circle under the top circle, its name already filled in. */
  linked: string;
  /** For the top circle itself, and every circle in a village with none. */
  flat: string;
}

interface CircleEntry {
  id: string;
  anchor?: boolean;
  name: string;
  subtitle?: string;
  stage: "today" | "future";
  description?: string;
  domain?: string;
  members?: string;
  /** The seats this circle carries, which are its focus areas. Each opens its card. */
  seats: Array<{ id: string; name: string; comingSoon?: boolean; futureVenture?: boolean }>;
  icon?: string;
  color?: string;
  /** Optional scene override (motif id or /api/uploads/…); keywords otherwise. */
  scene?: string;
  /** Holders with an id, which only a signed-in member's read carries: the circle's Gene Keys view reads these. */
  holders: CircleHolder[];
}

function CircleCard({ circle, expanded, onToggle, index, onOpenSeat, coordinator, words }: {
  circle: CircleEntry;
  expanded: boolean;
  onToggle: () => void;
  index: number;
  /** A seat chip was pressed: open that seat's card. */
  onOpenSeat: (seatId: string) => void;
  /** The circle the others link back to, from the village's own rows, or null. */
  coordinator: { id: string; name: string } | null;
  /** The village's words for the foot of the panel (Admin, Pages, Circles), or null when hidden. */
  words: CardWords | null;
}) {
  const Icon = iconFor(circle.icon);
  // A circle under the top circle reads the linked line; the top circle itself never reads that it links to itself.
  const footLine = words ? (coordinator && coordinator.id !== circle.id ? words.linked : words.flat) : "";
  /*
   * THE CARD WEARS THE SAME COLOUR THE MAP DRAWS.
   *
   * These cards resolved colour through the brand tone layer, which is
   * NEUTRAL GREY on a deployment that has not chosen a seed (index.css says
   * so on purpose: an untouched fork renders nobody's brand). So the map was
   * eleven hues and this page was half grey, and the two surfaces disagreed
   * about what colour a circle is while agreeing about everything else.
   *
   * `cssColourForCircle` is the map's resolver, so a circle is one colour
   * everywhere: here, on the canvas, in the mini render and in the accordion
   * key. A categorical palette is not a brand, which is why it does not
   * belong in the tone layer.
   *
   * THE INK IS ALWAYS DARK, and that is measured rather than assumed. All
   * eleven hues are mid-tones: against the near-black foreground the worst
   * is rose at 5.05:1 and the best is teal at 10.13:1, so every one clears
   * AA. Against WHITE every one of them fails, the worst at 1.77:1, which is
   * why `swatchFor`'s white-ink pairings cannot be reused here.
   */
  const hue = cssColourForCircle({ id: circle.id, color: circle.color ?? null });
  return (
    <div className="m-germ"
    >
      <button
        onClick={onToggle}
        className="w-full text-left bg-card hover:bg-card/80 transition-colors rounded-xl border border-border overflow-hidden"
      >
        {/* The circle's scene: foundation art chosen by what the circle is
            about (shared/circleScenes.ts), drawn in the village's own palette
            via the tone tokens. Decorative — the name below carries meaning. */}
        <CircleScene circle={circle} />
        <div className="p-6">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-4 flex-1">
            <div
              className="w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0 mt-1"
              style={{ background: hue }}
            >
              <Icon className="w-6 h-6 text-foreground" />
            </div>
            <div>
              <h3 className="font-display text-xl font-bold text-foreground">
                <CircleName name={circle.name} anchor={circle.anchor} />
              </h3>
              {circle.subtitle && (
                <p className="text-sm text-muted-foreground mt-1">
                  {circle.subtitle}
                </p>
              )}
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-muted-foreground transition-transform flex-shrink-0 ${expanded ? "rotate-180" : ""}`}
          />
        </div>
        </div>
      </button>

      <AnimatePresence>
        {expanded && (
          <m.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-muted/30 p-6 rounded-b-xl border border-t-0 border-border space-y-4">
              {circle.description && <p className="text-foreground">{circle.description}</p>}
              {/* The circle's own card: its words, its roles and who agreed to them. */}
              <Link
                href={`/circles/${encodeURIComponent(circle.id)}`}
                className="inline-flex min-h-11 items-center gap-1.5 font-medium text-foreground underline underline-offset-2"
              >
                <Trans context="circles page, the link from a circle's panel to its own card">Open this circle's card</Trans>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>

              <div className="grid md:grid-cols-2 gap-6">
                {circle.domain && (
                  <div>
                    <h4 className="font-semibold text-foreground mb-2"><Trans context="Circles, h4">Domain</Trans></h4>
                    <p className="text-sm text-muted-foreground">{circle.domain}</p>
                  </div>
                )}
                {circle.members && (
                  <div>
                    <h4 className="font-semibold text-foreground mb-2"><Trans context="Circles, h4">Who's In It</Trans></h4>
                    <p className="text-sm text-muted-foreground">{circle.members}</p>
                  </div>
                )}
              </div>

              {circle.holders.length > 0 ? <CircleLines holders={circle.holders} /> : null}

              {circle.seats.length > 0 && (
                <div>
                  <h4 className="font-semibold text-foreground mb-3"><Trans context="Circles, h4">Key Focus Areas</Trans></h4>
                  {/* Each seat opens its role card. These sit in the panel,
                      outside the header button, so no button nests in another. */}
                  <div className="flex flex-wrap gap-2">
                    {circle.seats.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onOpenSeat(s.id)}
                        aria-haspopup="dialog"
                        className="inline-flex min-h-11 items-center rounded-full px-3.5 text-xs font-medium text-foreground shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        style={{ background: hue }}
                      >
                        {s.name}
                        {(s.comingSoon || s.futureVenture) && <ComingSoonChip role={s} className="ml-2" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {words && footLine.trim() !== "" && (
                <div className="pt-4 border-t border-border">
                  <p className="text-xs text-muted-foreground break-words">
                    <strong>{words.label}</strong> {footLine}
                  </p>
                </div>
              )}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Circles() {
  const { locale } = useLocale(); // circle names come in the reader's language (lib/readerLanguage.ts)
  const [expandedCircle, setExpandedCircle] = useState<string | null>(null);
  const [circles, setCircles] = useState<CircleEntry[] | null>(null);
  // The rows as they arrived, kept whole for the mini map and the role card.
  // The circle cards flatten a circle into prose (`members`) and drop the
  // nesting and the seat states, which are exactly what both of those draw.
  const [raw, setRaw] = useState<{ circles: any[]; seats: any[]; village?: unknown }>({ circles: [], seats: [] });
  const [failed, setFailed] = useState(false);
  const [people, setPeople] = useState<PeopleTier | null>(null);
  const [seatCounts, setSeatCounts] = useState({ seats: 0, held: 0 });
  // The seat whose card is open in the sheet, by id.
  const [openSeat, setOpenSeat] = useState<string | null>(null);
  // The card's clock and the village's class names, one cached read each.
  const season = useSeason();
  const classNames = useClassNames();
  // A raised hand posts under `/api/map`, which the map module gates, so the
  // card offers one only while this reader's catalog lists that module as on.
  // The contact relay is the map's alone and is never offered here.
  const { t } = useLingui();
  const glossary = useGlossary();
  const authUser = useUserOrVisitor();
  // The old anchor of the measures: send it on to their own page.
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === MOVED_MEASURES.hash) window.location.replace(MOVED_MEASURES.to);
  }, []);
  const map = useModule("map");
  const raiseHand = !!map && map.lifecycle !== "off";
  // The map's room opens only to a reader the module serves: public to all, members to anyone signed in. Anyone else
  // gets the picture without a door (the five-reviewer QA pass, 25 Nov 2026).
  const mapOpens = !!map && (map.lifecycle === "public" || (map.lifecycle !== "off" && !!authUser));
  // Every word around the circles is the village's own, from Admin, Pages,
  // Circles (shared/pageContent/circles.ts). Null until the saved words have
  // arrived, so the defaults never flash first. The circles are not words:
  // they are the village's rows, read below.
  const page = usePageContent(CIRCLES_PAGE);

  // Circles are rows now (0049). What a circle IS and who is in it are read
  // from its seats rather than from hand-typed prose, so the page cannot go
  // on describing a circle the village stopped running.
  //
  // `gameFetch` carries the member's token; the bare `fetch` this replaces did
  // not, and `/api/org` tiers holder names behind `map.viewPeople` off the
  // Authorization header alone. So this page asked as a stranger however
  // signed in the reader was, and the names never arrived for anybody.
  useEffect(() => {
    gameFetch("/api/org", readerLanguage(locale))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        if (!data || !Array.isArray(data.circles)) throw new Error("bad shape");
        const seatsByCircle = new Map<string, any[]>();
        for (const r of data.roles ?? []) {
          const list = seatsByCircle.get(r.circleId) ?? [];
          list.push(r);
          seatsByCircle.set(r.circleId, list);
        }
        setPeople(data.people ?? null);
        const anchorOf = anchorCircleId(data.circles);
        setRaw({ circles: data.circles ?? [], seats: data.roles ?? [], village: data.village });
        setSeatCounts({
          seats: (data.roles ?? []).reduce((n: number, r: any) => n + Number(r.seats ?? 0), 0),
          held: (data.roles ?? []).reduce((n: number, r: any) => n + Number(r.holderCount ?? 0), 0),
        });
        setCircles(
          (data.circles as any[]).map((c: any, i: number) => {
            const seats = seatsByCircle.get(c.id) ?? [];
            // An agent's member row carries a vendor's name, so it is listed
            // as "An agent", the words the card and the public tier use.
            const heldBy = seats
              .flatMap((s: any) => (s.holders ?? []).map((h: any) => orgHolderName(h, roleSheetWords().words.agent)))
              .filter(Boolean);
            /*
             * A LIE THIS PAGE HAS BEEN TELLING SINCE THE NAMES WERE TIERED.
             *
             * The members line below fell back to "3 roles, none held yet"
             * whenever `heldBy` came back empty, and `heldBy` is built from
             * holder NAMES, which /api/org withholds from anyone without
             * map.viewPeople. This page never sent a token, so the names were
             * withheld from everybody, and every circle with people in it
             * announced itself as unheld to every reader it ever had.
             *
             * `holderCount` is public at every tier and always has been, so
             * the count is what the fallback is built from now. Names when we
             * have them, the true count when we do not, and "none held yet"
             * only when that is a fact.
             */
            // One entry per person with an id, whichever roles they hold here.
            const holders: CircleHolder[] = Array.from(
              new Map(
                seats
                  .flatMap((s: any) => s.holders ?? [])
                  .filter((h: any) => h?.userId && !h?.lapsed)
                  .map((h: any) => [String(h.userId), { id: String(h.userId), name: orgHolderName(h, roleSheetWords().words.agent) || t({ message: "A member", context: "circles page, a role holder with no name" }) }] as const),
              ).values(),
            );
            const seatCount = seats.length;
            const heldSeats = seats.reduce(
              (n: number, s: any) => n + Number(s.holderCount ?? 0),
              0,
            );
            return {
              id: String(c.id ?? c.name ?? `circle-${i}`),
              name: String(c.name ?? t({ message: "Untitled circle", context: "circles page, a circle with no name" })),
              anchor: String(c.id) === anchorOf,
              subtitle: c.purpose ?? "",
              description: c.purpose ?? "",
              // A forming or dormant circle is one the village has named and
              // not yet started running, which is what "future" always meant.
              stage: String(c.status ?? "active") === "active" ? "today" : "future",
              // The seats a circle carries ARE its focus areas.
              seats: seats.filter((s: any) => s.name).map((s: any) => ({ id: String(s.id), name: String(s.name), ...(s.comingSoon === true ? { comingSoon: true } : {}), ...(s.futureVenture === true ? { futureVenture: true } : {}) })),
              /*
               * These two travelled from the admin form into the database and
               * were then deleted by `/api/org`'s projection, one line before
               * the wire. Every card on this page drew the fallback swatch and
               * the fallback glyph however carefully a village had chosen
               * otherwise, and nothing anywhere reported a problem.
               *
               * `shared/circleView.ts` is the projection now and it carries
               * both, so a colour set once shows up here, on the power map and
               * in the mini render, which is the whole point of there being
               * one projection.
               */
              icon: c.icon ?? undefined,
              color: c.color ?? undefined,
              holders,
              members: heldBy.length
                ? Array.from(new Set(heldBy)).join(", ")
                : seats.length
                  ? heldSeats
                    ? t({ message: `${plural(seatCount, { one: "# role", other: "# roles" })}, ${plural(heldSeats, { one: "# role", other: "# roles" })} held`, context: "circles page, how many roles a circle has and how many are held" })
                    : t({ message: `${plural(seatCount, { one: "# role", other: "# roles" })}, none held yet`, context: "circles page, how many roles a circle has, none held" })
                  : "",
            } as CircleEntry;
          }),
        );
      })
      .catch(() => setFailed(true));
  }, [locale]);

  const toggle = (id: string) =>
    setExpandedCircle((prev) => (prev === id ? null : id));

  const today = (circles ?? []).filter((c) => c.stage === "today");
  const future = (circles ?? []).filter((c) => c.stage === "future");
  const openRow = openSeat ? (raw.seats.find((r) => String(r?.id) === openSeat) ?? null) : null;
  /*
   * THE CIRCLE THE OTHERS LINK BACK TO IS THE VILLAGE'S OWN.
   *
   * This page named "the General Coordinating Circle" in three sentences,
   * typed in, so every village read one village's top circle. It is now the
   * village's own top circle when its circles nest under one, and no circle
   * is named when they do not (shared/coordinatingCircle.ts).
   */
  const top = coordinatingCircle(raw.circles);
  const coordinator = top ? { id: String(top.id), name: String(top.name) } : null;

  if (!page) {
    return (
      <Layout>
        <section className="min-h-[70vh]" aria-busy="true" />
      </Layout>
    );
  }
  const { hero, card, together, closing } = page;
  // While the village's own intro still uses the word "domain", that word wears what the village wrote for it
  // (shared/glossary.ts), found the way the intro's other tipped words are.
  const domainWord = /\b(?:domains?|dominios?)\b/i.exec(hero.fields.intro ?? "")?.[0] ?? "";
  const groupToday = page.today;
  const groupFuture = page.future;
  // `{coordinator}` is the village's own top circle, filled here and never
  // typed. Only the linked words use it, and they only draw when there is one.
  const linked = (text: string) => (coordinator ? fillVars(text, { [COORDINATOR_WORD]: coordinator.name }) : text);
  const cardWords: CardWords | null = card.hidden
    ? null
    : { label: card.fields.label, linked: linked(card.fields.linked), flat: card.fields.flat };
  const togetherParagraphs = filled(
    filled(together.fields.first, coordinator ? linked(together.fields.acrossLinked) : together.fields.acrossFlat, together.fields.after).join(" "),
    together.fields.second,
    coordinator ? linked(together.fields.thirdLinked) : together.fields.thirdFlat,
  );

  return (
    <Layout>
      {/* D-10/M14: the night world, like every member page around it. */}
      <div className={WORLD} data-world="night">
      <section className="overflow-x-clip py-24">
        <div className="container">
          {/* The heading is the first thing on the page, so it is simply there: it no longer waits on the
              lazy animation engine at opacity 0. */}
          <div className="relative isolate text-center mb-16">
            <div className="w-16 h-16 rounded-full bg-notice/10 flex items-center justify-center mx-auto mb-6">
              <MushroomNetwork className="w-8 h-8 text-notice" />
            </div>
            <h1 className="font-display text-4xl md:text-5xl font-bold text-foreground mb-4 break-words">
              {hero.fields.headline}
            </h1>
            {/* R46 enchant-first: the surface line stays short and the
                mechanics live in the tooltips, which the village writes too. */}
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto mb-6 break-words">
              <Tipped
                text={hero.fields.intro}
                tips={[
                  { term: hero.fields.firstTerm, tip: hero.fields.firstTip },
                  { term: hero.fields.secondTerm, tip: hero.fields.secondTip },
                  { term: domainWord, tip: glossary?.domain ?? "" },
                ]}
              />
            </p>
            <Link href="/roles" className={BTN_PRIMARY}>
              {hero.fields.rolesLabel}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="max-w-4xl mx-auto">
            {/* Members-only people: the cards below still carry every circle
                and every seat, so this says which part is missing and why. */}
            {circles !== null && (
              <div className="mb-12">
                <PeopleLockNote people={people} seats={seatCounts.seats} held={seatCounts.held} />
              </div>
            )}
            {/* One region, present from first paint, that the loading line
                and the failure line take turns filling. A live region added
                to a node that MOUNTS with its own text is missed by some
                screen readers; this one is already there, so the swap from
                "Loading circles" to the refusal is what gets announced.
                role="status" and not "alert": a list that did not load is
                news, not an interruption of something the member was doing. */}
            <div role="status">
              {/* The loading line holds 60vh. It was 150px tall, so the
                  box on how circles work together sat on screen until the
                  list landed (5,000px of circles on this village) and then got
                  pushed off it: a 0.16 layout shift at 1280 wide, cold. At 60vh
                  the box starts below the fold, so the list arrives out of
                  sight of anything a visitor is reading. */}
              {circles === null && !failed && (
                <div className="text-center text-muted-foreground py-16 min-h-[60vh]"><Trans context="Circles, div">Loading circles…</Trans></div>
              )}
              {failed && (
                <div className="text-center text-muted-foreground py-16">
                  <Trans context="Circles, div">The circles are catching their breath. Please refresh in a moment.
                </Trans></div>
              )}
            </div>

            {/* The door to the map. A column of cards says what each circle
                IS; only the picture says how they sit together, and which
                seats are still waiting. Live, so it cannot go stale against
                the village it draws. */}
            {raw.circles.length > 0 && (
              <div className="mb-14">
                <CirclesMiniMap
                  circles={raw.circles}
                  seats={raw.seats}
                  door={
                    mapOpens
                      ? {}
                      : {
                          opens: false,
                          title: t({ message: "How the circles sit together", context: "circles page, the map picture for a visitor" }),
                          detail: t({ message: "The living map opens to members. This picture shows each circle and its roles: a hollow dot is a role still open.", context: "circles page, the map picture for a visitor" }),
                          ariaLabel: t({ message: "A picture of the village's circles and their roles", context: "circles page, the map picture for a visitor" }),
                        }
                  }
                />
              </div>
            )}

            {today.length > 0 && (
              <div className="mb-16">
                {/* A hidden heading hides only the words: the circles are the village's own and always show. */}
                {!groupToday.hidden && (
                  <div className="mb-6">
                    <h2 className="font-display text-2xl font-bold text-foreground mb-1 break-words">{groupToday.fields.heading}</h2>
                    {groupToday.fields.intro && (
                      <p className="text-muted-foreground text-sm break-words">{groupToday.fields.intro}</p>
                    )}
                  </div>
                )}
                <div className="space-y-4">
                  {today.map((circle, index) => (
                    <CircleCard
                      key={circle.id}
                      circle={circle}
                      expanded={expandedCircle === circle.id}
                      onToggle={() => toggle(circle.id)}
                      index={index}
                      onOpenSeat={setOpenSeat}
                      coordinator={coordinator}
                      words={cardWords}
                    />
                  ))}
                </div>
              </div>
            )}

            {future.length > 0 && (
              <div className="mb-4">
                {!groupFuture.hidden && (
                  <div className="mb-6">
                    <h2 className="font-display text-2xl font-bold text-foreground mb-1 break-words">{groupFuture.fields.heading}</h2>
                    {groupFuture.fields.intro && (
                      <p className="text-muted-foreground text-sm break-words">{groupFuture.fields.intro}</p>
                    )}
                  </div>
                )}
                <div className="space-y-4">
                  {future.map((circle, index) => (
                    <CircleCard
                      key={circle.id}
                      circle={circle}
                      expanded={expandedCircle === circle.id}
                      onToggle={() => toggle(circle.id)}
                      index={index}
                      onOpenSeat={setOpenSeat}
                      coordinator={coordinator}
                      words={cardWords}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* The seat a chip opened, as the same role card the map draws,
                in the phone sheet. `sheet-night` makes the sheet's own panel
                the night ground, so the card sits in no light frame. The
                sheet moves focus in, hands it back to the chip on close, and
                closes on Escape and on the backdrop. On a wide screen the
                sheet spans the window and the card keeps to this page's own
                column, so it opens flat at the width /roles shows it. */}
            {openRow && (
              <SeatSheet label={String(openRow.name ?? "")} onClose={() => setOpenSeat(null)} className="sheet-night px-3">
                <div className="mx-auto w-full max-w-4xl">
                  <SeatTradingCard
                    input={fromOrgSeat(openRow, raw.circles, people, raw.village, { raiseHand })}
                    ctx={{ now: new Date(), season: seasonForSheet(season), classNames }}
                    action={guardedAction(openRow, <SeatAction circleId={openRow.circleId ?? null} applyHref={applyHrefFor(openRow)} />)}
                    settings={termsSlotFor(openRow)}
                  />
                  {!openRow.isExample && (
                    <div className="mt-4 border-t border-border pt-3">
                      <SeatHistory roleId={String(openRow.id)} canSeePeople={seatHistoryShown(people, raw.seats)} />
                    </div>
                  )}
                </div>
              </SeatSheet>
            )}
          </div>

          {!together.hidden && (
          <div
            className="m-germ mt-16 bg-card p-8 rounded-2xl border border-border"
          >
            <h2 className="font-display text-2xl font-bold text-foreground mb-4 break-words">
              {together.fields.heading}
            </h2>
            <div className="space-y-4 text-muted-foreground">
              {togetherParagraphs.map((text, i) => (
                <p key={i} className="break-words">
                  <Emphasized text={text} />
                </p>
              ))}
            </div>
          </div>
          )}

          {!closing.hidden && (
          <div
            className="m-germ mt-12 text-center"
          >
            <Link href="/roles" className={BTN_PRIMARY}>
                {closing.fields.label}
                <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          )}

        </div>
      </section>
      </div>
    </Layout>
  );
}
