/**
 * HOW THE HALL ARRANGES THE LIST (design/HALL.md 2.3): the Next card, then the five groups, each with its heading and
 * one line saying where its press happens. Handed to the review list (pages/AdminReview.tsx `arrange`), so the list
 * itself stays the member page's own and imports nothing of the Hall's.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import type { InboxItem } from "@shared/reviewInbox";
import type { ReviewArrangement } from "@/pages/AdminReview";
import { sourceText } from "@/components/reviewInbox/sourceWords";
import { KitYourMove } from "@/components/kit/KitPieces";
import { hallGroupOf } from "./hallGroups";
import HallRecapCard from "./HallRecapCard";
import HallReportCard from "./HallReportCard";
import HallFormCard from "./HallFormCard";

export function useHallArrangement(): ReviewArrangement {
  const { t, i18n } = useLingui();
  const day = (iso: string | null) => (iso ? i18n.date(new Date(iso), { day: "numeric", month: "short" }) : null);
  const next = (item: InboxItem, card: ReactNode) => {
    const what = sourceText(item.source, i18n).what;
    const since = day(item.filedAt);
    return (
      <div data-hall-next={item.key}>
        <KitYourMove
          level={2}
          mark={t({ message: "Next", context: "admin garden, the Hall: the first thing waiting, already open" })}
          title={item.summary}
          facts={since ? t({ message: `${what} · waiting since ${since}`, context: "admin garden, the Hall's Next card: the kind and the day it arrived" }) : what}
          act={<ul className="hall-next-card">{card}</ul>}
        />
      </div>
    );
  };
  /** Decided in place: a moon recap's work (its row keeps its door, its work row opens under it), a report's close, a form's answer. */
  const card = (item: InboxItem, onDone: () => void) =>
    item.source === "recap" ? <HallRecapCard key={item.key} item={item} onDone={onDone} />
      : item.source === "report" ? <HallReportCard key={item.key} item={item} onDone={onDone} />
      : item.source === "form" ? <HallFormCard key={item.key} item={item} onDone={onDone} />
        : null;
  return {
    groupOf: hallGroupOf,
    next,
    card,
    groups: [
      {
        key: "decide",
        title: t({ message: "Decide here", context: "admin garden, the Hall's group" }),
        line: t({ message: "Each one shows what changes if you say yes. Nothing changes until you press.", context: "admin garden, the Hall's group: decide here" }),
      },
      {
        key: "needs",
        title: t({ message: "Needs a hand", context: "admin garden, the Hall's group" }),
        line: t({ message: "Work that stopped part way. Each one says what it needs.", context: "admin garden, the Hall's group: needs a hand" }),
      },
      {
        key: "asked",
        title: t({ message: "Asked of you", context: "admin garden, the Hall's group" }),
        line: t({ message: "Votes, consent rounds and answers asked of you. Each opens on its own page, where you take part.", context: "admin garden, the Hall's group: asked of you" }),
      },
      {
        key: "applications",
        title: t({ message: "Applications", context: "admin garden, the Hall's group" }),
        line: t({ message: "Listed in the order they arrived. Nobody here is scored, ranked or counted. Each opens on its own page.", context: "admin garden, the Hall's group: applications" }),
      },
      {
        key: "elsewhere",
        title: t({ message: "Elsewhere in the garden", context: "admin garden, the Hall's group" }),
        line: t({ message: "Decided in another place. Each door opens where it is decided.", context: "admin garden, the Hall's group: elsewhere" }),
      },
    ],
  };
}
