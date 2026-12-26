/**
 * MY ROLES: ONE CARD PER ROLE (the lead, 27 Nov 2026, the portal's next moves: "On My roles, Your
 * roles and the player card could merge into one card per role." His answer: "yes").
 *
 * The tab used to stack two panels about the same roles: "Your roles" (each role's name and term, how
 * much you give, Apply and Plan your season, your open proposals) and the player card under it (the
 * portrait, a tile per role, then each role in full). Now it is the player card alone, drawn in its
 * roles layout (`RolesLayout` in PlayerRoleCard.tsx): the portrait, then one card per role, each
 * carrying its art and health, its circle and term, the member's part of their commitment, and the
 * doors to the moon, the season plan and the role's own page. How much you give follows the roles it is
 * about, then the parts that are about the person across their roles, and the proposing door last,
 * before the member's role history.
 *
 * FOUR READS, ALL ALREADY THERE: the card (`/api/people/me/role-card`), the roles held and whether the
 * member may apply (`/api/season-plans/mine`), the member's open applications (asked only when they may
 * apply, because it answers 401 to anybody else), and their commitment. A card that cannot load falls
 * back to the plain "Your roles" panel, so the roles and the door are never lost with it.
 *
 * Its own file because Profile.tsx sits at the file-lines ratchet.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "wouter";
import { CalendarDays, Moon, UserPlus } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import type { RoleOut, TileOut } from "@shared/playerCard";
import type { PlayerCardPayload } from "@shared/playerCardPayload";
import { applySeatsHref } from "@shared/seatApplyLinks";
import { sharesOfYou, splitForRoles } from "@shared/commitment";
import { fetchMine, type HeldSeat, type MinePayload } from "@/components/seasonPlans/seasonPlansApi";
import { fetchApplications, type ServedApplication } from "@/components/governance/seatApplicationsApi";
import { fetchCard } from "@/components/playerCard/playerCardApi";
import { CARD_LOAD_WORDS, PlayerRoleCardView } from "@/components/playerCard/PlayerRoleCard";
import { FirstDaysContext } from "@/components/playerCard/CardLower";
import { Eyebrow } from "@/components/playerCard/cardParts";
import { RoleIconSvg } from "@/components/playerCard/roleIcons";
import RolesCommitment from "@/components/commitment/RolesCommitment";
import YourRolesSection, { YOUR_ROLES_WORDS, openApplicationsOf, standsWords } from "@/components/profile/YourRolesSection";
import { useMyCommitment } from "@/lib/useMyCommitment";
import { useProfileRead } from "@/lib/useProfileRead";
import { authToken } from "@/lib/gameApi";
import { useModuleOn } from "@/modules/ModuleProvider";
import BreathingLoader from "@/components/natural/BreathingLoader";
import ReadFailedTile from "./ReadFailedTile";

/** Where "This moon" goes: My moon on this page when the village runs it, else the card's own moon cycle. */
const MOON_ON_PAGE = "#my-moon";
const MOON_ON_CARD = "#pc-moons-h";

/** The member's part of their commitment for one role, in words, or null with nothing said. */
export function partOfYou(
  roleId: string,
  heldIds: readonly string[],
  now: { pct: number; split?: { roleId: string; share: number }[] | null } | null,
): { pct: number; share: number | null } | null {
  if (!now || !heldIds.includes(roleId)) return null;
  if (heldIds.length === 1) return { pct: now.pct, share: null };
  const split = splitForRoles(now.split ?? null, heldIds);
  if (!split) return { pct: now.pct, share: null };
  return { pct: sharesOfYou(now.pct, split).get(roleId) ?? 0, share: split.find((s) => s.roleId === roleId)?.share ?? 0 };
}

/** The role's art beside its title: the gold line icon its tile carried. */
function RoleMark({ tile }: { tile: TileOut | null }) {
  if (!tile) return null;
  return (
    <span className="pc-rolelead-icon" aria-hidden="true">
      <RoleIconSvg icon={tile.icon} />
    </span>
  );
}

/**
 * After a role's chips and health: what the "Your roles" list said about it that the card did not, the
 * member's part of their commitment (or that its term has ended), and the role's own place on /roles.
 * The moon and the season plan are the same door for every role, so they are drawn once, after the cards.
 */
