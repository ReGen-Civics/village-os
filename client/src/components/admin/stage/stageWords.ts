/**
 * THE STAGE'S OWN WORDS, each in both forms (design STAGE.md, 2.15 and 2.18; lanes VOICE.md).
 *
 * Warm and plain is the default; brief and quiet is the person's own toggle (the garden's speaking dial). Each pair
 * sits side by side so a reader sees what the toggle changes. A hook, never a table of `msg` descriptors: the English
 * precompile skips a module that does not import the lingui runtime (the frame lane's trap of 27 Nov 2026).
 */
import { useLingui } from "@lingui/react/macro";
import { useGuideSpeaking } from "@/components/admin/garden/speaking";

export function useStageWords() {
  const { t } = useLingui();
  const { quiet } = useGuideSpeaking();
  const say = (full: string, brief: string) => (quiet ? brief : full);

  return {
    quiet,
    face: {
      eyebrow: t({ message: "How we appear", context: "stage, the view's eyebrow" }),
      heading: say(t({ message: "How the village appears", context: "stage, how we appear, heading" }), t({ message: "How we appear", context: "stage, how we appear, heading, brief" })),
      numbers: t({ message: "What we show in numbers", context: "stage, the milestones visitors read" }),
      progressLine: say(
        t({ message: "What has been built and what is still ahead. Visitors read it on your home page while your story pages show.", context: "stage, build progress lede" }),
        t({ message: "On your home page.", context: "stage, build progress lede, brief" }),
      ),
      openProgress: t({ message: "Open Build progress", context: "stage, the door to the milestones room" }),
    },
    story: {
      reading: say(t({ message: "Reading how the village appears.", context: "stage, loading" }), t({ message: "Reading.", context: "stage, loading, brief" })),
      failed: say(
        t({ message: "Where your story pages stand didn't load. Reload to try again.", context: "stage, the switches did not load" }),
        t({ message: "Story switches didn't load. Retry.", context: "stage, the switches did not load, brief" }),
      ),
      off: say(
        t({ message: "Your story pages are off. Visitors see the welcome page at your front door, and no story page answers.", context: "stage, the story line while the story pages are off" }),
        t({ message: "Story pages off.", context: "stage, the story line, brief" }),
      ),
      on: (n: number) =>
        say(
          t({ message: `Your story pages are showing. Visitors see your home page and the ${n} pages listed here.`, context: "stage, the story line while the story pages show" }),
          t({ message: `Story pages showing: ${n}.`, context: "stage, the story line, brief" }),
        ),
      library: t({ message: "Change it in the Library", context: "stage, the door to the Pages tab" }),
    },
  };
}

export type StageWords = ReturnType<typeof useStageWords>;
