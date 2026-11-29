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
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitStones, type KitStone } from "@/components/kit/KitPieces";

export interface RoadPanelProps {
  trail: KitStone[];
  act?: ReactNode;
}

export function Rail({ trail }: { trail: KitStone[] }) {
  const { t } = useLingui();
  return <KitStones label={t({ message: "The road to launch", context: "road to launch, the page's name" })} stones={trail} />;
}

export function Dock({ act }: { act: ReactNode }) {
  return <>{act}</>;
}
