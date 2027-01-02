# Module: Camp (0477): a gathering its guests shape

Provenance: platform

**An invited gathering of several days. Guests open one private page, `/camp`, to say which days they
can come, see the schedule grow, offer sessions and write to the hosts. The team plans who to invite at
`/camp/admin`.**

Where this file and the code disagree, the code wins and this file is stale. The contract is
`shared/camp.ts`, the SQL `server/repos/camp.ts`, the views and the pass `server/lib/camp.ts`, the routes
`server/routes/camp.ts`.

## Setup

1. Seat somebody who holds `camp.host` through a role or a badge. They carry `camp.desk` too. Give the
   people who plan beside them `camp.desk`.
2. Open `/camp/admin` and start the camp: its name, its first and last day, its words.
3. Bring in the guest list: one person a line, as `name, email`, or add them one by one.
4. Or open the camp's one shared link, further down the desk, and anybody who has it can add themselves (see
   "The open link").
5. Make the module **public** when guests without an account should reach the page. At `members` only
   somebody signed in can. At `preview` only an admin can, which is how to look it over first.

A village needs its email sender set up for codes, invitations and the open link. Without it a host can still copy
each guest's private link.

## What the page looks like

`/camp` opens on the film a village set behind its entrance (the `entrance.background_*` dials, so there is nothing
more to set), with the camp's name, days and purpose on it and one act: choose your days. A village with no film gets
the same words on the page's own ground. Each day a guest can choose says what it holds (the plan's line for that day)
and how many can come. A guest who said yes can put their days in their own calendar: Google Calendar opens with the
days filled in, and any other takes a file made in their browser (`shared/campCalendar.ts`). An iPhone offers "Add to
calendar" only for an address, so while the camp is public Apple's button opens `GET /api/camp/calendar.ics`. Its key
opens that one file, lets nobody in, and ends in two days or when a host replaces the guest's link. No entry says
where the camp is, since a calendar may be shared.

**Talking to a person.** Camp settings has a line for who to call or write to, and a field each for two buttons: one opens
WhatsApp with the number there, one opens a letter in the guest's own mail to the addresses there, both with the camp's
name in them. An empty field is no button (`shared/campContact.ts`). The WhatsApp button shows the number it uses, so a
host sees it is the right one. A number in the line itself, when the line says nothing of WhatsApp, is one to ring. A camp
from before it had the two fields reads them out of its line until a host saves its settings. An agent
fills neither field: where guests write is a person's to say. It may bring the line itself into a camp that has none, and
the two fields stay empty until a host fills them.

## Setting it up through the connector

The agent of whoever holds the full-access role can set a camp up: switch the module on, start the camp and bring in a
prepared one (`POST /api/camp/desk/import`, whose `file` is the whole camp file). `admin_batch` gathers the three
under one yes, with nothing else in it. `FULL_ACCESS_DESKS` in `shared/agentFullAccess.ts` names the desk's two set-up
writes, its words, its schedule and the answers guests give by email, below. The holder presses Yes in the app after
reading exactly what is sent, and each route's own gate still asks for the camp's power.

Everything but these is a person's, whatever a village's agent paths list says (the `camp` rule in
`shared/agentAdmin.ts`): every read of the desk and of the guests' page, every change to what is already there, writing
to a guest, a private link and a vote. Bringing in a prepared camp fills only what is empty, and adds the answers and
people the desk does not have. From an agent it adds people with a yes or a no, and it never states a guest's answer or
that somebody wrote to them. It gives no address to somebody already on the list, because whoever holds the address can
ask for a way in. No live view reads the desk or the guests' page either.

**The camp's own words** it can read and change too (the lead, 31 December 2026). `GET /api/camp/desk/words` lists
each text with the name of its place: the title, what guests read on the page, the days, the names and lines of the
times, the answers guests see, and the invitation's subject, email and short text. `PATCH` takes a list of changes,
each with what the text says and what it should say. The holder sees both before the Yes, and nothing is changed
unless every old text is still what stands there. The answer names a text whose other language was left as it was.
`shared/campTexts.ts` says which texts, and leaves out dates and times, places, who to call, where replies go, the
hosts' notice and steps, answers guests don't see, and anything about a guest. An agent empties no text. A time is
named by its day, its hour and its title, so one that moved while an approval waited is refused. A name two texts
share is listed and left to a person.

