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
  /** Who a kind of email reaches, by the kind's own rule (shared/comms/kinds.ts). */
  const kindWho = (kind: string): string => {
    switch (kind) {
      case "essential":
        return t({ message: "The one person it is about. Essential mail goes whatever they chose.", context: "the Tower, who gets essential mail" });
      case "events":
        return t({ message: "People at the gathering who said yes to gathering emails.", context: "the Tower, who gets gathering emails" });
      case "paths":
        return t({ message: "People on the path who said yes to path emails.", context: "the Tower, who gets path emails" });
      case "letters":
        return t({ message: "People who said yes to letters.", context: "the Tower, who gets letters" });
      case "notices":
        return t({ message: "Members who chose to have their notices by email.", context: "the Tower, who gets notice emails" });
      default:
        return t({ message: "The people it is for, as each one chose.", context: "the Tower, who gets an email of another kind" });
    }
  };
  /** A kind of email, named for a person. */
  const kindName = (kind: string): string => {
    switch (kind) {
      case "essential":
        return t({ message: "Essential", context: "the Tower, a kind of email" });
      case "events":
        return t({ message: "Gatherings", context: "the Tower, a kind of email" });
      case "paths":
        return t({ message: "Paths", context: "the Tower, a kind of email" });
      case "letters":
        return t({ message: "Letters", context: "the Tower, a kind of email" });
      case "notices":
        return t({ message: "Notices", context: "the Tower, a kind of email" });
      default:
        return kind;
    }
  };
  /** What became of one email, said plainly. */
  const statusName = (status: string): string => {
    switch (status) {
      case "queued":
        return t({ message: "Waiting to go", context: "the Tower, the record, an email's status" });
      case "sending":
        return t({ message: "Sending", context: "the Tower, the record, an email's status" });
      case "sent":
        return t({ message: "Sent", context: "the Tower, the record, an email's status" });
      case "delivered":
        return t({ message: "Delivered", context: "the Tower, the record, an email's status" });
      case "bounced":
        return t({ message: "Bounced", context: "the Tower, the record, an email's status" });
      case "complained":
        return t({ message: "Marked as spam", context: "the Tower, the record, an email's status" });
      case "failed":
        return t({ message: "Failed", context: "the Tower, the record, an email's status" });
      case "skipped":
        return t({ message: "Not sent", context: "the Tower, the record, an email's status" });
      case "expired":
        return t({ message: "Too late, not sent", context: "the Tower, the record, an email's status" });
      case "rehearsed":
        return t({ message: "Sent to the rehearsal inbox", context: "the Tower, the record, an email's status" });
      case "cancelled":
        return t({ message: "Cancelled", context: "the Tower, the record, an email's status" });
      default:
        return status;
    }
  };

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
    // The lead, 2 Dec 2026: letters to people who proposed for a role, at the desk too (shared/comms/letters.ts).
    whoApplicants: t({ message: "People who proposed for a role", context: "the Tower, the desk, a group of audiences" }),
    whoApplicantsAll: t({ message: "Everyone who proposed for a role", context: "the Tower, the desk, an audience" }),
    whoApplicantsRoles: t({ message: "People who proposed for chosen roles", context: "the Tower, the desk, an audience" }),
    whoApplicantsPeople: t({ message: "People I choose from the proposals", context: "the Tower, the desk, an audience" }),
    // The chooser (the lead's pick C, 7 Dec 2026): one line on the desk, and the choices in a sheet that opens.
    whoChange: t({ message: "Change", context: "the Tower, the desk, open the audience chooser" }),
    whoChangeLabel: (now: string) => t({ message: `Change who it goes to. Now: ${now}`, context: "the Tower, the desk, the audience chooser's button, for a screen reader" }),
    whoSearch: t({ message: "Find a group", context: "the Tower, the audience chooser, the search field" }),
    whoNoMatch: t({ message: "Nothing matches. Clear the search to see every group.", context: "the Tower, the audience chooser, a search that matches nothing" }),
    whoDone: t({ message: "Done", context: "the Tower, the audience chooser, close it" }),
    whoSizes: say(
      t({ message: "The numbers are the size of each group. Check who it reaches counts who said yes to letters.", context: "the Tower, the audience chooser, what its numbers mean" }),
      t({ message: "Group sizes. The check counts who it reaches.", context: "the Tower, the audience chooser, what its numbers mean, brief" }),
    ),
    sizeWalking: (n: number) => t({ message: `${n} walking`, context: "the Tower, the audience chooser, how many walk a path" }),
    sizeCame: (n: number) => t({ message: `${n} came`, context: "the Tower, the audience chooser, how many came to a gathering" }),
    sizeSaidYes: (n: number) => t({ message: `${n} said yes`, context: "the Tower, the audience chooser, how many said yes to a gathering nobody marked" }),
    sizeProposed: (n: number) => t({ message: `${n} proposed`, context: "the Tower, the audience chooser, how many proposed for a role" }),
    whoOnPath: (label: string) => t({ message: `People on ${label}`, context: "the Tower, the desk, the audience now: a path" }),
    whoAtGathering: (gathering: string) => t({ message: `People at ${gathering}`, context: "the Tower, the desk, the audience now: a gathering" }),
    whoForRoles: (roles: string) => t({ message: `People who proposed for ${roles}`, context: "the Tower, the desk, the audience now: chosen roles" }),
    whoChosen: (n: number) =>
      n === 1
        ? t({ message: "1 person chosen from the proposals", context: "the Tower, the desk, the audience now: one chosen person" })
        : t({ message: `${n} people chosen from the proposals`, context: "the Tower, the desk, the audience now: chosen people" }),
    needRole: t({ message: "Choose at least one role.", context: "the Tower, the desk, an applicant audience with no role chosen" }),
    needPerson: t({ message: "Choose at least one person from the proposals.", context: "the Tower, the desk, an applicant audience with nobody chosen" }),
    applicantsLocked: say(
      t({ message: "This letter is for people who proposed for a role. Only a person who holds the applicant desk as well as the village's letters can change it or send it.", context: "the Tower, the desk, a letter to applicants opened without the applicant desk" }),
      t({ message: "For applicants: needs the applicant desk.", context: "the Tower, the desk, a letter to applicants opened without the applicant desk, brief" }),
    ),
    stopped: (n: number) => t({ message: `Of those, ${n} asked for essential mail only.`, context: "the Tower, the desk, of those left out, how many stopped all but essential mail" }),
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
    // The connection line (2.6), one state at a time.
    // The connection line in one sentence, on every Tower page but Connection.
    shortStepsLeft: (left: number) =>
      left === 1
        ? t({ message: "Mail goes out, and 1 setup step is left.", context: "the Tower, the one-line connection state, mail goes, one step left" })
        : t({ message: `Mail goes out, and ${left} setup steps are left.`, context: "the Tower, the one-line connection state, mail goes, steps left" }),
    shortNotConnected: (left: number) =>
      left === 1
        ? t({ message: "Mail is not connected yet, so nothing leaves the village. 1 step is left.", context: "the Tower, the one-line connection state, not connected, one step left" })
        : t({ message: `Mail is not connected yet, so nothing leaves the village. ${left} steps are left.`, context: "the Tower, the one-line connection state, not connected" }),
    pauseAsk: t({ message: "Pause all automated email?", context: "the Tower, Connection, the ask before pausing" }),
    pauseYes: t({ message: "Yes, pause all automated email", context: "the Tower, Connection, pause all" }),
    resumeAsk: t({ message: "Let email flow again?", context: "the Tower, Connection, the ask before resuming" }),
    resumeYes: t({ message: "Yes, let email flow again", context: "the Tower, Connection, resume" }),
    keepAsIs: t({ message: "Keep it as it is", context: "the Tower, an ask, change nothing" }),
    onAsk: t({ message: "Turn this journey on?", context: "the Tower, automatic, the ask before turning a journey on" }),
    onYes: t({ message: "Yes, turn it on", context: "the Tower, automatic, turn a journey on" }),
    keepOff: t({ message: "Keep it off", context: "the Tower, automatic, leave a journey off" }),
    autoRowLine: (starts: string, who: string) => t({ message: `${starts}. ${who}`, context: "the Tower, automatic, what starts a journey and who gets it, in one line" }),
    lineStepsLeft: (left: number, names: readonly string[]) => say(
      left === 1
        ? t({ message: `Mail goes out, and 1 setup step is left: ${names.join(", ")}.`, context: "the Tower, the connection line, mail goes and one step is left" })
        : t({ message: `Mail goes out, and ${left} setup steps are left: ${names.join(", ")}.`, context: "the Tower, the connection line, mail goes and steps are left" }),
      t({ message: `Mail goes. Steps left: ${left}.`, context: "the Tower, the connection line, mail goes and steps are left, brief" }),
    ),
    needStepsLeft: (left: number) => say(
      t({ message: `Mail goes out, and the setup is not finished. Steps left: ${left}.`, context: "the Tower, needs you, setup not finished" }),
      t({ message: `Setup: ${left} left.`, context: "the Tower, needs you, setup not finished, brief" }),
    ),
    lineNotConnected: (left: number, names: readonly string[]) => say(
      left === 1
        ? t({ message: `Mail is not connected yet, so nothing leaves the village. 1 step is left: ${names.join(", ")}.`, context: "the Tower, the connection line, one step left" })
        : t({ message: `Mail is not connected yet, so nothing leaves the village. ${left} steps are left: ${names.join(", ")}.`, context: "the Tower, the connection line, steps left" }),
      t({ message: `Not connected. Steps left: ${left}.`, context: "the Tower, the connection line, steps left, brief" }),
    ),
    lineTestFailed: (status: string, to: string) => say(
      status === "bounced"
        ? t({ message: `The last test bounced at ${to}. Check the address and the sender, then send another.`, context: "the Tower, the connection line, the test bounced" })
        : t({ message: `The last test was refused for ${to}. Check the address and the sender, then send another.`, context: "the Tower, the connection line, the test was refused" }),
      t({ message: "Test failed. Send another.", context: "the Tower, the connection line, the test failed, brief" }),
    ),
    linePaused: say(
      t({ message: "Automated email is paused. Letters and reminders wait. Password links and member notices still go.", context: "the Tower, the connection line, paused" }),
      t({ message: "Paused. Notices still go.", context: "the Tower, the connection line, paused, brief" }),
    ),
    lineRehearsing: (to: string) => say(
      t({ message: `Mail is rehearsing. Every letter and reminder goes to ${to}, and nobody else.`, context: "the Tower, the connection line, rehearsing" }),
      t({ message: `Rehearsing to ${to}.`, context: "the Tower, the connection line, rehearsing, brief" }),
    ),
    lineOff: say(
      t({ message: "Mail is connected and the comms module is off. Password links, confirmations and member notices still go out.", context: "the Tower, the connection line, comms off" }),
      t({ message: "Connected. Comms off.", context: "the Tower, the connection line, comms off, brief" }),
    ),
    lineLive: (sender: string, lastTest: string) =>
      lastTest
        ? say(
            t({ message: `Mail is live, sending as ${sender}. The last test arrived on ${lastTest}.`, context: "the Tower, the connection line, live" }),
            t({ message: `Live. Last test ${lastTest}.`, context: "the Tower, the connection line, live, brief" }),
          )
        : say(
            t({ message: `Mail is live, sending as ${sender}.`, context: "the Tower, the connection line, live, no test yet" }),
            t({ message: "Live.", context: "the Tower, the connection line, live, no test yet, brief" }),
          ),
    lineFailed: say(
      t({ message: "Connection didn't load. The rest is here. Try again.", context: "the Tower, the connection line's read failed" }),
      t({ message: "Connection didn't load. Retry.", context: "the Tower, the connection line's read failed, brief" }),
    ),
    joinLine: say(
      t({ message: "Until mail is connected, a yes to someone asking to join sends them nothing. The Hall shows the invitation link to pass on by hand.", context: "the Tower, joining while mail is not connected" }),
      t({ message: "No mail: join answers go by hand.", context: "the Tower, joining while mail is not connected, brief" }),
    ),
    changeSender: t({ message: "Change sender", context: "the Tower, the connection line, a link" }),
    closeSender: t({ message: "Close", context: "the Tower, the connection line, closing the sender editor" }),
    sending: t({ message: "Sending...", context: "the Tower, a test going out" }),
    pauseAll: say(t({ message: "Pause all automated email", context: "the Tower, the pause button" }), t({ message: "Pause all", context: "the Tower, the pause button, brief" })),
    resume: say(t({ message: "Let email flow again", context: "the Tower, the resume button" }), t({ message: "Resume", context: "the Tower, the resume button, brief" })),
    notSaved: t({ message: "That was not saved.", context: "the Tower, a write refused" }),
    testNotSentLine: t({ message: "The test was not sent.", context: "the Tower, the connection line's test refused" }),
    // The row of the Tower's pages (2.2, 2.9).
    pagesLabel: t({ message: "Pages in the Tower", context: "the Tower, the row of its pages" }),
    roomsLabel: t({ message: "Rooms", context: "the Tower, the rooms in its row" }),
    viewDesk: t({ message: "The desk", context: "the Tower, a page" }),
    viewConnection: t({ message: "Connection", context: "the Tower, a page" }),
    more: t({ message: "More rooms", context: "the Tower, today's comms tabs folded behind one pill" }),
    // Needs you (2.7).
    needsHeading: t({ message: "Needs you", context: "the Tower, needs you heading" }),
    needsNone: say(t({ message: "The Tower is quiet. Nothing needs you.", context: "the Tower, nothing needs you" }), t({ message: "All clear.", context: "the Tower, nothing needs you, brief" })),
    needsUnknown: say(t({ message: "What waits here is not known right now.", context: "the Tower, needs you could not be read" }), t({ message: "Unknown.", context: "the Tower, needs you could not be read, brief" })),
    needNotConnected: (left: number) => say(
      t({ message: `Mail is not connected, and the comms module is on. Steps left: ${left}.`, context: "the Tower, needs you, mail not connected" }),
      t({ message: `Not connected. ${left} left.`, context: "the Tower, needs you, mail not connected, brief" }),
    ),
    needTestFailed: say(t({ message: "The last test did not arrive.", context: "the Tower, needs you, the test failed" }), t({ message: "Test failed.", context: "the Tower, needs you, the test failed, brief" })),
    needFailed: (n: number) => say(
      n === 1
        ? t({ message: "1 email failed this week. It says why.", context: "the Tower, needs you, one failure" })
        : t({ message: `${n} emails failed this week. Each one says why.`, context: "the Tower, needs you, failures" }),
      t({ message: `${n} failed.`, context: "the Tower, needs you, failures, brief" }),
    ),
    needSpam: (date: string) => say(
      t({ message: `Someone marked a letter as spam on ${date}.`, context: "the Tower, needs you, a spam complaint" }),
      t({ message: `Marked as spam ${date}.`, context: "the Tower, needs you, a spam complaint, brief" }),
    ),
    needReports: say(
      t({ message: "Delivery reports are not connected, so nobody hears about bounces. Connect them.", context: "the Tower, needs you, delivery reports" }),
      t({ message: "Reports off. Connect.", context: "the Tower, needs you, delivery reports, brief" }),
    ),
    openSentMail: t({ message: "Open Sent mail", context: "the Tower, a door to the Sent mail room" }),
    openPeople: t({ message: "Open People", context: "the Tower, a door to the People room" }),
    // Connection (2.6).
    connectionHeading: t({ message: "Connection", context: "the Tower, the connection page heading" }),
    connectionLede: say(
      t({ message: "What the village's mail needs, in order. The six required steps come first, and each opens its own editor until it is done.", context: "the Tower, the connection page lede" }),
      t({ message: "Six steps first.", context: "the Tower, the connection page lede, brief" }),
    ),
    stepsDone: (done: number, total: number) => t({ message: `${done} of ${total}`, context: "the Tower, required steps done" }),
    stepDone: t({ message: "Done", context: "the Tower, a step that is done" }),
    stepOpen: t({ message: "Not done yet", context: "the Tower, a step that is not done" }),
    change: t({ message: "Change", context: "the Tower, open a step's editor" }),
    setUp: t({ message: "Set up", context: "the Tower, open a step's editor that is not done" }),
    keyPaste: say(t({ message: "Paste it here, never into a chat with any AI.", context: "the Tower, where a key is pasted" }), t({ message: "Never paste into a chat.", context: "the Tower, where a key is pasted, brief" })),
    testStep: t({ message: "The test is sent from the line at the top of this page.", context: "the Tower, the test step" }),
    keyRightsHeading: t({ message: "The key may only send", context: "the Tower, the key rights row" }),
    keyRights: say(t({ message: "Ask Resend what this key may do", context: "the Tower, the key rights button" }), t({ message: "Check the key", context: "the Tower, the key rights button, brief" })),
    keyRightsSendOnly: say(t({ message: "Thanks. This key may only send.", context: "the Tower, the key may only send" }), t({ message: "Send-only.", context: "the Tower, the key may only send, brief" })),
    keyRightsFull: say(
      t({ message: "This key can do everything on your Resend account. Make a send-only key, save it here, and check again.", context: "the Tower, the key can do everything" }),
      t({ message: "Full key. Swap it.", context: "the Tower, the key can do everything, brief" }),
    ),
    keyRightsNotAsked: t({ message: "Nobody has asked about this key yet.", context: "the Tower, the key rights not asked" }),
    optionalHeading: t({ message: "Also worth setting", context: "the Tower, the optional steps" }),
    dialsHeading: t({ message: "Dials", context: "the Tower, the comms dials" }),
    dialsElsewhere: say(
      t({ message: "Mail and message dials kept in Game mechanics. Each opens at its own place there.", context: "the Tower, the dials kept elsewhere" }),
      t({ message: "Dials in Game mechanics.", context: "the Tower, the dials kept elsewhere, brief" }),
    ),
    keysElsewhere: say(
      t({ message: "The same sending key and report secret are also in Integrations. One saved key serves both.", context: "the Tower, keys kept with the other keys" }),
      t({ message: "Same key in Integrations.", context: "the Tower, keys kept with the other keys, brief" }),
    ),
    integrations: t({ message: "Integrations", context: "the Tower, a door to Integrations" }),
    // What each act does and who is told (the kit's consequence panel, full or in one line).
    saveDoes: t({ message: "Saves the letter as a draft in Letters. Nothing is sent, and you can change it later.", context: "the Tower, the desk, what Save the draft does" }),
    saveTold: t({ message: "Nobody is told.", context: "the Tower, the desk, who is told of a saved draft" }),
    saveLine: say(t({ message: "Saves it as a draft. Nobody is told.", context: "the Tower, the desk, Save the draft in one line" }), t({ message: "Draft. Nobody told.", context: "the Tower, the desk, Save the draft in one line, brief" })),
    testDoes: t({ message: "Saves the letter, then sends it to you alone, at your own address, marked as a test.", context: "the Tower, the desk, what Send me a test does" }),
    testTold: t({ message: "Only you.", context: "the Tower, the desk, who is told of a test" }),
    testLine: say(t({ message: "Sends it to you alone. Nobody else is told.", context: "the Tower, the desk, Send me a test in one line" }), t({ message: "To you alone.", context: "the Tower, the desk, Send me a test in one line, brief" })),
    checkAgain: t({ message: "Check again", context: "the Tower, the desk, checking who it reaches once more" }),
    doesSend: (n: number) =>
      n === 1
        ? t({ message: "Sends this letter by email to 1 person as soon as you press.", context: "the Tower, the desk, what the send does, one person" })
        : t({ message: `Sends this letter by email to ${n} people as soon as you press.`, context: "the Tower, the desk, what the send does" }),
    doesSchedule: (when: string) => t({ message: `Schedules this letter for ${when}. It goes to whoever has said yes by then.`, context: "the Tower, the desk, what scheduling does" }),
    pauseDoes: t({ message: "Holds gathering emails, path emails and letters in the queue until you let email flow again. A held email that runs past its time is dropped.", context: "the Tower, what Pause all does" }),
    pauseTold: t({ message: "Nobody is told. Password links, confirmations people asked for and member notices still go.", context: "the Tower, who is told of Pause all" }),
    lineTestDoes: t({ message: "Sends a short test email to your own address, from the sender above. The line changes when it arrives.", context: "the Tower, what the connection test does" }),
    lineTestLine: say(t({ message: "A test to you alone. Nobody else is told.", context: "the Tower, the connection test in one line" }), t({ message: "To you alone.", context: "the Tower, the connection test in one line, brief" })),
    resumeDoes: t({ message: "Lets the held emails go again, each at its own time.", context: "the Tower, what Let email flow again does" }),
    // This week (2.5).
    viewWeek: t({ message: "This week", context: "the Tower, a page" }),
    weekHeading: t({ message: "This week", context: "the Tower, this week heading" }),
    weekLede: say(
      t({ message: "What goes out in the next 7 days, soonest first. Stop or move anything before it goes.", context: "the Tower, this week lede" }),
      t({ message: "Next 7 days.", context: "the Tower, this week lede, brief" }),
    ),
    briefThing: t({ message: "The weekly brief", context: "the Tower, the weekly brief read, named in a line that says it did not load" }),
    weekEmpty: say(t({ message: "Nothing is waiting to go this week.", context: "the Tower, this week is empty" }), t({ message: "Nothing this week.", context: "the Tower, this week is empty, brief" })),
    weekFailed: say(
      t({ message: "This week didn't load. The rest is here. Try again.", context: "the Tower, this week did not load" }),
      t({ message: "This week didn't load. Retry.", context: "the Tower, this week did not load, brief" }),
    ),
    weekCommsOff: t({ message: "Letters and queued emails show here when Village Comms is on.", context: "the Tower, this week with comms off" }),
    rowLetter: (subject: string, n: number) =>
      n === 1
        ? t({ message: `Letter: ${subject} · to 1 person`, context: "the Tower, this week, a scheduled letter to one person" })
        : t({ message: `Letter: ${subject} · to ${n} people`, context: "the Tower, this week, a scheduled letter" }),
    rowEmail: (subject: string) => t({ message: `Email: ${subject}`, context: "the Tower, this week, a queued email" }),
    rowEmailFor: (kind: string) => t({ message: `Kind: ${kind}`, context: "the Tower, this week, what kind of email is queued" }),
    rowAsap: t({ message: "As soon as the post office runs", context: "the Tower, this week, a queued email with no time of its own" }),
    rowBrief: t({ message: "The weekly brief · to every member, as each one chose", context: "the Tower, this week, the weekly brief" }),
    rowBriefOff: say(
      t({ message: "The weekly brief is off. Members get no brief until it is on.", context: "the Tower, this week, the weekly brief is off" }),
      t({ message: "Weekly brief off.", context: "the Tower, this week, the weekly brief is off, brief" }),
    ),
    briefAt: (day: string, hour: string) => t({ message: `${day} from ${hour}`, context: "the Tower, this week, when the weekly brief goes" }),
    briefDoor: t({ message: "Change it on the Calendar", context: "the Tower, this week, a door to the weekly brief's settings" }),
    move: t({ message: "Move", context: "the Tower, this week, open the time field for a letter" }),
    moveIt: t({ message: "Move it", context: "the Tower, this week, move a letter to the new time" }),
    newTime: t({ message: "New time", context: "the Tower, this week, a letter's new time" }),
    moved: (when: string) => say(t({ message: `Thanks. It goes on ${when} now.`, context: "the Tower, this week, a letter moved" }), t({ message: `Moved to ${when}.`, context: "the Tower, this week, a letter moved, brief" })),
    cancel: t({ message: "Cancel", context: "the Tower, this week, cancel a letter" }),
    cancelAsk: t({ message: "Cancel this letter? It does not go out. You can change it and send it later.", context: "the Tower, this week, the ask before cancelling a letter" }),
    cancelYes: t({ message: "Yes, cancel it", context: "the Tower, this week, cancel a letter" }),
    keepIt: t({ message: "Keep it", context: "the Tower, this week, keep a letter or an email as it is" }),
    cancelled: say(
      t({ message: "Cancelled. Open it from the Letters room to send it later.", context: "the Tower, this week, a letter cancelled" }),
      t({ message: "Cancelled.", context: "the Tower, this week, a letter cancelled, brief" }),
    ),
    changeIt: t({ message: "Change it", context: "the Tower, this week, change a scheduled letter's words" }),
    changeAsk: t({ message: "This cancels the scheduled send. Nothing goes out until you schedule it again.", context: "the Tower, this week, the ask before changing a scheduled letter" }),
    changeYes: t({ message: "Yes, change it", context: "the Tower, this week, change a scheduled letter" }),
    changing: say(
      t({ message: "The letter is off the schedule and open on the desk. Check who it reaches and schedule it again when you are done.", context: "the Tower, the desk, a letter taken off the schedule to change" }),
      t({ message: "Off the schedule. Check and schedule again.", context: "the Tower, the desk, a letter taken off the schedule to change, brief" }),
    ),
    cancelEmail: t({ message: "Cancel this email", context: "the Tower, this week, cancel a queued email" }),
    cancelEmailAsk: t({ message: "Cancel this email? It will not be sent, and this cannot be undone.", context: "the Tower, this week, the ask before cancelling a queued email" }),
    cancelEmailYes: t({ message: "Yes, cancel this email", context: "the Tower, this week, cancel a queued email" }),
    emailCancelled: say(t({ message: "It will not be sent.", context: "the Tower, this week, a queued email cancelled" }), t({ message: "Not sent.", context: "the Tower, this week, a queued email cancelled, brief" })),
    // Automatic (2.5, the shelf): every message the village sends by itself.
    viewAutomatic: t({ message: "Automatic", context: "the Tower, a page" }),
    autoHeading: say(t({ message: "Sent by itself", context: "the Tower, automatic heading" }), t({ message: "Automatic", context: "the Tower, automatic heading, brief" })),
    autoLede: say(
      t({ message: "Every message the village sends without a press: what starts it, who gets it, its words, and when it last went.", context: "the Tower, automatic lede" }),
      t({ message: "Sent without a press.", context: "the Tower, automatic lede, brief" }),
    ),
    autoJourneys: t({ message: "Journeys", context: "the Tower, automatic, the journeys group" }),
    autoOthers: t({ message: "The village's other emails", context: "the Tower, automatic, emails sent as things happen" }),
    autoBrief: t({ message: "The weekly brief", context: "the Tower, automatic, the weekly brief group" }),
    autoCode: t({ message: "Written in code, shown as they arrive", context: "the Tower, automatic, letters written in the platform" }),
    autoCodeLine: say(
      t({ message: "These are written in the platform. Their words change with a platform update.", context: "the Tower, automatic, letters written in the platform" }),
      t({ message: "Platform words.", context: "the Tower, automatic, letters written in the platform, brief" }),
    ),
    autoSendMe: t({ message: "Send me a test", context: "the Tower, automatic, send a letter written in the platform to yourself" }),
    autoSending: t({ message: "Sending...", context: "the Tower, automatic, a test on its way" }),
    // Saved letters, on the desk (the lead's audit, 2 Dec 2026): the drafts the Letters room listed, now in the Tower too.
    draftsHeading: t({ message: "Your drafts", context: "the Tower, the desk, saved letters not sent" }),
    draftsLede: say(
      t({ message: "Letters saved and not sent, newest first. Open one to carry on where it was left.", context: "the Tower, the desk, saved letters not sent, lede" }),
      t({ message: "Saved, not sent.", context: "the Tower, the desk, saved letters not sent, lede, brief" }),
    ),
    draftOpen: t({ message: "Open", context: "the Tower, the desk, open a saved letter" }),
    draftSaved: (when: string) => t({ message: `Saved ${when}`, context: "the Tower, the desk, when a draft was saved" }),
    draftOffSchedule: t({ message: "Taken off the schedule", context: "the Tower, the desk, a letter taken off the schedule" }),
    draftsMore: (n: number) => t({ message: `Show ${n} more`, context: "the Tower, the desk, more saved letters" }),
    autoOn: t({ message: "On", context: "the Tower, automatic, a message that is on" }),
    autoOff: t({ message: "Off", context: "the Tower, automatic, a message that is off" }),
    autoAlways: t({ message: "Always on", context: "the Tower, automatic, a message with no switch of its own" }),
    autoAlwaysLine: t({ message: "It has no switch of its own. Pause all holds it, except essential mail.", context: "the Tower, automatic, why a message has no switch" }),
    autoTrigger: (what: string) => t({ message: `Starts: ${what}`, context: "the Tower, automatic, what starts a message" }),
    autoSteps: (steps: string) => t({ message: `Steps: ${steps}`, context: "the Tower, automatic, a journey's steps by timing" }),
    autoOnNow: (n: number) => (n === 1 ? t({ message: "1 person on it now", context: "the Tower, automatic, one person on a journey" }) : t({ message: `${n} people on it now`, context: "the Tower, automatic, people on a journey" })),
    autoLast: (when: string) => t({ message: `Last went: ${when}`, context: "the Tower, automatic, when a kind of email last went" }),
    autoNever: t({ message: "Last went: not in the record yet", context: "the Tower, automatic, a kind of email with no email in the record" }),
    autoLastShared: t({ message: "Every journey shares one line in the record, so this is the last journey email of any journey.", context: "the Tower, automatic, why a journey's last email is shared" }),
    turnOn: t({ message: "Turn on", context: "the Tower, automatic, turn a journey on" }),
    turnOff: t({ message: "Turn off", context: "the Tower, automatic, turn a journey off" }),
    onDoes: t({ message: "Turns the journey on. Its emails go to the people it is for, at the times its steps say, from now on.", context: "the Tower, automatic, what Turn on does" }),
    offDoes: t({ message: "Turns the journey off. No email of it goes while it is off. Turning it on again starts it afresh for people who arrive from then.", context: "the Tower, automatic, what Turn off does" }),
    offLine: say(t({ message: "No email of it goes while it is off. Nobody is told.", context: "the Tower, automatic, Turn off in one line" }), t({ message: "Stops it. Nobody told.", context: "the Tower, automatic, Turn off in one line, brief" })),
    nobodyTold: t({ message: "Nobody is told.", context: "the Tower, automatic, who is told of a switch" }),
    turnedOn: t({ message: "Thanks. It is on.", context: "the Tower, automatic, a journey turned on" }),
    turnedOff: t({ message: "It is off. No email of it goes until it is on again.", context: "the Tower, automatic, a journey turned off" }),
    editWords: t({ message: "Edit the words", context: "the Tower, automatic, a door to a message's words" }),
    openJourney: t({ message: "Open the journey", context: "the Tower, automatic, a door to one journey" }),
    whoKind: kindWho,
    kindName,
    statusName,
    autoFailed: say(t({ message: "Automatic didn't load. Try again.", context: "the Tower, automatic did not load" }), t({ message: "Didn't load. Retry.", context: "the Tower, automatic did not load, brief" })),
    autoCommsOff: t({ message: "Journeys and the village's other emails show here when Village Comms is on.", context: "the Tower, automatic with comms off" }),
    // The Record (2.5): what went to whom.
    viewRecord: t({ message: "Record", context: "the Tower, a page" }),
    recordHeading: say(t({ message: "What went to whom", context: "the Tower, the record heading" }), t({ message: "Record", context: "the Tower, the record heading, brief" })),
    recordLede: say(
      t({ message: "Every email the village wrote: what it was, who it went to, when, and what became of it. Read only.", context: "the Tower, the record lede" }),
      t({ message: "Every email, read only.", context: "the Tower, the record lede, brief" }),
    ),
    recordKind: t({ message: "Kind", context: "the Tower, the record, the kind filter" }),
    recordStatus: t({ message: "What became of it", context: "the Tower, the record, the status filter" }),
    recordFrom: t({ message: "From", context: "the Tower, the record, the first day" }),
    recordTo: t({ message: "To", context: "the Tower, the record, the last day" }),
    recordSearch: t({ message: "Address it went to", context: "the Tower, the record, the search field (it searches addresses)" }),
    recordAll: t({ message: "All", context: "the Tower, the record, no filter" }),
    recordApply: t({ message: "Show", context: "the Tower, the record, apply the filters" }),
    recordEmpty: t({ message: "No email matches.", context: "the Tower, the record, nothing matches" }),
    recordMore: t({ message: "Next page", context: "the Tower, the record, the next page" }),
    recordBack: t({ message: "Previous page", context: "the Tower, the record, the previous page" }),
    recordCount: (shown: number, total: number) => t({ message: `${shown} of ${total}`, context: "the Tower, the record, how many are shown" }),
    recordByPerson: t({ message: "A person's press", context: "the Tower, the record, an email someone sent" }),
    recordByItself: t({ message: "Sent by itself", context: "the Tower, the record, an email the village sent by itself" }),
    recordOpen: t({ message: "Open it as sent", context: "the Tower, the record, open one email" }),
    recordClose: t({ message: "Close", context: "the Tower, the record, close one email" }),
    recordNoWords: t({ message: "Its words were not kept: essential mail is never kept, and other mail only for as long as the village's record setting says.", context: "the Tower, the record, an email whose words were not kept" }),
    recordFailed: say(t({ message: "The record didn't load. Try again.", context: "the Tower, the record did not load" }), t({ message: "Didn't load. Retry.", context: "the Tower, the record did not load, brief" })),
    recordCannot: say(
      t({ message: "The record cannot show who pressed send on a letter, what reached a member's bell without an email, or the words of essential mail, which are never kept.", context: "the Tower, the record, what it cannot show" }),
      t({ message: "Not shown: who pressed, bell-only notices, essential mail's words.", context: "the Tower, the record, what it cannot show, brief" }),
    ),
    seeIt: t({ message: "See it as they will", context: "the Tower, the desk, the letter as it arrives" }),
    sampleFor: (who: string) => t({ message: `Shown as ${who} will see it.`, context: "the Tower, the desk, whose copy the sample is" }),
    frameTitle: t({ message: "The letter as it arrives", context: "the Tower, the desk, the sample's frame" }),
    retry: say(t({ message: "Try again", context: "the Tower, a button after a failed read" }), t({ message: "Retry", context: "the Tower, a button after a failed read, brief" })),
  };
}

export type TowerWords = ReturnType<typeof useTowerWords>;
