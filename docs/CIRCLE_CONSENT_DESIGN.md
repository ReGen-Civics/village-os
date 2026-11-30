# Circle consent between meetings: design note

Status: design, for the coordinator's read before any code lands (30 Nov 2026).
Asked for by the lead on 30 Nov 2026: a shared place in the game to send a
proposal to the anchor circle for consent, track it, comment on it and answer it,
with a good experience before anything binds.

The village's own process, as the lead shared it: between meetings a role posts a
proposal and sends the link. Members have 48 hours to consent, advise, object or
ask for a call (asking pauses the clock). Silence counts only if the message
reached you. Anything irreversible, money, legal, children's safety or new data
access always needs a clear yes.

This note names roles, never people. The first village's anchor circle is the one
it marks as anchor in the org chart; nothing in code names it.

## 1. What it reuses, and what is new

It is one more kind of decision on the decision board. It is not a second system.

| Need | Existing piece reused | Where |
|---|---|---|
| Which circle is asked | the circle the village marks as anchor (`circles.is_anchor`), falling back to the coordinating circle | `anchorCircleIdOf` in `server/repos/applicationReview.ts`, `anchorCircleId` in `shared/circlePicker.ts` |
| Who is asked | live member holders of that circle's seats | `holdersInCircles` in `server/repos/roleProposals.ts`, plus two filters it lacks today: agent seatings out (`is_agent = 0`) and lapsed terms out (`isLapsed` in `server/lib/orgChart.ts`) |
| The ask pattern | circle consent on role proposals: one ask row per holder, a closing time, an objection that reaches the circle's next meeting | `role_proposal_asks` (0276), `shared/roleProposalConsent.ts`, `openConsentRound` in `server/lib/applicationReview.ts` |
| Bell notice | the notification spine, one stable dedupe key per (proposal, round, person) | `notify` / `insertNotification` in `server/lib/notify.ts` |
| Email | the same notice's email through the post office, keyed `notify:<notificationId>` | `maybeEmailImmediate`, `server/lib/comms/postOffice.ts` |
| A task in the profile | the member's own list, `source = "consent"`, `external_id = <proposal>:<round>`, closed when they answer | `insertTask` in `server/repos/memberTasks.ts`; closer copied from `closeLibraryTask` |
| The board | `/governance/decisions`, a new "Asked of the circle" section beside the ballots, the same "waiting on you" first | `client/src/pages/Decisions.tsx` |
| Next meeting's agenda | the circle's agenda library, idempotent on source | `itemFromTension` in `server/lib/sessionLibrary.ts`, the way `runDecisionReviews` does it |
| Decision log | the circle's decision log, a `decision` entry in the circle's last closed session when one exists; the proposal row itself is the record either way | `insertEntry` / `lastTimeInCircle` in `server/repos/liveSessions.ts`, read by `circleDecisionLog` |
| Bridge to the Hub through Sera | the outbound outbox that already pushes to Sera, a new kind, keyed so a retry is one record | `member_task_outbox`, `enqueue` in `server/repos/memberTaskFeedback.ts`, `drainOutbox` in `server/lib/memberTaskBridge.ts` |
| Agents | the connector's two-call write with a confirm token, run as the person, dispatching to the person's own route | `ToolDef`, `mintConfirm` / `verifyConfirm` in `server/lib/agentMcp.ts` |
| Refusing agent accounts | `isAgentAccount`, and `person()` in `server/routes/agentConfirmations.ts` | |
| Dictation | the corner mic on every text box | `GrowingTextField` with `mic` |
| Jobs | the clock sweep and the digest | `registerJob` in `server/lib/scheduler.ts` |
| Trial mode | one boolean village dial | `shared/gameVariables.ts`, read with `boolVar` |

What is new: two tables (proposals and asks), one append-only timeline table,
one notice type, one task source, one outbox kind, one dial, three connector
tools. One migration (number to be claimed from the coordinator).

## 2. The proposal

Written by a member who holds a live seat, from two doors:

- the profile: "Send for consent" (the button reads the circle's own name, so on
  the first village it says "Send for Anchor Circle consent");
- the decision board, the same form.

Fields, each a growing text box with the mic: title, what, why, what changes.
Plus the clear-yes tags, any of: irreversible, money, legal, children's safety,
new data access. The proposer names which of their seats they propose from; the
record carries that role.

## 3. Who is asked, and "reached you"