**The times of the schedule** it can read and set as one list (31 December 2026). `GET /api/camp/desk/schedule` gives
each time as its day, start, end, kind, and its title and text in both languages. `PUT` takes the week as it stands
(`was`) and the whole new week (`now`). The holder sees the new week day by day, what is new or changed, and what goes
away. Nothing is written unless `was` is still the week as it stands, and then all of it is, in one go.

A time is known by its day, its start and its title. One that keeps all three keeps its place, its session and what was
written about it. Any other is a new time with no place. The card says beside each time that goes that its place goes
too, and the answer's `placesGone` names them, for a person to write again. No place is ever listed, because it may hold
an address or a door code: `placeMark` stands for it, a keyed mark that tells nothing of it and changes when it does, so
a place somebody wrote while an approval waited is a week that moved, and is never lost unsaid. Of a guest's session it says only that one is placed there. A time that holds a session, or that guests have
written words or a harvest about, never goes or moves this way, and one with a session stays open for guests: a host
does that by hand. A session that only hoped for a time that goes stays on the board, for any open time. Two times
that share a day, a start and a title, such as two open times side by side, stay as they are together or go together: a
person changes one of them. An agent empties no week. `shared/campSchedule.ts` holds the rules.

**Answers guests give by email** it can write down (31 December 2026). A guest may answer the invitation by replying to
it, and the hosts' inbox is read by their agent. `PUT /api/camp/desk/replies` takes `{ replies: [{ name, reply, days }] }`,
1 to 40 of them: `coming` with the days, or `cant` with none. Nothing else fits in it, so what an email says about food,
health, money, sleeping or who else comes stays in the email. The holder sees each name with its days before the Yes.

It only fills what is empty. A name has to be one person's on the whole list, who has a yes and no answer yet, and each
day one they were asked for. Two people of one name are both left alone, also where only one of them has a yes: the email
may be the other's. Whoever has answered, on their page or by a host, keeps their answer, also when they answer in that very
moment: it is decided with the list held. The answer is `{ ok, saved, notSaved }`, and `notSaved` names who was left out,
as it was sent and with no reason. A list with something wrong in it (its shape, a day the camp does not have, a name
twice) is refused whole. What is written is what a host's press on the days writes, so the counts and the core days
follow, and the guest finds it on their page and can change it. The desk keeps no mark of who set an answer, a host or an
agent. An agent that looks for new emails every day changes nothing about this: each write waits for its own Yes.
`shared/campReplies.ts` holds the rules.

**A time that goes in the very moment somebody writes about it** takes nothing with it. A guest's harvest and feedback
are written while the time's own row is held: gone, a harvest is refused and feedback is about the camp. An offer is
placed, and a time is changed by hand, only where the time still stands, so neither brings one back.

The approval card lets go of the guest list once it is pressed, or within a day of lapsing. The audit names the route and
who pressed Yes, never a guest.

## How a guest comes in

- **Their private link**, `/camp#k=…`, signed, good for 120 days. The key stands after the `#`, which a browser
  never sends, so no server's log can hold one. A host can replace it, and the old one
  and every device let in under it stop working at once.
- **A code.** They type the address they were invited at and get an email with a 6-digit code and their
  link. The door answers the same words for any address, so it tells nobody who is invited.
- **Signed in**, when the address on the row is one their account has proved: the main one, or an extra one they confirmed.

They must still have a yes. Taking it back closes the page to them on their next click.

