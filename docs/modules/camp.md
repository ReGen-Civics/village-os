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
4. Make the module **public** when guests without an account should reach the page. At `members` only
   somebody signed in can. At `preview` only an admin can, which is how to look it over first.

A village needs its email sender set up for codes and invitations. Without it a host can still copy each
guest's private link.

## What the page looks like

`/camp` opens on the film a village set behind its entrance (the `entrance.background_*` dials, so there is nothing
more to set), with the camp's name, days and purpose on it and one act: choose your days. A village with no film gets
the same words on the page's own ground. Each day a guest can choose says what it holds (the plan's line for that day)
and how many can come. A guest who said yes can put their days in their own calendar: Google Calendar opens with the
days filled in, and any other takes a file made in their browser (`shared/campCalendar.ts`). An iPhone offers "Add to
calendar" only for an address, so while the camp is public Apple's button opens `GET /api/camp/calendar.ics`. Its key
opens that one file, lets nobody in, and ends in two days or when a host replaces the guest's link. No entry says
where the camp is, since a calendar may be shared. A phone number in the hosts' contact words, written with its
country in front, becomes a button to write on WhatsApp or to call; the button shows the number it uses, so a host can
see it is the right one.

Email addresses in the same words become one button, "Write an email": the guest's own mail opens a letter to all of
them, with the camp's name as its subject (`client/src/components/camp/writeTo.ts`). A host adds or takes away an
address in "Who to call or write to" on the desk.

## Setting it up through the connector

The agent of whoever holds the full-access role can set a camp up: switch the module on, start the camp and bring in a
prepared one (`POST /api/camp/desk/import`, whose `file` is the whole camp file). `admin_batch` gathers the three
under one yes, with nothing else in it. `FULL_ACCESS_DESKS` in `shared/agentFullAccess.ts` names the desk's two set-up
writes, its words and its schedule, below. The holder presses Yes in the app after reading exactly what is sent, and
each route's own gate still asks for the camp's power.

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

## What a guest never sees

The votes, the decisions, who else was considered, the role anybody is being asked about, anybody's
address, and anything a guest told only the hosts. `guestView` names every field it sends, and
`server/routes/camp.test.ts` checks the keys of the whole answer.

A guest's name is shown to other guests only when they say so. Who is coming shows once seven people are (`WHO_FROM`
in `shared/camp.ts`): how many, and the names of those who chose to share theirs. Until then neither reaches the page,
so nobody meets an empty room.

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

## What is kept, and for how long

Sleeping, rides, food, who comes along and a phone number are cleared 30 days after the last day by the
`camp-tidy` job, and at any time by the guest.

90 days after the last day the same job clears the guest list, with its votes, decisions and notes, and words
written to the hosts only. The village's record of the camp's emails to those people loses who they were and what
it said, and somebody the village knew only through the camp leaves its address book. The same happens when a host
removes one person or corrects an address. Offers, words to everyone and the harvest stay with no name on them.

A member's erasure takes their row off every list when the address is their account's own (the one rule the whole
erasure follows, `ownsItsAddress` in `server/lib/applicantAccount.ts`) or an extra one they confirmed, and so does a visitor's "forget my address"; what they offered or wrote down for everybody stays with no name on it.

## Nothing is sent by itself

A code goes when somebody asks for one. An invitation goes to one person when a host presses send for
them, or to everybody who is ready when a host reads their names and presses once: they have a yes, an address and no
answer yet, and have had no email. Each is still one person's own, sent one after another by the same route, and the
desk marks each as it goes. The page has to stay open for it. One press is one run, and what it leaves out is named. The
email that goes is the one that was read: if the words changed meanwhile, nothing goes. After a send nobody can be sure
of (the server stopped, or the mail provider gave no answer), only a host who asks for it again sends a second one. An
agent sends none. No job writes to anybody.

The invitation is the hosts' own words in the village's letter (`server/lib/campInvitation.ts`): its band and logo, one
big button first that opens the guest's own page, their paragraphs, lists and headings, and their own signing off.
