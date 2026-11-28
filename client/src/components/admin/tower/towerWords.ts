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
    who: t({ message: "Who it goes to", context: "the Tower, the desk, the audience choice" }),
    whoYes: t({ message: "Everyone who said yes", context: "the Tower, the desk, a group of audiences" }),
    whoMembers: t({ message: "Members who said yes to letters", context: "the Tower, the desk, an audience" }),
    whoEveryone: t({ message: "Everyone who said yes to letters", context: "the Tower, the desk, an audience" }),
    whoPath: t({ message: "People on a path", context: "the Tower, the desk, a group of audiences" }),
    whoGathering: t({ message: "People who came to a gathering", context: "the Tower, the desk, a group of audiences" }),
    gatheringOn: (title: string, day: string) => t({ message: `${title}, ${day}`, context: "the Tower, the desk, one gathering as an audience" }),
    whoHint: say(
      t({ message: "Letters reach only people who said yes to them. The next step counts them, and nothing is sent.", context: "the Tower, the desk, the audience hint" }),
      t({ message: "Only people who said yes.", context: "the Tower, the desk, the audience hint, brief" }),
    ),
    onePerson: say(
      t({ message: "Write to one person: opens Messages, where you write as yourself.", context: "the Tower, the desk, the door for one person" }),
      t({ message: "One person: Messages.", context: "the Tower, the desk, the door for one person, brief" }),
    ),
    whenLabel: t({ message: "When it goes", context: "the Tower, the desk, when" }),
    whenNow: t({ message: "Now", context: "the Tower, the desk, when: now" }),
    whenAt: t({ message: "At a time", context: "the Tower, the desk, when: at a time" }),
    whenField: t({ message: "Date and time", context: "the Tower, the desk, the time field" }),
    whenPick: say(
      t({ message: "Pick a date and time, at least one minute from now.", context: "the Tower, the desk, no time picked yet" }),
      t({ message: "Pick a time.", context: "the Tower, the desk, no time picked yet, brief" }),
    ),
    check: say(t({ message: "Check who it reaches", context: "the Tower, the desk, the check button" }), t({ message: "Check", context: "the Tower, the desk, the check button, brief" })),
    checkHint: say(t({ message: "Checking saves your draft.", context: "the Tower, the desk, the check hint" }), t({ message: "Saves your draft.", context: "the Tower, the desk, the check hint, brief" })),
    reach: (n: number, names: readonly string[]) => {
      const more = n - names.length;
      const list = names.join(", ");
      if (quiet) return t({ message: `To ${n}: ${list}.`, context: "the Tower, the desk, who it reaches, brief" });
      if (n === 1) return t({ message: `It goes to 1 person: ${list}.`, context: "the Tower, the desk, who it reaches, one person" });
      return more > 0
        ? t({ message: `It goes to ${n} people: ${list} and ${more} more.`, context: "the Tower, the desk, who it reaches" })
        : t({ message: `It goes to ${n} people: ${list}.`, context: "the Tower, the desk, who it reaches, every name shown" });
    },
    leftOut: (n: number) =>
      quiet
        ? t({ message: `${n} left out.`, context: "the Tower, the desk, who is left out, brief" })
        : n === 1
          ? t({ message: "1 more in this group is left out: no yes to letters, a pause, or an address that stopped taking email.", context: "the Tower, the desk, one person left out" })
          : t({ message: `${n} more in this group are left out: no yes to letters, a pause, or an address that stopped taking email.`, context: "the Tower, the desk, who is left out" }),
    cannotUndo: say(
      t({ message: "A sent letter cannot be called back. A scheduled letter can be cancelled until its time.", context: "the Tower, the desk, what cannot be undone" }),
      t({ message: "Can't be called back.", context: "the Tower, the desk, what cannot be undone, brief" }),
    ),
    holds: say(
      t({ message: "This check holds for 15 minutes. Change a word and check again.", context: "the Tower, the desk, how long the check holds" }),
      t({ message: "Holds 15 min.", context: "the Tower, the desk, how long the check holds, brief" }),
    ),
    nobody: say(
      t({ message: "Nobody in this group has said yes to letters yet.", context: "the Tower, the desk, an empty audience" }),
      t({ message: "Nobody said yes yet.", context: "the Tower, the desk, an empty audience, brief" }),
    ),
    sendNow: (n: number) =>
      quiet
        ? t({ message: `Send to ${n}`, context: "the Tower, the desk, the send button, brief" })
        : n === 1
          ? t({ message: "Send to 1 person now", context: "the Tower, the desk, the send button, one person" })
          : t({ message: `Send to ${n} people now`, context: "the Tower, the desk, the send button" }),
    scheduleFor: (when: string) => say(t({ message: `Schedule for ${when}`, context: "the Tower, the desk, the schedule button" }), t({ message: `Schedule ${when}`, context: "the Tower, the desk, the schedule button, brief" })),
    sentLine: (posted: number, skipped: number) =>
      quiet
        ? skipped > 0
          ? t({ message: `Sent to ${posted}. ${skipped} skipped.`, context: "the Tower, the desk, after a send, brief" })
          : t({ message: `Sent to ${posted}.`, context: "the Tower, the desk, after a send with none skipped, brief" })
        : skipped > 0
          ? t({ message: `Thanks. Sent to ${posted} people. ${skipped} skipped, and Sent mail says why.`, context: "the Tower, the desk, after a send" })
          : posted === 1
            ? t({ message: "Thanks. Sent to 1 person.", context: "the Tower, the desk, after a send to one person" })
            : t({ message: `Thanks. Sent to ${posted} people.`, context: "the Tower, the desk, after a send with none skipped" }),
    scheduledLine: (when: string) => say(
      t({ message: `Thanks. It goes on ${when}, to whoever has said yes by then.`, context: "the Tower, the desk, after a schedule" }),
      t({ message: `Goes ${when}.`, context: "the Tower, the desk, after a schedule, brief" }),
    ),
    alreadyWent: say(
      t({ message: "This letter already went. Sent mail has its numbers.", context: "the Tower, the desk, a send pressed twice" }),
      t({ message: "Already sent.", context: "the Tower, the desk, a send pressed twice, brief" }),
    ),
    howTheySayYes: say(
      t({ message: "Members say yes in their own settings, under Email from the village. Visitors say yes when they tick the box on a public form.", context: "the Tower, the desk, how people say yes to letters" }),
      t({ message: "Members: their settings. Visitors: a public form.", context: "the Tower, the desk, how people say yes to letters, brief" }),
    ),
    seeWhatMembersSee: t({ message: "See what members see", context: "the Tower, the desk, a door to the settings page where a member says yes" }),
    chooseAnother: t({ message: "Choose another group", context: "the Tower, the desk, a door back to the audience choice" }),
    notConnected: say(
      t({ message: "Mail is not connected yet, so nothing can be sent or scheduled. Your draft is saved.", context: "the Tower, the desk, mail not connected" }),
      t({ message: "Not connected. Draft saved.", context: "the Tower, the desk, mail not connected, brief" }),
    ),
    openConnection: t({ message: "Open Connection", context: "the Tower, a door to the mail connection" }),
    scheduleInstead: t({ message: "Schedule it instead", context: "the Tower, the desk, after today's letter limit" }),
    refused: (names: readonly string[]) =>
      names.length > 0
        ? say(
            t({ message: `Running the village's email is an appointment, held by ${names.join(", ")}. Ask them, or ask for the power in Power groups.`, context: "the Tower, refused, with the holders' names" }),
            t({ message: `Held by ${names.join(", ")}.`, context: "the Tower, refused, with the holders' names, brief" }),
          )
        : say(
            t({ message: "Running the village's email is an appointment. Ask an admin, or ask for the power in Power groups.", context: "the Tower, refused" }),
            t({ message: "An appointment. Ask an admin.", context: "the Tower, refused, brief" }),
          ),
    powerGroups: t({ message: "Power groups", context: "the Tower, a door to Power groups" }),
    commsOff: say(
      t({ message: "The village's letters open when Village Comms is on. Mail settings and Sent mail work now.", context: "the Tower, the comms module is off" }),
      t({ message: "Comms is off.", context: "the Tower, the comms module is off, brief" }),
    ),
    moduleLibrary: t({ message: "Module Library", context: "the Tower, a door to the Module Library" }),
    mailSettings: t({ message: "Mail settings", context: "the Tower, a door to the Mail settings room" }),
    rehearsing: (to: string) => say(
      t({ message: `Comms is rehearsing: this letter goes only to the rehearsal inbox, ${to}.`, context: "the Tower, the desk, comms rehearsing" }),
      t({ message: `Rehearsing: only to ${to}.`, context: "the Tower, the desk, comms rehearsing, brief" }),
    ),
    rehearsalAdmins: t({ message: "the admins", context: "the Tower, the desk, the rehearsal inbox when none is set" }),
    pausedWaits: say(
      t({ message: "Pause all is on, so this letter waits in the queue until mail flows again.", context: "the Tower, the desk, pause all on" }),
      t({ message: "Paused: it waits in the queue.", context: "the Tower, the desk, pause all on, brief" }),
    ),
    seeIt: t({ message: "See it as they will", context: "the Tower, the desk, the letter as it arrives" }),
    sampleFor: (who: string) => t({ message: `Shown as ${who} will see it.`, context: "the Tower, the desk, whose copy the sample is" }),
    frameTitle: t({ message: "The letter as it arrives", context: "the Tower, the desk, the sample's frame" }),
    retry: say(t({ message: "Try again", context: "the Tower, a button after a failed read" }), t({ message: "Retry", context: "the Tower, a button after a failed read, brief" })),
  };
}

export type TowerWords = ReturnType<typeof useTowerWords>;
