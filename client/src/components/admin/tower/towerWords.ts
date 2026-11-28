/**
 * THE TOWER'S WORDS (design/TOWER.md 2.10 and 2.12), each line in both forms side by side: warm and plain, and brief
 * and quiet. The person's own speaking dial picks (garden/speaking.tsx `useGuideSpeaking`). Every form is its own
 * message with its own translation.
 *
 * The facts a line names (a count, a name, a date) are handed in; nothing here reads anything.
 */
import { useLingui } from "@lingui/react/macro";
import { useGuideSpeaking } from "@/components/admin/garden";

export function useTowerWords() {
  const { t } = useLingui();
  const { quiet } = useGuideSpeaking();
  const say = (full: string, brief: string) => (quiet ? brief : full);

  return {
    quiet,
    loading: say(t({ message: "Reading the village's mail.", context: "the Tower, loading" }), t({ message: "Reading.", context: "the Tower, loading, brief" })),
    heading: say(t({ message: "Write to the village", context: "the Tower, the desk's heading" }), t({ message: "Write", context: "the Tower, the desk's heading, brief" })),
    lede: say(
      t({ message: "Write a letter, see who it reaches before it goes, and send it now or at a time you choose.", context: "the Tower, the desk's lede" }),
      t({ message: "Write, check, send.", context: "the Tower, the desk's lede, brief" }),
    ),
    trail: quiet
      ? [t({ message: "Words", context: "the Tower, the desk's trail, brief" }), t({ message: "Who", context: "the Tower, the desk's trail, brief" }), t({ message: "Send", context: "the Tower, the desk's trail, brief" })]
      : [t({ message: "The words", context: "the Tower, the desk's trail" }), t({ message: "Who and when", context: "the Tower, the desk's trail" }), t({ message: "Send", context: "the Tower, the desk's trail" })],
    trailLabel: t({ message: "Where you are on the desk", context: "the Tower, the desk's trail, for a screen reader" }),
    subject: t({ message: "Subject", context: "the Tower, the desk, a field" }),
    preheader: t({ message: "Preview line", context: "the Tower, the desk, a field" }),
    preheaderHint: say(
      t({ message: "Optional. An inbox shows it beside the subject.", context: "the Tower, the desk, the preview line's hint" }),
      t({ message: "Optional.", context: "the Tower, the desk, the preview line's hint, brief" }),
    ),
    body: t({ message: "The letter", context: "the Tower, the desk, a field" }),
    bodyHint: say(
      t({ message: "Markdown: **bold**, _italic_, [a link](https://example.org), and a blank line between paragraphs.", context: "the Tower, the desk, the letter's hint" }),
      t({ message: "Markdown.", context: "the Tower, the desk, the letter's hint, brief" }),
    ),
    saveDraft: t({ message: "Save the draft", context: "the Tower, the desk, a button" }),
    sendTest: t({ message: "Send me a test", context: "the Tower, the desk, a button" }),
    saved: say(t({ message: "Thanks. Your draft is saved.", context: "the Tower, the desk, after a save" }), t({ message: "Saved.", context: "the Tower, the desk, after a save, brief" })),
    testSent: (to: string) => say(t({ message: `Thanks. A test went to ${to}.`, context: "the Tower, the desk, after a test" }), t({ message: `Test sent to ${to}.`, context: "the Tower, the desk, after a test, brief" })),
    testNotSent: say(
      t({ message: "The test was not sent. Sent mail says why.", context: "the Tower, the desk, a test that did not go" }),
      t({ message: "Test not sent. See Sent mail.", context: "the Tower, the desk, a test that did not go, brief" }),
    ),
    failed: say(
      t({ message: "The desk didn't load. Reload to try again.", context: "the Tower, the desk's read failed" }),
      t({ message: "Desk didn't load. Retry.", context: "the Tower, the desk's read failed, brief" }),
    ),
    retry: say(t({ message: "Try again", context: "the Tower, a button after a failed read" }), t({ message: "Retry", context: "the Tower, a button after a failed read, brief" })),
  };
}

export type TowerWords = ReturnType<typeof useTowerWords>;