**A guest the village has no address for** came by their link, handed over in a message. The page asks them for their own
email, and it stands on the list once they have typed the code sent to it. Until then it opens nothing, so a typing
mistake hands nobody the way in, and that email carries no link. An address somebody else on the list has is refused after
the code, without saying whose it is. An address that asked the village for no email, or bounced, is not written to, and
the page does not say so. A guest can ask for 6 codes an hour and 12 a day, and an address gets 4 an hour. The village's
record of its emails keeps an address nobody proved for two days, so a bounce or a spam report still counts, and then the
day job lets it go.

A link can be forwarded, and whoever adds an address first has claimed that place. So the desk says that they added it
themselves, and when. A host undoes it by replacing their link: the address goes with the old one, and so does every
device let in under it. Clearing the address in Edit details does the same. Changing an address that is there stays a
host's.

## The open link

A host may open **one shared link** for the camp, `/camp#join=…`, and close it again at any time (the lead, 31 December
2026). It is off until a host opens it, and it stops with the camp's last day. Whoever has it can put themselves on the
guest list and read the camp's page, so the desk says exactly that beside the button.

**What a visitor does.** They type a first name and an email, get a 6-digit code there, and type it. From then on they
are on the list, in "Suggested", with a yes, and the page opens as it does for any guest with a code. They come back
the ordinary way, by a code to that address.

**The secret in the link.** 192 random bits, kept as `join` in the camp's own `desk_words`, beside the desk's words and
never among them: `toCamp` takes it out as it reads the row, and every save of those words puts back what the row has
(`DESK_WORDS` in `server/repos/camp.ts`), so no form, camp file or agent can set it, carry it or lose it. Only
`POST` and `DELETE /api/camp/desk/open-link` change it, and both ask for `camp.host`. A host reads it as `openLink` in
`GET /api/camp/desk`; a planner's desk has no such field. Opened after it was closed it has a new secret, so an old link
stays dead. What a visitor brings is compared in constant time.

**What the code proves.** Its row in `camp_codes` holds a hash of the ask's own id, the link's secret, the address, the
name and the code (`hashJoin`), and no word of who asked. The page sends the name and the address again with the code.
So nothing is written about anybody before their code is typed back, a code proves that one address and name on that one
browser, and once the link is closed or replaced every code that waits is worthless. That email holds no link and not
the name that was typed, because whoever has the link could write anything there and send it to anybody.

**It names nobody.** Every address gets the same answer, before the list is looked at. Somebody on the list with a yes
is let in by the code, and their row stays as the hosts wrote it. Somebody there whose decision is anything else is not
let in and nothing about them changes: after the code they hear "We can't add that email here", which is also what
anybody hears once the list is full. An address that asked the village for no email is not written to, and the page does
not say so.

**Before going back to a release from before 1.10.8,** a host closes the link: the older desk would show its address to
a planner in the data it reads.

**How many.** Sixty people on a list may have come by its link (`JOIN_MOST`), inside the camp's own 400. The look and the
write are under one lock, so two who prove one address at once make one person. The codes are counted for each
connection (30 an hour, 90 a day), each address (4 an hour, 8 a day) and the camp (300 an hour, 300 a day),
all of them its own: however often the link is asked, a guest on the list still gets a code at the door.

**What a host sees.** "Came by the open link" and the day, under the person's name in the list and on their own card, and
how many came by it. It is read from `invited_by`, which holds `open-link` where a member's id would stand: the link is
who invited them. So the mark is nobody's tick to take away, it stays when a host changes the decision, and `decided_by`
stays empty, because no member decided. Nothing asks the team to invite them: they are waiting on their own days. Their
address stays when a host replaces their private link, since they proved it on the way in.

**Taking somebody off.** Setting the decision to **No** keeps them out, by the link and by every other way, for as long as
their row stands. **Removing** them forgets them whole, as it does any guest, so the camp keeps nothing it could know them
by again: while the link is open they can add themselves once more, and they are then a new person in "Suggested" with
that day's mark. The desk says both before a host removes anybody while the link is open.

## What a guest never sees

The votes, the decisions, who else was considered, the role anybody is being asked about, anybody's
address, and anything a guest told only the hosts. `guestView` names every field it sends, and
`server/routes/camp.test.ts` checks the keys of the whole answer.