function RoleLead({
  role,
  seat,
  part,
  manyRoles,
}: {
  role: { id: string; title: string };
  seat: HeldSeat | null;
  part: { pct: number; share: number | null } | null;
  manyRoles: boolean;
}) {
  const { t } = useLingui();
  const partWords = !part
    ? null
    : part.share !== null
      ? t({ message: `Your part: ${part.pct}% of you, ${part.share}% of what you give`, context: "profile My roles: a role's part of the member's commitment, split" })
      : manyRoles
        ? t({ message: `Shares the ${part.pct}% you give with your other roles`, context: "profile My roles: a role's part of the member's commitment, not split" })
        : t({ message: `You give it ${part.pct}% of yourself`, context: "profile My roles: the commitment of a member's only role" });
  return (
    <div className="pc-stack" data-role-lead={role.id}>
      {seat?.lapsed || partWords ? (
        <p className="pc-health">
          {seat?.lapsed ? <b>{standsWords(seat)}</b> : null}
          {partWords ? <span data-role-part="">{partWords}</span> : null}
        </p>
      ) : null}
      <div className="pc-doors">
        <Link href={`/roles?seat=${encodeURIComponent(role.id)}`} className="pc-tab">
          {t({ message: "On the roles page", context: "profile My roles: a role's door to its place on the Roles page" })}
        </Link>
      </div>
    </div>
  );
}

/** The moon and the season plan, the one door every role shares, drawn once after the cards. */
function MoonAndSeasonDoors({ moonHref }: { moonHref: string }) {
  const { t } = useLingui();
  return (
    <nav className="pc-doors" data-roles-doors="" aria-label={t({ message: "The moon and the season for your roles", context: "profile My roles: the doors every role shares, aria-label" })}>
      <a href={moonHref} className="pc-tab">
        <Moon aria-hidden="true" />
        {t({ message: "This moon", context: "profile My roles: the door to My moon, once for every role" })}
      </a>
      <Link href="/season#plan" className="pc-tab">
        <CalendarDays aria-hidden="true" />
        {t({ message: "Season plan", context: "profile My roles: the door to the season plan, once for every role" })}
      </Link>
    </nav>
  );
}

/** A failed read of the roles held, said on the card's own tile with a way to ask again (the old panel's sentence). */
function RolesReadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div data-roles-failed="">
      <ReadFailedTile night name="roles" words={YOUR_ROLES_WORDS.failed} onRetry={onRetry} />
    </div>
  );
}

/**
 * ONE READ OF THE ROLES HELD FOR THE TAB. The cards and the phone's jump line (RoleJumpLine) mount
 * together and both want `/api/season-plans/mine`; they share the read in flight, and a retry asks anew.
 *
 * A write announced on the profile asks anew too (lib/useProfileRead.ts). Every reader hears it in one turn,
 * so the first to ask starts the new read and the others share it.
 */
let mineInFlight: ReturnType<typeof fetchMine> | null = null;
let askedThisTurn = false;

/** Whether the role cards are drawn, for the jump line beside them (it renders in another slot). */
type CardState = "loading" | "shown" | "failed";
let cardState: CardState = "loading";
const cardWatchers = new Set<() => void>();
function setCardState(next: CardState) {
  if (next === cardState) return;
  cardState = next;
  cardWatchers.forEach((w) => w());
}
function onCardState(w: () => void) {
  cardWatchers.add(w);
  return () => cardWatchers.delete(w);
}
function readMine(fresh = false): ReturnType<typeof fetchMine> {
  if ((fresh && !askedThisTurn) || !mineInFlight) {
    const p = fetchMine();
    mineInFlight = p;
    askedThisTurn = true;
    void Promise.resolve().then(() => {
      askedThisTurn = false;
    });
    void p.finally(() => {
      if (mineInFlight === p) mineInFlight = null;
    });
  }
  return mineInFlight as ReturnType<typeof fetchMine>;
}

/**
 * THE SEATS HELD, for the plate's figure (B+): the same read the cards and the jump line share, so the count can
 * never disagree with the cards. Null until it lands and null when it failed: the plate then draws no figure.
 */
export function useHeldSeats(signedIn = true): HeldSeat[] | null {
  const [seats, setSeats] = useState<HeldSeat[] | null>(null);
  useProfileRead(
    useCallback((current, again) => {
      if (!signedIn) return;
      void readMine(again).then((a) => {
        if (current() && a.ok && Array.isArray(a.data?.heldSeats)) setSeats(a.data.heldSeats);
      });
    }, [signedIn]),
  );
  return seats;
}

/**
 * THE ROLES, ONE LINE, ON A PHONE (QA round 2): My moon draws first there (batch 157), so the cards start a
 * long scroll down. One quiet line above the moon names each role and jumps to its card. Absent with no role,
 * and on a desktop, where the cards come first.
 */
