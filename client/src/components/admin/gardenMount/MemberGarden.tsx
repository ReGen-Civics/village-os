/**
 * THE GARDEN FOR A MEMBER WITHOUT AN ADMIN SIGN-IN (Rye, 28 Nov 2026).
 *
 * "visually they can see the entire village, but maybe it'll only be lit up or have the lantern on if they're able to
 * access that function ... the gate will still be there, but the gate light won't be on and they won't be able to
 * click on it ... Let's make it obvious." And of a person with no power: "They can see it as they can still do #6 and
 * request to hold parts of it."
 *
 * Every one of the ten places is drawn. A place open to this person is a door to the page where they can act there
 * (the server's answer, useMemberGarden.ts). Every other place is closed: its painting dimmed with its windows unlit,
 * no lantern, no count, no door, and "Ask to hold this", which opens the raised-hand path on /powers. Nothing here
 * reads admin data: no rows, no counts and no admin pages. An admin signs in from the band.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { Suspense, useEffect, useState } from "react";
import { GARDEN_EXIT, GARDEN_PLACE_KEYS, Garden, GardenFrame, GroundsBack, GroundsHome, StatusBand, type GardenPlaceKey, type GardenPlaceState } from "@/components/admin/garden";
import { setAdminLook, useAdminLook } from "@/components/admin/adminLook";
import { VIEW_HOMES } from "@shared/gardenHomes";
import { memberMayOpenView } from "@shared/gardenOpensTo";
import type { AdminPlace } from "@shared/adminTabs";
import { RoomCatch } from "./gardenRead";
import { lazyPart, viewAddress, viewFromSearch, viewsOf, type OpenView, type PlaceViewProps, type PlaceWords } from "./placeKit";
import { usePlaceHolders } from "./usePlaceHolders";

/** The raised-hand path: asking to hold a power. */
export const ASK_TO_HOLD = "/powers";

/**
 * A press inside a place's view that opens another view of that place (the Gate's "Open <name>'s application"), for a
 * holder who is not an admin: the view's own address, which MemberGarden draws when it is open to them (QA wave B,
 * P2-1: this was a no-op, so a welcomer's Open did nothing while the typed address worked).
 */
export function memberOpenView(place: GardenPlaceKey, go: (url: string) => void = (url) => window.location.assign(url)) {
  return (next: string, params?: Readonly<Record<string, string>>) => go(viewAddress(place, next, params ?? {}));
}

/** Whether a person without an admin sign-in may open this view of a place open to them (shared/gardenOpensTo.ts). */
const mayOpenHere = (place: GardenPlaceKey, view: string): boolean => memberMayOpenView(place as AdminPlace, view);

/**
 * The view drawn for this person: the one asked for, or, when the place keeps that view for an admin, the place's door
 * (the Tower's Connection, typed or followed from an old link, opens the desk). Null when nothing is asked.
 */
export function memberViewOf(view: OpenView | null, doors: Partial<Record<GardenPlaceKey, string>>): OpenView | null {
  if (!view || mayOpenHere(view.place, view.view)) return view;
  const door = doors[view.place];
  const atDoor = door ? viewFromSearch(door.replace(/^[^?]*/, "")) : null;
  return atDoor && atDoor.place === view.place && mayOpenHere(atDoor.place, atDoor.view) ? atDoor : null;
}

/**
 * THE PLACE'S OWN PAGES, FOR A HOLDER WHO IS NOT AN ADMIN (applications drive, 30 Nov 2026). The member garden drew a
 * place's view with no row of its views, so a holder of the onboarding role opened the Gate on "Coming in" and had no
 * way to reach "The board" (the kanban, the votes and the comments) but to type its address. Every view of a place
 * open to them is already drawn (Admin.tsx); this is only the row that reaches them, as the admin's shell draws it.
 * Hidden views (one application) stay reachable by their address alone. A place with one view draws no row.
 */
export function MemberPlaceViews({ view }: { view: OpenView }) {
  const { t, i18n } = useLingui();
  // A view hidden because it moved to a place this person cannot open yet (the Hall's review views, now the Fire's:
  // 6B step 4, until Rye's Q12 opens the Fire to them) keeps its button here, so a holder keeps every press they had.
  // A view the place's opening keeps for an admin (the Tower's Connection, shared/gardenOpensTo.ts) has no button here.
  const views = viewsOf(view.place, true)
    .filter((v) => !v.hidden || VIEW_HOMES.some((r) => r.from === `${view.place}:${v.key}`))
    .filter((v) => mayOpenHere(view.place, v.key));
  if (views.length < 2) return null;
  const words = (w: PlaceWords): string => (typeof w === "string" ? w : i18n._(w));
  return (
    <nav aria-label={t({ message: "This place's pages", context: "member garden, the row of a place's own pages" })} className="flex flex-wrap items-center gap-2" data-place-views="">
      {views.map((v) => {
        const here = v.key === view.view;
        return (
          <a key={v.key} href={viewAddress(view.place, v.key)} data-place-view={v.key} aria-current={here ? "page" : undefined}
            className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 text-sm font-medium ${here ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground"}`}>
            {words(v.label)}
          </a>
        );
      })}
    </nav>
  );
}

export interface MemberGardenProps {
  personKey: string;
  villageName: string;
  /** The places open to this person, each with its door. */
  places: readonly GardenPlaceKey[];
  doors: Partial<Record<GardenPlaceKey, string>>;
  /** The admin sign-in, for a person who has one. */
  onSignIn: () => void;
  /** Where "Ask to hold this" goes. Left out: the raised-hand path. */
  onAsk?: (place: GardenPlaceKey) => void;
  /** A place's own view that is this person's door (the server's answer), drawn in place of the grounds. */
  view?: OpenView | null;
  /** This person's own sign-in, for the view's reads: each read keeps its own gate. */
  token?: string;
}

/**
 * YOUR MOVE AT THE GATE (the lead, 30 Nov 2026: the onboarding host sees "Your move N" in the member garden, and the Gate
 * counts). Read only when the Gate is open to this person, from their own `waiting-on-me` (the proposals and the
 * members' applications whose next act is theirs). Null while it is not read, or when it could not be: the lantern is
 * then left as it was, never lit or darkened on a guess.
 */
export function useGateMoves(enabled: boolean, token: string): number | null {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) { setN(null); return; }
    let live = true;
    fetch("/api/governance/waiting-on-me", { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!live) return;
        const count = (k: string) => (Array.isArray(body?.[k]) ? (body[k] as unknown[]).length : 0);
        setN(body ? count("openProposals") + count("applications") : null);
      })
      .catch(() => { if (live) setN(null); });
    return () => { live = false; };
  }, [enabled, token]);
  return n;
}

