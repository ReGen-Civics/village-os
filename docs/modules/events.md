# Module: Events (0059) — the village calendar

Provenance: platform

**Gatherings with a time, a place, a capacity and an RSVP. Other surfaces read
it: the Living Map lights the building something is happening in.**

Written as-built, 2026-08-08. Where this file and the code disagree, the code
wins and this file is stale.

## Why it is a module and not a link

`brand.project.eventsUrl` pointed somewhere else and `/seasonal-festivals` was
prose. Nothing could answer "what is on this week", nothing knew who was
coming, and the map had no way to know a building was busy. The call: events
are their own module, and the foundation other surfaces read.

## Naming, so nobody trips

The module id is `events` and the tables are `events` and `event_rsvps`.
The CODE is called **gatherings** (`server/lib/gatherings.ts`,
`shared/gatherings.ts`), because `server/lib/events.ts` is already the
platform's event SPINE (`recordEvent`, the one way into `health_events`) and
two unrelated things called `events` is a mistake waiting for a tired import.

## Data model

`events` — schema.org/Event shaped on purpose, near enough to emit JSON-LD with
no translation layer (`toSchemaOrg`, `shared/gatherings.ts`).

| column | notes |
|---|---|
| `starts_at`, `ends_at` | **datetime, not timestamp.** MySQL gives the first timestamp column an implicit `ON UPDATE CURRENT_TIMESTAMP`, which would move an event's start date every time anyone edited its description. `ends_at` NULL means the village did not say. |
| `structure_keys` | JSON array. The map's multi-address: a festival occupies the greenhouse AND the commons, and neither is the real one. |
| `capacity` | NULL is uncapped. **0 is a real answer meaning nobody.** Every reader tests `=== null`, never falsiness. |
| `status` | `draft` is ours and never leaves the admin surface; `scheduled`/`cancelled`/`postponed` map straight to schema.org `eventStatus`. Enums are ordinal, so new states go on the END. |
| `visit_type_id` | Nullable and unconstrained: stays ships off, and an event must not depend on a module being on. |

`event_rsvps` — one row per person per gathering (`UNIQUE (event_id, user_id)`),
so changing your mind UPDATEs and counting "going" is a plain COUNT.
`idempotency_key` is **NOT NULL**: MySQL UNIQUE indexes exempt NULLs, so a
nullable dedupe column would read as protection and prevent nothing.

## The one thing to not get wrong

**Capacity is enforced inside the transaction.** `rsvp()` takes
`SELECT ... FOR UPDATE` on the gathering row, then counts, then writes. Reading
a count in the route, deciding, and writing later is check-then-act: two people
answering the last seat both read 9 of 10 and both get in. This codebase has
already paid for that bug twice, in swap caps and in the per-cycle mint cap.

Only a NEW `going` consumes a seat. Someone already counted who re-confirms is
not a second body in the room, and withdrawing frees the seat because the count
is derived rather than a counter somebody has to remember to decrement.

## Gate and capabilities

Both prefixes mount behind `requireModule("events")`, admin included. There is
no settlement webhook and no value in flight, so nothing needs to stay mounted
while the module is off.

- `event.rsvp` — stage floor `guest`. Any account can say it is coming.
- `event.manage` — **not in `STAGE_UNLOCKS`**, deliberately. Putting something
  on the village calendar is an appointment, granted by a role or a badge,
  never reached by climbing.

## Game variables (all three are read)

`events.rsvp_enabled` gates the RSVP route. `events.upcoming_days` and
`events.past_visible_days` bound the list query, two-sided on purpose: a
calendar that drops a gathering the moment it starts tells somebody standing
at the door that nothing is happening.

## Privacy

An RSVP names a person and says where they will be on a given evening, so it
records to the spine with `audience: "admin"`. The gathering is public news;
who is attending is not. Creating one records as `public` unless it is a draft.

## What the map reads

`GET /api/events/by-structure` returns one entry per structure key with the
soonest gathering and its `daysUntil`. Registered ABOVE `/api/events/:id`,
because Express matches in order and would otherwise read `by-structure` as an
id. `daysUntil` is computed in `shared/gatherings.ts` and never in SQL, so the
server, the client and the map cannot drift.

## Prior art

The data model is read from **Gancio** (lean title/when/place core),
**Mobilizon** (participant roles, capacity options) and **Hi.Events** (RSVP as
its own row), plus **schema.org/Event** for portability. All three are AGPL, so
no code is copied: what is borrowed is the shape of the problem.

