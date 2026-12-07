/**
 * THE ROAD'S RAIL AND DOCK, handed to the kit's page through ./frame.tsx.
 *
 *   Rail   the trail of fourteen stones, each with its state (done, you are here, ahead) and a quiet line saying
 *          what holds the vote back there. KitStones draws it.
 *   Dock   on a phone, the stone's one act, above the side panel's bar.
 *
 * The trail asks the kit for one more state, "waits on someone else" (a key waiting for a second signature, a
 * founder who has not signed in, a vote that is open). Until the kit has it, such a stone reads "ahead" and its line
 * says what it waits on.
 *
 * ONE LIST ON A PHONE (mobile pass, 7 Dec 2026): under the kit's one-column width the rail stands above the road's own
 * Stones list, which names the same fourteen, so the trail folds to one line ("Stone 1 of 14: Host") that opens to the
 * whole trail. From 1024 wide the rail sits beside the work and draws the trail in full, as before.
 */
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { KitStones, type KitStone } from "@/components/kit/KitPieces";

/** The kit's one-column width (client/src/components/kit/kit.css): under 1024px the rail stands above the work. */
export const ONE_COLUMN_QUERY = "(max-width: 63.99rem)";

function oneColumnNow(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(ONE_COLUMN_QUERY).matches;
}

/** True while the page is one column (a phone, a narrow tablet). False where the browser cannot say. */
export function useOneColumn(): boolean {
  const [narrow, setNarrow] = useState<boolean>(oneColumnNow);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(ONE_COLUMN_QUERY);
    const follow = () => setNarrow(query.matches);
    follow();
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", follow);
      return () => query.removeEventListener("change", follow);
    }
    query.addListener?.(follow);
    return () => query.removeListener?.(follow);
  }, []);
  return narrow;
}

export interface RoadPanelProps {
  trail: KitStone[];
  act?: ReactNode;
}

export function Rail({ trail }: { trail: KitStone[] }) {
  const { t } = useLingui();
  const narrow = useOneColumn();
  const label = t({ message: "The road to launch", context: "road to launch, the page's name" });
  const whole = <KitStones label={label} stones={trail} />;
  if (!narrow || trail.length === 0) return whole;
  const at = trail.findIndex((s) => s.state === "current");
  const total = trail.length;
  const n = at + 1;
  const here = at >= 0 ? trail[at].label : null;
  const name = typeof here === "string" ? here : "";
  const line = name ? t({ message: `Stone ${n} of ${total}: ${name}`, context: "road to launch, the folded trail on a phone: the stone you stand on" }) : label;
  return (
    <details className="group rounded-xl border border-border bg-card" data-road-trail="folded">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
        <span>{line}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-4 pb-3">{whole}</div>
    </details>
  );
}

export function Dock({ act }: { act: ReactNode }) {
  return <>{act}</>;
}
