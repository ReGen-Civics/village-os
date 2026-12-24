/**
 * THE IKIGAI ANSWERS THIS BROWSER KEEPS (lib/ownWords.ts), made safe to use. Three places read them: the board that asks
 * them (DiscoverStep.tsx), the open form, which can start "Why you" from them (fireflyPath/IkigaiStart.tsx), and the
 * character page once somebody has joined (DraftCarry.tsx).
 */
import { dropWords, keepWords, ownWords, type OwnWords } from "@/lib/ownWords";
import { hasIkigai, IKIGAI_KEY, ikigaiFromStored, type IkigaiState } from "@shared/roleDiscover";

export interface KeptIkigai extends OwnWords {
  state: IkigaiState;
}

export function keptIkigai(reader: string): KeptIkigai | null {
  const back = ownWords(IKIGAI_KEY, reader);
  const state = ikigaiFromStored(back?.words);
  return back && hasIkigai(state) ? { ...back, state } : null;
}

export const keepIkigai = (reader: string, state: IkigaiState): boolean => keepWords(IKIGAI_KEY, reader, state);
export const dropIkigai = (reader: string, offered?: OwnWords | null): void => dropWords(IKIGAI_KEY, reader, offered);