## The admin surface

Admin → The Game → **Gatherings** (`client/src/components/EventsAdminPanel.tsx`,
self-contained, mounted in one line). Create and edit, publish a draft, cancel
a scheduled gathering, delete, and read the answer list.

Admin tabs in this app are NOT filtered by module lifecycle: the nav is a flat
list and the API 404s instead, which is how every other module tab behaves. So
the panel handles the off state in words, because hiding the tab would leave a
founder hunting for a calendar that used to be there.

The answer list joins `users` with a LEFT JOIN so an answer from a member who
has since deleted their account still counts toward the room, and renders as a
tombstone. It carries names and never emails: an organiser needs to know who is
coming, and a downloadable address list is a different feature with its own
consent question.

## Not built (as of 0059)

No recurrence (`RRULE`), no ActivityPub federation, no per-event visibility
beyond `draft`, no waitlist when a gathering fills, and no ticketing or
payments. `is_example` rides on the table but `EXAMPLE_TABLES` is untouched, so
the standing-examples machinery does not retire these rows. Recurrence and the
waitlist have since been built: see the sections below.

## Rhythms by weekday of the month

A rhythm lives in the `recurrence` JSON column (`Recurrence`,
`shared/gatherings.ts`) and is expanded on read by `expandOccurrences`
(`server/lib/calendar.ts`). Monthly comes in two shapes: `byMonthDay` (the 15th)
and `byNthWeekday: { nth, weekday }` (the first Friday). `nth` is 1 to 4 or -1
for the last; there is no 5. The nth weekday is worked out on the village's
civil year and month (`nthWeekdayDay`), so the zone only enters when the wall
time becomes an instant: an evening first Friday in Costa Rica keeps its Friday
date when UTC has already turned to Saturday, and a fork in a daylight-saving
zone keeps its wall-clock time across the change. The feed writes it as
`FREQ=MONTHLY;BYDAY=1FR` (or `-1FR`), and excludes a base start the rule would
not produce, since RFC 5545 leaves that undefined and the village calendar never
shows it. No migration: the shape is new JSON in an existing column. A release
older than this one reads it as no rhythm and shows only the base date.

The organiser picks it from the admin form's Repeats list, which offers the
weekday rules the start's date answers to. A proposed event (a `setting`
proposal to `POST /api/admin/events`) carries the same `recurrence` object
through unchanged.

## The community half (0088, round 4 lane L5b)

The calendar grew its community features on top of the one-table core (0085):

**The waitlist.** A full gathering takes a queue instead of a shrug.
`POST /api/events/:id/waitlist` joins only when the room is genuinely full,
measured under the same `FOR UPDATE` lock on the events row that `rsvp()`
takes, and promotion runs INSIDE whichever transaction frees a seat (an
answer moving off `going`, a withdrawn answer in the now-transactional
`withdrawRsvp`, a raised capacity in `updateGathering`, or a gathering put on the
calendar there from a draft or from cancelled). Those last two serve the evenings
still ahead, and a postponed one-off whatever date it has. Oldest first, no
priority for anyone, `promoted_at` stamped once, and the person is told
through a notification sink that fires only after commit
(`server/lib/calendarCommunity.ts`). Rejoining after leaving goes to the
back of the line.

**Slots.** A gathering declares what it needs (a dish, a ride, childcare,
setup crew; `event_slots`, kinds in `shared/gatherings.ts`). Whoever holds
`event.manage` writes them in the admin panel; members going sign up under
`FOR UPDATE` on the slot row so the cap holds. Counts travel to anyone who
may see the event; names only to a viewer whose own answer is `going` or to
the crew. Never emailed.

**Meet-me windows.** `kind = 'meet-me'`: a member says when and where they
are findable, on the village layer or their own private one, seven open
windows at most, one new one an hour. L7's introductions read them through
`listCalendarItems({ kinds: ["meet-me"] })`.

**Layers in the UI.** Week and month views carry layer chips (a display
filter over what the server already decided; the client never filters FOR
privacy) and per-item pills. A member posts to their own private layer live,
or asks for the public calendar, which saves as a draft the crew approves in
the admin panel. `/api/events/mine` shows the author where their request
stands.

**Who is here.** `GET /api/events/who-is-here` folds stays into the week
view's band: arrivals from `arrive_on`, here-now from `status = 'active'`,
departures only from `status = 'ended'` and the row's own `updated_at`
(stays has no departure date and the band does not invent one). Names at the
`map.viewPeople` tier; counts, with no name or id key at all, below it. 404
while stays is off.

