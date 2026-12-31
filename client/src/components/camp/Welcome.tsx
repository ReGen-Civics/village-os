/**
 * The camp's first screen: what this is and when, over the village's own film of the land (the entrance's, when it
 * has set one), and the one next act. A village with no film gets the same words on the page's ground.
 */
import type { CSSProperties, ReactNode } from "react";
import { ArrowDown } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { inLocale, type CampDoor, type GuestView } from "@shared/camp";
import EntranceBackdrop, { ON_VIDEO } from "@/components/EntranceBackdrop";
import { BTN_PRIMARY, BTN_SECONDARY, EYEBROW, H1, HINT, LINK } from "@/components/journey/look";
import Fireflies from "@/components/journey/nature/Fireflies";
import { span, villageNow } from "./campDates";
import { ROW } from "./parts";

type Film = CampDoor["film"];

/**
 * Dark enough behind the words on the film's brightest frame, however many lines they run to; the sky above them stays
 * the film's own. Written once, here, so no other page's stylesheet carries it.
 */
const SHADE = "linear-gradient(to top, rgba(10,22,20,.88), rgba(10,22,20,.76) 50%, rgba(10,22,20,.66) 72%, rgba(10,22,20,.56) 84%, rgba(10,22,20,.2))"; // theme-ok: a shade over a video, the same in both modes
/** How the door and the page stand on the film: the door fills the screen, the page lets its first card rise over the film's foot. */
export const DOOR_FILM = { minHeight: "calc(100svh - 6rem)", paddingBottom: "calc(var(--tabbar-h, 0px) + 8svh)" };
const PAGE_FILM = { paddingBottom: "7rem", marginBottom: "-4rem" };

/** The words' look: white on the film's shade, the sheet's own ink without one. */
export const look = (film: Film) => (film ? ON_VIDEO : { eyebrow: EYEBROW, h1: H1, lede: "text-lg leading-relaxed text-foreground", hint: HINT, link: LINK });

/** The film, its shade, and what stands on it. */
export function OnFilm({ film, stand, children }: { film: Film; stand: CSSProperties; children: ReactNode }) {
  if (!film) return <div className="container pt-10 sm:pt-12">{children}</div>;
  return (
    <div className="relative">
      <EntranceBackdrop backdrop={film} />
      <div className="relative z-10 flex flex-col justify-end" style={{ backgroundImage: SHADE, paddingTop: "7rem", ...stand }}><div className="container">{children}</div></div>
    </div>
  );
}

export default function Welcome({ view, film }: { view: GuestView; film: Film }) {
  const { t, i18n } = useLingui();
  const w = view.words;
  const l = look(film);
  const asked = view.onList && !view.me.rsvp.reply;
  const main = (
    <a href={asked ? "#days" : "#week"} className={`${BTN_PRIMARY} text-base`}>
      {asked ? t({ message: "Say you're coming", context: "camp" }) : t({ message: "See the week", context: "camp" })}
      <ArrowDown className="size-4" aria-hidden="true" />
    </a>
  );
  return (
    <OnFilm film={film} stand={{ ...PAGE_FILM, minHeight: asked ? "74svh" : "56svh" }}>
      <header className="max-w-3xl">
        <p className={l.eyebrow}>{span(view.startsOn, view.endsOn, (a, b) => t({ message: `${a} to ${b}`, context: "camp, its first and last day" }))}</p>
        <h1 className={`${l.h1} mt-2`}>{view.title}</h1>
        <p className={`${l.lede} mt-4 max-w-2xl whitespace-pre-line`}>{inLocale(w.purpose, w.purposeEs, i18n.locale)}</p>
        {villageNow(view.timezone).day <= view.endsOn ? <p className={`${l.lede} mt-3 max-w-2xl font-semibold`}>{t({ message: "This is a tentative schedule, subject to change as we co-create it.", context: "camp" })}</p> : null}
        <p className={`${l.hint} mt-3 max-w-2xl whitespace-pre-line`}>{[w.place, inLocale(w.host, w.hostEs, i18n.locale)].filter(Boolean).join("\n")}</p>
        <div className={`${ROW} mt-6 gap-3`}>
          {asked ? <Fireflies>{main}</Fireflies> : main}
          {asked ? <a href="#week" className={film ? `${l.link} inline-flex min-h-11 items-center px-2` : BTN_SECONDARY}>{t({ message: "See the week", context: "camp" })}</a> : null}
        </div>
      </header>
    </OnFilm>
  );
}
