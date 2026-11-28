/**
 * NEEDS YOU, the Store's kinds (design/STORE.md 2.5), read from the ONE shared result (`gardenNeeds`, the same read
 * the plaques use), so this list and the Store's plaque can never disagree. One row per kind that waits, each a door
 * to the page that holds it today. No slip yet: the slips come with the Store's later steps.
 */
import { BTN_SECONDARY, EYEBROW, HINT, TILE } from "@/components/journey/look";
import type { PlaceWaits } from "@shared/gardenLanterns";
import { useStoreWords, type StoreWords } from "./storeWords";
import { useLingui } from "@lingui/react/macro";

/** Where each Store kind is kept today, as an address inside the app (the inbox's own doors, corrected for D2). */
export const STORE_KIND_DOOR: Readonly<Record<string, string>> = {
  cash: "/governance/treasury#cash",
  owed: "/governance/work",
  // The inbox's own door is /admin/mint, a page with no grant on it (STORE.md D2): the grants are on Tokens.
  mint: "/admin?tab=tokens",
  cycle: "/admin?tab=cycles",
  exit: "/admin?tab=exits-admin",
};

export interface NeedRow {
  kind: string;
  count: number;
  door: string | null;
}

/** The rows, in the order the waits came, one per kind. Null when the read could not say. */
export function storeNeedRows(waits: PlaceWaits | undefined): NeedRow[] | null {
  if (!waits || !waits.known) return null;
  const counts = new Map<string, number>();
  for (const k of waits.waiting) counts.set(k, (counts.get(k) ?? 0) + 1);
  return Array.from(counts.entries()).map(([kind, count]) => ({ kind, count, door: STORE_KIND_DOOR[kind] ?? null }));
}

function useKindWords() {
  const { t } = useLingui();
  return (kind: string, n: number): string => {
    switch (kind) {
      case "cash":
        return n === 1 ? t({ message: "1 member's cash waits to be sent", context: "the Store, needs you" }) : t({ message: `${n} members' cash waits to be sent`, context: "the Store, needs you" });
      case "owed":
        return n === 1 ? t({ message: "1 posting is owed", context: "the Store, needs you" }) : t({ message: `${n} postings are owed`, context: "the Store, needs you" });
      case "mint":
        return n === 1 ? t({ message: "1 grant waits for a second signer", context: "the Store, needs you" }) : t({ message: `${n} grants wait for a second signer`, context: "the Store, needs you" });
      case "cycle":
        return n === 1 ? t({ message: "1 cycle waits to be settled", context: "the Store, needs you" }) : t({ message: `${n} cycles wait to be settled`, context: "the Store, needs you" });
      case "exit":
        return n === 1 ? t({ message: "1 departure waits to be settled", context: "the Store, needs you" }) : t({ message: `${n} departures wait to be settled`, context: "the Store, needs you" });
      default:
        return n === 1 ? t({ message: "1 money act waits", context: "the Store, needs you" }) : t({ message: `${n} money acts wait`, context: "the Store, needs you" });
    }
  };
}

export default function StoreNeeds({ rows, loading, open }: { rows: NeedRow[] | null; loading: boolean; open: (address: string) => void }) {
  const words: StoreWords = useStoreWords();
  const kindWords = useKindWords();
  const { t } = useLingui();
  const openWord = t({ message: "Open", context: "the Store, needs you: the door to where it is kept today" });
  return (
    <section aria-labelledby="store-needs" className="space-y-3" data-store-needs={loading ? "loading" : rows === null ? "unknown" : rows.length}>
      <h2 id="store-needs" className={EYEBROW}>{words.needsYou}</h2>
      {loading ? (
        <p className={HINT} role="status">{words.loading}</p>
      ) : rows === null ? (
        <p className={HINT}>{words.needsUnknown}</p>
      ) : rows.length === 0 ? (
        <p className={HINT}>{words.needsNone}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.kind} className={`${TILE} space-y-2`} data-store-need={r.kind}>
              <p className="text-sm text-foreground">{kindWords(r.kind, r.count)}</p>
              {r.door ? (
                <button type="button" onClick={() => open(r.door!)} className={BTN_SECONDARY}>
                  {openWord}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
