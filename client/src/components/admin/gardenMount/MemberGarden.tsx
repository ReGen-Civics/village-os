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
import { Suspense } from "react";
import { GARDEN_EXIT, GARDEN_PLACE_KEYS, Garden, GardenFrame, Grounds, StatusBand, type GardenPlaceKey, type GardenPlaceState } from "@/components/admin/garden";
import { lazyPart, viewAddress, type OpenView, type PlaceViewProps } from "./placeKit";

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

export default function MemberGarden({ personKey, villageName, places, doors, onSignIn, onAsk, view = null, token = "" }: MemberGardenProps) {
  const { t } = useLingui();
  const open = new Set(places);
  const ask = onAsk ?? (() => window.location.assign(ASK_TO_HOLD));
  const states: GardenPlaceState[] = GARDEN_PLACE_KEYS.map((place) =>
    open.has(place) && doors[place] ? { place, href: doors[place] } : { place, closed: true, onAsk: () => ask(place) },
  );
  const View = view ? lazyPart<PlaceViewProps>(view.place, "View") : null;
  const band = (
    <StatusBand
      label={villageName || t({ message: "The village", context: "member garden, the band when the village has no name" })}
      sentence={t({ message: "Every place of the village, open where you can act.", context: "member garden, the band's line" })}
      exit={
        <button type="button" onClick={onSignIn} className={GARDEN_EXIT}>
          <Trans context="member garden, the admin sign-in from the band">Admin sign-in</Trans>
        </button>
      }
    />
  );
  return (
    <Garden personKey={personKey}>
      <div className="min-h-screen" data-member-garden="">
        <GardenFrame band={band}>
          {View && view ? (
            <section className="flex flex-col gap-4 p-4 sm:p-6" data-member-place={view.place}>
              <a href="/admin" className={GARDEN_EXIT} data-garden-home-door="">
                <Trans context="member garden, back to the grounds from a place">The grounds</Trans>
              </a>
              <Suspense fallback={null}>
                <View view={view.view} params={view.params} token={token} onOpenTab={(tab) => window.location.assign(`/admin?tab=${encodeURIComponent(tab)}`)} onOpenView={memberOpenView(view.place)} />
              </Suspense>
            </section>
          ) : (
            <section aria-label={t({ message: "The grounds", context: "member garden, home" })} className="block p-4 sm:p-6" style={{ ["--gd-grounds-above" as string]: "9rem" }}>
              <Grounds className="w-full" places={states} />
            </section>
          )}
        </GardenFrame>
      </div>
    </Garden>
  );
}
