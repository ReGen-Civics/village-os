/**
 * THE HORIZON over the top of the sheet (B+, the lead's pick, 8 Dec 2026): a quiet night sky, the real moon and where
 * the season stands, with the plate standing in front of it.
 *
 * ── TWO LAYERS, SO A PAINTING CAN DROP IN ───────────────────────────────────
 *
 * The sky is its own layer (`.horizon-art`), behind the words and the plate. Today it is drawn in CSS: a night
 * gradient, a scatter of fixed stars and a low glow along the horizon line. The lead chose to launch with that and
 * to commission a painting later (8 Dec 2026), so `HORIZON_ART` is the one place a painting goes: a 2880 by 760
 * image (1440 by 380 at twice the pixels), covering the layer and anchored to its bottom edge, where the land is.
 * Nothing else changes when it arrives. The composite horizons tried on the design board are not shipped.
 *
 * ── IT DRAWS WHAT IT KNOWS AND NOTHING ELSE ─────────────────────────────────
 *
 * The moon comes off the calendar's own read (useVillageMoon, shared with the moon in the corner, so the two can
 * never disagree), and with the events module off there is no moon here at all. The season comes off the page's
 * one read of /api/season (useDashData). Neither is guessed at while it loads.
 */
import { useLingui } from "@lingui/react/macro";
import MoonGlyph from "@/components/calendar/MoonGlyph";
import { MOON_OPEN_EVENT, useVillageMoon } from "@/components/profile/MoonDock";
import { moonCountLabel } from "@shared/villageMoon";

/** The commissioned horizon painting, when there is one: a 2880 by 760 image. Null draws the quiet night sky. */
export const HORIZON_ART: string | null = null;

/** Fixed stars: a few dozen small points, placed once in CSS so they cost no script and never move. */
const STARS = [
  "radial-gradient(1px 1px at 6% 22%, color-mix(in srgb, var(--foreground) 55%, transparent), transparent 60%)",
  "radial-gradient(1px 1px at 14% 64%, color-mix(in srgb, var(--foreground) 35%, transparent), transparent 60%)",
  "radial-gradient(1.5px 1.5px at 23% 12%, color-mix(in srgb, var(--foreground) 60%, transparent), transparent 60%)",
  "radial-gradient(1px 1px at 31% 41%, color-mix(in srgb, var(--foreground) 40%, transparent), transparent 60%)",
  "radial-gradient(1px 1px at 38% 78%, color-mix(in srgb, var(--foreground) 30%, transparent), transparent 60%)",
  "radial-gradient(1px 1px at 47% 18%, color-mix(in srgb, var(--foreground) 45%, transparent), transparent 60%)",
  "radial-gradient(1.5px 1.5px at 55% 52%, color-mix(in srgb, var(--foreground) 50%, transparent), transparent 60%)",
  "radial-gradient(1px 1px at 61% 9%, color-mix(in srgb, var(--foreground) 35%, transparent), transparent 60%)",
  "radial-gradient(1px 1px at 69% 36%, color-mix(in srgb, var(--foreground) 40%, transparent), transparent 60%)",
  "radial-gradient(1px 1px at 76% 70%, color-mix(in srgb, var(--foreground) 30%, transparent), transparent 60%)",
  "radial-gradient(1.5px 1.5px at 84% 16%, color-mix(in srgb, var(--foreground) 55%, transparent), transparent 60%)",
  "radial-gradient(1px 1px at 91% 47%, color-mix(in srgb, var(--foreground) 40%, transparent), transparent 60%)",
  "radial-gradient(1px 1px at 97% 26%, color-mix(in srgb, var(--foreground) 30%, transparent), transparent 60%)",
].join(", ");

