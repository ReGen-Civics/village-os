/**
 * THE CARD'S FACE: where the person lives, their years in this kind of work, and whether they would live here (the lead,
 * 30 Nov 2026), beside when it arrived and whose move it is. The answers come from the applicant lane's three questions
 * (shared/proposalPlace.ts, on the desk read as `location {choice, place}`, `experienceYears`, `wouldLive`).
 *
 * THE GUARDRAIL, in the lead's words: "these answers are only shown to the people reviewing. The platform never filters,
 * ranks or hides anyone on them by itself." This draws them; nothing here orders or drops a card. A proposal made before
 * the questions existed says "Not asked", never a blank and never a guess.
 */
import "./gate.css";
import { useLingui } from "@lingui/react/macro";
import type { LocationChoice, WouldLive } from "@shared/gateFilters";
import { SocialLinks, type ServedFaces } from "@/components/openProposal/ApplicantFaces";

export interface CardFaceFacts {
  location: LocationChoice | null;
  place: string;
  experienceYears: number | null;
  wouldLive: WouldLive | null;
  /**
   * Their photo and social links (the lead, 8 Dec 2026, item 2.1), when the desk serves them to this reader; absent for
   * anybody it does not. Shown, never used to order, filter or hide a card; none given reads "not given".
   */
  faces?: (ServedFaces & { headers: Record<string, string> }) | null;
}

/** The slider's top on the form: 20 reads "20 or more". */
const YEARS_MAX = 20;

export default function CardFace({ face }: { face: CardFaceFacts | null }) {
  return (
    <>
      <PlaceFace face={face} />
      {face?.faces ? <FacesLine faces={face.faces} /> : null}
    </>
  );
}

/** "Photo: not given" when there is none (the photo itself is the card's mark), and the social links or "not given". */
function FacesLine({ faces }: { faces: ServedFaces }) {
  const { t } = useLingui();
  return (
    <p className="gate-face gate-faces" data-gate-faces="">
      {faces.photo ? null : <span className="gate-chip gate-chip-quiet" data-gate-photo="not-given">{t({ message: "Photo: not given", context: "applicant photo, none given" })}</span>}
      <span className={`gate-chip${faces.socials.length ? "" : " gate-chip-quiet"}`} data-gate-socials="">
        <SocialLinks socials={faces.socials} compact />
      </span>
    </p>
  );
}

function PlaceFace({ face }: { face: CardFaceFacts | null }) {
  const { t } = useLingui();
  const notAsked = t({ message: "Not asked", context: "admin gate card face, an answer the proposal was never asked" });
  const location: Record<LocationChoice, string> = {
    nearby: t({ message: "Lives nearby", context: "admin gate card face, where the applicant lives" }),
    moving: t({ message: "Planning to move nearby", context: "admin gate card face, where the applicant lives" }),
    not_nearby: t({ message: "Doesn't plan to live nearby", context: "admin gate card face, where the applicant lives" }),
  };
  const wouldLive: Record<WouldLive, string> = {
    yes: t({ message: "Would live here: yes", context: "admin gate card face, would they live in the village" }),
    later: t({ message: "Would live here: maybe later", context: "admin gate card face, would they live in the village" }),
    no: t({ message: "Would live here: no", context: "admin gate card face, would they live in the village" }),
  };
  const years = (n: number): string =>
    n >= YEARS_MAX
      ? t({ message: `${YEARS_MAX} or more years`, context: "admin gate card face, years of experience" })
      : n === 0
        ? t({ message: "Under a year", context: "admin gate card face, years of experience" })
        : n === 1
          ? t({ message: "1 year", context: "admin gate card face, years of experience" })
          : t({ message: `${n} years`, context: "admin gate card face, years of experience" });

  // Nothing asked at all (a proposal from before 30 Nov 2026): one quiet chip, so the card stays short.
  if (!face || (face.location === null && face.experienceYears === null && face.wouldLive === null)) {
    return (
      <p className="gate-face" data-gate-face="not-asked">
        <span className="gate-chip gate-chip-quiet">{t({ message: "Where they live, years, living here: not asked", context: "admin gate card face, a proposal from before the three questions" })}</span>
      </p>
    );
  }
  const where = face.location ? [location[face.location], face.place.trim()].filter(Boolean).join(", ") : t({ message: `Where they live: ${notAsked}`, context: "admin gate card face, where they live, not asked" });
  return (
    <p className="gate-face" data-gate-face="">
      <span className="gate-chip" data-gate-face-location={face.location ?? "not-asked"}>{where}</span>
      <span className="gate-chip" data-gate-face-years={face.experienceYears ?? "not-asked"}>
        {face.experienceYears !== null ? years(face.experienceYears) : t({ message: `Years: ${notAsked}`, context: "admin gate card face, years, not asked" })}
      </span>
      <span className="gate-chip" data-gate-face-would-live={face.wouldLive ?? "not-asked"}>
        {face.wouldLive ? wouldLive[face.wouldLive] : t({ message: `Would live here: ${notAsked}`, context: "admin gate card face, would live here, not asked" })}
      </span>
    </p>
  );
}