export function RoleJumpLine() {
  const { t } = useLingui();
  const cards = useSyncExternalStore(onCardState, () => cardState, () => cardState);
  const seats = useHeldSeats();
  // With the card failed, the plain panel stands in and has no card per role to jump to.
  if (!seats?.length || cards === "failed") return null;
  return (
    <p className="m-0 text-sm text-muted-foreground sm:hidden" data-role-jumps="">
      {t({ message: "Your roles:", context: "profile My roles: the phone's line that jumps to each role card" })}{" "}
      {seats.map((s, i) => (
        <span key={s.id}>
          {i > 0 ? ", " : null}
          <a href={`#role-${s.id}`} className="inline-flex min-h-11 items-center font-medium text-notice underline underline-offset-2">
            {s.name}
          </a>
        </span>
      ))}
    </p>
  );
}

/** The door to proposing: apply for roles and plan the season, the open proposals, and where to look. */
function ProposingDoor({ mine, apps }: { mine: MinePayload | null; apps: readonly ServedApplication[] }) {
  const { t } = useLingui();
  const mayApply = mine ? mine.mayApply !== false : false;
  return (
    <section aria-labelledby="pc-propose-h" className="pc-panel" data-proposing-door="">
      <div className="pc-headgroup">
        <Eyebrow gold>{t({ message: "Proposing", context: "profile My roles: the proposing door, eyebrow" })}</Eyebrow>
        <h3 id="pc-propose-h" className="pc-h2">
          {t({ message: "Take on a role", context: "profile My roles: the proposing door, heading" })}
        </h3>
      </div>
      {mine ? (
        mayApply ? (
          <>
            <p className="pc-dim pc-f14">{YOUR_ROLES_WORDS.applyLine}</p>
            <div className="pc-doors">
              {/* The door's one gold act; the rest are pills. */}
              <Link href={applySeatsHref([], { seasonId: mine.season?.id ?? null })} className="pc-tab pc-act">
                <UserPlus aria-hidden="true" />
                {YOUR_ROLES_WORDS.apply}
              </Link>
              <Link href="/season#plan" className="pc-tab">
                <CalendarDays aria-hidden="true" />
                {YOUR_ROLES_WORDS.plan}
              </Link>
            </div>
          </>
        ) : (
          // A guest is told before the wizard, never at its Review step (red team U5).
          <p className="pc-f14">{YOUR_ROLES_WORDS.membersOnly}</p>
        )
      ) : null}
      {apps.length > 0 ? (
        <div className="pc-stack">
          <h4 className="pc-h3">{YOUR_ROLES_WORDS.openHeading}</h4>
          <ul className="pc-stack m-0 list-none p-0">
            {apps.map((a) => (
              <li key={a.id}>
                <Link href={a.href || `/role-applications/${encodeURIComponent(a.id)}`} className="pc-tab" data-open-proposal={a.id}>
                  {a.seats.map((s) => s.name).join(", ")}: {a.statusWords}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="pc-doors">
        <Link href="/profile/characters" className="pc-tab">
          {YOUR_ROLES_WORDS.fits}
        </Link>
        <Link href="/roles" className="pc-tab">
          {YOUR_ROLES_WORDS.every}
        </Link>
      </div>
    </section>
  );
}

/** A role the member holds that the card did not draw (a card read a moment older than the roles). */
function ShortRoleCard({ seat, lead }: { seat: HeldSeat; lead: ReactNode }) {
  return (
    <article id={`role-${seat.id}`} aria-labelledby={`role-${seat.id}-h`} className="pc-rolecard" data-short-role="">
      <h3 id={`role-${seat.id}-h`} className="pc-roletitle">
        {seat.name}
      </h3>
      {seat.termEndsOn && !(seat.termOver ?? seat.lapsed) ? <p className="pc-dim pc-f14">{YOUR_ROLES_WORDS.until(seat.termEndsOn)}</p> : null}
      {lead}
    </article>
  );
}

export default function MyRoleCards({ firstDays = false }: { firstDays?: boolean }) {
  const { t, i18n } = useLingui();
  const locale = i18n.locale;
  const moonOn = useModuleOn("moon-review");
  // Asked only with a session: the route refuses anybody else, and a refused read logs red (membersOnlyReads.test.tsx).
  const commitment = useMyCommitment(!!authToken());
  const [card, setCard] = useState<PlayerCardPayload | null>(null);
  const [cardFailed, setCardFailed] = useState(false);
  const [mine, setMine] = useState<MinePayload | null>(null);
  const [mineFailed, setMineFailed] = useState(false);
  const [apps, setApps] = useState<ServedApplication[]>([]);

  /** What has already been read stays through a second read that fails; only a first one may fall back to the plain panel. */
  const inHand = useRef({ card: false, mine: false });
  const loadCard = useProfileRead(
    useCallback((current) => {
      setCardFailed(false);
      void fetchCard("me", locale).then((r) => {
        if (!current()) return;
        if (r.ok) {
          inHand.current.card = true;
          setCard(r.data);
        } else if (!inHand.current.card) setCardFailed(true);
      });
    }, [locale]),
  );

  const loadMine = useProfileRead(
    useCallback((current, again) => {
      setMineFailed(false);
      void readMine(again).then((a) => {
        if (!current()) return;
        if (!a.ok || !a.data || typeof a.data !== "object") {
          if (!inHand.current.mine) setMineFailed(true);
          return;
        }
        inHand.current.mine = true;
        setMine(a.data);
        if (a.data.mayApply !== false) {
          void fetchApplications().then((l) => {
            if (current() && l.ok && Array.isArray(l.data?.applications)) setApps(openApplicationsOf(l.data.applications));
          });
        }
      });
    }, []),
  );

  // Arriving by a link to one role (`/profile#role-<id>`) is the tabs' to land (ProfileTabs scrollWhenShown
  // follows it as the reads above land); a scroll of its own here read as the reader's and cut that short.
  // The phone's jump line reads whether the cards are there to jump to.
  useEffect(() => setCardState(cardFailed ? "failed" : card ? "shown" : "loading"), [card, cardFailed]);
  useEffect(() => () => setCardState("loading"), []);

  // The card is the whole tab; without it, the plain panel still carries the roles and the door, under
  // the card's own sentence and a way to ask again.
  if (cardFailed) {
    return (
      <div className="flex flex-col gap-4" data-card-failed="">
        <ReadFailedTile name="card" words={CARD_LOAD_WORDS.failed} onRetry={loadCard} />
        <YourRolesSection />
      </div>
    );
  }
  // Never a blank slot while the card is on its way: the leaf breathes where the roles will be.
  if (!card) {
    return (
      <div className="flex justify-center py-10" data-roles-loading="">
        <BreathingLoader label={t({ message: "Opening your roles", context: "profile My roles: waiting for the role cards" })} showLabel />
      </div>
    );
  }

  const held = mine?.heldSeats ?? [];
  const heldIds = held.map((s) => s.id);
  const seatOf = new Map(held.map((s) => [s.id, s]));
  const drawn = new Set(card.card.roles.map((r) => r.id));
  const manyRoles = Math.max(held.length, card.card.roles.length) > 1;
  const moonHref = moonOn ? MOON_ON_PAGE : MOON_ON_CARD;
  const leadFor = (role: { id: string; title: string }) => (
    <RoleLead
      role={role}
      seat={seatOf.get(role.id) ?? null}
      part={partOfYou(role.id, heldIds, commitment.now)}
      manyRoles={manyRoles}
    />
  );
  const undrawn = held.filter((s) => !drawn.has(s.id));

  return (
    <FirstDaysContext.Provider value={firstDays}>
      <section id="sheet-roles" aria-label={YOUR_ROLES_WORDS.heading} className="scroll-mt-28" data-my-role-cards="">
        <PlayerRoleCardView
          data={card}
          reload={loadCard}
          roles={{
            heading: YOUR_ROLES_WORDS.heading,
            mark: (tile) => <RoleMark tile={tile} />,
            lead: (r: RoleOut) => leadFor({ id: r.id, title: r.title }),
            extra: undrawn.length
              ? undrawn.map((s) => <ShortRoleCard key={s.id} seat={s} lead={leadFor({ id: s.id, title: s.name })} />)
              : null,
            empty: (
              <section aria-labelledby="pc-roles-h" className="pc-panel" data-no-roles="">
                <div className="pc-headgroup">
                  <h3 id="pc-roles-h" className="pc-h2">
                    {YOUR_ROLES_WORDS.heading}
                  </h3>
                </div>
                <p className="pc-f14">{YOUR_ROLES_WORDS.noSeats}</p>
                <p className="pc-dim pc-f14">
                  {t({ message: "Each role you take on gets its own card here, with its circle, its term and the moon it works to.", context: "profile My roles: the empty state, what will appear" })}
                </p>
              </section>
            ),
            after: (
              <>
                {held.length || card.card.roles.length ? <MoonAndSeasonDoors moonHref={moonHref} /> : null}
                {/* How much you give stays for everybody, a member with no role too (the old panel drew it with none). */}
                {mineFailed ? <RolesReadFailed onRetry={loadMine} /> : mine ? <RolesCommitment seats={held} mine={commitment} /> : null}
              </>
            ),
            door: <ProposingDoor mine={mine} apps={apps} />,
            moonTold: firstDays && moonOn,
          }}
        />
      </section>
    </FirstDaysContext.Provider>
  );
}