Every live member holder of a seat in the anchor circle, the proposer excluded,
each person once however many seats they hold. Agent seatings are never asked.
The holders are read at send, and read again at each amendment.

Each asked person gets, in one step: a bell notice, its email, and a task in
their profile list.

**Reached** has one meaning, stored per ask as `reached_at`:

- the in-app notice row was written (the bell), AND
- the mail service accepted the email: the `comms_messages` row keyed
  `notify:<notificationId>` has `sent_at` set (status sent or delivered, not
  bounced).

Whether an email was opened is never read. A person whose email preference
is off, who is over the daily cap, whose address bounced, or whose village has no
mail provider is NOT reached, so their silence never counts, and the page says so
beside their row ("not reached, so silence does not count"). The new notice type
emails immediately and clears the daily cap, since a consent ask is time-bound.

## 4. Answers

| Answer | Needs | Effect |
|---|---|---|
| consent | nothing | a human yes |
| advise | a comment | a human yes with advice; does not block |
| object | a reason | blocks; opens the amend step for the proposer |
| ask for a call | optional note | pauses the clock for everyone until the call is marked held |

A person may change their answer while the round is open. Every answer and
comment shows on the proposal to everyone asked, and to the proposer. Anyone
asked may also comment without answering.

The call: the proposer or the person who asked marks it held; the clock resumes
with the time already used kept. Several calls asked at once pause once and
resume when the last is held.

## 5. The clock

48 hours of wall-clock time from send (the village said 48 hours, so this is
hours, not the 2 business days role proposals use). Stored as
`window_started_at`, `paused_since`, `paused_seconds`; the close is computed.
The length is a dial with 48 as its default.