**Print.** The month grid and the year wheel print through one sheet
(`client/src/components/calendar/print.css`): chrome stripped, light
background, the zone and both month names in the header.

**The weekly brief.** Once a week, on an admin-chosen evening in village
time (Sunday 18:00 by default, `module_settings.config` under
`events.brief`), every member gets one digest: arrivals and departures,
meals and gatherings, moon and season marks, open seats, new quests
(`quests.created_at`, added in 0088; older rows stay NULL and are never
called new), and opportunities once L7 wires
`setOpportunitiesProvider(opportunitiesForBrief)` in
`server/lib/calendarBrief.ts`. The whole thing is a template
(`renderWeeklyBrief` in `assistantTemplates.ts`) over readers the village
already has: NO model call, no `assistant_usage` row, no `assistant-day:`
bucket, and the test in `server/lib/calendarBrief.test.ts` holds that line.
Delivery is `runWeeklyBrief` in `notify.ts`: an in-app row (dedupe
`brief:<week>:<user>`, so the evening's later ticks send nothing), an email
with the full HTML for those the daily cap and their prefs allow, and one
`enqueueAgentDelivery(..., { kind: "weekly_digest" })` per member whose
agent listens, every non-ok reason tolerated in silence. Each member's
opt-out is `notify.weeklyBrief` on their profile prefs, switchable inside
the brief panel at `/events?brief=`.

## Seat fees (0092)

A gathering can ask for the village's own credits. `events.seat_price` and
`events.seat_token` on the row; 0 is free and is what every gathering is
until a host prices one. Only a credit-kind platform token can be a price:
recognition is refused by name at the validator, the same separation the
cycle pool's guard enforces at close.

**A PLACE is charged, and a place is a seat OR a queue position.**
`promoteWaitlist` writes a `going` answer with nobody present to agree to a
charge, and it runs inside a transaction that cannot post to the ledger. So
the fee is taken when somebody takes a place, promotion moves no money
because the money is already held, and it comes back whole if the place
never becomes a seat. After a draft or a calling-off the fees have gone back, and
a place that stands through it carries none.

**One person, one evening, one place, one fee.** Somebody can have a seat and a
live place in the line for the same evening: they were waiting, room opened, and
they said yes before the line was served. There is one charge, and it stays while
they have either. Leaving the line keeps the seat and its fee. Giving the seat up
serves the line: it can seat the same person again, or they go on waiting, and the
fee stays with that place. The press that leaves them with neither returns it. At a
gathering that is called off or back to draft, taking the answer back or leaving the
line returns a fee that is still held, whichever of the two is left.
Taking an answer back, answering maybe or declined, and leaving the line all ask
the same question, `releaseChargeWithoutPlace` (`server/lib/eventSeats.ts`), under
the locks they hold. A yes leaves the person's place in the line as it is, so the
line, its count and its notices go by the line alone; when their turn comes the
place is spent and nobody is told anything. The settlement reads the same rule: a
seat on an evening that was held is a used place, with or without a place in the
line beside it, and its fee is kept once.

**The order is the seat first, then the fee**, the same shape the library's
borrow path uses. `postTransfer` owns its own transaction and cannot join the
one holding the events-row lock, so the seat commits, the fee posts, and a
refused fee COMPENSATES by handing the seat straight back. Charging first
would leave a crash between the two with a member paid for a seat they do not
have; this way a crash leaves a free seat, which somebody can see and fix.

**A refused fee leaves the member's answer as it was before the call.** When
the balance does not cover the fee (`unpaid`) or the price is another one
(`price_changed`), an earlier maybe or declined stands with its own key and
time, and where there was no answer there is no row (`putAnswerBack`,
`server/lib/gatherings.ts`). The seat goes back under the gathering's row lock
and the queue is served in the same transaction; a member who is first in that
queue is given the seat and hears that they are going. Comms is told the answer
that stands, which sends no email and ends an enrolment a second yes may have
started. A charge that throws is handed back the same way: it is ended, and its
fee goes back when the ledger holds one, in that call or on the settlement's next
run. This holds at every door, since every door goes through `rsvp()`.

**One person's presses at one gathering are decided one at a time.** Every door
answers through `rsvpInTurn` and joins the line through `joinWaitlistInTurn`
(`server/lib/inTurn.ts`): a second yes, from another page or another device,
waits until the first one's fee is decided. It then finds the place taken and
paid for, or asks for the fee itself and hears the same reason. Taking an answer
back and leaving the line wait the same way (`withdrawRsvpInTurn`,
`leaveWaitlistInTurn`), so what was pressed last is what stands. An assistant's
draft closes as confirmed once its answer stands (`confirmRsvpDraft`,
`server/lib/rsvpDraftPrice.ts`) and waits on after any other outcome. The turn is
kept in the village's one process, and costs a free gathering no query. During a
release two processes answer for a moment, and the row locks and the ledger keys
decide between them.

**"Join the line" gives back only what it put there.** When the fee for a queue
place is refused, or the charge throws, `joinWaitlist` takes back the position
this call took, under the gathering's row lock. Somebody who was already waiting
goes on waiting in the same position, and a place paid for by another call in
the meantime stands: its charge is held and its fee is in the ledger
(`giveQueuePlaceBack`). A charge that is held with no fee in the ledger ends with
the position, in one transaction, and a fee that arrives for it goes back. Somebody
who has a seat by then keeps the charge with the seat.

**A fee is kept only for a place that still stands.** Once the fee is posted,
`rsvp()` and `joinWaitlist` ask whether that payment's own charge still stands,
at its own sequence number, and the place with it (`keepFee`,
`server/lib/calendarCommunity.ts`). When the place was given up, or the
gathering called off, while the fee was on its way, that very fee goes back, by
the key and the amount it was claimed with, and the answer is `not_open`.
Somebody who gave the place up and took it again in that moment has one place
and one fee, and both answers say where they stand: going, or waiting and in
which position. The same holds when the seat went and a place in the line is left,
or the line gave the seat back: the fee stays with that place, the answer is read
again (`answerNow`), and it says `full` or going. Giving the last place up ends its
charge in the same transaction (`releaseChargeWithoutPlace`), so the next yes is
asked for a fee of its own. A refund is
paid only for a fee whose pay leg is in the ledger, because escrow holds
everybody's fees together.

**Every exit refunds, idempotently at two layers.** An atomic claim on
`event_seat_charges` decides the terminal exactly once; the keyed ledger leg
posts whether or not this caller won the claim, because the loser's job is to
finish a winner that may have crashed in between. So a retried cancel refunds
once, and a refund that stopped part way is completed by the next attempt: the
same press again, the gathering called off or removed again, the next yes to
it (`finishRefund` and `refundAllPlaces`, `server/lib/eventSeats.ts`), or the
`seat-fee-settle` job. Taking an answer back, answering maybe or "can't make it",
and leaving the line end a charge that is held when this person has neither a seat
nor a live place in the line after the press, and its fee goes back, also when
there was no place to give up. Only a press does that. The settlement keeps the
fee of a used place whose answer is gone, as somebody who left the village leaves
it, and once the evening is over the "can't make it" in a letter leaves such a fee to the settlement too.
Giving the last place up by withdrawing, by answering anything other than `going`
or by leaving the queue, the gathering being cancelled, and the gathering being taken back to draft all
come through it. `deleteGathering` closes the gathering under its row lock
(`closeGathering`), as a draft, so no new answer is taken, it is off the calendar,
and the people who said yes can still be told. Then it refunds, and deletes the
rows last. It drops a charge row once the ledger holds its refund or its keep leg.
Every other row stays. A fee that arrives after that is returned by the call that
posted it, or by the settlement job, which also tries again a refund the ledger
refused, and the failed-actions report goes on naming a kept fee whose transfer is
not in the ledger. Everybody who said yes is written to from their journey
(`enrollmentsOfRemoved`, `server/repos/eventComms.ts`), also when its last reminder
has gone or reminders are off, and when the journeys' own run looks at it while the
gathering is being removed or right after. Somebody who takes a yes back leaves the
journey, a finished one included, and is not written to. The letter names the
time, the title and the place its journey was last told. When a time vote moves the gathering, the
journeys take the new time, finished ones included, and no letter goes out for that
(`refreshToldTime`, `server/lib/comms/eventEmails.ts`).

**A removal that stops part way leaves a draft, and doing it again finishes it.**
The server logs the gathering's id. Admin, Calendar reads its list again after a
Delete that did not go through. When the removal stopped part way and the row says
draft, it says so and that the gathering can be deleted again. When the gathering is
gone from the list, it says Deleted. While a gathering is a draft its journeys send
nothing and everybody stays on them (`waitsForDraft`,
`server/lib/comms/journeys.ts`), looked at every fifteen minutes, so the letter that
it is off still reaches them. They can give their seat back from a letter meanwhile.
Once it is back on the calendar, as scheduled or postponed, `updateGathering` serves
the line on every evening still ahead, as it does after a raised capacity
(`promoteForCapacityChange`), with the same notice. Put back as scheduled, the next
run plans everybody again (`onGatheringPublished`): a reminder goes while it is
still in time, six hours after its moment for the day before and one hour for the
two hours before, and is left out after that. A draft's journeys end when its evening is over and nothing on the plan
is ahead. The same holds for a gathering a host takes back to draft.

**Somebody who leaves the village gets back the fee of every place they have not
used.** `releasePlacesOf` (`server/lib/calendarCommunity.ts`) returns the fees,
gives up the places, the line before the answers, and reads the fees again on the
same clock until it finds no answer and no place in the line, so one that was on its
way is returned as well.
A fee on an evening that is over waits for the settlement only when the place was
used: a place still in the line, an evening called off and a gathering that is
gone give theirs back.

Money rests in `sys:event-escrow`, which is NOT a faucet, so a refund can only
ever pay out what somebody paid in. `seatEscrowDrift` compares that account
against the sum of open charges and rides in the admin reconciliation payload:
conservation alone cannot see a fee charged and never recorded, because that
still sums to zero. Held fees are open state, so `openStateCheck` refuses to
switch the module off over them. A gathering that HAPPENED releases its fees
to `sys:treasury` on the `seat-fee-settle` job, a day after its end time. The
job keeps a fee only when its own pay leg is in the ledger, and only while the
charge has not gone back to its member. It also ends a charge still held at a
gathering that has been removed, and returns the fee when it arrived. And it
finishes every refund that stopped part way: a charge that says `released`, whose
pay leg is in the ledger and whose refund and keep legs are not. Those charges are
read in pages of 200 by primary key, one pass over the table for each run, and each
page asks the ledger once, by key. No exit refunds a charge whose keep leg is in
the ledger (`refundPlace`). A refund that does not go through is counted in the
job's result.

**The Living Map one-tap promise refuses a priced gathering.** The calendar
card carries `seatPrice`, and the agent surface names the price in the echo its
member says yes to. The card an assistant's draft waits on names the price
before you say yes. A lantern is one tap on a building with no price near it.
It answers `paid` with the way to the calendar, also when the price is saved
while the tap is being answered.

**An agent's echo names the price.** `POST /api/agent/v1/events/:id/rsvp`
answers first with an echo and a confirm token (`server/lib/agentRsvpEcho.ts`).
When the answer would take a fee from this member, the echo carries
`seatPrice`, `seatToken`, `seatTokenName` and `priceSentence` (from
`shared/seatPriceWords.ts`), and it carries none of them when nothing would be
taken: a free gathering, a place already held, a queue position already paid
for, or an answer other than `going`. The yes is for that price. A gathering
that gets a price, or another one, before the yes answers `409 price_changed`,
writes nothing, and the member is asked again.

**An assistant's draft names it too, by the same function.**
`GET /api/agent/drafts` gives a waiting RSVP draft a `price` with those four
fields when its yes would take a fee from this member
(`server/lib/rsvpDraftPrice.ts`). The card shows the sentence, and
`POST /api/agent/drafts/:id/confirm` is sent the `price` back. Another amount
or token, or a fee when no price was sent, answers 409 with the reason
`price_changed`: nothing is taken, the draft waits on, and the card reads it
again. A companion's card carries the same `price`. On a draft that says maybe
or declined it reads "If you answer going, the price is 12 Credits.", because
the answer can be changed there.

**The price somebody agreed to is the price charged.** `rsvp()` and
`joinWaitlist` take an optional `agreed` price and hand it to
`chargeForPlace`: the amount and token the person was shown, or `null` when they
were shown none. An agent's echo, a draft, the calendar page and its queue button
(`seatPrice` and `seatToken` in the request) pass it. The map, a guest's seat and
the one-press links in emails ask for a free place (`null`), and so do the circle
and session cards (`seatPrice: 0`).
The comparison runs in the transaction that writes the charge row, with the
gathering's row locked, so a host's save either lands first and is compared, or
waits until the amount is decided. When the two differ nothing is charged, no
place is taken and the caller hears `price_changed`. A place already paid for
takes nothing, so it is never compared. A request that names no price is charged
what the gathering asks.