export default function MemberGarden({ personKey, villageName, places, doors, onSignIn, onAsk, view: asked = null, token = "" }: MemberGardenProps) {
  const { t, i18n } = useLingui();
  const day = useAdminLook() === "day";
  const view = memberViewOf(asked, doors);
  const open = new Set(places);
  const ask = onAsk ?? (() => window.location.assign(ASK_TO_HOLD));
  const gateOpen = open.has("gate") && !!doors.gate;
  const moves = useGateMoves(gateOpen && !view, token);
  // Who holds each place, on every one of them: the open ones, and the closed ones this person could ask to hold.
  const holders = usePlaceHolders(!view, token);
  const heldBy = (place: GardenPlaceKey) => (holders?.[place] ? { holders: holders[place] } : {});
  const states: GardenPlaceState[] = GARDEN_PLACE_KEYS.map((place) =>
    open.has(place) && doors[place] ? { place, href: doors[place], ...heldBy(place), ...(place === "gate" && moves !== null ? { waiting: moves } : {}) } : { place, closed: true, ...heldBy(place), onAsk: () => ask(place) },
  );
  // The open page's own name, for the line that stands in its place when it cannot be drawn (gardenRead.tsx).
  const roomName = (v: OpenView): string => {
    const label = viewsOf(v.place, true).find((x) => x.key === v.view)?.label ?? "";
    return typeof label === "string" ? label : i18n._(label);
  };
  const View = view ? lazyPart<PlaceViewProps>(view.place, "View") : null; // i18n-ok: key, the name of the export lazyPart loads
  const band = (
    <StatusBand
      label={villageName || t({ message: "The village", context: "member garden, the band when the village has no name" })}
      sentence={
        moves
          ? t({ message: `Your move: ${moves} at the Gate.`, context: "member garden, the band's line when proposals wait on this person at the Gate" })
          : t({ message: "Every place of the village, open where you can act.", context: "member garden, the band's line" })
      }
      exit={
        <span className="flex flex-wrap items-center gap-x-4">
          <button type="button" onClick={() => setAdminLook(day ? "night" : "day")} className={GARDEN_EXIT}>
            {day ? <Trans context="member garden, the band's button to the night colours">Night look</Trans> : <Trans context="member garden, the band's button to the light colours">Light look</Trans>}
          </button>
          <button type="button" onClick={onSignIn} className={GARDEN_EXIT}>
            <Trans context="member garden, the admin sign-in from the band">Admin sign-in</Trans>
          </button>
        </span>
      }
    />
  );
  return (
    <Garden personKey={personKey}>
      <div className="min-h-screen" data-member-garden="">
        <GardenFrame band={band}>
          {View && view ? (
            <section className="flex flex-col gap-4 p-4 sm:p-6" data-member-place={view.place}>
              {/* The way back, the same control in the same corner of every place (garden/GroundsBack.tsx). */}
              <GroundsBack href="/admin" />
              <MemberPlaceViews view={view} />
              <RoomCatch name={roomName(view)} of={`${view.place}|${view.view}|${JSON.stringify(view.params)}`}>
              <Suspense fallback={null}>
                <View view={view.view} params={view.params} token={token} onOpenTab={(tab) => window.location.assign(`/admin?tab=${encodeURIComponent(tab)}`)} onOpenView={memberOpenView(view.place)} mayOpen={(v) => mayOpenHere(view.place, v)} />
              </Suspense>
              </RoomCatch>
            </section>
          ) : (
            // THE FOUNDER'S OWN MAP (23 Dec 2026): three even rows, where no sign can meet another building or its sign. The
            // map this drew before stood each place on its own spot, and with twelve of them the Sun Watchtower's sign lay
            // over the Fire and the Macaw Nest's over the Store's. The band above it and this section's gutter are 5.5rem.
            <section aria-label={t({ message: "The grounds", context: "member garden, home" })} className="block p-4 sm:p-6" style={{ ["--kit-panel-top" as string]: "5.5rem" }}>
              <GroundsHome grounds={{ places: states }} />
            </section>
          )}
        </GardenFrame>
      </div>
    </Garden>
  );
}
