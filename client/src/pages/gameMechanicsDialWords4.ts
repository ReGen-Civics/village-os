/**
 * Part 4 of the dials' words (gameMechanicsDialWords.ts explains them): the applicant flow's dials, written from
 * shared/gameVariables.ts. gameMechanicsDialWords.test.ts holds every entry to the server's English.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps (gameMechanicsDialWords3.ts says why).
export { i18n as dialWordsRuntime4 } from "@lingui/core";
import type { DialWords } from "./gameMechanicsDialWords";

export const DIAL_WORDS_4: Readonly<Record<string, DialWords>> = {
  "voice.cash_pct": {
    label: msg({ message: "Voice for cash, as a share of the work rate", context: "game variable voice.cash_pct, label" }),
    description: msg({ message: "How much Voice one unit of cash earns, as a percent of what one unit of paid work earns. It applies to cash from the investor path and to a co-founder's crowdpool cash alike; goods and other help earn no Voice from it. The Voice issues when the cash's own units issue, and waits with them while the village's legal switch for cash holds them. Only a member who has signed the membership agreement earns Voice, so a member who has not signed keeps it waiting until they do. At the default of 10, cash earns a tenth of what the same value of work earns. Set it to 0 and cash earns no Voice.", context: "game variable voice.cash_pct, description" }),
  },
  "org.role_short_labels": {
    label: msg({ message: "Short role names on an applicant's booking buttons", context: "game variable org.role_short_labels, label" }),
    description: msg({ message: "What an applicant's booking button calls each role, one role per line as role-id = Label (for example ops-role = Ops). The button then reads Book with Ops, and never names a person. A role with no line here reads its full name. Paste each role id from the org chart.", context: "game variable org.role_short_labels, description" }),
  },
  "org.application_close_days": {
    label: msg({ message: "Days before an undecided proposal closes", context: "game variable org.application_close_days, label" }),
    description: msg({ message: "An application nobody has decided this many days after it arrived is closed, and the applicant gets one letter saying so (the lead, 27 Nov 2026: yes close in 90 days). When a role it applies for sets the day applications close, the days count from when its review window opens, a week after that day. It is the only step in an application that happens without a person. An application that was adopted, declined or withdrawn is never touched.", context: "game variable org.application_close_days, description" }),
  },
  "org.all_hands_day": {
    label: msg({ message: "The all-hands meeting's day", context: "game variable org.all_hands_day, label" }),
    description: msg({ message: "The weekday of the village's all-hands meeting, in English (Monday, Tuesday and so on). A newly accepted applicant starts on this day: the first one after their proposal is accepted that falls on or after the next season begins, unless Ops directed a start now. The start letter invites them to the meeting that day.", context: "game variable org.all_hands_day, description" }),
  },
  "org.all_hands_time": {
    label: msg({ message: "The all-hands meeting's time", context: "game variable org.all_hands_time, label" }),
    description: msg({ message: "The meeting's start time, as 24-hour clock time in the zone below (for example 12:00). The start letter says it with the zone.", context: "game variable org.all_hands_time, description" }),
  },
  "org.all_hands_timezone": {
    label: msg({ message: "The all-hands meeting's time zone", context: "game variable org.all_hands_timezone, label" }),
    description: msg({ message: "The time zone the meeting's time is in, as its standard name (for example America/Costa_Rica). The letter says it as Costa Rica time.", context: "game variable org.all_hands_timezone, description" }),
  },
  "org.all_hands_link": {
    label: msg({ message: "The all-hands meeting's video link", context: "game variable org.all_hands_link, label" }),
    description: msg({ message: "The video call a new member joins for the all-hands. Leave it empty and the start letter names the meeting without a link.", context: "game variable org.all_hands_link, description" }),
  },
  "org.nudge_book_days": {
    label: msg({ message: "Days before an applicant is reminded to book a conversation", context: "game variable org.nudge_book_days, label" }),
    description: msg({ message: "A conversation still open this many days after it opened sends the applicant one gentle reminder to book it, with its link. Once per conversation. A reminder never moves the application.", context: "game variable org.nudge_book_days, description" }),
  },
  "org.nudge_step_days": {
    label: msg({ message: "Days before the team is reminded of a step that waits", context: "game variable org.nudge_step_days, label" }),
    description: msg({ message: "A conversation not yet written up, or a reference not yet followed up, this many days on gives the role up next one heads-up on the bell. Once per step. It never moves the application.", context: "game variable org.nudge_step_days, description" }),
  },
  "org.agreement_step_days": {
    label: msg({ message: "Days the step with the anchor circle usually takes", context: "game variable org.agreement_step_days, label" }),
    description: msg({ message: "How long the step with the anchor circle usually takes, from the day a proposal is sent to it, counter-offer included. The applicant's letter and their page say \"usually takes up to\" this many days. It only sets those words: it moves nothing and closes nothing.", context: "game variable org.agreement_step_days, description" }),
  },
  "org.close_warning_days": {
    label: msg({ message: "Days after arrival when the team is warned a proposal will close", context: "game variable org.close_warning_days, label" }),
    description: msg({ message: "An application nobody has decided this many days after it arrived warns the people who place roles, once, before it closes on its own at the days set below. With a role's application deadline, the days count from when its review window opens. It never moves the application.", context: "game variable org.close_warning_days, description" }),
  },
  "org.reference_questions": {
    label: msg({ message: "The standard questions for a reference's follow-up", context: "game variable org.reference_questions, label" }),
    description: msg({ message: "The questions that open in the notes box of whoever follows a reference up, the same for everyone, one per line. The notes stay with the team; the applicant only ever sees whether each reference was reached.", context: "game variable org.reference_questions, description" }),
  },
  "consent.trial": {
    label: msg({ message: "Consent between meetings runs as a trial", context: "game variable consent.trial, label" }),
    description: msg({ message: "On, proposals sent to the anchor circle for consent run in full (asks, notices, tasks, answers, results) and every page and record says nothing binds yet. Off, the results are the circle's decisions. Switch it off when the circle is ready.", context: "game variable consent.trial, description" }),
  },
  "consent.window_hours": {
    label: msg({ message: "Hours the anchor circle has to answer a proposal", context: "game variable consent.window_hours, label" }),
    description: msg({ message: "How long a proposal sent for consent stays open. Asking for a call pauses it; an amendment starts it again. Silence counts as consent only for a person the message reached, and never on a proposal tagged as needing a clear yes.", context: "game variable consent.window_hours, description" }),
  },
  "org.role_proposal_consent_roles": {
    label: msg({ message: "The roles that consent to a member's role proposal", context: "game variable org.role_proposal_consent_roles, label" }),
    description: msg({ message: "The roles whose holders are asked to consent or object when a member submits a role proposal for next season. Paste role ids from the org chart, separated by commas, or write anchor for every role seated in the anchor circle. A person holding several of them is asked once, and the member who proposes is never asked about their own proposal. Leave it empty and the holders of the circles the proposed roles sit in are asked. A holder of the power to place people in roles still records the adoption.", context: "game variable org.role_proposal_consent_roles, description" }),
  },
  "org.role_proposal_min_consents": {
    label: msg({ message: "The fewest yeses that consent a member's role proposal", context: "game variable org.role_proposal_min_consents, label" }),
    description: msg({ message: "Set above 0, a member's role proposal is consented the moment this many of the people asked have said yes and nobody has objected. Any objection blocks it, silence never counts, and answers stay open until it is decided. 0 keeps the platform's rule: everyone asked says yes, or the 2 business days pass with no objection and at least one yes.", context: "game variable org.role_proposal_min_consents, description" }),
  },
  "org.role_proposal_advise_roles": {
    label: msg({ message: "The roles that advise on a member's role proposal", context: "game variable org.role_proposal_advise_roles, label" }),
    description: msg({ message: "The roles whose holders are sent a submitted role proposal to read and advise on. Advice is a comment the circle and the member read; it never counts toward consent and never blocks. Paste role ids from the org chart, separated by commas. A holder of a consenting role consents instead. Leave it empty and nobody is sent a proposal to advise on.", context: "game variable org.role_proposal_advise_roles, description" }),
  },
  "consent.daily_digest": {
    label: msg({ message: "A daily notice of the proposals waiting on a member's answer", context: "game variable consent.daily_digest, label" }),
    description: msg({ message: "On, a member with proposals still waiting on their answer gets one notice a day listing them. Off, they get the first notice only.", context: "game variable consent.daily_digest, description" }),
  },
  "org.beyond_prompt_grow": {
    label: msg({ message: "Beyond the role: the prompt about growing through the work", context: "game variable org.beyond_prompt_grow, label" }),
    description: msg({ message: "Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: What do you want to grow in yourself through this work?", context: "game variable org.beyond_prompt_grow, description" }),
  },
  "org.beyond_prompt_team": {
    label: msg({ message: "Beyond the role: the prompt about showing up for the team", context: "game variable org.beyond_prompt_team, label" }),
    description: msg({ message: "Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: How would you like to show up for the people beside you, and for how we grow together?", context: "game variable org.beyond_prompt_team, description" }),
  },
  "org.beyond_prompt_land": {
    label: msg({ message: "Beyond the role: the prompt about the land and the community", context: "game variable org.beyond_prompt_land, label" }),
    description: msg({ message: "Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: What do you hope your work makes possible for the land and the community around us?", context: "game variable org.beyond_prompt_land, description" }),
  },
  "org.beyond_prompt_gift": {
    label: msg({ message: "Beyond the role: the prompt about a gift beyond the role", context: "game variable org.beyond_prompt_gift, label" }),
    description: msg({ message: "Shown in Beyond the role, the optional part of a member's proposal for a role, after the roles are picked. Write your village's own wording, for example naming your place. Leave it empty and the platform's prompt shows, in the reader's language: Is there a gift, craft or idea you'd love to bring beyond this role? A side project, a practice, something you'd start.", context: "game variable org.beyond_prompt_gift, description" }),
  },
  // The fix desk's dials (docs/FIX_DESK_SPEC.md section 5.3).
  "feedback.fix_desk": {
    label: msg({ message: "Turn accepted reports into work orders", context: "game variable feedback.fix_desk, label" }),
    description: msg({ message: "On, a report the desk accepts becomes a work order for the builders, and the judge reads new reports and suggests a lane for each. Off, reports still arrive, the desk still accepts, asks and declines, and reporters still hear back in their notifications. Nothing is judged and nothing is built.", context: "game variable feedback.fix_desk, description" }),
  },
  "feedback.green_lane": {
    label: msg({ message: "Who accepts a small, clear fix", context: "game variable feedback.green_lane, label" }),
    description: msg({ message: "A green report is a small fix the words and the page pin down: a typo, a broken link, spacing on one page. Hold keeps every report from someone who is not a founder waiting for a person to accept it. Auto lets a green report accept itself. A founder's own report never waits for this dial.", context: "game variable feedback.green_lane, description" }),
    choices: {
      "hold": {
        label: msg({ message: "A person accepts each one", context: "game variable feedback.green_lane, choice hold, label" }),
        hint: msg({ message: "Every report from someone who is not a founder waits at the desk.", context: "game variable feedback.green_lane, choice hold, hint" }),
      },
      "auto": {
        label: msg({ message: "Green reports accept themselves", context: "game variable feedback.green_lane, choice auto, label" }),
        hint: msg({ message: "A report the judge calls green becomes a work order with no wait.", context: "game variable feedback.green_lane, choice auto, hint" }),
      },
    },
  },
  "feedback.fix_desk_day_orders": {
    label: msg({ message: "Work orders a day", context: "game variable feedback.fix_desk_day_orders, label" }),
    description: msg({ message: "The most reports that may become work orders in any 24 hours, however they were accepted. Past it, a report waits at the desk until fewer than this many became work orders in the last 24 hours. 0 means none at all.", context: "game variable feedback.fix_desk_day_orders, description" }),
  },
  "feedback.builders_see_pictures": {
    label: msg({ message: "Builders may see a report's picture", context: "game variable feedback.builders_see_pictures, label" }),
    description: msg({ message: "On, while work orders are on too, a builder holding the desk's key may open the picture sent with a report, and the form tells each person so before they send. It applies only to reports sent while it is on: a picture sent under the old promise is never shown to a builder. The picture never goes into an issue, a commit or a pull request.", context: "game variable feedback.builders_see_pictures, description" }),
  },
  "feedback.thanks_small": {
    label: msg({ message: "Thanks for a small fix", context: "game variable feedback.thanks_small, label" }),
    description: msg({ message: "How much a person is thanked for a small fix they reported, once it is live and someone confirmed it works. Everyone who reported the same thing is thanked this much too. Small is a fix of at most 8 files and 150 changed lines, in the app's pages only, with no change to the database. 0 sends nothing.", context: "game variable feedback.thanks_small, description" }),
  },
  "feedback.thanks_medium": {
    label: msg({ message: "Thanks for a medium fix", context: "game variable feedback.thanks_medium, label" }),
    description: msg({ message: "How much the person who first reported it is thanked for a medium fix, once it is live and someone confirmed it works. Medium is anything between small and large. 0 sends nothing.", context: "game variable feedback.thanks_medium, description" }),
  },
  "feedback.thanks_large": {
    label: msg({ message: "Thanks for a large fix", context: "game variable feedback.thanks_large, label" }),
    description: msg({ message: "How much the person who first reported it is thanked for a large fix, once it is live and someone confirmed it works. Large is more than 20 files or 600 changed lines, or a change to the database. 0 sends nothing.", context: "game variable feedback.thanks_large, description" }),
  },
  "feedback.thanks_token": {
    label: msg({ message: "What thanks for fixes are paid in", context: "game variable feedback.thanks_token, label" }),
    description: msg({ message: "The recognition token, given by Game Builder: the village gives it, up to its limit each moon, and it counts toward each person's share of the moon's pool. Or any token the Treasury's mint could mint, minted to them under the same limits as a hand-mint. Choose it in the Store.", context: "game variable feedback.thanks_token, description" }),
  },
  "feedback.thanks_gratitude_moon_cap": {
    label: msg({ message: "Most recognition Game Builder gives in a moon", context: "game variable feedback.thanks_gratitude_moon_cap, label" }),
    description: msg({ message: "The most of the recognition token Game Builder gives in one moon, across the whole village, as thanks for fixes. The recognition each person received decides their share of the moon's pool, so what Game Builder gives counts in that share. Past it, thanks wait for the next moon. 0 means none at all.", context: "game variable feedback.thanks_gratitude_moon_cap, description" }),
  },
  "words.edit_in_place": {
    label: msg({ message: "Let admins change the app's words in place", context: "game variable words.edit_in_place, label" }),
    description: msg({ message: "On, an admin who may write the village's page words can switch on Edit words, tap any words in the app and change them. A change shows at once for the person who made it and goes live for everyone at the daily publish. Words on sign-in, payment, agreement, leaving and voting screens can never be changed this way. Off hides the switch and refuses every change; words already live keep showing.", context: "game variable words.edit_in_place, description" }),
  },
  "words.publish_hour": {
    label: msg({ message: "Hour the changed words go live", context: "game variable words.publish_hour, label" }),
    description: msg({ message: "The hour of the day, in the village's own time zone, when every waiting change to the app's words goes live for everyone. 0 is midnight and 23 is eleven at night. A founder can also publish at once.", context: "game variable words.publish_hour, description" }),
  },
  "memberTasks.libraryOffers": {
    label: msg({ message: "Tasks from Organisational Memory arrive as offers", context: "game variable memberTasks.libraryOffers, label" }),
    description: msg({ message: "When on, a new task from Organisational Memory waits under Offered to you until the member accepts it, hands it on, or says later. Only accepting puts it on their list. When off, new tasks go straight onto the list, which is how boards worked before. Tasks already on a board are never changed.", context: "game variable memberTasks.libraryOffers, description" }),
  },
  "memberTasks.offerReturnDays": {
    label: msg({ message: "Days an offered task waits", context: "game variable memberTasks.offerReturnDays, label" }),
    description: msg({ message: "How many days a task offered to a member waits for their answer. After that it leaves their board, goes back to its role, and is added to that circle's agenda items so a person can take it up there. It is never moved onto another person.", context: "game variable memberTasks.offerReturnDays, description" }),
  },
  "moon.invoice_due_days_after_review": {
    label: msg({ message: "When a member's moon invoice is due", context: "game variable moon.invoice_due_days_after_review, label" }),
    description: msg({ message: "How many days after the new moon review a member's invoice for that moon is due. 0 means the same day: the invoice goes in with the review, on the same day each moon (the lead's rule, 8 Dec 2026). The moon popover and My moon show the date. Works with: the review's send-by day, which the village's moon rhythm sets.", context: "game variable moon.invoice_due_days_after_review, description" }),
  },
  "season.review_window_days": {
    label: msg({ message: "How long a member has for their season review", context: "game variable season.review_window_days, label" }),
    description: msg({ message: "A member's season review is due in the last this-many days of the season: it opens this many days before the season's last day and is due on that day. 7 is the last week, so a season ending 20 March asks for it from 13 to 20 March (the lead's rule, 8 Dec 2026). The moon popover shows the window.", context: "game variable season.review_window_days, description" }),
  },
  "gate.ai_note": {
    label: msg({ message: "A factual AI note on each application, for the people reviewing", context: "game variable gate.ai_note, label" }),
    description: msg({ message: "On, the people reviewing an application see a short factual note beside it: what the applicant wrote against the role card's requirements, each marked stated, not stated or unclear, what is missing, questions to ask in the conversation, and the same facts for everyone proposing for that role, in the order they arrived. It never votes, scores, ranks or recommends, and it reads only the application's own words, never a photo, a link, a voice or anybody's vote. Applicants never see it. Off, no note is written and none is shown.", context: "game variable gate.ai_note, description" }),
  },
  "gate.role_holders_read": {
    label: msg({ message: "Anyone seated in a role reads the Gate, votes and comments", context: "game variable gate.role_holders_read, label" }),
    description: msg({ message: "On, every person seated in a live role opens the Gate: they see the board, each application and the Questions and Joining cards, read an application's answers, hear its voice notes, see the photo and links the applicant gave, vote up or down, for each role on an application, and write comments, removing only their own. They never move a step or a form, decide, book or score a conversation, write to an applicant, open a form's own page or the Investors tab, export, see an applicant's email or read the factual AI note. Nobody votes or comments on their own application or form, and an agent never reads through this. Off, the Gate opens only to the people it opened to before.", context: "game variable gate.role_holders_read, description" }),
  },
};