An amendment (after an objection, or by the proposer's choice) starts a new
round: the text is replaced and kept in the timeline, every ask is opened again
with answers cleared, new notices and tasks are sent, and the 48 hours restart.

## 6. Outcomes

| Outcome | When |
|---|---|
| consented | the round closes with no open objection, and every asked person who did not say yes was silent AND reached AND the proposal carries no clear-yes tag. On a proposal its proposer marked **high priority**, at least one person must also have said yes. It also closes early, as consented, the moment everyone asked has said yes |
| objected | an objection stands when the round closes, or the proposer has not amended |
| amended | intermediate: a new round is open |
| withdrawn | the proposer withdrew it |
| lapsed | the round closed without settling: an unanswered person who was not reached, or any silence on a tagged proposal |

A consented outcome carries two counts kept apart: how many said yes, and how
many were counted by silence. A human yes is never shown as, or summed into, a
silence. On a tagged proposal the silence count is zero by construction: the
platform refuses to close it on silence.

Lapsed and objected proposals go onto the anchor circle's next meeting as an
agenda item (the circle's agenda library, keyed on the proposal and round so it
is added once).

Every outcome is written once, into:

1. the proposal row (`outcome`, `outcome_at`, `yes_count`, `silence_count`,
   `decided_words`, a sentence naming roles: "Consented on 3 Dec by the Anchor
   Circle: 5 said yes, 1 by silence");
2. the circle's decision log;
3. the Hub bridge outbox (section 8).

## 7. Trial mode

Dial `consent.trial`, boolean, default on. While on, everything runs (asks,
notices, tasks, answers, outcomes, agenda, outbox) and nothing binds: every
page and email says "Trial: nothing here binds yet", the outcome sentence starts
with "Trial:", and the bridge record carries `trial: true`. The lead turns it off
when the team is ready. Nothing in the platform acts on a consented outcome in
either mode; the outcome is the record a human acts on.

## 8. The Hub bridge

We do not write to Notion. We queue one record per (proposal, round, outcome).

- Outbox: `member_task_outbox`, new kind `consent_outcome`, `feedback_id`
  `cp:<proposalId>:<round>:<outcome>` (the table's unique key on
  `(feedback_id, kind)` makes it idempotent). The existing drain pushes it to Sera
  as a governance document, as `decision_record` does today.
- Pull route for the Hub's backend: `GET /api/consent/hub/outcomes?after=<cursor>`,
  bearer-authenticated with a key of its own (sealed slot `consent_hub_read_key`,
  separate from the Sera bridge's credential, so each can be turned off alone;
  the coordinator, 30 Nov 2026). It returns `{ records: [...], next }`, oldest
  first, each record carrying its `cursor`. The records are the timeline's
  `outcome` lines, which are never deleted, so a Hub that was offline for a
  month still reads everything (the outbox deletes sent rows after its
  retention period).

Record shape (version 1):

```json
{
  "schema": "village.consent_outcome.v1",
  "key": "cp:<proposalId>:<round>:<outcome>",
  "proposalId": "...",
  "round": 2,
  "circle": { "id": "...", "name": "Anchor Circle" },
  "proposerRole": "Operations Steward",
  "title": "...", "what": "...", "why": "...", "changes": "...",
  "clearYesTags": ["money"],
  "highPriority": false,
  "outcome": "consented | objected | withdrawn | lapsed",
  "counts": { "asked": 6, "humanYes": 5, "advised": 1, "bySilence": 1, "objected": 0, "notReached": 0 },
  "answersByRole": [{ "role": "Finance Steward", "answer": "advise", "comment": "..." }],
  "decidedWords": "...",
  "trial": true,
  "openedAt": "...", "closedAt": "...",
  "link": "/governance/consent/<proposalId>"
}
```

Roles, never names, per the lead's 2026-09-23 ruling on the Saberra boundary:
no user ids, no names, no addresses; free text passes the same contact strip the
bridge already applies. A person holding two anchor seats is listed once, under
the seat they answered from.

`humanYes` and `bySilence` are separate fields so the Hub never repeats the
finding that its "Confirmed" count mixes human confirmations with time-to-live
promotions.

## 9. Agents

The person's own agent (the connector, the person's token) gets three tools:

- `list_my_consent_asks` (read): open asks, closing time, answered or not;
- `read_consent_proposal` (read): the text, the timeline, the counts;
- `answer_consent_ask` (write): consent, advise, object or ask for a call, as the
  person, through the two-call confirm token. The first call answers nothing and
  shows what it would send; the second, after the person's yes, sends it.

The agent never answers on its own: no tool answers without the confirm token,
and the answer route records `by_agent = 1` so the timeline says "answered
through their assistant". Agent ACCOUNTS (`users.is_agent`) are refused at the
route, and are never asked. The answer route sits under `/api/consent`, outside
the connector's `ALWAYS_A_PERSON` paths, because the person's yes is the
confirm token.

Optional daily digest: one notice a day per person with open asks (dedupe key
per person per day), off by its own dial.

## 10. WhatsApp

A copy-link button composes "<title>: consent asked of the Anchor Circle by
<closing day>. <link>". No WhatsApp integration.

## 11. Data

```
consent_proposals   id, circle_id, proposer_user_id, proposer_role_id,
                    title, what_text, why_text, changes_text, clear_yes (json),
                    round, status, window_started_at, paused_since,
                    paused_seconds, outcome, outcome_at, yes_count,
                    silence_count, decided_words, trial, agenda_library_id,
                    created_at, updated_at
consent_asks        proposal_id, round, user_id, role_id, notification_id,
                    reached_at, answer, comment, answered_at, by_agent,
                    call_held_at   PK (proposal_id, round, user_id)
consent_events      id, proposal_id, round, user_id, role_id, kind, body,
                    by_agent, created_at   (the timeline, append-only)
```

Expand-only: three new tables, no change to an existing one. Erasure: a leaving
member's answers keep their role and lose their user id and words, as role
proposal asks do.

## 12. Module and gate

It lives in the governance module and mounts behind `requireModule("governance")`.
Sending needs a live seat (a fact read from the org chart, the way the role
proposals' circle is read). Answering needs an ask row. No new capability.

## 13. Pull requests

1. Server: migration, the pure contract (`shared/circleConsent.ts`: answers,
   clock, reached, outcome, words), the routes, the sweep job, the outbox kind
   and pull route, the registry words.
2. Client: the form on the profile and the board, the proposal page with the
   timeline and answers, the task, the trial banner, the copy-link button, the
   Spanish fragment.
3. Connector tools and the digest.

## 14. Answered by the coordinator (30 Nov 2026)

1. Migration 0452.
2. Silence from everyone, reached, consents by default (the lead, 30 Nov 2026:
   "option A that's the point - if it's set at 'high priority' then it's
   option B"). The proposer can mark a proposal high priority when sending,
   and then at least one person's yes is needed (`needsOneYes`, and the page
   says so). The clear-yes kinds still never close on silence. The Hub record
   carries `highPriority`.
3. The Hub's pull route has a key of its own, in the write-only secrets store.
