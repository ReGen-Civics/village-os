/**
 * THE BOARD'S FIRST STEP (role journey, lane L3): two doors side by side, the
 * R-Ikigai and the characters (the host passes its characters section in as
 * children, unchanged), then the optional Human Design or Gene Keys step. Every
 * optional part can be skipped; the board works without any of them.
 *
 * The R-Ikigai answers are kept in this browser for whoever wrote them, beside
 * the draft (keptIkigai.ts, which caps and cleans a hand-edited value). The
 * Human Design step loads as its own chunk when opened.
 */
import { ChevronDown } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { whose } from "@/components/fireflyPath/draftKeyStart";
import { useFreshPageFor, useReader } from "@/components/fireflyPath/useReader";
import { usePageContent } from "@/hooks/usePageContent";
import { CO_CREATORS_GUIDE_PAGE } from "@shared/pageContent/coCreatorsGuide";
import { DISCOVER_WORDS, EMPTY_IKIGAI, IKIGAI_ASK_DEFAULTS, IKIGAI_IDS, type IkigaiAnswers, type IkigaiId, type IkigaiState } from "@shared/roleDiscover";
import type { DraftRole } from "@shared/roleDraft";
import IkigaiDoor from "./IkigaiDoor";
import { dropIkigai, keepIkigai, keptIkigai, type KeptIkigai } from "./keptIkigai";
import { BTN_SECONDARY } from "@/components/journey/look";


// Its own chunk: the sky calculation is large and most visitors never open it.
const HumanDesignStep = lazy(() => import("./HumanDesignStep"));

export default function DiscoverStep({
  cast,
  chars,
  onToggleChar,
  roles,
  onDraft,
  children,
}: {
  cast: ReadonlyArray<{ key: string; name: string }>;
  chars: readonly string[];
  onToggleChar: (key: string) => void;
  roles: readonly DraftRole[];
  onDraft: (roleId: string) => void;
  /** The characters door. */
  children: ReactNode;
}) {
  const { t } = useLingui();
  const who = useReader();
  const reader = whose(who?.email);
  useFreshPageFor(reader);
  const [state, setState] = useState<IkigaiState>(EMPTY_IKIGAI);
  /** The answers that came back from last time. */
  const [back, setBack] = useState<KeptIkigai | null>(null);
  /** Somebody changed an answer here, so there is something to keep. */
  const changed = useRef(false);
  const [blocked, setBlocked] = useState(false);
  const [opened, setOpened] = useState(false);
  const page = usePageContent(CO_CREATORS_GUIDE_PAGE);

  // Once we know who is reading. What they typed meanwhile stands.
  useEffect(() => {
    if (!who) return;
    const kept = keptIkigai(reader);
    setBack(kept);
    if (kept) setState((s) => ({ carry: s.carry || kept.state.carry, answers: Object.fromEntries(IKIGAI_IDS.map((id) => [id, s.answers[id] || kept.state.answers[id]])) as IkigaiAnswers }));
  }, [!who, reader]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kept as they are changed, never because they were read: opening this page makes nobody's answers this reader's.
  useEffect(() => {
    if (!changed.current || who === undefined) return;
    setBlocked(!who || !keepIkigai(reader, state));
  }, [state, who === undefined, !who, reader]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (next: IkigaiState) => {
    changed.current = true;
    setState(next);
  };
  const clear = () => {
    dropIkigai(reader, back);
    changed.current = false;
    setBack(null);
    setState(EMPTY_IKIGAI);
    document.getElementById(`ikigai-${IKIGAI_IDS[0]}`)?.focus();
  };

  // The village's own questions when it wrote them, the neutral ones otherwise.
  const asks = useMemo(() => {
    const rows = page?.ikigai?.lists?.circles ?? [];
    return Object.fromEntries(
      IKIGAI_IDS.map((id, i) => {
        const own = typeof rows[i]?.ask === "string" ? rows[i].ask.trim() : "";
        return [id, own || IKIGAI_ASK_DEFAULTS[id]];
      }),
    ) as Record<IkigaiId, string>;
  }, [page]);

  return (
    <div className="mt-8">
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <IkigaiDoor asks={asks} state={state} onChange={change} onClear={back ? clear : undefined} roles={roles} onDraft={onDraft} saveBlocked={blocked} />
        <div>{children}</div>
      </div>
      <div className="mt-6 rounded-2xl border border-dashed border-border p-4">
        <button
          type="button"
          aria-expanded={opened}
          onClick={() => setOpened((o) => !o)}
          className={BTN_SECONDARY}
        >
          {DISCOVER_WORDS.optionalDoor}
          <ChevronDown className={`size-4 transition-transform ${opened ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        <p className="text-sm text-muted-foreground">{t`Optional. You can skip it.`}</p>
        {opened && (
          <Suspense fallback={<p className="mt-3 text-sm text-muted-foreground">{t({ message: "Loading…", context: "role draft discover" })}</p>}>
            <HumanDesignStep cast={cast} chars={chars} onToggle={onToggleChar} />
          </Suspense>
        )}
      </div>
    </div>
  );
}