A guest's name is shown to other guests only when they say so. Who is coming shows once seven people are (`WHO_FROM`
in `shared/camp.ts`): how many, and the names of those who chose to share theirs. Until then neither reaches the page,
so nobody meets an empty room.

## Its pictures

The hosts keep a list in Camp settings, a picture on each line: its day, its address, what it shows, and the same in
Spanish, with `|` between them (`shared/campPictures.ts`). The first one of a day stands on that day's card where guests
say when they can come, all of a day's stand over its times, and those with no day stand over What to expect. A picture
stands where it is kept, on https or in the village's own uploads, and one that can't be loaded goes away with its words.
Every guest's browser asks that place for it, so it belongs on a site of the village's own.
An agent changes the list as it changes the camp's other words, with the holder's yes. Whoever is in a picture has to
agree to it, and a child's parent for a child: the page can't know, so the hosts do.

## The schedule

`held` blocks are fixed by the hosts, `meal` is a meal, and `open` waits for its guests. A guest offers a
session or asks for one, with an open time in mind or without. Three buttons begin one with a name to change (morning
movement, team building or connection, a workshop or wisdom share), and a fourth with none. Others say they would come. The number
sits beside the offer and orders nothing. A host places it in an open time, joins two that belong
together, or gives the time back. The page asks for the camp's `rev` every few seconds and reads the rest
only when it moved.

Each session can leave a harvest: what was learned, what is needed, who carries it on.

## The core days

The page asks a guest for the whole camp first, in one press, and for the days that work from somebody who can't make
it all. The desk counts how many can be there for each three days running, and a host chooses which three are the
core. All the camp's days stay open.

Somebody who can only come for a few hours says which, on the same card. It is added as one more line under what they
already told the hosts (`moreForHosts` in `PUT /api/camp/me/rsvp`, kept in `for_hosts`), and it chooses no day, so nobody
is counted as coming by it. The hosts read those words from everybody on the list, whether they are coming or not. A
guest who wrote any finds them under "Sleeping, food and getting there", to change or clear.

## What is kept, and for how long

Sleeping, rides, food, who comes along and a phone number are cleared 30 days after the last day by the
`camp-tidy` job, and at any time by the guest.

90 days after the last day the same job clears the guest list, with its votes, decisions and notes, and words
written to the hosts only. The village's record of the camp's emails to those people loses who they were and what
it said, and somebody the village knew only through the camp leaves its address book. The open link's secret goes too.
The same happens when a host
removes one person or corrects an address. Offers, words to everyone and the harvest stay with no name on them.

A member's erasure takes their row off every list when the address is their account's own (the one rule the whole
erasure follows, `ownsItsAddress` in `server/lib/applicantAccount.ts`) or an extra one they confirmed, and so does a visitor's "forget my address"; what they offered or wrote down for everybody stays with no name on it.

## Nothing is sent by itself

A code goes when somebody asks for one, at the door or by the open link. An invitation goes to one person when a host presses send for
them, or to everybody who is ready when a host reads their names and presses once: they have a yes, an address and no
answer yet, and have had no email. Each is still one person's own, sent one after another by the same route, and the
desk marks each as it goes. The page has to stay open for it. One press is one run, and what it leaves out is named. The
email that goes is the one that was read: if the words changed meanwhile, nothing goes. After a send nobody can be sure
of (the server stopped, or the mail provider gave no answer), only a host who asks for it again sends a second one. An
agent sends none. No job writes to anybody.

Once nobody is left to send to, the same button reads "Who has had the email" and opens the same panel. It is there while
email works here, the subject and email are written and somebody has a yes. Under it a host sees "No email address yet:"
with the name of everybody who has a yes and would get the email if the desk had an address for them. A name opens that
person's details, and once an address is saved they are the one to send to.

The invitation is the hosts' own words in the village's letter (`server/lib/campInvitation.ts`): its band and logo, one
big button first that opens the guest's own page, their paragraphs, lists and headings, and their own signing off.