/** The sky layer alone, behind the top of the page. Decoration, so it is hidden from assistive tech. */
export function HorizonSky() {
  const art = HORIZON_ART;
  return (
    <div
      aria-hidden="true"
      className="horizon-art pointer-events-none absolute inset-x-0 top-0 h-[460px] overflow-hidden sm:h-[380px]"
      data-horizon-art={art ? "painting" : "night"}
      style={{
        // The sheet's own tokens (`--background` and `--muted` are what `.sheet-night` and the light world each
        // declare; the `--color-*` names are inlined by Tailwind): the ground overhead, lifting toward the horizon
        // line with a low glow of the earned gold. In the night world it is a night sky, in the light one a dawn.
        backgroundImage: `${STARS}, radial-gradient(120% 60% at 50% 100%, color-mix(in srgb, var(--sheet-dash-gold, #d9b45a) 12%, transparent), transparent 70%), linear-gradient(to bottom, var(--background), var(--muted))`,
      }}
    >
      {/* The painting, when a village has one (the lead's pick, 8 Dec 2026). It is a night scene, so it shows at night
          only, and the light world keeps its dawn. It starts under the tab strip, so nothing it holds sits behind a tab,
          and its foot is anchored to the horizon line, where the land is. A painting carries no moon of its own: the
          moon on the horizon is the real one for the day. */}
      {art ? (
        <div
          className="absolute inset-x-0 bottom-0 top-16 hidden [[data-mode=dark]_&]:block"
          data-horizon-painting=""
          style={{ backgroundImage: `url(${art})`, backgroundSize: "cover", backgroundPosition: "center bottom" }}
        />
      ) : null}
      {/* The horizon line itself, where the sky meets the page. */}
      <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-dash-gold/25 to-transparent" />
    </div>
  );
}

/** The days between the reader's today and the next new moon, as the moon's own count reads them. */
function daysToNextMoon(day: number, length: number): number {
  return Math.max(0, length - day + 1);
}

/**
 * The moon and the season, in words, standing on the horizon.
 *
 * `firstDays`: somebody new counts one thing, day 1 of 14. "Day 61 of 121" and "in 15 days" stood over it in their first
 * hour, so the moon and the season keep their names until those days are over, and their counts wait.
 */
export default function SheetHorizon({ season, firstDays = false }: { season: { name: string; day: number | null; of: number | null } | null; firstDays?: boolean }) {
  const { t } = useLingui();
  const answer = useVillageMoon();
  const lunar = answer?.lunar ?? null;
  if (!lunar && !season) return null;

  const moonName = lunar ? lunar.name || moonCountLabel(lunar.cycleNumber, answer?.moonOneCycle ?? null) : "";
  const next = lunar && !firstDays ? daysToNextMoon(lunar.day, lunar.length) : null;
  const nextLine =
    next === null ? ""
    : next <= 1 ? t({ message: "The next moon begins tomorrow", context: "sheet horizon: under the moon's name, on its last day" })
    : t({ message: `The next moon begins in ${next} days`, context: "sheet horizon: under the moon's name" });
  const day = !firstDays && season && season.day !== null && season.of !== null ? Math.min(season.day, season.of) : null;
  const of = season?.of ?? null;

  return (
    <section
      aria-label={t({ message: "The moon and the season", context: "sheet horizon, read aloud" })}
      className="flex items-center gap-4 sm:gap-6"
      data-sheet-horizon=""
    >
      {lunar ? (
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(MOON_OPEN_EVENT))}
          aria-label={t({ message: "Open this moon's dates and calendar", context: "sheet horizon: the moon, a button that opens the moon popover" })}
          className="relative inline-flex size-16 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring sm:size-20"
        >
          <span className="absolute inset-0 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--color-dash-gold-lit)_22%,transparent),transparent_70%)]" aria-hidden="true" />
          <MoonGlyph phase={lunar.phase} size={44} hemisphere={answer?.hemisphere ?? "north"} />
        </button>
      ) : null}
      <div className="min-w-0 flex-1">
        {lunar ? (
          <>
            <p className="m-0 font-display text-xl leading-tight text-foreground sm:text-2xl">
              {[moonName, lunar.phaseName.toLocaleLowerCase()].filter(Boolean).join(", ")}
            </p>
            {nextLine ? <p className="m-0 text-sm text-muted-foreground">{nextLine}</p> : null}
          </>
        ) : null}
        {season ? (
          <div className="mt-2">
            <p className="m-0 flex flex-wrap items-baseline gap-x-3 text-sm">
              <span className="text-xs font-semibold uppercase tracking-widest text-dash-gold-lit">{season.name}</span>
              {day !== null && of !== null ? (
                <span className="text-muted-foreground">
                  {t({ message: `Day ${day} of ${of}`, context: "sheet horizon: where the season stands" })}
                </span>
              ) : null}
            </p>
            {day !== null && of !== null ? (
              <div className="mt-2 h-1 w-full max-w-[320px] overflow-hidden rounded-full bg-dash-track" aria-hidden="true">
                <div className="h-full rounded-full bg-dash-gold" style={{ width: `${Math.round((day / Math.max(1, of)) * 100)}%` }} />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
