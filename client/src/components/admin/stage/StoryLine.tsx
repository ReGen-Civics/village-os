/**
 * THE STORY LINE: one sentence, first under the Stage's row on every Stage page, saying what visitors see now (design
 * STAGE.md, 2.3 and 2.5). The public state is never more than a glance away, whatever view is open.
 */
import type { ReactNode } from "react";
import { useGameConfig, useConfigFailed } from "@/lib/gameApi";
import { servedPages, shownOnTheirOwn, storyFrom } from "./storyState";
import type { StageWords } from "./stageWords";

export interface StoryLineProps {
  words: StageWords;
  /** The switch at the line's right, where the person may press it. */
  action?: ReactNode;
}

export default function StoryLine({ words, action }: StoryLineProps) {
  const config = useGameConfig();
  const failed = useConfigFailed();
  const state = storyFrom(config);
  const own = state && !state.enabled ? shownOnTheirOwn(state) : [];
  const off = own.length > 0 ? words.story.offOwn(own.map((p) => words.pageName(p)).join(", ")) : words.story.off;
  const line = state ? (state.enabled ? words.story.on(servedPages(state).length) : off) : failed ? words.story.failed : words.story.reading;
  return (
    <section
      aria-live="polite"
      data-stage-story={state ? (state.enabled ? "on" : "off") : failed ? "failed" : "reading"}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
    >
      <p className="min-w-0 flex-1 basis-64 text-base leading-relaxed text-foreground">{line}</p>
      {state && action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
    </section>
  );
}
