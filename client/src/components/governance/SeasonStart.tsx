/**
 * WHEN A PROPOSAL MADE FOR A SEASON BEGINS, above the steps of the walk that "Carry on" opens.
 *
 * The walk's own field says "leave it empty to start as soon as you join", which is not what happens for a season still
 * to come: the server gives an empty first day that season's own. So the page says the day that will be used: the one
 * picked, the season's first while it is still to come, or the day the terms are accepted. A season with no end day yet
 * is said here too, since the walk is refused at its end for it. Nothing is drawn for a proposal that names no season, or
 * while the seasons cannot be read.
 */
import { useSeason } from "@/lib/gameApi";
import { noEndWords, startsWords } from "@/components/season/startsWords";
import type { SeatSettings } from "@shared/seatSettings";
import { useLingui } from "@lingui/react/macro";

export default function SeasonStart({ seasonId, picked, settings }: { seasonId: unknown; picked: unknown; settings?: unknown }) {
  const { i18n } = useLingui();
  const calendar = useSeason();
  const season = calendar?.seasons?.find((s) => s.id === seasonId);
  if (!calendar || !season?.startsOn) return null;
  const first = String(picked ?? "").trim() || season.startsOn;
  const noEnd = noEndWords(season.endsOn, (settings as Pick<SeatSettings, "term"> | null | undefined)?.term, i18n);
  return (
    <div className="mb-4 grid gap-1 text-sm text-foreground" data-season-start="">
      <p>{startsWords(first > calendar.today ? first : null, i18n)}</p>
      {noEnd && <p className="font-medium">{noEnd}</p>}
    </div>
  );
}
