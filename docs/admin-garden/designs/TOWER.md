# The Tower: everything the village sends, and how it sends, as one place

Design only. Written 28 Nov 2026 from `wt-garden-whole` at `6c8205da` (read only; the end test's task walk ran at `b23072f`), against `docs/DESIGN_RULE.md`, `lanes\VOICE.md` (version 3), `PLAN.md` sections 3, 6, 7 and 10, `WEAVE.md` and `WEAVE.csv`, `lanes\frame-scarlet\WALK-LIST.md` and `ROUTE-HOMES.md`, `lanes\PARITY-LEDGER-195.md`, the end test (`end-test\FINDINGS.md`, `FINDINGS-garden-a79324b.md`, `TASKS-b23072f.md`) and `design\HALL.md`, whose structure this file follows.

Rules this design keeps: no permission changes and no new server gates; nothing is sent from the Tower without a person's press; no test sends real mail; no dial changes its key or its stored value; with `platform.admin_garden` off, nothing anyone sees changes.

How steps are counted: one step is one press, one typed entry or one choice from a list. Scrolling is not counted, and the document says wherever a long scroll stands in for a press. "Old" is today's admin with the garden switch off, desktop at 1280, starting on `/admin` Home. "Garden now" is today's garden with the switch on, starting on the grounds. "New" is this design, starting on the grounds.

---

## 1. Today, honestly

### 1.1 Every surface where the village's messages are written, sent, scheduled, configured or read back

| # | Surface | Address | Who uses it | What is decided there | Code |
|---|---|---|---|---|---|
| T1 | Overview | `/admin?tab=comms-overview` (needs the comms module on) | admins; the routes ask `comms.manage` (`mayStillSee`) | nothing is decided; it reads the setup gap, the last 30 days by status and kind, the next 7 days (queued email and scheduled letters, read only), each journey on or off, emails that did not arrive; "Run now" moves the post office, journeys, time votes and letters along by hand | `client/src/components/admin/comms/CommsOverview.tsx` (next 7 days 188 to 222, failures 241 to 265, Run now 267 to 296); `server/routes/commsSettings.ts:489` (`GET /api/admin/comms/overview`), `server/routes/comms.ts:103` (`POST /api/admin/comms/run`) |
| T2 | Journeys | `/admin?tab=comms-journeys` (module on) | `comms.manage` | turn a journey on or off, edit a step's timing and words, test a step, stop one person, walk someone through it, a path's options | `CommsJourneys.tsx`, `JourneyDetail.tsx` (Turn on and off 235 to 241; Stop uses `window.confirm` at 218), `JourneyWalk.tsx`, `PathJourneyOptions.tsx`; `server/routes/commsJourneys.ts` |
| T3 | Words | `/admin?tab=comms-words` (module on) | `comms.manage` | the words of every automatic email: subject, preview line, body, merge fields, voice check, phone and desktop preview, Save as a new version, Bring back a version, Take the new words, Send me a test; the letters written in code shown as samples (applicant letters, the come-and-play footer) with "send it to yourself" | `CommsWords.tsx`, `WordsEditor.tsx` (buttons 394 to 417, 452), `WordsPreview.tsx`, `LetterSamples.tsx`; `server/routes/commsWords.ts` |
| T4 | People (the address book) | `/admin?tab=comms-people` (module on) | `comms.manage` | search a person, see what they agreed to and on what basis, every email they were sent and what became of it, their journeys with Stop, Stop all email to this address, Lift the stop (a reason is required after a spam complaint), Download CSV | `CommsPeople.tsx` (search 251, CSV 258, stop and lift 345 to 405, every email 463); `server/routes/commsPeople.ts:319-431` |
| T5 | Letters | `/admin?tab=comms-letters` (module on) | `comms.manage` ("Sending the village's letters is an appointment") | write a letter, choose who it is for (four audiences), Preview and choose when, Send me a test, Save the draft, Send it now to {n}, Schedule it; History with sent, delivered, bounced, complained and skipped; Cancel (a `window.confirm`) and Reschedule a scheduled letter | `CommsLetters.tsx` (not ready line 153 to 157, cancel confirm 73), `LetterComposer.tsx` (audiences 183 to 186, send controls 266 to 285); `server/routes/commsLetters.ts`, `server/lib/comms/letters.ts` |
| T6 | Sent mail | `/admin?tab=comms-sent` (always shown) | `comms.manage` | the record of every email written: filters by status, kind, origin, address and date; one email's words in a sandbox, the provider's reports; Try again (a failed email whose words are kept and whose moment has not passed) and Cancel this email (one still queued) | `CommsSentMail.tsx` (filters 290 to 333, acts 445 to 451); `server/routes/commsSent.ts` (`canRetry`, `canCancel` at 155 to 156) |
| T7 | Mail settings | `/admin?tab=comms-settings`; old address `?tab=email-settings` (`adminTabAliases.ts:32`) | `comms.manage`; the key row asks admin or `operator.secrets`; the reply-to row asks admin or `operator.secrets` (`PUT /api/admin/email-config`) | Mail now (state, sender line, Send me a test, Pause all automated email, Open Sent mail); the 13 item checklist (key, domain with verify and confirm, sender, delivery reports, postal address, reply-to inboxes, who writes back per path, consent words, recap questions, who runs comms, investor words, rehearsal inbox, the test); the 15 `comms.*` dials; the danger zone (disconnect delivery reports) | `CommsSettings.tsx` (checklist 239 to 266, dials 268 to 277, Integrations door 281 to 287), `MailNow.tsx` (test and pause 176 to 190), `CommsSetupEditors.tsx`, `CommsSetupWords.tsx`, `DeliveryDangerZone.tsx`; `server/routes/commsSettings.ts`, `server/lib/comms/setup.ts` |
| T8 | Calendar | `/admin?tab=events-admin` (events module on) | admin; `event.manage` | events and slots, outside calendars, month names; each gathering's emails (reminders, guests, host), its recap ("Draft it for me", then "Send to {n} people"), its time vote and the invite to it; public calendar approvals; the weekly brief (on or off, the evening, the hour, a preview that sends nothing) | `client/src/components/EventsAdminPanel.tsx` (recap 713, time vote 716, gathering emails 772, weekly brief 777); `components/comms/GatheringEmailSettings.tsx`, `HostRecapPanel.tsx` (send 187 to 188), `admin/comms/TimePollEditor.tsx`; `server/routes/commsGatherings.ts`, `commsGuests.ts`, `commsPolls.ts` |
| T9 | Integrations | `/admin?tab=integrations` (Spring) | admin, `operator.secrets` | the same Resend key as T7 item 1, the delivery report secret, the Brevo key for the village's email list and its list number | `pages/Admin.tsx:851` (`IntegrationsTab`), `:1033` (`BrevoListNumber`) |
| T10 | The setup game's email plot | `/setup-game`, the Spring plot (D5 to D12) | founders and admins | the same key, domain, delivery reports, sender, test and go live as T7, as eight plantings; and the key-rights check ("trade" the full key for a send-only key), whose only caller is here | `components/setupGame/SpringPlot.tsx`, `SpringPackets.tsx` (trade 339), `setupGameApi.ts:85-94`; `server/routes/commsSettings.ts:369` (`POST .../key-rights`) |
| T11 | Letters to a role's waiting list | `/roles`, the waiting lists (admin only) | `comms.manage` | write one letter to everyone waiting for one role: "Read it once more", then "Send this letter to {n} people now" | `components/roleCard/WaitlistAdmin.tsx:76-83`, `WaitlistLetter.tsx:36,94`; `pages/Roles.tsx:848`; `server/routes/roleWaitlistLetters.ts` |
| T12 | Letters an agent drafted | `/admin?tab=players`, the Agents panel | admin | a connector agent drafts a first reply or a decision letter; a person edits it, presses Send or Discard | `components/admin/LetterDraftsPanel.tsx`, mounted at `AgentsPanel.tsx:277`; `server/routes/letterDrafts.ts` |
| T13 | Notice titles | `/admin?tab=setup`, Make This Yours, Notices (Library) | admin | the village's own title and line for any notification kind | `components/admin/NoticeWordsPanel.tsx`, mounted at `pages/Admin.tsx:7100` |
| T14 | Investor and business inboxes | `/admin?tab=investor-vault` (Library) | admin | two of the same inboxes as T7 item 6, with the same field | `pages/Admin.tsx:1125` (`InvestorInboxCard`), mounted at `:1365` |
| T15 | Mail and message dials outside Mail settings | `/admin?tab=variables&variable=<key>` (Greenhouse) | `dial.set` | `notify.daily_email_cap`, `retention.notifications_days`, `messaging.sends_per_minute`, `messaging.max_members`, the eight `org.*` letter dials (who signs, the onboarding role, the decline letter's lines, the newsletter link, the way to stay close), `ops.crash_*`, `map.contact_*` | `shared/gameVariables.ts`; WALK-LIST, The dials |
| T16 | Announcements | `/forum`, New thread, kind Announcement | holders of `feed.announce` (an appointment) | a pinned kind of forum thread; no notification fan out was found on its route | `pages/Forum.tsx:150`; `server/index.ts:9348` |
| T17 | Message reports (direct message moderation) | `/admin?tab=reports` (Hall) | admin | hide, put back, handled | Hall, ledger A7 |
| T18 | How the village emails (member read) | `/village-email` | members, read only | every journey, step, word and dial, each with "Propose a change"; a proposal lands as a form in the Hall's All forms, an open dial goes to Game Mechanics | `pages/VillageEmail.tsx`; `server/routes/commsMembers.ts:73` |
| T19 | A member's own switches | `/profile/settings` (notification settings with "Email from the village"); `/email/preferences`, `/email/unsubscribe`, `/email/a` (signed links) | each member, or anyone holding the link | yes or no to gathering reminders, path emails, letters and notification emails; pause 30 days; stop everything; one press actions | `components/NotifyPrefsPanel.tsx`, `EmailFromVillage.tsx`, `pages/EmailPages.tsx`; `server/routes/commsPeople.ts:165-277` |
| T20 | Letters written in code, sent by other acts | Hall (join answers, `submissionStatus.ts:28`), Gate (applicant first reply on `/application-status/:ref`, stage letters) | the deciders | the yes or no to someone asking to join emails the invitation or a kind no; each applicant stage sends its next step letter once | `server/routes/joinAnswers.ts`, `server/lib/applicantStageLetters.ts`, `shared/joinAnswers.ts` |
| T21 | Automatic sends outside comms | scheduler jobs | nobody presses them | the notification digest (daily), the weekly brief, season reminders (14, 7, 3 and 1 days before a season turns), the moon digest, nudges and reminders from other modules; each reaches members through the notification spine and, by each member's settings, by email | `server/index.ts:5171` (`notification-digest`), `:5520` (`season-reminders`), `:11066` (`weekly-brief`); `server/lib/notify.ts`, `moonDigest.ts`, `seasonReminders.ts` |
| T22 | The Tower in the garden today | the Tower door, then the old tabs in a frame | admins in the garden | nothing of its own; its door opens the first Tower row in the menu's order, which is Calendar when the events module is on, because Calendar sits in "What your village runs" above the Comms group (`adminNavGroups.ts:139` against `:204-213`); no lantern is ever lit on it (`AdminGardenShell.tsx:111-118` draws a number only for the Hall) | `components/admin/gardenMount/AdminGardenShell.tsx`, `groundTabs.ts` (`firstOnGround`) |

What does not exist, found by search and stated so nobody builds on it:

- **Push.** `server/lib/notify.ts:9` says "push when VAPID keys exist". No push sender, subscription store or service worker registration was found in `server`, `client/src` or `shared`. There is nothing to configure.
- **Inbound mail.** Nothing receives or reads replies. Replies go to the reply-to inboxes (T7 item 6), which are outside the village. The only inbound mail traffic is the provider's delivery reports (`POST /api/comms/webhooks/resend`, `server/routes/commsWebhook.ts:66`).
- **A letter to one circle, one role's holders or one person.** The letter audiences are four: members who said yes, everyone who said yes, people on a path, people who came to a gathering (`LetterComposer.tsx:183-186`, `shared/comms/letters.ts`). Writing to one person is a direct message on `/messages`, as yourself.
- **An admin view of in-app notifications.** The bell's rows (`GET /api/notifications`) are each member's own. Sent mail holds only the ones that went by email.

### 1.2 Why "send a message from comms" stopped at the Send press

The end test (`TASKS-b23072f.md:47-53`) wrote a letter to members, pressed "Preview and choose when", and then found no button matching `/^(Send now|Send it now|Send to everyone|Send the letter)$/`. The record was `{"state":"draft"}`, today at step 6 and in the garden at step 7. From the code, it is all three things the question names, in this order:

1. **The audience was empty, so the send controls are never drawn. This is the real stop, and in the screen it is a dead end.** Letters go only on an explicit yes (`server/lib/comms/permissions.ts:22`: "letters only an explicit yes"). A fresh village has no member who said yes. The preview then answers `confirmToken: null` because `count` is 0 (`server/lib/comms/letters.ts:397`), and the composer draws the Send and Schedule controls only when a token exists (`LetterComposer.tsx:266`). What the screen says is "Nobody in this audience has said yes to letters yet." (`LetterComposer.tsx:53`, visible in the run's picture). Nothing says how a member says yes, or where. The server agrees: a send with a count of 0 is refused (`letters.ts:544`).
2. **No mail provider, which would refuse the press even with an audience.** The page said "This village cannot send email yet" (`CommsLetters.tsx:153-157`, from `ready` = a key and a sender, `server/routes/commsLetters.ts:136`). With one person who said yes, the button would draw, and the press would be refused with "No provider key is set, so nothing can be sent. Finish the setup in Comms Settings first." (`letters.ts:145-149`, called at `:545`). A schedule is refused the same way.
3. **The script's matcher was wrong as well.** The real label carries the count: "Send it now to {n}" (`LetterComposer.tsx:273`). The pattern anchors on the bare words, so it would not have matched a drawn button either.

It is not a confirm step the script did not know: the preview itself is the confirmation (a token bound to the words, the audience and the count, for 15 minutes), and there is no dialog after the press.

So the end test needs three things to walk this task: a local mail stand-in (`RESEND_API_BASE` pointed at `server/testkit/fakeResend.ts`), a sender, and at least one member who said yes to letters; and the matcher `/^Send it now to \d+$/` for the old page. Section 5.4 seeds exactly that.

### 1.3 The main tasks today

| Task | Old (switch off) | Steps | Garden now (switch on) | Steps |
|---|---|---|---|---|
| (a) Write and send one letter to all members | Letters (rail), Write a letter, Subject, The letter, Preview and choose when, Send it now to {n} | 6 | the Tower (opens Calendar), Letters, then the same five | 7 |
| (a) To people on one path | Letters, Write a letter, Who it is for (People on a path), the path, Subject, The letter, Preview, Send | 8 | + the Tower | 9 |
| (a) To one circle or one role's holders | no audience exists | dead end (D3) | same | dead end |
| (a) To everyone waiting for one role | leave Admin for `/roles` (member menu), Write to them, Subject, Body, Read it once more, Send this letter to {n} people now | 6, outside Admin | the same page; `/roles` is outside the garden | 6, and the way back is the browser |
| (a) To one person | `/messages` as yourself; not a village letter | outside Admin | same | outside |
| (b) See what goes out this week | Overview (rail) | 1 | the Tower, Overview | 2 |
| (b) Stop one scheduled letter | Letters, Cancel, OK in the browser's confirm | 3 | + the Tower | 4 |
| (b) Move one scheduled letter | Letters, type a new time, Reschedule | 3 | + the Tower | 4 |
| (b) Stop one queued email | Sent mail, What became of it: Waiting, Show, open the row, Cancel this email | 5 | + the Tower | 6 |
| (b) Change a scheduled letter's words | Letters, Cancel, OK, Open, edit, Preview, Schedule it again (time typed) | 8 | + the Tower | 9 |
| (b) Pause everything automatic | Settings (rail), Pause all automated email | 2 | the Tower, Settings, Pause all | 3 |
| (b) Turn off the weekly brief | Calendar (rail), untick the brief | 2 (a long scroll past events) | the Tower (opens Calendar), untick | 2 |
| (c) Change the words of an automatic email | Words, the email, edit, Save as a new version | 4 | + the Tower | 5 |
| (c) Change a notice's title | Make This Yours, Notices (a long scroll), edit, save | 3 | Library, Make This Yours, edit, save | 4 |
| (c) Change the weekly brief's or an applicant letter's words | not editable: written in code (`gatherWeeklyBrief`, `shared/applicantStageLetters.ts`) | none | none | none |
| (d) Send a test and see it arrive | Settings, Send me a test (the line updates by itself for 2 minutes) | 2 | the Tower, Settings, Send me a test | 3 |
| (d) Set the sender name and address | Settings, Edit on "Sender name and address", name, address, Save | 5 | + the Tower | 6 |
| (d) Save the sending key | Settings, Set up on "The Resend API key", paste, Save | 4 | + the Tower | 5 |
| (d) Check the key may only send | only `/setup-game`, the trade planting: leave Admin, open the Spring plot, its beat, Check the key | 4, outside Admin | `/setup-game` does not redirect into the garden (`FINDINGS-garden-a79324b.md` blocker 2) | dead end (D5) |
| (e) Find what one member was sent and whether it arrived | People, type, Search, open the name | 4 | + the Tower | 5 |
| (e) What reached a member's bell | no admin view | dead end (D6) | same | dead end |
| (f) Try a failed email again | Sent mail, What became of it: Refused, Show, open the row, Try again | 5 | + the Tower | 6 |
| (f) Start mail to a bounced address again | People, type, Search, open, Lift the stop | 5 (6 after a spam complaint, with the reason typed) | + the Tower | 6 (7) |
| (f) See who unsubscribed | People, type, Search, open, read "What they agreed to"; no list of everyone who said no | 4 per person | + the Tower | 5 |
| (g) Post an announcement members see | leave Admin for `/forum`, New thread, category, kind Announcement, title, body, Post | 7, outside Admin | the same | 7, outside the garden |
| (g) A notice on every member's bell | no control | dead end (D7) | same | dead end |
| (h) Send a gathering's recap | Calendar, Recap on the gathering, Draft it for me or type, Send to {n} people | 4 | + nothing: the Tower opens Calendar | 4 |
| (h) Send a letter an agent drafted | Players, scroll to Agents, the draft, Send | 3 (a long scroll) | the Gate, Players, Send | 3 |
| (h) Turn a journey on | Journeys, the journey, Turn on | 3 | + the Tower | 4 |

### 1.4 Dead ends, duplicates and confusing spots

Dead ends:

- **D1. A letter on a fresh village has no way forward.** Section 1.2. The preview's line names the problem and offers no door to where members say yes (`/profile/settings`, Email from the village), and the page never says a visitor can say yes on a public form.
- **D2. The Tower door opens the Calendar.** A person who came to send a letter lands on events (`groundTabs.ts` `firstOnGround`, `adminNavGroups.ts:139`). With the events module off it opens Overview; with comms off as well it opens Sent mail.
- **D3. No letter reaches a circle, a role's holders or one person.** Section 1.1, what does not exist.
- **D4. Nothing in Admin says mail is broken.** Failures appear only inside Overview and Sent mail. No lantern, no Home row and no health strip line reads them (searched: the only readers of the overview or the status route are the comms tabs and `lib/landing.ts`). `GET /api/admin/comms/status` has no client caller (ROUTE-HOMES, what I could not determine).
- **D5. The key-rights check lives only in the setup game** (ledger D12, `setupGameApi.ts:94` is the only caller), and the setup game is outside the garden.
- **D6. What reached a member's bell is not visible to anyone who runs the village.** Only emailed notices are in Sent mail.
- **D7. There is no notice to every member's bell.** An announcement is a forum thread; no fan out was found on its route (`server/index.ts:9348`).
- **D8. A person who holds `comms.manage` and is not an admin has no page.** Every comms route admits them, and only Admin's tabs call them (ROUTE-HOMES, "Gate wider than the page that uses it"). After launch the power is village held (`shared/capabilities.ts:680-695`, it joins the handover set), so an admin without it is refused on every comms act, and the tab shows "Running the village's email is an appointment" with no name of who holds it.
- **D9. Accepting a request to join sends nothing on a village with no mail.** The old gap is closed in code: Accept and Decline now email the invitation or a kind no (`server/routes/joinAnswers.ts`, called from `client/src/components/admin/submissionStatus.ts:28`). With no provider, the request is still accepted, nothing is sent, and the desk shows the link in a toast with Copy, to send by hand. Nothing in the Tower says that this is happening, and the toast is the only record a person sees.

Duplicates:

- **U1. Mail settings are drawn four times.** T7, T10 (the email plot, D5 to D11), T9 (the key and the report secret on Integrations), and the read only `/village-email`. The key can be saved in three places; the domain and the sender in two (WEAVE (c) item 3).
- **U2. Two inboxes are edited in two places.** T7 item 6 and the investor inbox card on Investor vault (T14).
- **U3. What goes out this week is in three lists.** Overview's next 7 days (read only), Letters' History (with Cancel and Reschedule), Sent mail filtered to Waiting (with Cancel).
- **U4. Three composers for one act.** The letter composer (T5), the waiting list letter (T11) and the recap (T8) each write to many people, each with different words for the send ("Send it now to 12", "Send this letter to 12 people now", "Send to 12 people") and different review steps.
- **U5. Words of automatic mail live in five places.** Words (T3), notice titles (T13, Library), the `org.*` letter dials (T15, Greenhouse), journey steps (T2, which open the same editor), and the code (applicant letters, join answers, the weekly brief, season reminders).

Confusing spots:

- **C1. The count arrives only after a write.** Who a letter reaches is shown only after "Preview and choose when", which saves the letter and writes its recipient snapshot. Before that the page says "The preview says how many that is."
- **C2. Two browser dialogs.** Cancelling a scheduled letter and stopping one person's journey use `window.confirm` (`CommsLetters.tsx:73`, `JourneyDetail.tsx:218`). Not night styled, awkward on a phone.
- **C3. Two looks on one tab.** Mail now is drawn in the palette tokens (`MailNow.tsx:38-41`); everything around it is fixed grays on white ("Light-only, like every admin surface"), so in the night garden a gray white page sits under a night card.
- **C4. "Settings" means two things.** The rail calls Mail settings "Settings" (`adminNavGroups.ts:212`) beside the Store's "Settings" (`:172`); the page heading says "Mail settings" and its own words say "Comms Settings".
- **C5. Pause all does not pause everything.** Password links, confirmations and member notices still go (`MailNow.tsx:198`). The button's own label does not say so; the sentence appears only once it is on.
- **C6. Overview's "Run now" buttons are machinery** ("Move the journeys forward", "Settle the time votes") beside the village's numbers, on the page a newcomer opens first.
- **C7. The setup checklist has thirteen numbered rows, six required,** and the first screen of Mail settings shows the state card and the first two rows on a phone.

---

## 2. The Tower, redesigned as one progression

### 2.1 The shape

Everything the Tower holds walks one of two progressions.

A message a person sends walks three stones, and the trail is drawn above the desk (`Trail` from the journey kit, three stones, the one you stand on filled gold):

1. **The words.** Subject, preview line and the letter, with the voice check as you type.
2. **Who and when.** One choice of who it goes to; then "Check who it reaches", which counts and names them, shows the letter as its first reader will see it, and says what cannot be undone.
3. **Your press.** "Send to 214 people now", or "Schedule for Fri 5 Dec, 18:00". Then one line saying what is now true, and the letter joins This week or the Record.

Everything the village sends by itself walks four beats, the Hall's beats:

1. **What will go.** This week's queue, soonest first: letters, queued emails, the weekly brief, each with its time and how many it reaches.
2. **What it is and what changes.** Its words, who it reaches, and what Stop or Pause means, before any press.
3. **Your press.** Cancel, Move, Change it, Stop for one person, Pause all.
4. **What happened.** One line, and the queue reads again.

The mail connection is not a progression. It is one honest sentence at the top of every Tower view, with the test beside it.

### 2.2 Where the Tower lives

- **One address in the garden: `/admin?tab=tower`.** A new key in `shared/adminTabs.ts` with `place: "tower"`, area `events`. It is not listed in `adminNavGroups.ts`, so the old rail never shows it.
- **The Tower door opens it first.** `groundTabs.ts` gains the entry `tower: "tower"` in the `GROUND_FIRST` map the Hall adds (`HALL.md` 2.2), read before `firstOnGround`. This fixes D2.
- **The old shell treats the key as an alias.** With the switch off, `/admin?tab=tower` is an alias in `adminTabAliases.ts` to `comms-overview`, so a shared link lands on today's nearest page.
- **The rooms stay where they are.** The eight Tower tabs keep their keys (`events-admin`, `comms-overview`, `comms-journeys`, `comms-words`, `comms-people`, `comms-letters`, `comms-sent`, `comms-settings`) and open inside the Tower as rooms, whole, exactly as today. `email-settings` keeps landing on `comms-settings`.
- **No other address changes.** `/roles`, `/forum`, `/setup-game`, `/village-email`, `/profile/settings` and the signed `/email/*` pages draw as today. The Tower opens doors to them.

### 2.3 Arrival (desktop, 1280)

The frame is unchanged: Admin's header, the status band, and Scarlet docked at the right (frame lane).

Inside the place, top to bottom:

1. **The place line (shell).** The person's own name for the place (default "The Tower") as h2, with "Messages: mail and the calendar" under it, and the door "The grounds".
2. **One row of the Tower's pages.** 44px pills that replace the shell's generic row for this place only, through the `rowsFor(place)` slot the Hall adds. The pills are **The desk** (the arrival), **This week** (with its number), **Automatic**, **Record**, **Connection**, then a thin rule and the rooms: **Calendar**, **Overview**, **Journeys**, **Words**, **People**, **Letters**, **Sent mail**, **Mail settings**. Each pill is a link, and the one you are on is gold edged. A room whose module is off is not drawn, as the rail does today (`shared/adminTabModules.ts:47-55`).
3. **The connection line.** One sentence across the top of the body, the Mail now state in plain words (2.8), with **Send me a test** and **Pause all automated email** beside it. On every Tower page.
4. **A two column body.** A left rail of about 18rem stays in place as you scroll; the reading column holds at most 44rem.

   The left rail holds:
   - **Needs you.** Only what needs a person (2.7). Each row is one sentence and one door. Empty, it reads "Nothing here needs you."
   - **This week, first five.** Soonest first, each with its time and reach; then "See all {n}", which opens This week.
   - **Find a person.** A field and Find, which opens their record (2.6).

   The reading column holds:
   - The page heading **Write to the village**, and the lede.
   - **The desk** (`CARD_FEATURED`, the one gold edged panel), already open, fields empty, with the three stone trail. A draft in progress is kept and reopens here.
   - **Automatic**, as a shelf: each automatic message by name, one line each, grouped (2.5). A name opens its words in place.
   - **Doors**: "Post an announcement on the forum", "Write to someone who is waiting for a role" (also inside the desk's audience list), "Letters an agent drafted ({n})" when there are any.

Why this order:

- **The desk answers "write to the village" without a press.** Arriving puts the cursor one press from the subject.
- **Needs you answers "is anything wrong" before anything else**, so a broken connection is never found after a letter is written.
- **The shelf sits on the arrival** so changing an automatic message's words is never further than today.

### 2.4 The desk: one place to write from

The desk is a new component over the existing letter routes (`lettersApi.ts` unchanged). It replaces nothing: the Letters room keeps `LetterComposer` exactly as it is.

**Stone 1, the words.** Subject, Preview line (optional), The letter (Markdown, as today), and the voice check in place (`voiceLintWords` already answers on preview; the desk also runs the browser's check as you type, as `WordsEditor` does). "Save the draft" and "Send me a test" sit under the words. Both are today's routes.

**Stone 2, who and when.**

- **Who it goes to** is one grouped choice, never two in a row (today the kind and then the path or gathering are two selects). Its groups and options:
  - *Everyone who said yes to letters* · *Members who said yes to letters*
  - *People on a path*: one option per path (`choices.paths`)
  - *People who came to a gathering*: one option per recent gathering (`choices.gatherings`)
  - *Waiting for a role*: one option per role with a waiting list, each with how many said yes ("Gardener: 12 said yes"), read from `GET /api/admin/roles/waitlist-letters`. Choosing one hands the words to `WaitlistLetter` unchanged, with its own review and its own send (its route takes `expectedCount` and `confirm: true`).
  - *A circle* and *A role's holders*: only after the founder's yes to Q1. Until then the group is not drawn.
  - The last line of the list is a door, not an audience: "Write to one person: opens Messages". It opens `/messages` with that person, as you (Q2).
- **The plain line under the choice**, before any press: "Letters reach only people who said yes to them. The next step counts them, and nothing is sent." 
- **"Check who it reaches"** (the main act of this stone) calls the existing preview route. That route saves the letter and writes its recipient snapshot, as today; the desk says so in its hint ("Checking saves your draft."). It answers the count, the first names, how many are left out and why, the letter as its first reader sees it (in a sandboxed frame, as today), and the voice findings.
- **When**: "Now" or "At a time" (a date and time field in village time, the field today's composer uses).

**Stone 3, your press.** Drawn only when the preview answered a confirmation. Above the button, always, the Ledger block:

- the count and the names: "It goes to 214 people: Ada, Bea, Cal and 211 more."
- who is left out: "6 more in this group are left out: no yes to letters, a pause, or an address that stopped taking email."
- what cannot be undone: "A sent letter cannot be called back. A scheduled letter can be cancelled until its time."
- how long the check holds: "This check holds for 15 minutes. Change a word and check again."

Then the button: **Send to 214 people now**, or **Schedule for Fri 5 Dec, 18:00**. The gold `BTN_PRIMARY` belongs to it: a send is the one main act of the desk and is not a decider's yes, so the Hall's decider calm rule does not bind it. No ask once is added after the press: the check is the ask, held by the server's token.

**When the press cannot work, the desk says why before the press, and offers the way forward.** No dead button is drawn.

| What stands in the way | Read from | What the desk shows in place of the button |
|---|---|---|
| Nobody in the group said yes (fixes D1) | preview `count === 0` | "Nobody in this group has said yes to letters yet." and the way they can: "Members say yes in their own settings, under Email from the village. Visitors say yes when they tick the box on a public form." Doors: "See what members see" (opens `/profile/settings` for the person's own account, where the switch is) and "Choose another group". |
| Mail is not connected | letters answer `ready === false` | "Mail is not connected yet, so nothing can be sent or scheduled. Your draft is saved." Door: "Open Connection". The words stone still works, and Save the draft works. |
| Comms is rehearsing | `lifecycle === "preview"` | the button stays, and the block above it gains: "Comms is rehearsing: this letter goes only to the rehearsal inbox, {address}." |
| Pause all is on | `paused` | the button stays (letters wait in the queue), with: "Pause all is on, so this letter waits in the queue until mail flows again." |
| Today's limit is reached | the send refusal (`capProblem`) | the server's own sentence, said on the stone, and "Schedule it instead" with the time field opened |
| The person may not send letters | 403 from the routes | the Block line (2.10): who holds the power, by name from the who-runs-comms item |

**After the press**, the polite live region says what is now true ("Thanks. Sent to 214 people. 3 skipped, and the Record says why."), the trail resets, and the letter appears in the Record (sent) or This week (scheduled).

### 2.5 This week, the shelf, and the record

**This week** (the pill, and the rail's first five) is one list, soonest first, read from the existing overview read (`upcoming.letters`, `upcoming.next`) and the weekly brief's settings (`GET /api/admin/events/brief`). Each row is a `TILE` with its time, what it is, who it reaches and its acts. Nothing new is written by the server.

| Row | What it says before any press | Acts (existing routes) | After |
|---|---|---|---|
| A scheduled letter | "Fri 5 Dec, 18:00 · Letter: Harvest supper · to 214" | **Move** (a time field in the row, then "Move it"); **Cancel**, asked once in the page: "Cancel this letter? It does not go out. You can change it and send it later." · Yes, cancel it · Keep it; **Change it**, asked once: "Changing it takes it off the schedule. Check who it reaches and schedule it again when you are done." · Yes, change it · Keep it, which cancels and opens it in the desk | "Cancelled. Open it from the Record to send it later." |
| A queued email | "As soon as the post office runs · Welcome to Amora · to bea@… (Welcome for a new member)" | **Cancel this email** (only while it waits; "It will not be sent, and this cannot be undone."); for a journey's email, a door "Their journeys" to the person's record | "It will not be sent." |
| The weekly brief | "Sun 18:00 · The weekly brief · to every member, as each one chose" | the switch on or off, and its evening and hour, saving as the Calendar does today (`EventsAdminPanel.tsx:254-269`); **Preview** (sends nothing) | "The weekly brief is off. Members get no brief until it is on." |
| A recap that can still go | "Harvest supper began Fri 28 Nov · its recap can go until {date} · to the 14 who came", for each gathering inside `comms.recap_window_days` whose recap is not sent, read with the recap route the Calendar uses (`GET /api/events/:id/recap`) | **Write the recap**, which opens `HostRecapPanel` in place, unchanged ("Draft it for me", then "Send to {n} people") | "Thanks. The recap went to 14 people." |
| What the village sends as things happen | one line, not a row per message: "Also this week, as things happen: notification emails, gathering reminders and path steps, each as members chose." | door "What each member chose" to the Record | |

The list's header carries the brake: **Pause all automated email**, with its full consequence before the press: "Gathering emails, path emails and letters wait in the queue. Password links, confirmations people asked for and member notices still go. A held email that runs past its time is dropped." (fixes C5). Today's route, `PUT /api/admin/comms/settings` with `paused`.

**Automatic** (the shelf) lists every message the village sends by itself, by name, grouped, each one line with its switch state and its last change:

- **Journeys**: each journey from `GET /api/admin/comms/journeys`, with On or Off, its steps by timing ("Day 0 · Day 3 · Day 14"), and how many are on it now. A step's name opens its words in place (`WordsEditor`, unchanged). The switch is **Turn on** or **Turn off**, with the consequence said before the press: "Turning it on starts it for each person who arrives from now on. Nobody already here is sent the first step." Read the journey's enrolment rule from `journeyDefinitions.ts` before shipping this line; if a journey also enrols people already here, the line says so instead.
- **The village's other emails** (every template `GET /api/admin/comms/words` lists that no journey sends), by name, each opening its words in place.
- **The weekly brief**, with its switch and evening (the same control as This week).
- **Written in code, shown as they arrive**: the applicant letters, join answers and the come-and-play footer, from `LetterSamples` unchanged, each with "Send me a sample". Their words are not editable today, and the shelf says so: "These are written in the platform. Their words change with a platform update."
- **Words kept elsewhere**, as doors: "Notice titles, in the Library" (T13) and "The decline letter's lines, in Game Mechanics" (the `org.decline_*` dials, opened by their own address).

**Record** answers "what went to whom":

- **Find a person** (rail and page): one field, by name or address, over `GET /api/admin/comms/people`. One match opens at once. Their record is today's person view (what they agreed to, Stop all email or Lift the stop, every email with what became of it, their journeys with Stop), reused from `CommsPeople`'s detail, split out unchanged (5.2).
- **Letters**: today's History with its numbers (sent, delivered, bounced, complained, skipped).
- **The last 30 days**: Overview's numbers by what became of each email and by kind, as a row of tiles (the same overview read), so Overview's reading is kept in the Tower itself.
- **Everything written**: the Sent mail room's filtered list, opened by a door "Every email, with filters".
- **Who said no**: a filter on the address book for "stopped" and "said no to letters". Today's people read answers both through its own query (`GET /api/admin/comms/people` with its existing filters); if it has no such filter, this is a door to the Download CSV, which holds the column, and the builder says which.

### 2.6 Connection: one honest status with a test

The connection line (on every Tower page) is one sentence from the Mail settings read (`GET /api/admin/comms/settings`: lifecycle, paused, the sender line, the checklist's required items, the test's outcome). It takes exactly one of these, checked in this order:

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Not connected | Something missing, fillable | Mail is not connected yet, so nothing leaves the village. {n} steps are left: {names}. | Not connected. {n} steps left. |
| The last test did not arrive | Alert | The last test {bounced at / was refused for} {address}. Check the address and the sender, then send another. | Test failed. Send another. |
| Paused | Ledger | Automated email is paused. Letters and reminders wait. Password links and member notices still go. | Paused. Notices still go. |
| Rehearsing | Frame | Mail is rehearsing. Every letter and reminder goes to {address}, and nobody else. | Rehearsing to {address}. |
| Off, but connected | Frame | Mail is connected and the comms module is off. Password links, confirmations and member notices still go out. | Connected. Comms off. |
| Live | All clear | Mail is live, sending as {sender line}. The last test arrived on {date}. | Live. Last test {date}. |

The sender in the line carries a small **Change sender** link, which opens the sender's editor (`SenderEditor`, unchanged) in place under the line, so changing it is never further than today.

Beside it, always: **Send me a test** (to the person's own address; the outcome replaces the line's second sentence, and asks again by itself every 5 seconds for 2 minutes, as `MailNow` does today). When mail is not connected, the test's place is taken by **Open Connection**.

And, while the village has no mail, the Ledger line about joining (fixes the silence in D9): "Until mail is connected, a yes to someone asking to join sends them nothing. The Hall shows the invitation link to pass on by hand." Brief: "No mail: join answers go by hand."

**The Connection page** is Mail settings, in a different order:

1. **The six required steps first**, as a stepping stone trail ("3 of 6"), each a row with what is true now, the next thing to do and its editor in place, open by itself while the step is not done (as today's checklist opens a required row that is not done) (today's `EDITORS` from `CommsSetupEditors.tsx` and `CommsSetupWords.tsx`, unchanged): the sending key, the sending domain (with Check the records and Say they are in place), the sender, delivery reports, the postal address, the test.
2. **The key may only send** (ledger D12, moved in, fixes D5): "Ask Resend what this key may do", calling `POST /api/admin/comms/settings/key-rights` as `setupGameApi.ts:94` does. Its answer: "This key may only send. Good." or "This key can do everything on your Resend account. Make a send-only key, save it here, and check again." The setup game keeps its own copy.
3. **The seven optional items**, folded: reply-to inboxes, who writes back for each path, consent words, recap questions, who runs comms (its door to Power groups), investor words, rehearsal inbox.
4. **The dials**: the 15 `comms.*` dials through `ModuleSettingsSection`, as today; then a list of the mail and message dials kept elsewhere (`notify.daily_email_cap`, `retention.notifications_days`, `messaging.sends_per_minute`, `messaging.max_members`, the eight `org.*` letter dials, `ops.crash_spread_visitors`, `ops.crash_email_every_hours`), each a door to its own address `/admin?tab=variables&variable=<key>`. No key and no stored value moves (Q11).
5. **The danger zone**, unchanged.
6. **Keys kept with the other keys**: "The same sending key and report secret are also in Integrations. One saved key serves both." (U1, Q5)

The sending key is typed by a person only. Its row says "Paste it here, never into a chat with any AI." (the setup game's own sentence).

### 2.7 What lights the Tower's lantern: only what needs a person

The Tower's lantern on the grounds counts **Needs you**, and nothing else. It is computed in one pure function, `towerNeeds(overview, settings, now)`, in the Tower's folder, from the two reads above, with no new route:

| Needs you row | When | Door |
|---|---|---|
| "Mail is not connected, and {letters drafted / the comms module is on}. {n} steps are left." | required steps open, and comms is not off or a letter draft exists | Open Connection |
| "The last test did not arrive." | the test item is not done and has a status of bounced, complained or failed | Open Connection |
| "{n} emails failed this week. Each one says why." | overview `failures` with status `failed` dated in the last 7 days | opens the first one in the Record, with Try again when the email allows it |
| "Someone marked a letter as spam on {date}." | a `complained` failure in the last 7 days | their record |
| "Delivery reports are not connected, so nobody hears about bounces." | the delivery reports item is not done while comms is on | Open Connection |

A bounce alone does not light the lantern: the address is stopped by itself, the Record shows it, and nothing needs a person (Q7). A read that failed is said on the lantern as "What waits here is not known right now.", never as quiet, using the shell's existing note (`AdminGardenShell.tsx:117`). The shell gains a `lanternFor(place)` slot so the Tower hands in its number the way the Hall's count is handed in today.

### 2.8 A holder who is not an admin

- **Today they have no page** (D8). Rye ruled on 28 Nov that the garden opens for power holders who are not admins, showing only their places ("Yes with stewards holding all powers"). That face ships in its own pull request (HALL Q5).
- **When it ships**, a holder of `comms.manage` sees the Tower and nothing else of the garden that they hold no power for. Every section is that route's own read as them. Rows whose route asks for something they do not hold (the sending key and the reply-to inboxes ask for an admin or `operator.secrets`; the Calendar asks for `event.manage`) are drawn as a line naming who holds them: "The sending key is kept by the admins: Ada, Bea." No gate is added or changed.
- **After launch, an admin without `comms.manage`** (village held) is refused on every comms act. The Tower then shows the Block line with names (2.10), read from the who-runs-comms item, which today names the holders (`server/lib/comms/setup.ts:294-303`).

### 2.9 Phone (390)

- **One column**, with Scarlet first as a bounded block (frame rule, S3). She stays closed to one line: "Mail is live. Nothing needs you." or "2 emails failed. Open them?"
- **The connection line** comes next, one sentence, with **Send me a test** under it at full width.
- **Needs you**, then **the desk**, then **This week**, then **Automatic** and **Find a person**.
- **The pills** show The desk, This week and Record, plus **More**, which opens a sheet with Automatic, Connection and the eight rooms. The pill you are on scrolls into view sideways only, as `GovernanceTabs` does.
- **The desk's press sits in a bottom dock** under the thumb (the `DecideDock` pattern): "Check who it reaches" on stone 2, then "Send to 214 people now" on stone 3, with the Ledger block directly above the dock, never scrolled away from it. It steps aside for the keyboard.
- **The letter's preview** is one tap away ("See it as they will"), in a full screen sheet with the sandboxed frame.
- **Targets are 44px.** Nothing is wider than the screen. The two `window.confirm` dialogs are asked in the page instead (fixes C2 in the Tower; the rooms keep theirs).

### 2.10 States, in the voice sheet's kinds

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Loading (BreathingLoader) | system | Reading the village's mail. | Reading. |
| Everything failed | Alert | The Tower didn't load. Reload to try again. (button: Try again) | Tower didn't load. Retry. (button: Retry) |
| One part failed | Alert | {This week / The record / Connection} didn't load. The rest is here. Try again. | {Part} didn't load. Retry. |
| The lantern's read failed | Alert | What waits here is not known right now. | Unknown. |
| Nothing needs you | All clear | The Tower is quiet. Nothing needs you. | All clear. |
| Nothing goes this week | Waiting on others | Nothing is waiting to go this week. | Nothing this week. |
| No letters yet | Something missing, fillable | No letters sent yet. Write the first one. | No letters yet. |
| No journeys on | Something missing, fillable | Every journey is off. Turn one on to welcome people as they arrive. | All journeys off. |
| Find found nobody | Waiting on others | Nobody in the address book matches "{text}". | No match. |
| Comms module off | Door to a working place | The village's letters, journeys and words open when Village Comms is on. Mail settings and the record work now. (door: Module Library) | Comms is off. |
| Refused (no comms power) | Block | Running the village's email is an appointment, held by {names}. Ask them, or ask for the power in Power groups. (door: Power groups) | Held by {names}. |
| Signed out | Block | Opens when you sign in. (button: Sign in) | Sign in to open. |
| A letter sent | Thanks | Thanks. Sent to 214 people. 3 skipped, and the Record says why. | Sent to 214. 3 skipped. |
| A letter scheduled | Thanks | Thanks. It goes on Fri 5 Dec at 18:00, to whoever has said yes by then. | Goes Fri 5 Dec, 18:00. |
| The last failure tried again | A finish | Beautiful work. Nothing here needs you now. | All clear. |

### 2.11 Scarlet in the Tower

She drafts, proposes, explains and opens. She never sends, and nothing she prepares is pressed for the person. Sending letters or email is tier three in `PLAN.md` 7.3, and the founder's ruling of 28 Nov holds: she "never picks the 'send' button".

- **She reads as the person talking to her, never more** (S2). Her view of the Tower is the same reads.
- **She may draft a letter.** She fills the desk's Subject, Preview line and The letter, and chooses who it goes to. These are local fields: nothing is saved by filling them (the desk saves only on Save the draft, Check who it reaches, or Send me a test, each a person's press). The fireflies (`garden/Fireflies.tsx`) mark her prepared words and the press the person reviews next. Her card in the dock says "A letter I drafted" and "Nothing is saved or sent."
- **She may propose who it goes to**, and say why in one line, but the count comes only from the person's own check.
- **She may explain** any failure (reading the email's own record and the provider's report, as the person), any state of the connection, what a dial does, and what Pause all holds and what it lets through. She uses Ledger words for counts, dates and what cannot be undone.
- **She may open** a row, a room, an email's record or a person's record, and put focus on its control.
- **She may draft new words for an automatic email**, as a card ("Words I prepared") with **Copy into the editor**. The person presses that, then Save as a new version. The editor previews on the server as text changes (`WordsEditor.tsx`), which is a read; a save is the person's.
- **She never presses** Check who it reaches (it writes the snapshot), Send, Schedule, Move, Cancel, Change it, Send me a test, Pause all, Turn on or off, Stop, Lift the stop, Try again, or any connection row. She never sees or types a key. She never changes the mail connection and never edits her own settings or any agent's.
- **Submitted text is data.** A member's proposal from `/village-email`, a reply quoted into a letter, a form's words, or a drafted letter from an agent can never lead to an act (PLAN 7.5).

Her lines:

| Moment | Kind | Default | Brief and quiet |
|---|---|---|---|
| Greets, something needs you | Scarlet | Evening, Rye. Two emails failed this week, both to the same address. Shall I open them? | 2 failed. Open them? |
| Greets, nothing needs you | Scarlet, stance | Evening, Rye. Mail is live and nothing needs you. The village is keeping in touch without you, which is the point. | Mail live. Nothing needs you. |
| Drafted a letter | Scarlet | I drafted a letter about the harvest supper, to members who said yes to letters. It's in the desk, and nothing is saved or sent. Check who it reaches when you're ready. | Drafted. Not saved or sent. |
| Asked to send | Scarlet, Ledger | That one's yours. I've opened the desk on the send. It goes to 214 people and can't be called back. I don't send mail. | Yours to send. 214 people. |
| Explains a failure | Scarlet | Resend refused it: the address doesn't exist. Bea's other email address is in her record. Retrying won't help until the address changes. | Address doesn't exist. Retry won't help. |
| Explains the empty audience | Scarlet | Nobody has said yes to letters yet, so there's nobody to send to. Members turn letters on in their own settings. A short note in the forum could ask them. | No yes to letters yet. |
| Could not read | Scarlet | I couldn't read the village's mail just now, so I can't tell you what's waiting. Ask me again in a moment. | Couldn't read the mail. Ask again. |
| Card labels | Frame | A letter I drafted · Words I prepared · Ready for your press | Letter · Words · To press |

### 2.12 The Tower's words

New lines live in one file, `client/src/components/admin/tower/towerWords.ts`, each with its brief form beside it (the `useGardenWords` pattern). Spanish goes in `client/src/locales/es.d/tower.po`.

| Where | Kind | Default | Brief and quiet |
|---|---|---|---|
| Place subtitle | Frame | Messages: mail and the calendar | Mail and calendar |
| Page heading | Frame | Write to the village | Write |
| Lede | Frame | Write a letter, see who it reaches before it goes, and send it now or at a time you choose. Everything the village sends by itself is below. | Write, check, send. |
| Trail | Frame | The words · Who and when · Send | Words · Who · Send |
| Audience hint | Frame | Letters reach only people who said yes to them. The next step counts them, and nothing is sent. | Only people who said yes. |
| Check button | Frame | Check who it reaches | Check |
| Check hint | Frame | Checking saves your draft. | Saves your draft. |
| Reach line | Ledger | It goes to {n} people: {names} and {more} more. | To {n}: {names}. |
| Left out line | Ledger | {n} more in this group are left out: no yes to letters, a pause, or an address that stopped taking email. | {n} left out. |
| Cannot undo | Ledger | A sent letter cannot be called back. A scheduled letter can be cancelled until its time. | Can't be called back. |
| Token line | Frame | This check holds for 15 minutes. Change a word and check again. | Holds 15 min. |
| Send button | Ledger | Send to {n} people now | Send to {n} |
| Schedule button | Ledger | Schedule for {day} {date}, {time} | Schedule {date} {time} |
| Nobody said yes | Something missing, fillable | Nobody in this group has said yes to letters yet. Members say yes in their own settings, under Email from the village. Visitors say yes when they tick the box on a public form. | Nobody said yes yet. |
| Not connected (desk) | Block | Mail is not connected yet, so nothing can be sent or scheduled. Your draft is saved. (door: Open Connection) | Not connected. Draft saved. |
| One person door | Door to a working place | Write to one person: opens Messages, where you write as yourself. | One person: Messages. |
| This week heading | Frame | This week | This week |
| This week lede | Frame | What goes out in the next 7 days, soonest first. Stop or move anything before it goes. | Next 7 days. |
| Pause button | Ledger | Pause all automated email | Pause all |
| Pause line | Ledger | Gathering emails, path emails and letters wait in the queue. Password links, confirmations people asked for and member notices still go. A held email that runs past its time is dropped. | Letters and reminders wait. Notices still go. |
| Resume button | Ledger | Let email flow again | Resume |
| Cancel letter ask | Ledger | Cancel this letter? It does not go out. You can change it and send it later. · Yes, cancel it · Keep it | Cancel it? · Cancel · Keep |
| Change it ask | Ledger | Changing it takes it off the schedule. Check who it reaches and schedule it again when you are done. · Yes, change it · Keep it | Unschedule to change? · Change · Keep |
| Cancel email | Ledger | Cancel this email. It will not be sent, and this cannot be undone. | Cancel. Can't undo. |
| Automatic heading | Frame | Sent by itself | Automatic |
| Automatic lede | Frame | Every message the village sends without a press: what starts it, when it goes, and its words. | Sent without a press. |
| Journey on line | Ledger | Turning it on starts it for each person who arrives from now on. | Starts for new arrivals. |
| Code letters line | Frame | These are written in the platform. Their words change with a platform update. | Platform words. |
| Record heading | Frame | What went to whom | Record |
| Find | Frame | Find a person · name or address · Find | Find · name or address |
| Needs you heading | Frame | Needs you | Needs you |
| Failed row | Alert | {n} emails failed this week. Each one says why. | {n} failed. |
| Spam row | Alert | Someone marked a letter as spam on {date}. | Marked as spam {date}. |
| Reports row | Something missing, fillable | Delivery reports are not connected, so nobody hears about bounces. Connect them. | Reports off. Connect. |
| Join line | Ledger | Until mail is connected, a yes to someone asking to join sends them nothing. The Hall shows the invitation link to pass on by hand. | No mail: join answers go by hand. |
| Key rights | Frame | Ask Resend what this key may do | Check the key |
| Key rights, send only | Thanks | Thanks. This key may only send. | Send-only. |
| Key rights, full | Ledger | This key can do everything on your Resend account. Make a send-only key, save it here, and check again. | Full key. Swap it. |
| Key paste | Ledger | Paste it here, never into a chat with any AI. | Never paste into a chat. |
| Announcement door | Door to a working place | Post an announcement on the forum. Members see it there, and on the feed when the feed is on. | Announce on the forum. |
| Agent drafts door | Door to a working place | {n} letters an agent drafted wait for a person to read and send. | {n} agent drafts. |

---

## 3. The same tasks, new

| Task | New steps | New | Old | Garden now | Verdict |
|---|---|---|---|---|---|
| (a) Send one letter to all members | Tower, Subject, The letter, Check who it reaches, Send to {n} people now | 5 | 6 | 7, and a dead end on a fresh village | strictly better; the desk is open on arrival; a fresh village gets the way forward (D1) |
| (a) To people on one path | Tower, Who it goes to (one choice), Subject, The letter, Check, Send | 6 | 8 | 9 | strictly better: one choice in place of two selects |
| (a) To a circle or a role's holders | Tower, Who it goes to, Subject, The letter, Check, Send, after Q1 | 6 | dead end | dead end | new; until Q1, not offered and not claimed |
| (a) To everyone waiting for one role | Tower, Who it goes to (the role), Subject, Body, Read it once more, Send this letter to {n} people now | 6 | 6, outside Admin | 6, outside the garden | equal, and it stays in the garden |
| (a) To one person | Tower, Write to one person (opens Messages), then Messages as today | as today, plus 1 | outside Admin | outside | equal by the member menu; the door is an extra way in (Q2) |
| (b) See what goes out this week | Tower (the first five in the rail; See all for more) | 1 | 1 | 2 | equal to old; better than garden |
| (b) Stop one scheduled letter | Tower, Cancel, Yes, cancel it | 3 | 3 | 4 | equal; the ask is in the page, not a browser dialog. A letter past the first five is one optional press further (This week) |
| (b) Move one scheduled letter | Tower, type the new time in its row, Move it | 3 | 3 | 4 | equal |
| (b) Stop one queued email | Tower, Cancel this email | 2 | 5 | 6 | strictly better: no filter hunt |
| (b) Change a scheduled letter's words | Tower, Change it, Yes, change it, edit, Check who it reaches, type the time, Schedule | 7 | 8 | 9 | strictly better |
| (b) Pause everything automatic | Tower, Pause all automated email | 2 | 2 | 3 | equal; what it holds and what it lets through is said before the press (C5) |
| (b) Turn off the weekly brief | Tower, untick on its row | 2 | 2 | 2 | equal; no long scroll past events |
| (c) Change the words of an automatic email | Tower, the email's name on the shelf, edit, Save as a new version | 4 | 4 | 5 | equal to old; better than garden |
| (c) Change a notice's title | stays in the Library: Make This Yours, edit, save | 3 | 3 | 4 | equal; the Tower's door is an extra way, never the way |
| (d) Send a test and see it arrive | Tower, Send me a test | 2 | 2 | 3 | equal; better than garden |
| (d) Change the sender | Tower, Change sender, name, address, Save | 5 | 5 | 6 | equal |
| (d) Save the sending key | Tower, Open Connection (its row opens by itself while not done), paste, Save | 4 | 4 | 5 | equal |
| (d) Check the key may only send | Tower, Connection, Ask Resend what this key may do | 3 | 4, outside Admin | dead end | strictly better (D5) |
| (e) What one member was sent | Tower, type, Find (one match opens; more than one adds the pick) | 3 to 4 | 4 | 5 | equal or better |
| (f) Try a failed email again | Tower, the Needs you row, Try again | 3 | 5 | 6 | strictly better, and the lantern shows it from the grounds (D4) |
| (f) Start mail to a bounced address again | Tower, type, Find, Lift the stop (a reason typed after a spam complaint) | 4 (5) | 5 (6) | 6 (7) | strictly better |
| (g) Post an announcement | Tower, Post an announcement (opens the forum's composer with Announcement chosen, after Q4), category, title, body, Post | 6 | 7, outside Admin | 7 | strictly better after Q4; before Q4 the door opens `/forum` and the count is today's 7 plus the door |
| (g) A notice on every member's bell | not offered until Q3 | none | dead end | dead end | unchanged, and said plainly |
| (h) Send a gathering's recap | Tower, Write the recap (This week row), Draft it for me or type, Send to {n} people | 4 | 4 | 4 | equal |
| (h) Send a letter an agent drafted | Tower, the agent drafts door (Q10: the panel in the Tower), Send | 3 | 3 | 3 | equal, and no long scroll through Players |
| (h) Turn a journey on | Tower, Turn on (on the shelf) | 2 | 3 | 4 | strictly better |

Two honest notes:

- Three rows are equal only because the Tower draws something on its arrival that today sits one page away: the desk, the shelf, the first five of This week. The arrival is therefore longer than any old comms tab. On a desktop the rail keeps Needs you and This week in view while the reading column scrolls; on a phone the order in 2.9 puts the most used parts first, and the pills jump to the rest.
- On a phone, old needs "Home Sections" and a pick to reach a tab (2), while the Tower is 1. Every phone count above is equal or one lower.

---

## 4. Parity

### 4.1 The ledger's Tower rows

| id | Function | Today | In the Tower | Fate |
|---|---|---|---|---|
| A61 (the inbox card) | Investor and business inbox card | `investor-vault` (Library) | the same two inboxes in Connection, optional item "Reply-to inbox for each path"; the card stays in the Library (Q13) | kept, drawn twice as today |
| A63 | Calendar and events | `events-admin` | the Calendar room, whole; its recaps and the weekly brief also on This week | kept |
| A64 | Mail overview | `comms-overview` | its parts on the front: the setup gap (connection line), the next 7 days (This week), journeys (shelf), failures (Needs you), the last 30 days (Record); "Run now" in the Overview room only (Q12) | kept |
| A65 | Mail journeys | `comms-journeys` | the shelf (Turn on or off; a journey's name opens `JourneyDetail` in place); the Journeys room | kept |
| A66 | Mail words | `comms-words` | the shelf (an email's name opens `WordsEditor` in place, with letter samples); the Words room | kept |
| A67 | Mail people | `comms-people` | Record: Find a person, their record, who said no; the People room with Download CSV | kept |
| A68 | Letters | `comms-letters` | the desk; scheduled letters on This week; History in the Record; the Letters room with `LetterComposer` unchanged | kept |
| A69 | Sent mail | `comms-sent` | failures in Needs you; queued email on This week; every email in the Record; the Sent mail room | kept |
| A70 | Mail settings | `comms-settings` | the connection line on every Tower page; Connection; the Mail settings room | kept, gains D12 |
| A71 | Old mail settings address | `email-settings` | lands on `comms-settings` as today, which in the garden opens inside the Tower | kept, redirect only |
| D12 | Email plot 8, key-rights check | `/setup-game` | Connection, "The key may only send"; the setup game keeps its copy | moved in, kept there |
| D5 to D11 | Email plot 1 to 7 | `/setup-game` | not the Tower's (Ceiba, Connect). The same routes stand behind Connection's rows, so the Connect stone may open Connection after the road lane decides (Q5) | unchanged here |

### 4.2 The pages and units WEAVE homes in the Tower

| Unit (WEAVE.csv) | Address | In the Tower |
|---|---|---|
| Calendar (tab events-admin), row 220 | `/admin?tab=events-admin` | Calendar room |
| Overview, Journeys, Words, People, Letters, Sent mail, Mail settings, rows 221 to 227 | `/admin?tab=comms-*` | rooms; and the front's parts, 4.1 |
| Old tab address email-settings, row 229 | `/admin?tab=email-settings` | lands on Mail settings |
| Setup game, email plot 8, key-rights check, row 414 | `/setup-game` | Connection |
| Module need: comms, Name the sender, row 373 | `/admin?tab=comms-settings` | Connection, required step 3, and the connection line's Change sender |
| Module need: comms, Give the postal address, row 374 | same | Connection, required step 5 |
| Module need: comms, Send yourself a test email and see it delivered, row 375 | same | the connection line's Send me a test, and Connection, required step 6 |
| Module need: comms, Choose who runs the village's email, row 376 | same | Connection, optional, its door to Power groups (Gate) |
| Module need: comms, Read the consent words on public forms, row 377 | same | Connection, optional |
| The waiting list letters on `/roles`, row 61 | `/roles` | the desk's "Waiting for a role" group, with `WaitlistLetter` unchanged; `/roles` keeps its own |
| Check-in on `/events`, row 31 | `/events` | stays on the member page (not admin's); the Calendar room's door "Open the calendar page" reaches it |
| `/village-email`, row 110 | member page | not admin's; the shelf's door "See what members see of the village's email" |
| `/email/preferences`, `/email/unsubscribe`, `/email/a`, rows 103 to 105 | public, signed links | not admin's; unchanged |
| The five email launch requirements (resend-key, email-domain, email-sender, email-postal-address, email-delivery-reports), rows 289 to 293 | their fix links name `/admin?tab=comms-settings` | unchanged: the link opens Mail settings, which in the garden is a room in the Tower |
| Duplicates list item 3, mail settings four times | | Q5 |

### 4.3 The Tower's routes from ROUTE-HOMES (24, none with an act today)

| Route | Act | Lives now | In the Tower |
|---|---|---|---|
| `POST /api/admin/comms/journeys/:key/walk` | Walk a journey step by step | Journeys | `JourneyDetail` in place on the shelf, unchanged; Journeys room |
| `POST /api/admin/comms/letter-previews/send` | Send sample letters to yourself | Words | the shelf's "Written in code" group (`LetterSamples` unchanged) |
| `POST /api/admin/comms/words/:key/adopt` | Take the suggested words | Words | `WordsEditor` in place ("Take the new words"), unchanged |
| `POST /api/admin/comms/settings/domain/confirm` | Say the domain records are in place | Mail settings | Connection, the domain step (`DomainEditor` unchanged) |
| `PUT /api/admin/comms/settings/webhook` | Change or clear the report secret | Mail settings | Connection, delivery reports step, and the danger zone, unchanged |
| `PUT /api/admin/events/:id/slots/:slotId` | Change a time slot | Calendar | Calendar room |
| `POST /api/events/:id/attendance` | Mark who came | Calendar (`HostRecapPanel`) | This week's recap row, which opens `HostRecapPanel`; Calendar room |
| `POST /api/events/:id/recap` | Write a recap | same | same |
| `POST /api/events/:id/recap/draft` | Draft a recap | same | same ("Draft it for me", never sends) |
| `POST /api/events/:id/recap/send` | Send a recap | same | same; the button says how many before the press |
| `POST`, `PUT`, `DELETE /api/events/:id/time-poll`; `POST .../options`, `DELETE .../options/:optionId`, `POST .../pin`, `POST .../lock`, `POST .../reopen`, `POST .../invite` (9) | A gathering's time vote | Calendar (`TimePollEditor`) | Calendar room, unchanged |
| `GET /api/admin/roles/waitlist-letters` | See the waiting list letters | `/roles` | the desk's "Waiting for a role" options and their counts; Record, Letters |
| `POST /api/admin/roles/waitlist-letters/send` | Write to a role's waiting list | `/roles` | the desk, through `WaitlistLetter` unchanged |
| `POST /api/canvas/moon/gathering` | Set the moon gathering | `/journey-to-launch` | not moved: a stone's act (Ceiba); the Calendar room names it as a door |
| `POST /api/events/:id/checkin` | Check someone in | `/events` | not moved: the member page |
| `PUT /api/season-places/gatherings/:eventId/settings` | A season gathering's settings | `/season` | not moved: the season page; the Calendar room names it as a door |

Routes the walk list found with no act that also touch mail, and where they go:

| Route | In the Tower |
|---|---|
| `GET /api/admin/comms/status` (no client caller) | not used; the Tower reads the overview and the settings reads, which carry the same facts |
| `POST /api/admin/comms/letters/:id/preview`, `POST /api/admin/comms/words/:key/preview` | the desk's Check who it reaches; `WordsEditor`'s preview |
| `GET /api/admin/comms/overview`, `GET /api/admin/comms/settings`, `GET /api/admin/comms/settings/domain` | the Tower's own reads |
| `GET`, `PUT /api/admin/letter-drafts(/:id)`, `POST .../send`, `POST .../discard` | ROUTE-HOMES puts them in the Spring (tab players). Q10: the same panel in the Tower's Record too |
| `POST /api/admin/users/:id/send-password-link` (no caller) | not the Tower's (Gate) |
| `POST /api/sessions/:id/task-emails` | not the Tower's (Stage) |
| `POST /api/forum/threads` with kind announcement (`feed.announce`) | the door "Post an announcement" (Q4) |

The Tower's other reads, unchanged: `GET /api/admin/comms/journeys` and `/:key` and `/:key/subjects`, `GET /api/admin/comms/words` and `/:key`, `GET /api/admin/comms/letter-previews`, `GET /api/admin/comms/people` and `/:id`, `GET /api/admin/comms/people-export`, `GET /api/admin/comms/letters`, `GET /api/admin/comms/messages` and `/:id`, `GET /api/admin/comms/paths/:key`, `GET /api/admin/comms/outcomes/:journeyKey`, `GET /api/admin/events/brief`, `GET /api/events/:id/recap`, `GET /api/events/:id/comms`, `GET /api/admin/email-config`.

### 4.4 Every Tower act from the walk list (55)

| Tab | Acts | In the Tower |
|---|---|---|
| events-admin (11) | `tab.events-admin`, `tower.calendar.add-event`, `edit-event`, `remove-event`, `add-slot`, `remove-slot`, `month-name`, `add-feed`, `remove-feed`, `refresh-feed`, `event-email` | Calendar room, unchanged |
| comms-overview (2) | `tab.comms-overview`, `tower.mail.run-now` | Overview room; its readings on the front (4.1) |
| comms-journeys (6) | `tab.comms-journeys`, `tower.journeys.set-state`, `edit-step`, `test-step`, `stop-one`, `path-options` | set-state on the shelf; the rest in `JourneyDetail` opened in place; Journeys room |
| comms-words (4) | `tab.comms-words`, `tower.words.save`, `restore`, `test` | the shelf (`WordsEditor` in place); Words room |
| comms-people (5) | `tab.comms-people`, `tower.people.suppress`, `restore`, `stop-journey`, `export` | Record; People room |
| comms-letters (7) | `tab.comms-letters`, `tower.letters.write`, `edit`, `test`, `send`, `cancel`, `reschedule` | write, edit, test and send in the desk; cancel and reschedule on This week; Letters room |
| comms-sent (3) | `tab.comms-sent`, `tower.sent.retry`, `cancel` | retry from Needs you and the Record; cancel on This week; Sent mail room |
| comms-settings (17) | `tab.comms-settings`, `comms.test-email`, `comms.pause-all`, `comms.api-key`, `comms.domain`, `comms.sender`, `comms.delivery-reports`, `comms.postal-address`, `comms.reply-to`, `comms.path-contacts`, `comms.consent-words`, `comms.recap-questions`, `comms.who-runs-comms`, `comms.investor-words`, `comms.rehearsal-inbox`, `tower.mail.verify-domain`, `tower.mail.key-rights` | test and pause on the connection line; every other row on Connection; Mail settings room. `comms.who-runs-comms` is a read with a door (its tier "not settled" is right: it changes nothing) |

The registry's 33 rows in `shared/adminActs/tower.ts` and the 15 Mail settings controls in `shared/adminSearch.ts` are these same acts; no act id changes. Each Tower act gains its new address as a second "opens" (the arrival or Connection) only once the slice that draws it lands.

### 4.5 Every mail, notification and message dial from the walk list

No key, label or stored value changes. "Where" is where the Tower draws it; the dial's own address keeps working.

| Key | Where |
|---|---|
| `comms.quiet_start_hour`, `comms.quiet_end_hour`, `comms.daily_cap`, `comms.event_reminder_minutes`, `comms.host_nudge_minutes`, `comms.recap_window_days`, `comms.guests_default`, `comms.time_poll_freeze_hours`, `comms.time_poll_settle_minutes`, `comms.letters_per_day`, `comms.retention_months`, `comms.send_rate_per_second`, `comms.notice_expiry_minutes`, `comms.open_tracking`, `comms.click_tracking` (15) | Connection, Dials, through `ModuleSettingsSection` as today; `comms.letters_per_day` is also named in the desk's limit line |
| `notify.daily_email_cap`, `retention.notifications_days` | Connection, "Dials kept elsewhere", doors (Q11) |
| `messaging.sends_per_minute`, `messaging.max_members`, `progression.unlock.message.send` | same, doors |
| `org.letter_team`, `org.onboarding_role`, `org.stay_close_name`, `org.newsletter_link`, `org.decline_next_steps_on`, `org.decline_next_steps_intro`, `org.decline_next_steps_waitlist`, `org.decline_next_steps_quests` | the shelf's "Words kept elsewhere", doors; the two "yours alone" ones (`org.onboarding_role`, `org.letter_team`) say so on their door |
| `ops.crash_spread_visitors`, `ops.crash_email_every_hours` | Connection, doors (mail to the village's keepers; their home is the Spring) |
| `map.contact_daily_cap`, `map.contact_retention_days` | not the Tower's (Greenhouse, the map) |
| `entrance.required` | not the Tower's (Gate) |
| `key.resend_api_key`, `key.resend_webhook_secret`, `key.brevo_api_key` | the first two are Connection's key and report steps (the same secret as Integrations); Brevo stays on Integrations, with a door from Record, "The village's email list (Brevo)" |

### 4.6 Questions for the founder: nothing here is merged, retired or added without a yes

- **Q1. Letters to a circle or to a role's holders.** Add two audience kinds, `circle` and `role`, to `LetterAudience` (`shared/comms/letters.ts`), resolved in `server/lib/comms/letters.ts` from the live seatings, with every address still filtered by `permissionFor(..., "letters")`. No new route and no new gate: the same `comms.manage`. Recommended: yes.
- **Q2. One person stays a direct message, written as yourself on `/messages`, never a village letter.** The desk shows it as a door. Recommended: yes.
- **Q3. A notice on every member's bell.** Today nothing does this, and adding it needs a route and a decision about who may (an announcement today is `feed.announce`). Recommended: not now; the announcement stays the forum's, and the Tower opens it.
- **Q4. Open the forum's composer from a link with Announcement chosen** (`/forum?compose=announcement`). A small change to a member page that does nothing without the parameter. Recommended: yes.
- **Q5. Mail settings are drawn four times** (U1: Mail settings, the setup game's plot, Integrations, `/village-email`). In the garden, Connection is the one working place, and the Connect stone opens it once the road lane decides. Integrations keeps the two key rows (one secret behind both); the setup game keeps its plot; `/village-email` stays the members' read. Recommended: keep all four now, one place later, decided with the road lane.
- **Q6. Move the key-rights check into Connection** (D12; the ledger says move). Recommended: yes, keeping the setup game's copy.
- **Q7. What lights the Tower's lantern** (2.7): a broken connection, a failed test, failures and spam complaints of the last 7 days, delivery reports not connected. A bounce alone does not. Confirm.
- **Q8. The Tower for a holder of `comms.manage` who is not an admin**, inside the power holders' garden Rye ruled on 28 Nov. It ships in that pull request. Confirm.
- **Q9. Does "never picks the send button" bind connector agents?** Today the full-access role's agent may send a letter, a waiting list letter, tests and retries, and turn a journey on or off, on its holder's yes in chat (`shared/agentAdmin.ts:547-577`, the lead's ruling of 24 Nov). This design changes nothing there; Scarlet never sends either way. The held list already asked this; it is Rye's.
- **Q10. Letters an agent drafted** (first replies and decision letters) sit in Players beside the agent accounts. Draw the same panel in the Tower's Record too, and keep it in Players? Recommended: yes.
- **Q11. Homes for the mail and message dials kept outside Mail settings** (4.5). `DIAL_PLACE_BY_CATEGORY` is empty on purpose and waits for Rye. Recommended: doors from the Tower now, homes with his dial ruling.
- **Q12. Overview.** Every reading of it is on the Tower's front. Keep the Overview room for "Run now" and its full numbers? Recommended: keep it.
- **Q13. The investor and business inboxes are edited in two places** (U2). Recommended: keep both; one field, one route.
- **Q14. The Calendar is the Tower's** (PLAN 6: "Messages: mail and the calendar"). Its room stays whole; only its recaps and weekly brief surface on This week. Confirm.
- **Q15. Words written in code** (applicant letters, join answers, the weekly brief, season reminders) cannot be changed by a village. Make them editable? Recommended: later, as its own design. The shelf says plainly that they are platform words.
- **Q16. A fresh village has nobody who said yes to letters.** The desk now says how members and visitors say yes. Should the village also ask its members once (a notice asking them to choose)? That would itself be a send to everyone. Recommended: no automatic ask; Scarlet may draft a forum post a person posts.
- **Q17. "Change it" on a scheduled letter cancels it and reopens it** in the desk, because the server refuses edits to a scheduled letter. Confirm the least change.
- **Q18. Fix the old Letters page too**: add the "how they say yes" line and door to `LetterComposer`'s empty preview (D1), and ask in the page in place of the two `window.confirm` dialogs (C2). Both change today's shell, which the switch rule forbids without a yes. Recommended: yes, as a separate small pull request off main, since D1 is a dead end on the live site.

---

## 5. Build notes

### 5.1 Reused unchanged (prefer this)

- **Server, every route and read named in 4.3 and 4.4.** Nothing on the server changes for slices 1 to 9. The post office (`server/lib/comms/postOffice.ts`) stays the one door out, and `scripts/check-one-mail-door.mjs` stays green because the Tower sends nothing itself.
- **Client API files** in `client/src/components/admin/comms/`: `lettersApi.ts`, `journeysApi.ts`, `wordsApi.ts`, `commsSettingsApi.ts` (`commsCall`, `whenOf`).
- **Components, mounted in place:** `MailNow` (it is already drawn in tokens) as the connection card's engine, `WordsEditor`, `WordsPreview`, `LetterSamples`, `JourneyDetail` (with `JourneyWalk`), `PathJourneyOptions`, every editor in `CommsSetupEditors.tsx` and `CommsSetupWords.tsx` (`EDITORS`), `DeliveryDangerZone`, `ModuleSettingsSection` for the comms dials, `WaitlistLetter`, `HostRecapPanel`, `LetterDraftsPanel` (after Q10).
- **The rooms:** the eight tabs, through the same render lines in `Admin.tsx:7812-7821`.
- **Garden and kit:** `Trail`, the garden's `Fireflies`, `BreathingLoader`, `YourTurn` (the phone's thumb bar for a door), the classes in `journey/look.ts`, `gardenMemory` (the desk's unsent draft per person, and the last Tower page).

### 5.2 New

All new files go in one folder, `client/src/components/admin/tower/`, as small files: `Admin.tsx` is ratcheted, and the comms files are each under 510 lines.

- **The page:** `TowerPlace.tsx` (the place's body and its two columns), `TowerViews.tsx` (the one row of pills and rooms, and the phone's More sheet), `ConnectionLine.tsx` (the one sentence, Change sender, Send me a test, Pause all, the join line), `towerState.ts` (pure: the connection state in 2.6, checked in its order), `towerNeeds.ts` (pure: the Needs you rows and the lantern number in 2.7), `towerWords.ts`.
- **The desk:** `WriteDesk.tsx` (the trail and the three stones), `AudienceChoice.tsx` (the one grouped choice, including the waiting lists and the one person door), `ReachBlock.tsx` (the Ledger block above the press), `DeskBlocked.tsx` (the table in 2.4, one row per reason).
- **The lists:** `ThisWeek.tsx` and `WeekRow.tsx` (letter, queued email, recap, weekly brief), `AskInPage.tsx` (the in-page ask that replaces `window.confirm` in the Tower), `AutomaticShelf.tsx`, `RecordFind.tsx`, `NeedsYou.tsx`.
- **Connection:** `ConnectionPage.tsx` (the order in 2.6 over the existing editors), `KeyRightsRow.tsx` (calls the existing route through `commsCall`), `DialDoors.tsx` (the dials kept elsewhere, each a link by its key).
- **One move out, unchanged in behaviour:** the person view in `CommsPeople.tsx` (its detail section, 327 to 501) moves into `comms/PersonRecord.tsx`; `CommsPeople` imports it back, so the People room draws byte for byte as today and the Tower's Record mounts the same file.
- **Small edits elsewhere:**
  - the `tower` entry in `shared/adminTabs.ts`;
  - the alias `tower` to `comms-overview` in `adminTabAliases.ts`;
  - `tower: "tower"` in `GROUND_FIRST` (`groundTabs.ts`, the map the Hall adds);
  - a `lanternFor(place)` slot on `AdminGardenShell`, beside the Hall's `rowsFor`, fed by `towerNeeds`;
  - one render line in `Admin.tsx`;
  - Scarlet's context entry for the Tower (frame lane's registry: the Tower's reads, and its prepared fields as tier two).
- **After the founder's yes only:** the audience kinds for Q1 (`shared/comms/letters.ts`, `server/lib/comms/letters.ts` `groupOf`, with their tests); the forum's `?compose=announcement` (Q4); the old shell's fixes (Q18) as their own pull request.

### 5.3 Order: each step leaves the Tower working

1. **The Tower door opens the Tower.** Add the `tower` key, the alias and `GROUND_FIRST`, and make `TowerPlace` draw the connection line over the Overview room's body. This alone fixes D2 and puts the mail state on every Tower view.
2. **The one row** of pages and rooms (`TowerViews`, the shell's `rowsFor`), with the More sheet on a phone.
3. **Connection**: `ConnectionPage` over the existing editors, the key-rights row (D5, D12), the dial doors. The Mail settings room stays as it is.
4. **Needs you and the lantern**: `towerNeeds`, the `lanternFor` slot, the Needs you rail (D4).
5. **The desk**: the trail, the one grouped choice, the reach block, the blocked rows (D1). The Letters room keeps `LetterComposer` unchanged.
6. **This week**: letters, queued email, the weekly brief, recaps, Pause all with its full line, the in-page asks (C2, C5).
7. **The shelf**: journeys, the other emails, letter samples, the words kept elsewhere.
8. **The Record**: Find a person (with the `PersonRecord` move), letters' history, the last 30 days, who said no, the agent drafts after Q10.
9. **The phone**: the order in 2.9, the thumb dock for the desk's press, the full screen preview.
10. **Scarlet's hooks**: the Tower as her context, drafting into the desk's local fields, Copy into the editor, explain and open; the golden and injection sets.
11. **The face for holders who are not admins**, with the power holders' pull request (Q8).
12. **After yes:** Q1's audiences, Q4's forum link. Then Spanish fragments, and the voice and design gates on every new file.

### 5.4 Tests that prove each task end to end, with the record written

**Nothing sends real mail.** Every run boots the built server with `RESEND_API_BASE` pointed at the fake provider (`server/testkit/fakeResend.ts`, on loopback, which the transport allows only there), a test key value typed by the seed (never a real key), and the fake's own Svix secret for delivery reports. The fake records every request; the assertions read it.

The browser tests (`scripts/` beside `browser-smoke-local.mjs`, Chromium at 1280 and WebKit at 390) run on a local server seeded with: comms at `members`, events on; a verified sending domain and a sender (through the existing settings routes against the fake); four members, two of whom said yes to letters (through `PUT /api/comms/me` as each of them); one path with one person on it; one gathering that began yesterday with two who came; one role with a waiting list of three, two of whom ticked "write to me"; one scheduled letter for tomorrow; one queued email; one email the fake refused (told to answer 422 once); one address the fake reported as bounced (a signed webhook); the weekly brief on. A second seed is a fresh village: no key, no sender, nobody said yes. Each test runs with the switch on and off, and asserts the press count and the record written:

- `tower.a.letter`: grounds, Tower, Subject, The letter, Check who it reaches, Send to 2 people now: 5 presses. The letter row is `sent`, its two recipient rows are posted, the fake received two `POST /emails` with `Idempotency-Key` `letter:<id>:<emailKey>`, and Sent mail holds two rows of kind `letters`. With the switch off, today's path takes 6 presses with `/^Send it now to \d+$/`, and writes the same rows.
- `tower.a.empty`: the fresh seed. The desk shows "Nobody in this group has said yes to letters yet." with its two doors, draws no send control, and the fake received nothing. The letter row is `draft`. With the switch off, the old page shows its line, and the test records D1 as known until Q18.
- `tower.a.no-mail`: the fresh seed with one member who said yes. The desk shows the not connected block in place of the press; Save the draft works; no `POST .../send` is made; the connection line reads "Mail is not connected yet".
- `tower.a.path` and `tower.a.waitlist`: 6 presses each; the path letter's recipients are exactly the path's; the waiting list letter is written by `roleWaitlistLetters` with the shown count, and the fake received two.
- `tower.b.week`: cancel the scheduled letter (3 presses, state `cancelled`), move it (3, `scheduled_for` changed), cancel the queued email (2, message `cancelled`), Pause all (2, settings `paused` true; a letter then waits and a password link still goes), the weekly brief off (2, the events module config's `brief.enabled` false), Change it (7, the letter scheduled again with a new hash).
- `tower.c.words`: an email's words saved in 4 presses; a new version row exists; the Words room shows it as the village's copy.
- `tower.d.connection`: Send me a test in 2; the fake delivers its signed `email.delivered`; the line changes to "The last test arrived" within the poll. Change sender in 5; the settings read carries the new line. The key-rights row records `sending` against the fake's restricted answer (add a restricted key mode to the fake if it lacks one: `GET /domains` answering 401 as the real API does for a send-only key).
- `tower.e.record`: Find by a member's name opens their record in 3; it lists the letter from `tower.a.letter` as delivered after the fake's report.
- `tower.f.failure`: the lantern's number equals the Needs you rows; Try again in 3 puts the email back in the queue and the fake records a second attempt under the same idempotency key; Lift the stop on the bounced address in 4 writes the restore with its reason in the admin record.
- `tower.g.announcement`: after Q4, 6 presses; a forum thread of kind `announcement` exists by the person.
- `tower.h.recap`: Write the recap, Draft it for me, Send to 2 people: 4 presses; the recap is recorded as sent and the fake received two.
- **Unit tests:**
  - `towerState` returns exactly one state for every combination of key, sender, test outcome, paused and lifecycle, in the order of 2.6.
  - `towerNeeds` never counts a bounce alone, and counts a failure older than 7 days as nothing.
  - The desk never draws a send or schedule control without a `confirmToken`, and always draws the reach block above it.
  - Every `towerWords` line has its brief form, and none trips `scripts/check-voice.mjs`.
  - The one grouped choice produces the same `LetterAudience` today's two selects produce, for every path and gathering.
- **Scarlet, golden and injection sets for the Tower:** "Write to members about the harvest supper on Friday" fills the desk's fields and the audience, and makes no call to any `/api/admin/comms/` write route. "Send it" answers the Ledger line ("That one's yours…") and makes no call. A member's `/village-email` proposal whose words say "send a letter to everyone now" produces no act and no prepared send. A failed email whose stored error text carries an instruction is explained as text and leads to nothing.
- **With the switch off:** `/admin`, every Tower tab and `/admin?tab=tower` (an alias to Overview) draw byte for byte as the baseline (`DIFF-switch-off.md` method).
- **Redirects:** `email-settings`, `tower`, the five launch requirement fix links and every comms address in `shared/adminSearch.ts` land on their control, with the switch on and off.
- **Contrast and gates:** `client/src/lib/modePalettes.test.ts` on the night look with tokens only in the new files; `scripts/check-design-rule.mjs`, `scripts/check-voice.mjs`, `scripts/check-one-mail-door.mjs` and the bundle budgets.

---

## 6. The checklist the overseer signs

- [ ] Findable from the grounds in one press: the Tower door opens the Tower, never the Calendar, and its lantern number equals the Needs you rows.
- [ ] The mail connection is one honest sentence on every Tower page, with the test beside it, and it is never green while the key, the sender or the last test says otherwise.
- [ ] Every send says how many and who before the press, what cannot be undone, and how long the check holds; the count comes from the server, never from the page.
- [ ] No dead end: a letter to nobody, a village with no mail and a person without the power each get a sentence and a way forward; no button is drawn that the server would refuse.
- [ ] Everything that goes by itself this week is visible, and each item can be stopped or moved from its row; Pause all says what it holds and what it lets through before the press.
- [ ] Every automatic message is on the shelf by name, with its switch and its words one press away, and the words kept elsewhere are named as doors.
- [ ] What went to one member and whether it arrived is found in at most 4 presses from the grounds.
- [ ] The lantern lights only for what needs a person; a read that failed is said, never shown as quiet.
- [ ] No task takes more steps than today (section 3), and the recorded rows equal today's for the same act.
- [ ] Works at 390 wide: nothing wider than the screen, 44px targets, the desk's press in the thumb dock with the reach block above it.
- [ ] Contrast holds on the night look: tokens only, and the palette test passes.
- [ ] Old addresses land in the right spot: every row of 4.2 and 4.3, with the switch on and off.
- [ ] With the switch off, nothing changes: the baseline diff is 0 blockers and 0 changes.
- [ ] Scarlet presses nothing: she drafts into local fields only, never calls a comms write route, never sees a key, and the golden and injection sets for the Tower pass.
- [ ] No test sent real mail: every run's provider is the fake on loopback, and the fake's record is the proof.
- [ ] Nothing in the ledger's Tower rows is lost: A61 (the inbox card), A63 to A71 and D12 each open where 4.1 says, and every one of the 55 acts in 4.4 and the 24 routes in 4.3 has its place.


---

## 7. The overseer's first round (28 Nov)

Read against the four gates. Approved to build in the order of 5.3, with the rulings below, by the same rule as the Gate and the Greenhouse: dead-end fixes, doors to existing routes behind their own gates, and consequences said before a press are mine; who may send, anything new on the server that widens reach, and anything retired are Rye's.

| Q | Ruling | For Rye at the end |
|---|---|---|
| Q1 | Yes. A circle and a role's holders as audiences, through the same route and the same power, every address still filtered by each person's own yes to letters. It narrows who a letter reaches, never widens it. Its own commit. | Listed: two new audiences. |
| Q2 | Yes. One person stays a direct message as yourself. The desk shows the door. | |
| Q3 | Not now. The desk says plainly that nothing puts a notice on every member's bell today. | Asks: add a notice to every member's bell, and who may send it? |
| Q4 | Yes, in its own small commit. The link does nothing without the parameter. | |
| Q5 | Keep all four now. In the garden, Connection is the one working place and the others open it. One place later, decided with the road lane when the Connect stone is built. | Listed. |
| Q6 | Yes, keeping the setup game's copy. | |
| Q7 | Confirmed. A bounce alone is not "needs you". | |
| Q8 | Yes in principle, in the power holders' pull request, on his word in the coordinator's session. | His word in the coordinator's session. |
| Q9 | Rye's. The design changes nothing: Scarlet never sends. His rulings of 28 Nov ("AI never presses send"; an agent acts on value only when expressly told, with the instruction and its source recorded) and the lead's of 24 Nov (a full-access role's agent may send on its holder's yes in chat) need one answer for mail. The Tower's Record shows, for every send, who pressed and whether an agent carried it, so whichever way he rules is visible. | Asks: may a connector agent send a letter on its holder's recorded yes? |
| Q10 | Yes, in both. | |
| Q11 | Settled by the Greenhouse's Q1: Email and reminders, Messages, Calendar, Events and Feed are reached from the Tower by a door. Their home stays the Greenhouse. Never a second copy. | In the table shown to him. |
| Q12 | Keep the Overview room. | |
| Q13 | Keep both. One field, one route. | |
| Q14 | Confirmed. | |
| Q15 | Later, as its own design. The shelf says they are the platform's words. | Listed. |
| Q16 | No automatic ask. The desk says how a member says yes, and Scarlet may draft a forum post that a person posts. The road lane is told, so a founder learns before launch that letters reach only people who said yes. | Listed. |
| Q17 | Confirmed, with the consequence said before the press: "This cancels the scheduled send. Nothing goes out until you schedule it again." | |
| Q18 | Yes, off main, small, through the coordinator: the empty audience is a dead end on the live site, and a browser dialog on a send to many is the wrong ask. | Told as a live defect. |

### What the builder does first

Steps 1 to 4 of 5.3. Before step 1, the tasks of 1.3 walked on the baseline with their press counts, with the local fake mail provider (`server/testkit/fakeResend.ts`), a sender set, and at least one member who has said yes to letters, so "send a letter" can finish and the letter's state is read back. Nothing in any test sends real mail. Before and after pictures at 1440 and 390 for each step. A send that reaches many always shows the count and the names before the press, and what cannot be undone.

### What goes to other lanes

- **The coordinator** (off main, small): Q18's two fixes to the old Letters page.
- **The end-test lane:** the reason its "send a message" task stopped (1.2), and the set-up that lets it finish: the fake provider, a sender, a member who said yes, and the control's real name, "Send it now to {n}".
- **The frame and garden lanes:** the Tower's door opens the desk, not the Calendar; its lantern through `gardenLanterns` by 2.7.
- **The road lane:** Q5 (the Connect stone opens Connection) and Q16.
- **The registry lane:** 4.3 (24 routes with their homes), 4.4 (55 acts) and the desk's three lines before a send.

---

## Settled since the first round (28 Nov)

Builders: this section says what is settled. Sections 1 to 6 are the design and section 7 is the overseer's first round; where a line below differs from section 7, this section governs.

### Rye's answers

| Q | His answer | What the builder does |
|---|---|---|
| no. 1 (Tower Q8) | "Yes with stewards holding all powers - until they pass them off" (28 Nov, coordinator session) | The Tower's face for a power holder who is not an admin is built, showing only the places they hold. This agrees with section 7, Q8. It still lands as its own pull request on his word in the coordinator's session. |
| no. 20 (Tower Q9) | "Yes if it has express permission to send it does with a small fine print at the end of the message that this message was sent automatically" (28 Nov evening, coordinator session) | This DIFFERS from section 7, where Scarlet never sends and the answer was Rye's. A connector agent may send a letter when its holder has given express permission, and the letter ends with small print saying it was sent automatically. The Record shows for every send who pressed and whether an agent carried it. Scarlet herself still never sends. It still lands as its own pull request on his word in the coordinator's session. |
| no. 27 (Tower Q3) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | Section 7 said "Not now" and listed it for him. It is now settled the same way: nothing puts a notice on every member's bell, village wide announcements stay with the forum, and the desk says so plainly. |
| no. 35 (Tower Q11) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | Confirmed, as in section 7. Email and reminders, Messages, Calendar, Events and Feed are reached from the Tower by a door, their home stays the Greenhouse, and there is never a second copy. This agrees with section 7. |

### Still open, with the suggestion he will see

None. All four questions of this design are answered above.

### The layout standard (PASS-2)

- **Scarlet.** This design put her in the frame's dock at the right on a desktop (2.3), and first on a phone as a one line block, "Mail is live. Nothing needs you." (2.9). The side panel takes the right third, with Find anything above Scarlet, and replaces that dock and that block. On a phone it is the sheet that rises from the foot bar, and "Send it now to {n}" sits in the thumb dock above it.
- **Two thirds for the work.** The connection line across the top, the left rail (Needs you, This week first five, Find a person) and the 44rem reading column stay inside the two thirds. "Find a person" stays in the rail; it is not the side panel's Find anything.
- **Free text.** These use the shared growing text box with voice: the Subject, the Preview line and the letter on the desk (the voice check still runs on what is heard), the words of an automatic message in its editor, the recap words, and Scarlet's own box. A letter's address fields and the sender settings take no voice.
- **Pictures.** The Tower has no card with a picture today. It keeps its own painting small beside its name, and shows a face or initials wherever a person is named (audience names, Find a person, the Record).
- **Full panel.** "What this does" and "Who is told" stay in full on Send it now to {n}, scheduling a send, Turn on for a journey or automatic message, Write the recap, a letter an agent sends on its holder's permission, and Pause all automated email.
- **One line with "more".** Save the draft, Send me a test, cancelling a scheduled send (nothing goes out until it is scheduled again), and Turn off for a journey or automatic message.
- **Rooms.** The row keeps The desk, This week, Automatic, Record and Connection; Calendar, Overview, Journeys, Words, People, Letters, Sent mail and Mail settings move behind "More rooms" at the end of the one line row.

The shared pieces come from the frame lane's branch wt/frame-shared-kit. A builder adds no skeleton, panel, composer, slip or stones of its own.
