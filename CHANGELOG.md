# Changelog

What changed in each release of the village platform, in plain language for
the people who run villages.

Every release is one container image, built once and published under its own
version number. A published version never changes afterwards, so a village
that pins a version keeps running exactly the software that was tested for
it. `ops/RELEASES.md` explains the version channels, how to pin one, and how
to pull the image if you host your own village.

## How to read this file

**`docs/UPGRADING.md` is the procedure.** Read it before your first upgrade.
It covers the backup to take, what happens while a release installs, and how
to put the previous version back.

Read every entry between the version you are on and the version you are moving
to. Each one answers the same three questions:

- **What changed for your village.** In plain words.
- **What you must do.** Usually nothing. Anything listed here is done *before*
  you start the upgrade.
- **Does it touch your data.** Whether the release reshapes your database on
  the way up, and whether going back would undo it.

**Starting a new image changes your database**, every time, by itself, before
the village answers anyone. That is why **Does it touch your data** is on
every entry, including the ones that say no.

---

## Unreleased

Work on `main` that has not been published as an image yet. No village runs
it. It is written here as it lands, so the next release entry is a record
made at the time.

To word with Rye and the Legal session for the next release, left out of 1.3.0 on purpose: the invoice and pay half of the approvals module; what work states it pays, Earned Equity, cash owed, draft invoices and the cash-payouts page; and the flat role mint going blank (#776) with the seeded dues note being blanked. Everything else up to 1.3.0 is in its entry below.

- **Credits that expire each month, switched off.** An admin can mark a new credit token "Expires each month" in Admin, Tokens, before it has ever moved. A member is given these usage credits and spends them at the village's ventures by the same pay page and code; they cannot pass them to another member, and they are never bought or swapped. With `ledger.usage_expiry_on` on (Admin, Game Mechanics, Ledger), what a member still holds when a month ends is gone at the start of the next. A venture's balance never expires. Ordinary credits are unchanged and never expire. The lead decided the two kinds of credits on 8 Dec 2026. Migration 0465 adds the column and two system accounts; going back leaves usage credits that simply do not expire.
- **A venture's cash-out can carry a fee, set at 0.** `ledger.org_redemption_fee_pct` (Admin, Game Mechanics, Ledger) is the share of a venture's redemption payment the village keeps. At 0 nothing changes for anybody. Above 0, the venture sees what its credits are worth, the fee and what it will be paid before it asks, and if the fee has changed since it opened the form it is told the new figures before anything is asked. The Treasury's queue and its messages name the amount to pay, and the venture is told what it was paid and what the fee was. Each request keeps the fee it was asked under, and its credits are still retired in full. Migration 0483 adds one empty column. Going back to the release before shows the full worth, which is the amount to pay while the fee is 0.
- **The guide can prepare a village-wide money setting, on unless you turn it off.** With the guide's dock on, the guide may now put a suggested value for a village-wide money setting on the save bar, and nothing changes until a person saves it. Pay, payments, anything about one person, and any setting that names where value goes stay a person's alone, and the guide never pays or moves value. Turn it off under Admin, Game Mechanics, Platform: "The guide prepares money settings" (Rye, 30 Nov 2026). It also brings the guide's advice cards and the line it shows before a press.
- **The fees of a priced gathering are settled to the end, and two presses at once are decided one at a time.** A refund that was interrupted is finished by the village itself within six hours, also at a gathering that was removed, and one the ledger refuses is tried again each time. Somebody who leaves the village gets back the fee of every place they have not used, one that was on its way included. Saying yes, joining the line and taking either back, from two devices at once, is decided one press at a time: each page hears how things stand after its own press, what you pressed last is what stands, and an assistant's draft closes only when you have the place. Pressing "can't make it" or leaving the line again also returns a fee that is held with no place behind it. When a gathering is removed, the letter that says so reaches everybody who said yes, also after their last reminder. A removal that stops part way leaves the gathering as a draft: the calendar page in Admin reads its list again and says it can be deleted again, its reminders wait while it is a draft, and people can still give their seat back from a letter. Once it is back on the calendar, its free seats go to the people first in line. A free gathering is answered as before. No setting and no migration; going back is safe.
- **The entrance leaves two more routes to their own key.** With a village's entrance on, a member's circles calendar opens in Google or Apple Calendar with the address the village made for them, as the events calendar does, and the backup of uploaded files opens with the backup token alone. Each checks its own key. `docs/RUNBOOK.md` names the header the database export needs while the entrance is on. No setting and no migration.

---

## 1.10.11 (2027-01-02)

Admin has a light look and more room on a phone, the entrance opens in half the time, and a gathering's price is named before any yes.

### What changed for your village

- **The garden is the main Admin, and it has a light look.** Everybody opens at night, as before; a person who prefers light colours turns on "Light look" in their own settings, top right, on that device. The old admin dashboard stays as a backup: "See the old admin dashboard" is in the line under the header on a computer, and in your settings on a phone. A device that had chosen the old dashboard keeps it, and "Return to the garden" leads back. There is nothing to do and no database change. Reload any Admin page left open in a browser tab.
- **On a phone, a room in Admin has most of the first screen.** The way back, the building's name, the language and your settings stand in one row, and a building's side tools fold behind one button that says how many things wait.
- **Each building says who holds it:** the roles, with the first names of the people in them, and which part nobody holds by name yet. You can give the buildings names of your own, kept in your browser, and choose to open on the Fire instead of the map.
- **Leaving a page in Admin with unsaved edits always asks first,** with Back, a swipe, a search result or a link. A link copied from Admin opens the page itself for a person without Admin.
- **The entrance comes sooner, and its button is always there.** On a slow phone the picture and the welcome stand in less than half the time. "Come in" is on the first screen of every phone, and a link to one role says that the role is just inside.
- **After the entrance, any address opens on the page that was asked for,** a link to one section and a saved application's private link among them. A visitor's look is counted through the whole visit.
- **The launch vote asks once more before a yes.** Yours may be the last yes it needs, and a started Game can't be stopped. A no, and every other vote, go as before.
- **An assistant's RSVP draft names the gathering's price, and your yes is for that price.** When the village's assistant or a companion drafts an RSVP for you and the gathering has a price, the card names the price before you say yes, in your language. Your yes is for that amount: if the host saves another price before it arrives, nothing is taken, the draft waits, and the card shows the price as it is now. The calendar page works the same way with the price beside its button and beside "Join the line". A place given up while its fee is on the way gets the fee back, and so does one at a gathering that is removed in that moment. Pressing "Join the line" while you are already waiting keeps your position, whatever the answer is. And when a fee is not taken, because your balance does not cover it or the price changed, your earlier maybe or "can't make it" stands as it was. A free gathering is answered as before. No setting and no migration; going back is safe.
- **An agent's read of an admin path asks no permission: `admin_read`.** The connector had one admin tool, `admin_request`, that both reads and writes, so a client such as Claude asked its person to approve every call of it, a plain read included, and an agent could wait a day on a yes for something that changes nothing. The connector now has a second tool, `admin_read`, that takes GET and HEAD alone and is announced to the client as a read. It asks nobody, so it is the stricter of the two: `admin_read` answers only the reads a village has named, which are its own agent paths list and the reads that ship open, and everything else goes through `admin_request`. For a read the village has named it answers what `admin_request` answers, under the same rules, the Anchor's switch for applicant data and everything that is always a person's among them. A read kept for a person's yes is refused by `admin_read` even on the list, and so are the downloads, whole files and key set-up pages a person reads for themselves. A page that writes something as it is read, such as one that settles a list on the way, is refused too: a read made this way runs where nothing can be written. It leaves the same record of what the agent did and the same line in the Macaw Nest, now worded as a read. Any other method sent to it is refused in words that point to `admin_request`, where every write still shows the person what it would do first. `admin_request` still takes reads, for a client holding an older tool list. What you must do: nothing. To let an agent read one more admin path without its person being asked, a person adds that path to the agent paths list. A connector finds the new tool the next time it lists the tools, which for some clients means disconnecting it and connecting it again. No migration, and it touches no data.
- **An assistant drafts the map while the village's map is open.** The two calls a founder's own assistant uses, one to read the brief for drafting the map and one to keep a draft, now follow the map module (How Power Is Held, in Admin, Modules), as the map's own pages do. While it is off they answer "not found" and nothing is written. In preview they answer an admin's assistant, so a founder can have a map drafted and look at it before the village sees one. In a village that has launched, opening the map, even to preview, takes whoever holds the power to switch modules, or a village vote, as for every module. A draft already kept stays where it is.
- **On an iPhone, leaving a page that is still loading takes you where you tapped.** The page could take the stopped loading for a new release, reload itself, and put you back where you were. It now asks the village first which release it serves.
- **On an iPhone, a dialog closes when you tap beside it.** The packages are brought up to date.

### What you must do

Nothing. To let an agent read one more admin page without asking, add its path to the agent paths list yourself.

### Does it touch your data

No. No migration, and going back one release is safe.

---

## 1.10.10 (2027-01-01)

Two dozen small faults put right in saving, applying, signing in and gatherings, and an agent that answers a gathering for you names its price first. Please take this release before the next cycle closes.

### What changed for your village

- **Words typed while a save is on its way stay.** They are still counted, and go with the next save, in over thirty panels.
- **A full proposal sent after a conversation is kept beside it.** An application that names a role already waiting is kept for its other roles. An adoption is marked as decided once the place is made. A "finish later" link that opens nothing says so.
- **An invitation opened with Google makes the account,** also for somebody the entrance knows as a visitor. A Google sign-in that fails keeps the page and the invitation for the next try.
- **The entrance answers in the visitor's language,** and a tab left open follows a session that another tab ended.
- **The gathering form is in the village's own time.** A repeating gathering is edited as a whole series, says so, and asks before all of it is cancelled or deleted.
- **A fee paid for a place in the line that never became a seat goes back** when the gathering has ended.
- **All-day events of an outside calendar land on the village's own date,** and repeats that began long ago keep coming.
- **The gratitude reminder waits for the Game to start.**
- **Every seated steward hears each moment of a window in which a decision can be stopped.**
- **The weekly brief, the library and the season summary** go by the village's own day, and count everything.
- **An email that was delivered stays delivered** when a passing bounce follows it.
- **Addresses the server writes open with http:// or https://.** An address the server puts together from a visit starts with `http://` or `https://`, and the host the visit asked for comes straight after. That covers a page's own address and its share picture, robots.txt and the sitemap, the village calendar feed, a member's private circle calendar, the place the home screen icon and the light mode logo are fetched from, and the address an assistant is given to sign in, to connect and to open the map. An address set in `FRONTEND_URL` is used as before. You do nothing, and no data changes.
- **An agent you gave a token is told the price of a gathering before it asks for your yes.** When an agent holding a token you made on your Nest page answers a gathering for you, and the gathering has a price, what it is given to read back to you first now names the amount, in the village's own credits. Your yes is for that price: if the gathering gets a price, or another price, before you answer, nothing is taken and you are asked again. A place you already hold costs nothing more, and a free gathering is answered as before.
- The brochure pages load a little less.

### What you must do

Nothing.

### Does it touch your data

No. No migration, and going back one release is safe.

---

## 1.10.9 (2027-01-01)

Answers guests give by email reach the camp's list, the invitation stops by itself when the mail provider goes quiet, and the guides say what the founder password still opens.

### What changed for your village

- **A host's agent can write down the answers guests give by email, with the holder's Yes.** A name, coming or can't come, and the days: nothing else fits in it. It fills only answers that are still empty, and leaves two people of one name alone. The card shows each name and its days before the Yes.
- **Sending the invitation to everybody stops at two emails in a row without an answer** from the mail provider, so everybody else stays ready for the next press. When it ends, the result comes into view.
- **Closing an account takes its addresses off the village's outside email list too.** If that list gives no answer, it is tried again until it does.
- **The download of your own data takes in an address once it is confirmed.** Until then the file says so, and how to confirm it.
- **The language menu can be read in the admin's dark look.**
- **A Yes counts when an agent asks for the same thing again right after a No.** Asked twice within one second, the newer answer could be passed over.
- **The guides say what the founder password still opens.** After you claim your village, `ADMIN_PASSWORD` is refused at `/claim` from everybody but you, and it still opens the download of your whole village (`docs/RUNBOOK.md`, "Taking the whole village with you"). `START_HERE.md`, `AGENTS.md`, `.env.example` and the setup script's closing words say so, and say to keep it private.

### What you must do

If anybody who no longer runs your village has seen `ADMIN_PASSWORD`, change it.

### Does it touch your data

No. No migration, and going back one release is safe.

---

## 1.10.8 (2026-12-31)

A camp's invitations go out in one press, guests can add themselves by a link, and every address stands for one person alone. Please take this release soon.

### What changed for your village

- **One press sends a camp's invitation to everybody who is ready for it.** A host reads the names and the email first, and can leave anybody out. Each person gets their own. If it stops halfway, the page says who has had it, and the next press takes only the rest.
- **The invitation opens with one big button** to the guest's own page, in the village's letter.
- **Pictures by day on the camp's page.** The hosts keep the list in Camp settings.
- **An open link for a camp, off until a host opens it.** Whoever has it can add themselves with a first name and an email, and is on the list only once they have typed the code sent there. A host closes it at any time, and a closed link opens nothing again.
- **A guest can say they come for only a few hours,** and which.
- **An email address is compared exactly, everywhere.** Each one has its own place in the address book, its own answers about email and its own letters. A person's download and the closing of their account cover every address they proved.
- **On a crowdpool offer, somebody named by an email address reads their part with that very address,** or with an account that is on the offer.

### What you must do

Nothing.

### Does it touch your data

A little, and no migration. The first start goes through the address book once and gives each address its own answers about email. Before going back to an older release, a host closes the camp's open link.

---

## 1.10.7 (2026-12-31)

A camp's whole schedule set with one Yes, and easier ways for guests to offer something.

### What changed for your village

- **An agent can set a camp's whole schedule, with the holder's Yes.** The card shows the new week day by day, what is new or changed, and what goes away. All of it is written or none. A time that holds a guest's session, or words guests wrote about it, stays for a person to change. Places, dates, contacts and people stay out of the agent's reach.
- **Three ways to begin an offer.** A guest starts with morning movement, team building or connection, or a workshop or wisdom share, and makes it their own. A fourth button starts from nothing.
- **A double press on a choice is one press.** It used to choose and let go.
- Words a guest writes about a time can't be left hanging on a time that was removed in that same moment.

### What you must do

Nothing.

### Does it touch your data

No. No migration, and going back one release is safe.

---

## 1.10.6 (2026-12-31)

Two buttons for camp guests, and a small crash put right.

### What changed for your village

- **A camp guest puts their days in Google or Apple Calendar in one press.** Any other calendar can take the file. The entry names the camp and the days, and leaves the place out.
- **A camp guest can write to the hosts by email.** The addresses in the hosts' own contact words become one "Write an email" button. It opens the guest's own mail, and nothing is sent until they send it.
- A page no longer reports a crash when the browser's window gets the focus back.

### What you must do

Nothing. If you host a camp and would like the email button, put your address in "Who to call or write to" on the camp's desk.

### Does it touch your data

No. No migration, and going back one release is safe.

---

## 1.10.5 (2026-12-31)

A banner that keeps your changes, and Edit words on many more pages.

### What changed for your village

- **A banner counts your changes and saves them in one press.** On the settings pages it covers, it stands at the foot of the screen from your first change. Its number opens a list of what you changed, and a press on a line takes you back to that field. "Saved" shows only for what the village really kept. Discard asks first. The rest of the settings pages follow in a later release.
- **Edit words now reaches your village's own words.** With Edit words on (Ctrl Shift E), tap a word on your camp's page, a story page, a quest, a tool, a lesson, a badge, a character, a place to stay or the line under every page, and change it right there. The page changes as you type, **Save for everyone** makes it live at once, and **Undo** takes it back. Each save keeps the permission and the checks that record always had, and it never writes over words somebody else changed meanwhile. Until now these words said they could not be changed here.
- **Words that are changed somewhere else now take you there.** A role, a circle, a season, an agreement, an email, your village's name and an event's title say why they are not changed from the page and link to their own editor. Words on a screen where people sign in, pay, agree or vote still cannot be changed from the page; they now say why and offer Ask for a change.
- **The Edit words panel stands beside the words you are changing** on a computer. It used to cover them.
- **A camp's page asks for the whole camp first.** A guest says yes to the whole camp in one press, or picks the days that work for them.
- **An agent can change a camp's words, with the holder's Yes.** The card shows the new text and what it says now. Dates, places, contacts, private answers and anything about a person stay out of its reach.
- **The card that starts the Game can be read** in every look, and the launch vote says what the last yes does: it starts the Game at once and can't be taken back.
- **The Gate says when an application's confirmation email did not arrive,** and the people who take applications through their steps get one notice for it.
- **The entrance:** the video behind it has a pause button, a phone no longer shows the bottom bar there, and the Spanish speaks in usted throughout.
- **What a person reads for themselves.** Through the connector, the agent of the role that holds full access is refused a named set of reads, with "Reads open" ticked and with it clear: the download of a village export a vote released or of a hidden map export; named whole files put together on asking (the uploads archive, the database, and the people, entrance, submissions and member-task files); and the set-up pages of the mail provider (the mail settings and its domain page), of the signing key, and of Saberra (its status and bridge). Through the connector those set-up pages are refused to every agent. What a person does in the app is the same.
- **A key's last characters.** Through the connector, a field named for a key's last four characters is left out of every result, for every agent, and the fields beside it that say a key is set and where it lives stay. The set-up page still answers, and each handle says whether a key is planted and where from. A person in the app reads the last four as before.
- Replacing a camp guest's private link while they are using a code no longer ends in an error.

### What you must do

Nothing.

### Does it touch your data

No. No migration, and going back one release is safe.

---

## 1.10.4 (2026-12-31)

A camp guest adds their own email, and the visitors' door is stronger. Please take this release soon.

### What changed for your village

- **A camp guest who came by their private link can add their own email.** It counts once they have typed the code sent to it. The hosts see who added one and when, and a new link takes it off again.
- **The camp's page says its schedule is tentative**, until the camp's last day.
- **"Who's coming" shows once seven people are coming.** Until then the page says nothing of it. The hosts' desk shows everybody, as before.
- **Somebody not signed in sees the camp's page without the members' bar and buttons.**
- **Every visitor comes through the entrance once more** after this release, with the same email. Words saved on their device come back then. Members stay signed in.
- One package the site is built with (`ws`) is on its newest version.

### What you must do

Nothing. If you can, start it at a quiet hour: a visitor who is filling in a form at that moment is asked to come through the entrance before it sends.

### Does it touch your data

A little. Migration 0478 adds one empty column to the camp's list of people. Going back one release is safe, and leaves the column unused.

---

## 1.10.3 (2026-12-30)

Two notices: a crowdpool offer that somebody sent, and each use of the server's emergency password.

### What changed for your village

- **The crowdpool's stewards see a notice when somebody sends an offer.** One notice for each offer, in the bell, with the campaign's title and a way to it. It names nobody and no amount.
- **Every admin sees a notice each time the server's emergency password is used**, so nobody makes a founder's password link at `/claim` unseen, also in a village that sends no email. It says which founder account the link is for, or that somebody was made a founder, and what to do if nobody who runs the server did it.
- **The Crowdpool module stays on while work is open.** It cannot be switched off while a campaign has an offer that is accepted, confirmed or delivering, or a payment nobody has settled. It says how many there are and where to look. A TEST campaign never holds it.

### What you must do

Nothing.

### Does it touch your data

No. There is no migration in this release. Going back one release is safe.

---

## 1.10.2 (2026-12-30)

The agent of the role that holds full access can set a camp up, with one Yes in the app.

### What changed for your village

- **Start a camp and bring in your prepared list with one Yes.** Your agent sends both, you read exactly what is sent, and you press Yes once.
- **It only adds.** The agent cannot read the camp's desk, change or remove anything already there, email a guest or make a private link. A guest's own answers, and the marks that say somebody was invited or written to, stay with a person too.
- **Guests' details stay in the camp.** The approval lets go of them once it is used, refused or lapsed.
- **A live view never opens the camp's desk or its guests' page.**
- An approval too long to show on its card is refused in words.

### What you must do

Nothing. It works only where a person has given a role full access, and the Camp module is on.

### Does it touch your data

No. There is no migration in this release. Going back one release is safe.

---

## 1.10.1 (2026-12-29)

The camp's page for its guests gets the look of the entrance.

### What changed for your village

- **A guest meets the camp on your village's own film**, with its name, its days and one thing to do: choose your days.
- **Each day says what it holds**, and after a yes a guest can add their days to their calendar.
- **The week, the answers and the hosts read more easily on a phone**, and one press writes to a host on WhatsApp or calls them.
- **A village with no film keeps its own ground**, and a guest who asks for less motion gets a still picture.

### What you must do

Nothing. It shows once the Camp module is on.

### Does it touch your data

No. There is no migration in this release. Going back one release is safe.

---

## 1.10.0 (2026-12-29)

A founder who forgets the password gets back in, and a co-founder who leaves early keeps what they worked for.

### What changed for your village

**For founders**

- **A founder who forgets the password gets back in, also on a village that sends no email.** Whoever runs the server opens `/claim` and gives the server's own `ADMIN_PASSWORD` and the one address in `BREAK_GLASS_ADMIN_EMAIL`. The page shows a link that sets a new password. It works once and for an hour, each use is on record, and a letter tells the founder when the village sends email. So whoever knows `ADMIN_PASSWORD` can sign in as that founder until it is changed. "Keep a way back in" in `docs/PROVISIONING.md` says what to do if it was not you.
- **"Forgot your password?" says so when the village sends no email yet**, and what to do then.

**Crowdpool**

- **A steward can record that a confirmed co-founder is leaving.** The part of the role period they worked counts toward their shares, by days, and their offer ends. The screen shows everything that will happen before anything does, and a letter tells the person what was counted. What was confirmed earlier always stays.
- **Each campaign says what an unfinished role period counts for**, kept or lost, while it is a draft. A person reads which before they confirm. On a place that is a home the part worked always counts.
- **Closing an account now reaches the crowdpool**, for the offers of that account and those made from its main address. One the person never confirmed is withdrawn, so its place comes free, and their name, address, notes and private link go. One they confirmed keeps its figures, deliveries and payments, the words for what they bring, and the others who hold it, because the village still counts on it. The download of a person's data now holds their offers. No steward is told yet.

**Under the hood**

- Long addresses and file names are trimmed in one pass.

### What you must do

Look at `BREAK_GLASS_ADMIN_EMAIL` where your village is hosted. It must hold one founder's own address. A list of addresses names nobody, and the launch list now says so.

### Does it touch your data

Yes, in the crowdpool, once. There is no migration, but at its first start this release does the same for accounts closed earlier: offers they never confirmed are withdrawn, and their names, addresses and notes go. That cannot be undone. An offer somebody went on with after closing stays theirs. An offer they made signed out, or their name on somebody else's offer, stays too, because their address is gone and nothing can find it.

A village without the crowdpool sees nothing of this. Going back one release is safe, and what was cleared stays cleared.

---

## 1.9.0 (2026-12-28)

A lighter first page, one address for every page, and a review page that answers where you press.

### What changed for your village

**For everybody**

- **The first page loads less.** It needs about 56 KB less code than before, and nothing looks different.
- **A role card turns cleanly the first time**, as it does every later time.
- **My moon shows a role as soon as it starts**, also when it starts while the page is still reading.
- **Lists of waiting agenda items read newest first.**
- **The TEST word across a test campaign is quieter**, so the page under it can be read.

**For whoever reviews an agent's changes**

- **The answer stands where you pressed.** It says how many landed, and names each one that did not, with the reason and a way to its card.
- **A discard says what it did**, and "Accept all" says so when every change waits on a choice.

**For agents and the people who hold one**

- **An agent reads where a moon's invoice stands and none of its lines.** A connector result keeps of a moon's invoice its status, its status line, its two days and what stands in the way of sending it, and carries no invoice line, no line's arithmetic and no payer's authority note. The note on a returned recap comes as the reviewer typed it, and a note the site composed with a figure is left out. In the lessons an agent reads, a change to pay or to another amount shows its field without what was proposed and what was accepted. The member reads the rest in the app. The page where a member connects an assistant says that fields for pay, amounts and pay routes are left out of what it reads and that the text of a notice or a vote comes as it was written, and the line for a reviewer's scope names the review queue. The image carries the map method a founder's agent reads, a check fails when the server names a repository file the image does not carry, and the connector's sign-in refusal, the agent inbox notice and the guide's line about drafts name `/nest`.

**Crowdpool**

- **A campaign that has accepted offers says so, and takes new ones again in one press.**
- **Accepting everything, and offering a freed place, ask once more first.** The agreement can be read on the campaign page and beside Send.
- **A recorded payment reads by where it really stands**, and the receipt lists the offer as it was sent.

**For search engines and link previews**

- **Every page names one address, and crawlers may fetch the share card.** When `FRONTEND_URL` is an https address with nothing after the host, such as `https://village.example.org`, each page names itself at that address for search engines and link previews, and robots.txt and sitemap.xml name it too, whichever address the request came in on. It starts with the first request that arrives on that address. It is the address your village's emails already link to. With no `FRONTEND_URL`, or one that is not such an address, every page names the address it was asked on, as before. On every village, robots.txt lets crawlers fetch the three pictures a page names from under `/api/`, the share card, a quest's poster and the touch icon, and refuses the rest of `/api/`, an upload's own address included. While a village keeps an entrance, sitemap.xml leaves `/network` and `/contribute` out along with every other page behind it. **What you must do:** before you upgrade, check that `FRONTEND_URL` is the address your members use.

### What you must do

Check that `FRONTEND_URL` is the address your members use. With none, every page keeps naming the address it was asked on.

### Does it touch your data

No. There is no migration in this release. Going back one release is safe.

---

## 1.8.1 (2026-12-28)

One repair.

### What changed for your village

- **What is meant to run once runs once.** Some of the site's one-time repairs ran again at every start, among them the ones that hand a role its powers. They now run once in a village's life.

### What you must do

Nothing. If you took a power away from a role since early November, look whether it is still gone.

### Does it touch your data

No. There is no migration. Going back one release is safe.

---

## 1.8.0 (2026-12-27)

A camp module, letters to people who sent a form, a shorter Players page, and faster pages.

### What changed for your village

**A camp its guests shape together, switched off until you want it**

- **A new module, Camp.** Invite people to a gathering of several days. They come in by a private link or by a code sent to their address, with no account. They choose their days, answer the practical questions once, offer sessions and write to the hosts.
- **The team plans on its own desk**: votes, decisions, who reaches out, what was sent, and the shape of the week.
- **Two new powers.** One plans; the other also decides, sends invitations and reads what guests told only the hosts. Nobody holds either until somebody gives it. Admins pass as they do elsewhere.
- **Nothing is sent without a person's press.** What a guest told the hosts is cleared 30 days after the camp, and the rest after 90.

**Answering people who sent a form**

- **Write back from the card.** Whoever may open and answer a form can write to the person who sent it. The card and its timeline say that a reply went, when, and by whom.
- **Your own agent can send those replies too**, on your quoted yes and after you have seen every word. It is a separate permission on the connector's consent page, and it is not ticked. It never accepts, never declines, and never answers an investor's form.
- **The second step of a batch of letters is short.** You confirm how many letters go and how many of them are a no. A wrong number sends nothing.

**Players, in Admin**

- **The page opens on the search and then the people**, one row each. Everything a person's card did is still in it. Task lists, the agents and the explanations are folded after the people.

**For people who propose a role**

- **The one reminder to book a conversation comes three days after the yes that gave them the link.** It used to count from the day the conversation opened. A village can change the number of days.
- **The role that holds a conversation hears only what is theirs to do.** It is no longer asked to write up a call that has not been booked.

**For everybody**

- **The Gate shows its list much sooner.** With some fifty open proposals it stood empty for about seven seconds, because the same questions were asked again for each one.
- **Notices, lists and chat come and go faster**, because the browser no longer works out the style of the whole page each time. Nothing looks different.

**Safety, so please upgrade soon**

- **The visitor entrance reads an address in capitals and in small letters alike**, and so does the page where an agent's changes are reviewed: its warnings and its cut of pay figures hold for both.
- **What was signed at an address moves to an account once that account has confirmed the address.** Until then nothing at the address changes.

### What you must do

Nothing before the upgrade. To use the camp, switch the module on in Admin and give somebody its powers. To let your own agent answer forms, connect it again and tick the new line.

### Does it touch your data

Yes, by adding only. Migration 0477 adds the camp's own tables. Going back one release is safe.

---

## 1.7.0 (2026-12-26)

The release before New Year. Thirty-one finished changes, landed as one.

### What changed for your village

**Carrying a role on**

- **"Carry on" stays true when a season turns, and after it has ended.** Nobody is stopped from proposing a role for the next season, and the page says when the proposal is sent.
- **The village asks once before it accepts somebody again who holds the role now**, and says from when it is safe to do so. Once somebody has asked to carry on, their reminders stop.
- **New terms start on the season's first day**, or on the day they are accepted if that is later. Somebody paid who starts in a moon's last days keeps those days, and the invoice stays in sight.
- **A role's own tokens come once for each person, role and moon**, also after a renewal.
- **A renewal is no longer greeted as a beginning.**

**Places in a power group**

- **Appointing somebody again gives them the place again**, and says until when. A place that has ended counts for nothing, wherever a page asks who has it.
- **Only an admin moves an end that is still ahead**, and nobody their own except an admin or a founder.
- **The village can vote somebody into their place again** while they still sit there, one season ahead at most. The warning before a place ends names the last day to open that vote.

**The launch**

- **The launch vote carries what people gave before the Game began.** The founders fill in the list, each member sees their own line, and the vote's document names each person and what they receive. Why somebody receives it stays between them and the founders.
- **The launch asks only for what it needs**, and says what it does to roles.

**The team and the people who propose**

- **The Gate opens on who needs you**, and everything else stands behind one button. A closed card shows the votes cast on its roles.
- **The page of one proposal starts with the person**, with one clear step, in the reader's language.
- **Notes and comments hold a whole conversation**, and nothing is cut in silence.
- **Words written before signing in are never out of reach.**
- **A gathering with a price is never taken by one press from an email.**
- **Sign out in Admin goes through the site's own sign-out, and every notice opens its page.**

**For everybody**

- **Pages fetch less**, because small files that always travel together are one.
- **Threads between circles and people are plain lines.** The root drawings are gone.

### What you must do

Nothing before the upgrade. If a season ends soon, read who carries on in Admin, Season.

### Does it touch your data

Yes, by adding only. Migration 0475 makes room for long notes and comments, and 0476 adds the list of what people gave before the Game began. Going back one release is safe.

---

## 1.6.9 (2026-12-25)

Only a village that runs its own crowdpool sees these changes.

### What changed for your village

- **Cash asks how it arrived.** Before confirming money from a co-founder, the steward chooses how it came, so the money is recorded and the equity follows. Cash confirmed earlier without that can be recorded again from the crowdpool's room, and a daily check finishes what was left half done.
- **Work confirmed before the token rate was set can be paid.** The room says how many deliveries wait and what each one waits for. Once nothing is missing it offers "Issue it now", which pays each one once.
- **A role period is confirmed when it ends.** It can no longer be confirmed, and paid, years early. The row says from which day it can be. Cash, goods and other help may still arrive early.
- **Cash in another currency is refused before anything is confirmed**, with the reason.
- **The list of deliveries opens on what asks for something.** Each part shows its next date, and the rest wait in one fold.
- **Somebody who leaves keeps what was confirmed before they left.** Nothing new is confirmed for them.

### What you must do

Nothing before the upgrade. Afterwards, open the crowdpool's room in Admin and look for deliveries that wait.

### Does it touch your data

No. Going back one release is safe.

---

## 1.6.8 (2026-12-25)

Only a village that runs its own crowdpool sees these changes.

### What changed for your village

- **A sent offer changes only when its person saves it.** Changing an offer already sent now has its own button, "Save my changes". Choosing another category on the campaign page asks first, and the page says when a move starts the person's place in line again.
- **A weak signal no longer loses an offer or makes a second one.** When something did not go through, the page says so beside the button, after 20 seconds at most. An offer that could not be read is never shown as an empty form.
- **The form keeps what people choose.** The season somebody picks to start a role in is kept, and goes with their role application. "1,25" is no longer read as 125. Roles show in the reader's language, and the form reads better on a phone.
- **Two people pressing at the same moment.** No lot can be given to two offers, no value changes after somebody said yes to it, and the same village equity is never counted on two offers. When a page is out of date, the steward is told, sees the offer as it stands now, and keeps the words they typed.
- **A campaign's currency is settled when it opens.** Until then it can change. Between currencies with a different number of decimals, take the lots, value guides and cash needs out first.
- **The answer a steward has chosen stands out** in the crowdpool's room, and so does the chosen filter.

### What you must do

Nothing. If you have a campaign still being set up, check its currency before you open it.

### Does it touch your data

No. Going back one release is safe.

---

## 1.6.7 (2026-12-25)

### What changed for your village

- **An email address counts as an account's own once it is confirmed.** Downloading your data and closing your account reach what was sent from your address without signing in, such as a form, an application or a home request, only after you confirm the address. Until then the file and the closing page say what is left out, and the page has a button that sends the confirmation email. Email settings and crowdpool offers follow the same rule. For a member the village has accepted nothing changes.
- **An admin who removes an account hears the same.** When the account's address was never confirmed, the message says what stays.
- **Promoting a visitor starts their account fresh.** When somebody opened an account at that address and never confirmed it, its password ends and its profile is cleared, and the visitor who did confirm the address gets it.
- **The record of a sent letter leaves the code out.** The letters themselves look the same.

### What you must do

Nothing. This release is worth taking soon.

### Does it touch your data

No. Going back one release is safe.

---

## 1.6.6 (2026-12-25)

### What changed for your village

- **Signing out leaves nothing of yours on a form.** When somebody signs out with a role proposal or Propose a Quest open, the page is blank at once, and whoever uses that device next starts on a form of their own. When the first person signs in again, their words, files and photo are all there.
- **A visit ends with the session.** In a village with an entrance, signing out ends the visit too, also from another device, in another tab, or when the session has run its time.
- **Kept files come back whole.** On an iPhone, somebody can come back, change a word, and save or send with the same PDF and photo.

### What you must do

Nothing. If people share a device in your village, this release is worth taking soon.

### Does it touch your data

No. Going back one release is safe.

---

## 1.6.5 (2026-12-25)

### What changed for your village

- **Your own agent can send the letters you approve to the applicants you name.** Give it the list and the words in one message. It shows every letter whole first, says who cannot be written to and why, who the village writes to in Spanish, and where replies will land. A letter with a name left blank is refused. Only after your yes does each person get one letter, and the same letter never goes twice. It can also close an application with your own words in place of the standard no. This first version writes to people who applied for a role from outside; members' applications and the other forms come later.
- **What stays as it was.** Only somebody who could write to an applicant, or say no to them, can have their agent do it. The agent never chooses who gets a no, and never sees an address. An agent's own account still reads and answers no application. The words your agent quotes as your yes are kept in the record.
- **Two locks and a switch.** It works only once your village has recorded its approval of AI agents, and only for a person who has given their agent this permission. Admin, Game mechanics, has a switch that turns it off for everybody.

### What you must do

Nothing. To use it, connect your agent again and tick the new permission for letters to applicants.

### Does it touch your data

No. Going back one release is safe.

---

## 1.6.4 (2026-12-24)

### What changed for your village

- **A role proposal keeps its work.** Somebody who looks at another role and comes back finds their words, files and photo as they left them, after a reload too. "Pick up where you left off" waits on the list of roles and on their profile, and what they wrote can start a proposal for a second role.
- **What somebody wrote is offered only to them.** On a browser several people use, each person signed in sees their own unsent proposals. Every one has a way to remove it from that browser, and "Delete my data" on the visitor's profile takes them too.
- **The form says truly what is kept.** "Saved on this device" is said only of a proposal this browser holds. Otherwise the page says so, and asks before it closes.
- **Proposals take most kinds of file:** PDF, Word, Excel, PowerPoint, text, pictures, sound, video or a zip. Propose a Quest and Work With Us take one file, up to 10 MB. A file that cannot be taken is named, with what to do. Open a zip from somebody you do not know with care.
- **Each role has its own private link.** "Save and finish later" mails one for each role saved, and a saved copy changes only when somebody saves again.
- **Propose a Quest keeps its words** for thirty days, and says so when they come back.
- **On a phone, the guide holds the corner in Admin.** Fixes & features is inside her list, and the separate round button is gone.

### What you must do

Nothing. The new Spanish lines would gain from a native reader.

### Does it touch your data

No. Going back one release is safe. Proposals already sent keep every file. The older release does not take the new kinds of file.

---

## 1.6.3 (2026-12-23)

### What changed for your village

- **Holding a key down in a text box no longer stops the page.** On a slow page, a key held down could end in the "something broke" screen, in Admin and on a crowdpool's offer page among others. Each box now redraws only when its name changes.
- **An application's page says the same true thing after every act.** After an invitation, an acceptance or a refusal, every part of the page agrees. Accept says what it waits for, a not-invited letter waits ten seconds with an Undo, and "Next" opens the next person with a clean page.
- **The Gate says whose move it is.** Every card names who acts next, and "your move" counts only what is due from you now. When a role names no conversations, a yes in the review sends the proposal to the circle, with one letter to the person.
- **After sending a proposal, every screen says what is true, on a weak connection too.** The link in the confirmation email can be pressed twice, a page that could not be read says so and that the proposal is safe, and there is always a way to try again.
- **Every room in Admin opens at its top.** The guide takes the keyboard only when you ask for her, and "What I can see" says truly what she reads. A writing box draws one edge. Home says "Waiting" and "All clear" only when they are true, and a list that did not load says so and offers to try again.
- **One room in Admin that does not load no longer takes the page with it.** The room says so and offers to try again; the rest of Admin stays.
- **The roles pages read better.** A role's own page says its last day to apply. The page for choosing roles shows each role's painting. The Spanish speaks as usted throughout.
- **The strip under the header is plainer.** The small root drawing is gone; the words, the seed and the links are as they were.
- **A new agent key copies itself and comes into view,** and small controls are easier to press on a phone.
- **Typing in a long form is lighter,** because a key no longer makes the browser redo the whole page.
- **One-press links in the village's email open a page in the reader's language,** and so does the answer to an unsubscribe.
- **Setting up the village's mail provider asks for the same authority as its keys.** Connecting or changing the provider is for an admin, or for a role that holds the operator keys. Writing, scheduling and sending mail work as they did.
- **Libraries are up to date,** with a security fix in the tool that builds the app.

### What you must do

Nothing.

### Does it touch your data

No. Going back one release is safe.

---

## 1.6.2 (2026-12-23)

### What changed for your village

- **A crowdpool can take a role whose card lists no pay.** The form asks the person what the role is worth for the whole time they offer. The figure counts for their own offer at once, and for the village only when a steward agrees it, at that amount or lower. A card's own pay always comes first. Nothing falls due for delivery until its value is agreed.
- **What a person writes about their offer is kept.** It holds 160 characters where it used to be cut at 40 without a word. Past that, every word stays in the form and it says how much to trim before Send. Know-how and connections ask one question each, with no count.
- **The village's look and names have a page of their own.** In the admin garden, the Library holds Look and names: the look, the menu, words, notices, sounds and characters, each with its own save. Old links and search results open the right part.
- **Find lists every page before you type.** The pages you may open are grouped by their place, and a phone's bar at the foot has its own "All pages" door.
- **The garden offers only the rooms of modules that are on,** says when it is opening, and offers a retry when it cannot. A form can be put back to new. The Gate's board ends with each circle and its two chains.
- **Role pages read better.** An old link to a role that is gone opens a page with the roles open now. The pay split and the held bar are easier to tell apart, and the people who may edit a card are told when its last day to apply has passed.
- **More of the village's email is in Spanish:** the investor path, the investor packet and its receipt, the step-up email, and the calendar file that comes with an invitation. English email reads as it did.

### What you must do

Nothing.

### Does it touch your data

Yes, one small change (0473): the column that holds a person's words about their crowdpool offer grows from 40 characters to 160. Nothing is removed or rewritten, and it runs by itself when the new version starts. Going back one release is safe: the earlier version still works, and cuts new words at 40 as it did.

---

## 1.6.1 (2026-12-17)

### What changed for your village

- **The Tower opens to the people who run the village's mail.** A member who holds `comms.manage` through a seat or a power group, and is not an admin, now finds the Tower lit on the garden map, with its door to the desk. They reach the desk, This week, Automatic and Record, which already answered to that power.
- **Connection stays an admin's place.** The mail provider's key, the sending domain and the delivery reports' setup are out of a non-admin's row, and an old link to Connection draws the desk instead.
- Admins see the Tower exactly as before.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back one release is safe.

---

## 1.6.0 (2026-12-16)

### What changed for your village

- **Crowdpooling for a village's own co-founders.** A village can run its own crowdpool. It lists its lots, each with a minimum value, and people offer to join as co-founders. Every offer carries a role, and the person can add cash, equipment, land, materials, connections or know-how. Cash alone is pointed to the investor route.
  - The stewards shortlist offers, then accept them all together once the village's value and cash floors are met.
  - Each person confirms with the co-founder agreement in front of them.
  - Deliveries then run over the years. A role counts each moon at its pay. Things count when a steward confirms them. Cash counts when it arrives and a second key holder signs it off.
- **The Store's Crowdpool room** runs it all: settings, lots, offers, the shortlist, confirmations, deliveries, the cash still needed and the chase lists. A cash key holder who is not a steward sees only "Waiting for your second key".
- **Choose your lot.** On the campaign page, each lot category opens the offer builder with that category chosen.
- **A TEST mode.** A campaign marked TEST:
  - shows a large TEST banner across its pages;
  - sends letters that start "TEST:";
  - never issues units, equity or Voice;
  - is never shared to the hub;
  - can be removed whole by an admin when the test is done.
- **Sharing a campaign on ReGen Civics** is a switch on each campaign, off unless a steward turns it on.

### What you must do

Nothing. Crowdpooling stays quiet until a steward sets up a campaign and opens it. Opening one needs its settings complete, its lots confirmed, its approvals recorded and a co-founder agreement written. Members see nothing new before that. Nothing issues units, equity or Voice until the village sets its valuation in the room's settings.

### Does it touch your data

Yes, by adding. Migrations 0470 to 0472 add the money-in, crowdpool campaign and role-tag tables and some empty columns, and change or remove nothing that exists. Going back one release is safe: the earlier version ignores the new tables.

---

## 1.5.1 (2026-12-16)

### What changed for your village

- **A member's own agent can move named applications on.** Through the connector, a person who could press the move themselves names the applications (up to ten at a time) and the step, References and proposal or Final conversation. The first call changes nothing and shows each move and each letter that will go, and says a letter cannot be taken back. By default the agent then files one waiting ask per application, which the person answers with Yes in the app. Only when the person has given express permission in their chat does the agent make the move on their quoted words. Each move done this way is stamped on the application's timeline with the agent, the person and the words quoted, and kept in the audit.
- **A member's own agent can add notes and transcripts to a conversation.** It lists the conversations on an application the person may read, then adds either written notes (marked as drafted by the person's agent, with any read of fit marked as the agent's own for people to judge) or a private transcript file of up to an hour's talk. Only the conversation's own readers may add one, each needs the person's quoted approval, and the applicant never sees them.
- **Everything else on applications stays a person's act in the app.** Through the connector, only these two writes are open, and only with the person's approval quoted. These tools also stay closed until the village's AI approval for applicant data is on.

### What you must do

Nothing. A member who wants their agent to use these makes a token with the new scopes in the Macaw Nest.

### Does it touch your data

No migration. Going back one release is safe; moves and notes already made stay in the record.

---

## 1.5.0 (2026-12-15)

### What changed for your village

- **Your next step comes first.** Each card on the Gate board, the top of the Next act panel and the application's own page open with the act waiting on you: write up a conversation, shortlist, ask for references, follow up, move to the final conversation, send to the anchor circle, or decide. It reads the same rules the buttons use, so it never offers what a button would refuse.
- **My next steps.** A new view lists every open application with an act waiting on you, each linking to where it is done. It opens from the "My next steps" link under the board's count line. Looking at it marks nothing read. The board stays the Gate's one page.
- **Move an application on to a later step.** The people who answer the shortlist can move an application to References and proposal or to the Final conversation, from the card's Move to menu, by dragging it to a later column, or from the panel that explains a refused move. Conversations it jumps over are marked done offline with no scorecard, and notes already written stay. A missing shortlist answer is recorded as yes. The step's own letter goes with its booking link. Every move asks for one confirm and gives ten seconds to undo; after that the letter has gone and the move stays. The applicant's timeline and the card's story record who moved it.
- **On the review-first track, the Shortlist buttons show beside the write-up,** without waiting for the scorecard.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back one release is safe; moves already made stay in the record.

---

## 1.4.99 (2026-12-15)

### What changed for your village

- **An applicant can change their photo and social links on a sent application,** on the same edit form as every other answer. The form opens on what they sent: their links filled in and their photo shown as kept, with a choice to put another in its place or take it off. Taking it off can be undone before saving.
- **A replaced or removed photo is deleted.** The new one is checked by its bytes and kept in the application's own private folder, read only by the people deciding, as the first one was. The record of edits says the photo changed and never which photo it was.
- **Through an agent, links and photo stay out of reach:** the applicant's answers carry neither, and an edit that touches either is refused in words.
- **The applicant's own record of edits says "you":** "Your photo", "What you bring to each role", "Why you, before:". The reviewers' view keeps "Their ...". Spanish uses usted ("Su foto", "Por qué usted").

### What you must do

Nothing.

### Does it touch your data

No migration. Going back one release is safe; photos and links already changed stay changed.

---

## 1.4.98 (2026-12-14)

### What changed for your village

- **An applicant can change the roles they applied for after sending,** on the same edit form: add a role, take one off, or put another in place of the first. A new role must be open for applications, as on a first send. Changing roles is refused while a counter-offer is open, when another application from the same address already waits for that role, and above the limit of roles per application.
- **The review follows the change.** Conversations not yet booked follow the new roles; ones already booked, held or scored stay on the record and are never asked for again. Where the circle was asked when the application was confirmed, a removed role's circle stops being asked and the new role's circle is asked. Access to the applicant's files follows the same asks. The application's closing day stays as it was when first confirmed.
- **Notices in the app only:** the holders of a newly named role hear that an application now names their role, and holders of a removed role with a booked conversation or an open ask hear that it no longer does. The applicant gets no letter; the change is in their record of edits, under "The roles applied for".
- **A role that stays keeps its note and card** when the roles change, and a removed role's card entries go with it.
- **An older application with no time zone keeps it blank when edited,** so a save that changes nothing records nothing.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back one release is safe; role changes already saved stay in the record of edits.

---

## 1.4.97 (2026-12-14)

### What changed for your village

- **Changing a sent application keeps every answer the form does not show.** A save used to empty answers that today's form no longer asks for, on applications sent through an older form: each role's note, the love-letter tick, the card's hours, the terms' note, each role's and goal's moves and dates, and every role after the first. Those answers now stay exactly as they were unless the applicant changes them, and a save that changes nothing records nothing. Earlier values that were emptied are still in each application's record of edits.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back one release is safe.

---

## 1.4.96 (2026-12-14)

### What changed for your village

- **Nobody votes or comments on their own application, however the application is named.** The Gate's refusal now checks every form an application's reference can take.
- **The erasure promise can name how long backups keep an earlier copy.** A village that knows its backup period sets it once (`BACKUP_COPY_DAYS` in `shared/backupRetention.ts`), and the line appears beside "Erase my details" on an applicant's page and "Delete my account" in a member's settings. Until it is set, nothing on any page changes.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back one release is safe.

---

## 1.4.95 (2026-12-14)

### What changed for your village

- **An applicant follows every offer and counter-offer from their profile.** "Offers and replies" opens from their next-step card and from each confirmed application on the visitor page. Newest first, it shows what they proposed, each offer the village made (with what each setting said before it), and each reply they gave. Above the list it says what waits on whom: on them (with a link to answer), on the village, agreed, or decided. No decider's name appears, and amounts reach only the applicant's own doors.

### What you must do

Nothing.

### Does it touch your data

No migration. It reads what the application already holds.

---

## 1.4.94 (2026-12-14)

### What changed for your village

- **On a phone, an applicant's card comes before the profile's plate,** so their application is the first thing they see. On a wide screen it stays beside the plate.
- **The factual note on an applicant uses only the village's own AI key.** It never falls back to the platform's key or a member's. With no village key set, no note is written and the card says it is not available.
- **A factual note is written only for the applicant someone opens.** Opening one card no longer writes notes for others; the comparison reads the notes already written and shows "not written yet" for the rest. `gate.ai_note` still ships off.
- **A correction to 1.4.81's entry:** 1.4.81 also carried the credits that expire each month, switched off (migration 0465), described under Unreleased above.

### What you must do

Nothing. If you turn on `gate.ai_note`, set your village's own AI key first.

### Does it touch your data

No migration. Going back one release is safe.

---

## 1.4.93 (2026-12-14)

### What changed for your village

- **A newly adopted applicant who is not a member yet opens their profile cleanly.** Their profile, menu and welcome pages no longer ask for members-only things (companions, consent, tensions, what waits on them, the beyond-the-role prompts), so nothing fails and the console stays clear. Nothing is opened up on the server.
- **The adoption letter names the welcoming role in the newcomer's language,** in its start line and its buddy line.
- **The ledger can no longer freeze the database under a burst of identical transfers.** A rare case where many identical pairs posted at once could hold every connection waiting for another; each one now finishes.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back one release is safe.

---

## 1.4.92 (2026-12-12)

### What changed for your village

- **Scarlet, the admin guide, can read your team's comments on applications and prepare the follow-ups for your press.** With the guide's dock on, she reads the card notes, written conversation notes, reference follow-up notes and the conversation guide's notes on applications the person asking may open, and lists what was promised and who owns it. She can prepare an invitation, a not-invited or declined letter, a shortlist, a request for references, a letter to the applicant in their language, or a note on the card. Nothing happens until that person presses Approve, and each card can be edited or skipped first. A decision she prepares must come from the person's own words or quote a member's comment. She never sees recordings, transcripts, files, scores, votes or pay, and the applicant's story records that the act was approved with her help (Rye, 11 Dec 2026).
- **A test that never finished is fixed:** the scan that lists which routes move value no longer grows without end.

### What you must do

Nothing. With the guide's dock off, nothing changes.

### Does it touch your data

No migration. Going back one release is safe.

---

## 1.4.91 (2026-12-11)

### What changed for your village

- **The applicant board is easier to run.** Each card shows where the applicant is in the timeline. A decided proposal gets an Accepted, Declined or Withdrawn stamp once its letter is sent and moves to a Decided section, where cards can be removed (archived, and reversible) one at a time or several at once. A card can be moved to any later step, with the skipped steps recorded as done offline and nothing sent, by its Move to menu or by dragging it to a column. The column cards are compact.
- **Applicant answers in Spanish can be read in English.** A recording's words go into English on the village's own speech server; typed answers, About you included, are translated by the reader's own browser on their device, and nothing is sent or saved.
- **The person inviting an applicant chooses the order of the conversations** for that applicant; the letter, the status page and the booking link follow it.
- **The not-invited and declined letters are kinder,** with three ways to stay connected: a gathering and events, the next season's roles, and the ventures. Two new settings name the gathering and where the letters point for events. The letter can be sent in English or Spanish, and the note to the applicant may be up to 2000 characters.
- **Previous and Next on each proposal,** and a way back to all the proposals for the role.
- **Each role card on the roles page has a Copy link,** and the address bar shows the role's own address while its card is open.
- **A link an applicant pasted with an encoded line break at its end now opens.**

### What you must do

Nothing. Set the two new letter settings if you want the letters to name your gathering or your events page.

### Does it touch your data

No migration. Going back one release is safe.

---

## 1.4.90 (2026-12-10)

### What changed for your village

- **The browser tab names each page in the reader's language.**
- **A visitor's characters page no longer makes a read it cannot use,** so a visitor who has not signed in sees no failed requests there.
- **More notices read in the member's language** (bell, email and digest): appreciation and thanks, credits sent to you, a seat you were voted into or appointed to, a member who wants to connect, the library's loans, reservations, returns and weekly digest, refunded or disputed stays and exchange orders, a vote that took a role back, an adopted agreement, an accepted suggestion, the review clock's reminders, how a badge or database-export vote ended, a change request's notes, and the alert that a product payment was reversed.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back one release is safe.

---

## 1.4.89 (2026-12-10)

### What changed for your village

- **An applicant can read the roles and apply without being stopped for a code.** The roles page, each role and every step of the application no longer count toward a visitor's look around; once the look has ended on other pages, these ask for the code as before.
- **Letters in Spanish name roles and interviewers in Spanish,** with the village's approved names, the welcome letter's start and buddy lines included.
- **Joining a waitlist sends one confirmation,** only to the address that joined, in its language: the roles joined, a letter when it opens only if the box was ticked, and a one-click way off the list.
- **An early proposal for a role that opens later is confirmed "for when it opens",** not for this moon's dates.
- **After a yes, the applicant's page stops asking for a photo and links** and drops the references line.
- **The application's role picker says when every place in a role is taken for now.**
- **Reviewers can decide a whole batch at one sitting:** the limit counts per proposal, with a wide ceiling per reviewer.
- **The reviewer's proposal page is shorter and names who acts next first:** the cards and terms fold away, the role that acts comes before the circles, and the page stops making requests the reader cannot make.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back one release is safe.

---

## 1.4.88 (2026-12-10)

### What changed for your village

- **A roles rehearsal village.** A script copies a village's roles into a throwaway local village, captures every email instead of sending it, and previews every letter an applicant can receive, in each language, so the whole hiring journey can be walked without touching the live site.
- **When a first conversation has no booking link, the applicant's page and invitation say what happens next** instead of promising a booking that cannot be made. The status page no longer shows two different counts of references, and the roles page's four ways speak to Spanish readers as usted throughout.
- **Notices read in the member's language** across roles, applications, consent asks and terms; payments, exchange, exits and the forum; admin alerts and every roll; badges, role take-ups and delegation; ballots, whose closing day now reads on the village's own clock; and the endings of suggestions, grants and organisation-chart votes (bell, email and digest).

### What you must do

Nothing.

### Does it touch your data

No migration. Going back one release is safe.

---

## 1.4.87 (2026-12-10)

### What changed for your village

- **The waitlist's "write to me when it opens" box starts ticked.** People can still untick it, and if they do, the thank-you now says plainly that no letter will come.
- **The entrance's keep-in-touch question now asks about email.** It reads "email you updates", and its button reads "Yes, email me", because the profile records the answer as a yes to email.
- **Visitors whose look around has ended no longer trigger failed reads on public pages.**
- **More of the roles journey can be translated:** the pay share names and the at-risk sentence, the application's ways to get to know you and its first-cycle lines, season goals on the form, the glossary tooltips, the footer's Love Letter link, and every page's name.
- **Notifications for the library, badges, moderation, stays, introductions, quests, rites and the hidden map read in the member's language.**

### What you must do

Nothing. A village that wants the newly translatable words in Spanish approves their translations in the admin's translations list.

### Does it touch your data

No migration. Stored answers are left as they are. Going back one release is safe.

---

## 1.4.86 (2026-12-09)

### What changed for your village

- **An agent can write the words of any role card the lead approves.** The connector refused the role editor's save for a role whose id held a word like "steward" or "governance", reading the role's name as a power. It now reads the id as a name on that one route; the role's pay, holders and listing still stay a person's, and every write still waits for the holder's Yes.

- **Edit words is now for admins only and starts off on every visit.** Turn it on from Admin's header, Admin's search, the account menu, or Ctrl Shift E (Cmd Shift E on a Mac).

### What you must do

Nothing.

### Does it touch your data

No migration, nothing written. Going back one release is safe.

---

## 1.4.85 (2026-12-09)

### What changed for your village

- **The roles journey speaks to a Spanish reader as "usted" throughout.** Thirteen lines on the proposal form, the sign-in link and the visitor profile used "tú"; they now match the rest of the journey.
- **A visitor's own applications name their roles in the reader's language,** using the village's approved translation of each role's name.
- **"Raise a tension" on a role page reads in the reader's language.**
- **The founding team's tally on the roles page reads in Spanish again** ("abiertos ahora", "ocupados").

### What you must do

Nothing.

### Does it touch your data

No migration, nothing written. Going back one release is safe.

---

## 1.4.84 (2026-12-09)

### What changed for your village

- **The roles pages read in Spanish.** The roles list, each role's card and the founding team now lay the village's approved Spanish over the English: names, aims, commitments, the card's parameters, its pay note, the conversations, the circle that consents, and the shared lines every card carries. A role keeps its English address, so a shared link opens the same card in either language. New card words can be translated too: selection criteria, village goals, languages, where, onboarding steps and deliverables. Only approved, current translations are shown.
- **The proposal form's references line says what it means.** "References (optional)" sat over "Give at least two references". It now reads "If you give references, give at least two."

### What you must do

Nothing. A village that wants its new card words in Spanish approves their translations in the admin's translations list.

### Does it touch your data

No migration. Going back one release is safe: the translations stay stored and are simply not laid over the pages.

---

## 1.4.83 (2026-12-09)

### What changed for your village

- **A role that is not open yet never says it is open.** A role kept in the founding lineup while it was still marked coming soon showed "Open role" on its card while its buttons offered the waitlist. The card's ribbon, its pill and its apply-by date now follow the same rule its buttons do: an upcoming role says "Upcoming role", and only an open one says open.
- **A founding role its holders cover says "Role filled".** A held founding role still read "Open paid role" with a last day to apply, above its own "Covered" meter, and counted as open. It now says "Role filled", gives no last day, and counts as filled. A shared role below its target, or one still asking for more players, stays open.
- **Pay still to be set now reads "Open for negotiation".** It read "Pay to be determined". The cash and token split around it is unchanged, so a role paid 60% in cash and 40% in tokens still says so.

### What you must do

Nothing.

### Does it touch your data

No migration, and nothing is written. Going back one release is safe.

---

## 1.4.82 (2026-12-09)

### What changed for your village

- **An applicant changes a sent application on its own form.** "Change your application" on their status page, their visitor profile and their next-step card opens the same form with their answers in it; saving changes the application in place, and every change is on its record for reviewers. The older "Refine your proposal" step is gone, and the visitor withdraw-and-resend door with it. While editing, the review step no longer asks them to confirm an email or promises deletion after 48 hours, since neither applies to an edit. The photo and links stay as they are while editing (changing them on the edit form follows).
- **Private files on the deciders' pages open signed in.** An attachment link used to arrive signed out and fail; it now fetches the file with the reader's own sign-in and hands it over as a download.

### What you must do

Nothing.

### Does it touch your data

No migration. Two new read doors give an applicant their own answers, by the same proofs an edit takes.

---

## 1.4.81 (2026-12-09)

### What changed for your village

- **A factual note on an applicant, inside Comments, switched off.** When the village turns on `gate.ai_note`, pressing Comment on a Gate card opens one thread: a factual note per role, headed "Factual note on <role>" and marked "Written by AI", then the reviewers' notes, then the comment box, open. The note never votes, scores, ranks or recommends; an answer that judges is refused whole. It reads only the applicant's name, why, aim and the role's note, never a photo, link, voice note, place answers or anyone's vote. Reviewers only: never an agent, the connector or the applicant. It is erased with the application. The setting ships OFF; nothing is written or sent until a village turns it on.
- **Two photo uploads at the same moment leave one photo.** Replacing an applicant's photo now happens in one step, so each upload removes exactly the photo it replaced.
- **One Yes for a batch of admin writes.** An agent can put several admin changes in front of a person as one card; one press writes them all, and each write's audit line names the card, who pressed it and when. A write that needs no press of its own is refused in a batch. A draft's changes are shown to the person before they say yes (#2380, #2382; reviewed and merged by Technical Operations).
- **An applicant can edit their application in place, and every edit is noted.** Reviewers see what changed and what it said before; social links and the photo are recorded only as changed, never kept (#2394; reviewed and merged by Technical Operations).

### What you must do

Nothing. Leave `gate.ai_note` off until your village has decided how applicants are told about it.

### Does it touch your data

Migration 0469 adds tables only (a record of every edit to an application, and each reader's last-read mark). With `gate.ai_note` off, nothing new is stored for the note. Going back to 1.4.80 is safe.

---

## 1.4.80 (2026-12-09)

### What changed for your village

- **An application can carry a photo and social links.** The form asks for them, each with "I'd rather not", and the Gate shows them to reviewers. The photo is kept on private storage, never at a public address; agents and the connector cannot read it; it is not in the export or the visitor profile. Erasing an application removes both, and declined, withdrawn and never-joined applications are cleared after 90 days.
- **Earlier applicants are asked once for their links, then a headshot,** on their status page, one at a time, each with "I'd rather not". Saying no only stops the asking. The Gate's "Write to" gains two starting letters a person edits and sends; pressing one sends nothing.
- **The applicant's own photo lights the big picture** on their card inside a role on the Gate, in place of the role's painting.
- **A draft's changes are shown to the person before they say yes,** and a draft takes its changes in one call (from #2380, reviewed and merged by Technical Operations).
- **Old Pulse lines name their module.** Lines written before 1.4.70 now carry the module they came from, so a visitor stops seeing older members-only history from a module that is not public. Members and admins see the same as before.

### What you must do

Nothing.

### Does it touch your data

Migration 0468 updates existing Pulse rows (health_events) only where the module was never recorded, the line is public, and its kind is written by one known module; it adds that module's id and changes nothing else. A second run changes nothing. The photo and links add to an application's stored answers only when an applicant gives them. Going back to 1.4.79 is safe.

---

## 1.4.79 (2026-12-09)

### What changed for your village

- **Nothing you will see.** The release check that walks an applicant's journey in Firefox no longer fails by chance when it opens an emailed link in a fresh tab. Measured locally under load: 36 of 200 opens lost before, 0 of 400 after. The app itself is unchanged.

### What you must do

Nothing.

### Does it touch your data

No. No migration.

---

## 1.4.78 (2026-12-09)

### What changed for your village

- **The Gate opens on role cards.** The board starts with a grid of cards, one per role, each showing its circle, how many people are proposing for it and how many wait on you. Open a card to see that role's applicants, with the votes for that role, and "All roles" to go back. A link can open a role directly, the filters narrow both levels, and an applicant for two roles sits in both cards. The earlier view of every section stays one link away.
- **Every applicant card inside a role starts with a big picture:** the role card's own painting (the applicant's headshot will take its place once the application can carry one).

### What you must do

Nothing.

### Does it touch your data

No. No migration.

---

## 1.4.77 (2026-12-09)

### What changed for your village

- **The profile reads better on a phone.** The next step on your road now stands above the plate on a narrow screen (beside it on a wide one, as before), and the corner moon steps aside while you scroll down the page and comes back when you scroll up, reach the top, or move to it with the keyboard.
- **The proposed-changes page no longer leaves a timer running** after you leave it.
- **Two privacy tests no longer fail by chance.** They checked for a short number that a timestamp or a random id could also contain; they now check the stored fields for the full value.

### What you must do

Nothing.

### Does it touch your data

No. No migration.

---

## 1.4.76 (2026-12-09)

### What changed for your village

- **The role proposal form opens faster.** The screens shown after sending and after confirming an email now load only when they are needed, so every visitor downloads less before they start.
- **A calmer list of Sera's offers.** Easy ones come first, one line each, with one "Take all".
- **Role settings name their roles.** A setting that holds role ids shows the role names, from the org chart, on its card and on the settings page.
- **An empty value reads "blank".** A setting whose value or default is empty says "blank", where it used to end a sentence with nothing ("The platform starts at .").

### What you must do

Nothing.

### Does it touch your data

No. No migration.

---

## 1.4.75 (2026-12-09)

### What changed for your village

- **The profile is a character sheet.** Search sits at the top ("/" or Ctrl K finds anything on your sheet or in settings). A quiet sky carries the moon and the season's day, and a framed plate holds who you are, the keys you carry, roles held, paths walked and your line. Beside it is the quest log, and below it tabs for Road, Roles, Powers, Inventory and Party, one panel at a time. Every old profile link still opens its place.
- **The quest log and This week** gather a member's follow-ups in one list, with the whole log behind "Every follow-up".
- **The Road, and powers in one place.** The Road tab is shorter, and every power a member holds is read in one place, told apart from roles.
- **An Agents tab** on the profile for a member's own agents.
- **The moon opens a panel**: this moon, the review's prepare-by and send-by days, the season and its review window, and the calendar. Two new dials hold the rules, both with platform defaults: the invoice is due with the new moon review (`moon.invoice_due_days_after_review` = 0), and the season's review window is its last week (`season.review_window_days` = 7). A link opens My moon on any earlier moon.
- **Upload a picture in Admin, Pages.** Each picture box has an Upload button beside it, so an admin can set a page's image or a link preview without hosting the file somewhere else.
- **The long text box in Admin, Pages** takes the pane's light ground, with one border and the counter on the same line.

### What you must do

Nothing. The two moon dials start at the defaults above; change them in Settings if your village keeps different days.

### Does it touch your data

No migration. The moon panel reads a member's own moon and season through a new signed-in read (`/api/me/cycle`); it shows nobody else's data.

---

## 1.4.74 (2026-12-09)

### What changed for your village

- **A companion that is slow to answer now says so.** A member's companion chat gives the engine one shared time limit, under the gateway's own, so a slow answer comes back as a sentence ("did not answer just now, send it again in a moment") where the panel used to show only "That did not send."
- **Two library updates** for the database driver and the wallet library, minor versions only.

### What you must do

Nothing.

### Does it touch your data

No. No migration.

---

## 1.4.73 (2026-12-09)

### What changed for your village

- **A vote on an applicant is for one role.** Every vote names the role it is for, and the board counts and orders each role's applicants by that role's votes. An applicant for two roles has one vote row per role. Earlier votes keep counting for every role of their application until that person votes on a specific role.
- **Vote buttons are harder to mis-tap.** The vote row has its own line with larger buttons, a pressed vote fills with a tick, and a line says how you voted, with Undo. Votes stay anonymous.
- **A long list of roles fits in a role setting.** The roles that consent to, and advise on, a member's role proposal can hold up to 20 roles; seven no longer fail as "too long".
- **Scarlet keeps what you type.** The question box shows a live count past 4,000 characters and holds Send, where it used to cut a long paste without a word.
- **A calmer Fire Approvals desk.** Each group starts folded, Approvals comes first, and the introduction folds under "How this works".
- **An agenda item with no circle is settled only by whoever added it,** or the host of a session that has it on its agenda, for Resolve as well as Dismiss.
- **Waiting role-change cards go only to those who decide structure,** like the record's draft titles.
- **The fewest yeses is checked again when the people asked change.** A round that can no longer pass says so and tells the people asked; nothing decides it on its own. The person proposing never counts among the people asked.

### What you must do

Nothing.

### Does it touch your data

Migration 0464 adds one table (gate_card_role_votes) and one nullable column (gate_card_vote_history.role_id). It adds only; no vote is moved or deleted. Going back to 1.4.72 is safe.

---

## 1.4.72 (2026-12-08)

### What changed for your village

- **The applicant card says Timeline.** The card's dated diary of an application is called "Timeline" where it said "Story", in every Gate sentence that names it, in English and Spanish ("Cronología").
- **A shared applicant board link opens the garden.** A link to a garden place now opens the garden view, even for someone who once chose "See the old admin dashboard" on their device. Choosing the old dashboard still works.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.71 is safe.

---

## 1.4.71 (2026-12-08)

### What changed for your village

- **The Live Sessions room reads in Spanish.** Stage names, the next-step bar, building the agenda, the add form and its words, and dates in the page's own language. The new Spanish is marked for a native speaker's review.
- **An agenda item with no circle is dismissed only by whoever added it.** The host of a session that has the item on its agenda may dismiss it there too. A facilitator of another room, a secretary or an admin can no longer dismiss it for the whole village. Resolve is unchanged.
- **A minimum of yeses no round can reach is refused.** When the season proposal's minimum yeses is higher than the number of people holding the roles asked, the setting is refused and the page says why, so no proposal is left open for ever.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.70 is safe.

---

## 1.4.70 (2026-12-08)

### What changed for your village

- **Visitors see only the Pulse lines that are theirs to see.** Map, conflict, badge and event lines now say which module they came from, so they follow that module's visibility. Governance lines reach a visitor only while governance is open to visitors; members and admins keep every line.
- **Live Sessions ask one place who may host and settle.** Who hosts a room and who settles an item is now decided in the village's one capability gate. Nobody gains or loses a right.
- **Draft titles in the Approvals record go only to those who decide structure.** A role draft published or put back is listed for admins and holders of the power to decide the village's structure, and not for every inbox reader.
- **The Confirmed page tells the truth.** A proposal sent from an address already proved now says it has reached us, instead of asking the person to confirm an address they never had to confirm. In English and Spanish.

### For contributors

- A guard test (server/lib/eventOrigins.test.ts) fails on any public Pulse event with no module of origin that is not on its named allow-list.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.69 is safe.

---

## 1.4.69 (2026-12-08)

### What changed for your village

- **The admin helper hands the AI only what it needs.** When the helper reads applications, only a named list of fields reaches the AI provider (ids, role, status, stage, consent, dates, the applicant's name and their own words); any new field is left out by default. Newly left out: the applicant's email, their answers about where they live, objection reasons and advice given.
- **Your agents' history reads in plain words, in your language.** The Nest's list of what your agents did names each permission in words, where it showed codes, and reads in Spanish for Spanish readers.
- **No refused requests behind the scenes.** Your work and a role application page no longer ask for things the reader may not see (the outside record's count while that module is off, the saved split and the walkthrough for someone who may not read them), so a member's page sends no refused requests.
- **Visitor reach is checked in one place.** Pages that mix modules ask the visitor doors' own check; nothing a reader sees changes.
- **Includes 1.4.68, which was never released on its own.** The Spanish refusal words from the 1.4.68 batch reach villages with this release.

### For contributors

- The refusal rewrite verifier runs its strict check only on a branch that rewrote a refusal. Since 1.4.68 it failed every other branch, and main.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.67 is safe.

---

## 1.4.68 (2026-12-08)

### What changed for your village

- **Refusals the server sends now read in your language.** When the app tells someone no (a wrong password, a closed quest, a vote that has ended, and about 1,400 sentences in all), the page now shows the reason in the reader's language, and Edit words can find and change it. The English still travels with every refusal, so nothing breaks for a page or a tool that has not learned the codes. About 430 refusals that build their words in other ways, the notices members receive and the emails the village sends keep their English for now.

### What you must do

Nothing. Your village's own pages, role cards and emails keep the words you wrote.

### Does it touch your data

No migration. Going back to 1.4.67 is safe.

---

## 1.4.67 (2026-12-08)

### What changed for your village

- **The Fire's Approvals become one desk.** Waiting items are grouped by kind (roles and structure, settings and page words, seatings, the village map, and the rest), each group folds with a count, and each card folds to one line that opens to "Now" and "If you approve". Filters show what is ready, what needs a fix first, and what lapses soon; ticks stay inside one group, so one press never approves two kinds. Your work becomes the same desk of folding groups, and the separate Held room is retired: its suggestions now sit in the connector's group, and every old Held link opens there. Who may approve anything is unchanged.
- **A role card change that cannot be published says why.** A change that breaks the role card rules (for example more than 6 accountabilities) is refused when filed, and one already filed shows the reason with no Approve button, so it can be fixed on the draft page.
- **Decisions are not lost.** "Decided in the last 30 days" lists every draft published or put back through any door, a draft put back on its own page shows as put back, and a circle's decision log records consent reached between meetings.
- **Live Sessions: leaving keeps the record right.** When everyone leaves a room, its clock now stops at the last moment anyone was seen, so the minutes keep the running item's time; a late "still here" can no longer bring someone back after they left.
- **A submitted role proposal's card shows its own aim and goals,** where it said "No season plan filed yet".
- **The Nest's permission sentences are translated into Spanish.**

### What you must do

Nothing.

### Does it touch your data

Yes, one addition: migration 0462 adds an empty `left_at` column to the people in live session rooms. Nothing existing changes. Going back to 1.4.66 is safe; the older version ignores the new column.

---

## 1.4.66 (2026-12-08)

### What changed for your village

- **The admin helper never hands the AI an application's terms, references or Beyond the role.** When the helper reads applications to answer an admin, a member's own terms choice with its figures, the names and contacts of references, and the Beyond the role answers are taken out before anything reaches the AI provider.
- **A module's setting decides what a visitor can reach on pages that mix modules.** "Public" means visitors and members, "members" means members only, "preview" means admins, "off" means nobody. The network feed and the apply form follow the setting; a link an admin makes still opens the apply form. The admin labels say "Visitors and members" and "Members only".
- **Live Sessions: Resolve and Dismiss show only to people in the room.** An admin or the person who brought an item, if they have not joined the room, no longer sees buttons that would refuse them.
- **The Nest updates when you make your first token.** The setup guide and the empty list give way to your token and its acts without a reload.
- **Visitor pages say "Your visit"** in the browser tab, where they said "Plan a visit".
- **A visitor's Gene Keys page no longer asks a members-only address** (it gave an error on every visit).
- **A visitor in review sees "Follow your proposal"** on the path button that leads to their applications, where it said "Open the quests".

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.65 is safe.

---

## 1.4.65 (2026-12-08)

### What changed for your village

- **Scarlet's chat says why a message did not send.** In place of a bare "That did not send.", the chat now gives the reason: the village's own sentence, today's share of the guide's thinking used up, the thinking service not answering, no connection, the village taking too long, or being signed out. The words you typed stay in the box, and a dropped connection no longer leaves the panel stuck.
- **Scarlet's message box comes first.** Opened from the corner, the companions open on the chat, then the companions and their cards, then the guide's doors.
- **The companions stay put when you scroll** the profile.
- **My moon and the corner moon agree on the day the moon turns.** Both now read the village's own day, so on the evening a moon turns they no longer show different moons.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.64 is safe.

---

## 1.4.64 (2026-12-08)

### What changed for your village

- **Season role proposals ask the right people.** A village can name which roles consent to each role holder's proposal for the next season (the word "anchor" means every role seated in the anchor circle), which roles advise, and how many yeses settle it. Above zero, a proposal is consented once that many people have said yes and nobody has objected; the proposer is never asked about their own. The season page shows how many role holders have proposed. All three settings start empty, which keeps today's rule.
- **Tasks can arrive as offers.** A task asked of a role now waits under "Offered to you" until the person presses Accept, Not mine (hand it on, with a reason) or Ask me later. Each task can show where it came from: the call, its day, the words said and the season goal it serves. Tasks from a call are offered to every holder of the role; the first to accept takes it, and an offer nobody takes after two weeks goes to that circle's agenda. A setting, off by default, makes every new task from Organisational Memory arrive as an offer.
- **Live Sessions: suggested for this meeting.** The room's card of library items is headed "Suggested for this meeting", soonest needed first. The facilitator or secretary, the person who brought it, and admins can resolve an item with one line written into the room's record, or dismiss it; the bringer is told. Bringing an item asks which other circles it concerns, what would settle it, and when it is needed by.
- **Live Sessions: presence holds through a locked phone, and a Leave button.** Someone who joined counts as here for 15 minutes without a sign of life, so a locked phone or a call in front no longer drops them. A small "Leave the room" link sits opposite "All sessions". The next step bar is on every stage for the facilitator.
- **Your Claude can add agenda items by circle name,** and the connect page ticks that permission by default.
- **Connecting Claude is plain.** "Your agent" opens with a standing Connect Claude card: the address, a Copy button, and the words "There is no secret to copy". Making a token asks what it is for first, offers each member only the permissions they may hold, and names every permission in words, on the connector's consent page too.
- **The Macaw Nest is open to every member, at /nest.** "Your agents" sits in the account menu under My profile. The Nest opens with Make your token and Connect Claude, shows yeses waiting on you, your tokens with a revoke button, and the whole history of what your agents did, with Show all. A member with no agent yet sees a "Get your agent set up" guide. Admins also see doors to the admin Nest.
- **An agent's waiting yes always shows** on Your work, even where the member's queues are closed to them, so it cannot lapse unseen.

### What you must do

Nothing. To use the season consent rule, set the three role-proposal settings in Admin before members submit, because who is asked is fixed when a proposal is sent.

### Does it touch your data

Yes, two additions. Migration 0460 adds five empty columns to the agenda library and a new table for the circles an item concerns. Migration 0461 adds six empty columns and one index to member tasks. Nothing existing changes. Going back to 1.4.63 is safe; the older version ignores the new columns and table, and reads a settled library item as taken up.

---

## 1.4.63 (2026-12-08)

### What changed for your village

- **Your village guide comes first in the companions' menu.** The guide's row now heads the list, above the member's other companions.
- **Edit words in the companions' menu is for admins.** The row shows only for an admin who may edit words. Anyone else who may edit words still finds it in the account menu and the More sheet.
- **The two download icons line up.** Beside Edit words and Fixes & features in the companions' menu, the guide download icons now stand in one column.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.62 is safe.

---

## 1.4.62 (2026-12-08)

### What changed for your village

- **Every word written into the app's screens can now be translated and changed with Edit words.** The last screens with words written straight into the code (Admin's messages and go-live plan, and small pieces such as dates, lists and labels across the app) now go through the village's word list. The English reads the same; the Spanish is a first draft marked for a native speaker to read over.
- **Common refusals speak the reader's language.** When the village says no to signing in, applying, a quest step, a vote or a thank-you, the reason now shows in Spanish for a Spanish reader, and an admin can change its words with Edit words like any other sentence. Other refusals still read in English for now.
- **New words stay translatable.** The build now refuses any new English written straight into the code, so the app cannot slip back.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.61 is safe.

---

## 1.4.61 (2026-12-08)

### What changed for your village

- **Edit words is in the companions' menu.** For anyone who may edit words, the menu that opens from the companions' button now holds an Edit words switch just above Fixes & features, on a phone and on a computer. It stays in the account menu and the More sheet too. Its mark is now a pencil on lines.
- **Two how-to guides you can upload.** In Admin, Make this yours, Pictures, How-to guides, upload a PDF guide for Fixes & features and one for Edit words. Once one is uploaded, a small page-and-arrow download icon stands beside that button wherever it appears, so a member can keep the guide. The field takes only a PDF uploaded to your village; with none uploaded, nothing changes.
- **About 1,970 more of the app's sentences can be translated and changed with Edit words,** mostly on Admin's screens. The English reads the same; the Spanish is a first draft marked for a native speaker to read over.

### What you must do

Nothing. To offer the guides, upload them under How-to guides.

### Does it touch your data

No migration. Going back to 1.4.60 is safe.

---

## 1.4.60 (2026-12-08)

### What changed for your village

- **A verified visitor confirms at once.** When a visitor who has already confirmed their address on this device sends a proposal for that same address, it is confirmed straight away with no extra email. Any other address, an unverified device or a test entry still gets the confirm email.
- **Visitors have a profile like members.** A verified visitor can add a photo, a short bio and their characters from About you. Their photo is kept private. When the Gene Keys module is open to members or the public, a visitor can also work out their Human Design and Gene Keys; birth details stay on their device and their lines are private. Delete my data removes all of it.
- **Live Sessions: the agenda library shows while the agenda is built.** Items brought to a circle's library during a call now appear in the open room within about 15 seconds, newest first. A room run from a template, such as the Monday rhythm, shows the library under the flow from the first stage.
- **The session card leads with the day's meaning.** The daily card opens with the day's theme and what it asks of the team, in plain words. The gate, line and channel numbers move into a fold. The personal Today card does the same.
- **About 950 more of the app's sentences can be translated and changed with Edit words.** Admin screens (events, housing, land, brand, modules, needs, org chart, players, power panels) and member pieces (map, my moon, onboarding path, greenhouse, profile) now go through the village's word list. The English reads the same; the Spanish is a first draft marked for a native speaker to read over.
- **The admin helper keeps pay and terms away from the AI.** When the helper reads applications to answer an admin, it no longer hands any pay, allowance, bonus, offer or agreed terms to the AI provider. Ids, roles, status, stage and consent still go, so its answers are unchanged.

### What you must do

Nothing.

### Does it touch your data

Yes, one addition: migration 0459 adds a table for visitors' profile details. Nothing existing changes. Going back to 1.4.59 is safe; the older version ignores the new table.

---

## 1.4.59 (2026-12-07)

### What changed for your village

- **About 3,400 more of the app's sentences can now be translated and changed with Edit words.** Words that were written straight into the code on the calendar, wallet, agents, canvas, messages, companions, governance, gratitude, journal, joining and many more screens now go through the village's word list, so they show in Spanish where a translation exists and an admin can change them in place. The English reads the same as before.
- **Spanish for these screens arrives as a first draft.** Each new Spanish line is marked for a native speaker to read over; until then some of these screens show their English to Spanish readers.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.58 is safe.

---

## 1.4.58 (2026-12-07)

### What changed for your village

- **Fixes & features lives in the companions' button.** A tap on the companions (or the guide's macaw) now shows each character and, nearest the button, Fixes & features: "Report a problem or suggest an idea". The phone's separate round button on the right is gone; inside Admin, where the companions do not stand, it stays. The form's mark is now a wrench and a spark, for a fix and a new idea, everywhere it appears (the footer too).
- **The Words list names things plainly.** A drafted translation says "Drafted from the English change" where it said "a former member", and a published put-back reads "The platform's words are back" where it said "Replaced by a newer change".
- **Typing in the Edit words box no longer redraws the page more than it must.** The page is now told to draw again only when a word really changed, and a page that rewrites its own address is no longer drawn again for it. If a page still keeps drawing itself while an unsaved change is shown, the change comes off the page for a moment and the page settles; nothing typed is lost, it stays in the box and saves as usual.
- **Marks in the middle of a sentence read as square brackets.** `Take a <0>Quest</0>, do the work` now reads `Take a [Quest], do the work` in the box, with a line saying the words in brackets have their own look. The marks go back exactly on Save.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.57 is safe.

---

## 1.4.57 (2026-12-07)

### What changed for your village

- **Delete my data clears everything left at that address.** A visitor who asks for their data to be deleted now also loses their saved, unsent proposal drafts, any investor key held for that address, and their entry in the address book. A member who leaves the village has their saved, unsent applications deleted with the rest.
- **The Gate counts and chips agree.** One rule now decides when a proposal went to the anchor circle, so the number on the board and the chip on each card say the same thing.
- **Edit words reaches words inside dialogs.** Words in a pop-up, such as the Fixes & features panel or a confirm box, can now be changed like the words on a page. The editor opens on top of the dialog and closing it leaves the dialog open. Words that appear in several places are named by where they appear.
- **The Outside page sits properly in the Admin garden.** Its title block gives way to the garden's own header, and the Treasury desks fit beside the guide.
- **Updated tools underneath.** The build actions, the development tools, the icon set, the image library and a style helper are on their newer versions. The database connector stays on its current version until a choice about encrypted database connections is made.
- **The applicant walk test is steadier in Firefox.** A test-only change: a finished page closes only after the next one has loaded.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.56 is safe.

---

## 1.4.56 (2026-12-07)

### What changed for your village

- **The resume link starts a new visit.** Opening a link to finish a saved proposal now lets the person past the entrance as a new, unverified visitor, so they can finish their proposal. To see their visit page and profile they enter the code sent to their address. A returning visitor on a new device enters that code once.

### What you must do

Update to this release.

### Does it touch your data

No migration. Going back to 1.4.55 is possible, but this release is the one to run.

---

## 1.4.55 (2026-12-07)

### What changed for your village

- **Admin works on a phone.** Every admin page fits a 390 px phone with no sideways scrolling. The Find and guide bar sits on the bottom edge, the guide stays in her sheet, the Gate's board fits, a place's name and rooms come before its side list, each place's rooms sit on one line with "More rooms" for the rest, the status band is one row, and tap targets are at least 44 px. A module or Events switched off reads as a state of the village, never as an error.
- **Choosing who a letter goes to.** The Tower's desk shows who a letter goes to in one line with Change. Change opens a chooser beside the desk on a wide screen and from the bottom on a phone: a search, short sections, gatherings newest first, and the people who proposed for a role chosen in place. Each choice shows the size of its group. Letters still go only to people who said yes to them, and the count comes before any send.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.54 is safe.

---

## 1.4.54 (2026-12-07)

### What changed for your village

- **No dead ends on a role card.** A card that takes no proposal (the role is held and not recruiting, or its card is still being written) now says why and offers "See the open roles", and "No account needed." appears only under a real way to propose. On a wide screen the last tab ends with the way to propose (or the open roles), where Next used to be.
- **The proposal form is easier to finish.** A visitor the entrance already verified finds their name and email filled in (they can change them). The years slider reads "Move the slider" until it is moved. Every screen after Send says they can check where their proposal is any time in their profile, with a link that lands on their proposals; a visitor who opens /profile goes to their visit page.
- **Nothing asked twice on the setup road.** The village's identity rides on "Name your village", the needs on the purpose statement, and the guide on "Connect the AI guide"; the assistant key sits beside the guide, and the currency box draws on the money stone.
- **The Nest links each agent to its settings on Players,** landing on that agent's row.
- **Steps that run once at start now record themselves properly.** Several ran side by side and could erase each other's record, so some ran again on every start. Each is now recorded as it finishes, and one that fails is tried again next start. The copy of proposal words for people accepted before 1.4.42 reads the records correctly and runs once more on the first start of this release; its counts, with no names, are in the admin audit trail.

### What you must do

Nothing.

### Does it touch your data

No migration. On the first start, three earlier start-up steps may run once more and then record themselves; each is safe to repeat. Going back to 1.4.53 is safe.

---

## 1.4.53 (2026-12-07)

### What changed for your village

- **One org chart.** The Hall's Org chart now draws the same chart as the Map, with its search, filters and shapes, and works even where the Map is switched off. A role card shows what the person reading it may do: Terms and history (with a note for terms ending within 30 days), seat someone, unseat, and power groups, each only for people who hold that power. Full role-card editing opens on its own page, and old Org chart links still open.
- **One setup road.** Each set of the village's published words sits on the stone it describes, one progress count runs across the road, and the old setup link opens the road at the right stone: the stone holding a named setting, the stone you last worked on, or the first stone not yet walked.
- **The Gate's cards do the whole job.** A form's card now carries Decide: Accept, Decline, Tomorrow, Next week, Redirect and Remove, with a reason and a short Undo, through the forms desk's own routes and power. The desk's links panel (the public link, links made for one person, revoking one) and a voice player with Transcribe are on the board too. Role progress folds into the board as a Circle filter and a "How roles are going" panel; circle leads who are not admins keep their own page.
- **Download applicants (CSV)** on the Gate's board, for admins and founders only: name, email, what they proposed for, kind, stage, date, whether they said yes to letters, and whether they are already a member. Nothing else from a proposal is in it, every download is recorded in the admin audit trail, and agents cannot download it.
- **The Tower lists your drafts,** and the letters the village writes for you can be seen as they will arrive and sent to yourself as a test.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.52 is safe.

---

## 1.4.52 (2026-12-06)

### What changed for your village

- **Explained words read plainly in Edit words.** In a sentence such as "Quests pay in Village Credits and Village Voice", the box showed `<0>{credits}</0>` around each explained word. It now shows `{credits}` and `{voice}`, the parts the app fills in, and the explanation stays on those words when you save.

### What you must do

Nothing.

### Does it touch your data

No.

---

## 1.4.51 (2026-12-06)

### What changed for your village

Things found by using Edit words on a live village, and by tapping every piece of text on 30 pages at computer and phone width.

- **A sentence with an explained word can be tapped.** A sentence holding a word that opens an explanation, such as "Quests pay in Village Credits and Village Voice", said it could not be changed. Edit words now reads only the words you can see, so these open the editor like any other.
- **No code marks at the ends of the box.** A sentence that starts or ends with an icon or a link showed a mark such as `<0/>` in the box and asked you to keep it. The box now holds only the words, and the icon or link stays where it was when you save. A mark in the middle of a sentence (around a link or an explained word) stays in the box, and the editor now says what it is.
- **Menu buttons can be changed.** The words on a button that opens a menu, such as "Village" or "Govern" in the top bar, now offer "Change these words" or "Open the menu", as links already did.
- **A button with an arrow or icon beside its words** (such as "← The grounds") now opens the editor wherever you tap it. Before, a tap on its edge or its arrow pressed the button.
- **The welcome page's three cards** (Quests, the thanks wall, How we decide), three checks on the role proposal form, two labels on the token card and two boxes in the exchange were never prepared for translation. Spanish readers saw them in English and Edit words could not change them. They now have their Spanish and can be changed. A check in the build stops this from coming back.
- **Two crashes fixed.** The token card ("The village on Base", for a village with tokens on chain) and the exchange's swap controls (for a token listed for swapping) stopped the page with an error. Both now show.

### What you must do

Nothing.

### Does it touch your data

No.

---

## 1.4.50 (2026-12-06)

### What changed for your village

**Edit words: change the app's own words where you read them.**

- **Turn it on from the menu.** A person who may write the village's page words sees "Edit words" in the menu. With it on, a thin bar sits at the top of the screen and any words you tap open a small editor. You type the new words, press Save, and the page shows them at once, to you alone.
- **Everyone else sees them at the daily publish.** Your changes wait in "Words waiting" (open it from the bar's count) and go live for everyone at 04:00 in the village's own time. A founder can press "Publish now" to send them at once. Each one can be undone while it waits, and a live change can be put back to the platform's words.
- **Binding screens stay closed.** Words on sign-in, payment, agreement, consent, leaving, voting and value screens, and the pieces only those screens show, can never be changed this way. Tapping them says so, and a change for them is asked for through Fixes & features.
- **Spanish follows with a yes.** When you change an English sentence that has Spanish, a Spanish draft of your new words waits beside it for a person to say yes. Until then Spanish readers keep the Spanish they had. Undoing the English withdraws its draft.
- **Two new settings,** under Admin, Game Mechanics, Platform: "Let admins change the app's words in place" (on) and "Hour the changed words go live" (4). Off hides the switch and refuses every change; words already live keep showing.
- **It costs visitors nothing.** A village with no changes makes no extra request, and changes that are live arrive as one small file.

### What you must do

Nothing. The people who already hold the power to write the village's page words can use it straight away.

### Does it touch your data

Yes, by adding. Migration 0458 adds one new table, `ui_word_changes`, that holds each change and its history. Nothing existing is altered. Going back to 1.4.49 leaves the table in place and unused, and the app shows the platform's words again.

---

## 1.4.49 (2026-12-05)

### What changed for your village

Small things found by using Fixes & features on a live village a second time.

- **A fix's title reads as a title.** On "What reports changed", in the Store's thanks list, in notices and on a builder's order, a long first line used to be cut mid-sentence with no mark. Now it shows the first sentence, or stops at a whole word with an ellipsis. A person's own title in a notice is cut the same careful way.
- **The name switch tells the truth.** "Show my name beside fixes I reported" can be turned on by someone who is not yet a member of the village, and their name still cannot show. The line under the switch now says so: their first name will show once they are a member, and the choice is kept until then.
- **A new release marks its fixes live within a minute.** It used to take up to a quarter of an hour after the village restarted on new code.
- **Plainer words in three places.** The Store says how a fix got its size in one short phrase ("small, from the builder's own count"; "nobody sized it yet, so it counts as small"). "What goes with this" says "screen sharpness" where it said "pixel ratio". The notice for a fix being built again no longer repeats its own title.

### What you must do

Nothing.

### Does it touch your data

No. There is no migration in this release.

---

## 1.4.48 (2026-12-05)

### What changed for your village

- **Thanks in tokens for the people whose reports became fixes.** In Admin, the Store has a new list, "Thanks for fixes".
  - It shows each person whose report became a fix that is live and that a founder has confirmed works: what they helped with, the size of each fix, what is owed and what was already sent. You can send one person's whole total in one press, or one fix at a time, or skip one with a sentence saying why.
  - **Nothing is sent until a founder confirms the fix works, and nothing is ever sent without a person pressing Send.** Nobody can send thanks to themselves, an AI helper's account can never send it, and the same thanks can never be sent twice.
  - **The amounts are yours to set:** 1 for a small fix, 5 for a medium one, 10 for a large one to begin with. The size comes from the builder's own count of the change when there is one, and from the judge otherwise; the judge alone never calls a fix large. You can set a size by hand, except on a report you sent yourself. Someone who reported the same thing as another person gets the small amount.
  - **Paid in Gratitude unless you choose another token.** In Gratitude, the thanks comes from the village itself under the name "Game Builder", up to a limit each moon that you set (200 to begin with). It counts in that person's share of the moon's Gratitude pool like any other Gratitude they received. The Game Builder is the village and never counts as a person: it is not a face on the gratitude wall's web, it retires no example cards, and it is not counted among the people who thanked someone.
  - The gratitude wall says only "Game Builder thanks you for helping improve the village." What the fix was about stays in that person's own notification and in Your reports, so the public wall never shows what somebody reported.
  - If your village requires a second signature above an amount, a thanks above that amount waits for one too, and the person being thanked cannot be the one who signs.
- **A builder can show you its fix before it lands.** A builder working on an accepted report can attach up to four pictures, each marked before or after. They appear on the report's card in the Fire, with what the builder says it changed ("3 files, 41 changed lines, no change to the database"). An admin answers **Looks right** or **Not yet** with one sentence. The builder reads that sentence, and on a village that shows orders as GitHub issues it is written there too, so the form refuses a sentence that names a member. Pictures are of a test village, never of a member's screen. They are kept in a private folder, only admins can open them, and they are removed when a build is given up or handed to someone else.
- **A warning when a fix makes a page worse.** Once an hour the village looks at each fix that went live in the last seven days and compares the errors people's browsers reported on that page in the two days after with the two days before. If they rose (at least three more, and at least double), the report comes back to "Waiting on you" on the board with one plain sentence and both numbers. Press **Seen** once you have looked. Nothing is ever undone by the village on its own.
- **A page that shows what people's reports changed.** Signed-in people can open "What reports changed" from the footer or from Your reports: every fix that is live, newest first, in a line of plain words, with how many people reported it. A person's first name shows beside a fix only if they turned on "Show my name beside fixes I reported" in Your reports. It is off until they do. A fix that touched money, signing in or members' details is listed without its detail.
- **Smaller things found by testing Fixes & features on a live village:**
  - Your reports has a Back button to the form.
  - The footer has a clear Fixes & features button, and the phone's round button is easier to see.
  - A report that calls itself a test is never accepted without a person, and the judge no longer takes a report's own word that something was checked or approved.
  - The old admin's Feedback tab points to the new board.
  - The form no longer asks for more detail before you have typed anything.
- **A builder's tool says more.** `scripts/fix-desk.mjs` can attach pictures (`attach`), reads one order correctly (`show`), gives a refused picture its own plain sentence and exit code, and only sends a picture file from the folder it is run in or the computer's temporary folder.

### What you must do

Nothing. Thanks are only sent by a person, from the Store.

If you use the fix desk and want to thank people in tokens:
1. A founder confirms each live fix works, on its row in the Store's "Thanks for fixes" list.
2. Look at the three amounts and the token beside the list, and change them if you wish.
3. Press Send for a person, or for one fix.

### Does it touch your data

Two migrations, both additions only.
- `0456_fix_desk_pictures`: one new table for builders' before and after pictures.
- `0457_fix_thanks`: one new table that records each thanks, and two new empty columns and an index on the table of grants waiting for a second signature.

Nothing existing is changed or removed. Going back to 1.4.47 is safe. One thing to know if you do: a thanks that was waiting for a second signature when you went back would be signed by 1.4.47 as an ordinary grant by hand, so finish or decline waiting ones first.

---

## 1.4.47 (2026-12-04)

### What changed for your village

- **Fixes & features: one easy way for anyone to say what broke or what they wish for.** It replaces "Share feedback" everywhere and keeps everything that did.
  - **On a phone,** a round button at the bottom right of every page opens it in one press. The companions and the guide moved to the bottom left to make room. On a computer nothing moved.
  - **On a computer,** copy a screenshot and paste it anywhere on a page outside a text box, and the form opens with the picture attached. The footer and the menu carry a "Fixes & features" link too.
  - **The form asks one thing first:** "What happened, or what do you wish it did?", typed or spoken. When your village has its own AI key, the guide may ask one or two short questions and reads back what it understood. Without a key, or whenever the guide is slow, the form is the one you know.
  - **"What goes with this"** lists, in plain words, the page details sent with a report (the page, the screen's size, the browser, recent errors on the page). Never a name, a message or anything stored on the device. A private code inside a page's address, such as a door code, is blanked before it leaves the browser.
  - **The person who reported hears back** in their notifications when the report is accepted, when the team has a question, and when the change is live, each time with a link back to the page they reported from. "Your reports" shows where each one stands, and a live fix asks "Is it fixed?" with Yes and Not yet. "Not yet" sends it back to the team.
- **The Fire has a board for them.** The Feedback tab is now a board with four columns: Waiting on you, Being built, Live and Declined. On a card you can accept in one press, decline with a sentence the person will read, ask them a question, mark a report as the same as another, and send one that came back to be built again. A second face, "Who helped", counts for each person the reports they sent, how many were accepted, went live and were confirmed fixed. Only admins see the board. The old address still opens it.
- **New, and off until you turn it on: the fix desk.** It lets a village sort reports with help and hand accepted work to a builder it trusts.
  - A judge (it uses your village's AI key) sorts each waiting report into green (small and clear), yellow (needs a person's press) or red (a founder decides), says why, and drafts a work order in its own words. It links repeats of the same report.
  - A founder's own fresh report is accepted without a wait, unless it is red. Everyone else's waits for a person, until you choose otherwise with the green lane setting.
  - A builder, a person or an AI helper of any kind, can read accepted work orders and report back through a small door opened by a key you make up yourself (the "Fixes & features desk key", under Integrations). An order never carries who reported or their own words. A builder sees a report's picture only if you allow it and the person was told so before they sent it.
  - `docs/FIX_DESK_BUILDERS.md` is the guide for whoever builds, and `scripts/fix-desk.mjs` is their tool. A village that keeps its own copy of the code on GitHub can also show orders as issues there (`.github/workflows/fix-desk.yml`, off until its two settings exist).
- **Every message in this feature says what happened and what to do next,** in plain words.

### What you must do

Nothing. Everything new about sorting and building is off.

If you want the fix desk, in this order:
1. In Admin, Game Mechanics, Platform, turn on "Turn accepted reports into work orders". Leave "Who accepts a small, clear fix" on "A person accepts each one" to begin with: the board then shows the judge's lane beside your own decisions, so you can see whether you agree with it before letting green reports go on their own.
2. To let a builder in, make up a long random string of 32 characters or more with no spaces (a password manager's generator makes a good one) and save it under Admin, Integrations, "Fixes & features desk key". Give the same key to your builder.
3. Only if you want builders to see pictures, turn on "Builders may see a report's picture" in the same place. From then on the form tells people so before they send.

### Does it touch your data

One migration, `0455_the_fix_desk`. It only adds: new empty columns on the reports table (`feedback_items`) and one new table for the notes between a reporter and the team (`feedback_notes`). Nothing existing is changed or removed. Going back to 1.4.46 is safe: that release ignores the new columns and the new table.

One thing about new reports only: the page address stored with a report now has a private code in it blanked, and is no longer stripped of ordinary numbers. Reports already stored are not rewritten.

---

## 1.4.46 (2026-12-03)

### What changed for your village

- **An onboarding step can carry the version of the document it links to.** The path editor has a "Version of that document" field. A newcomer sees "Version: X" on the step, and once they tick it, "You read version X." So you can tell who read which version of an agreement or handbook.
- **The role form says the right thing for an always-checked role.** For a role set to "Always background-checked", the form no longer offers a background check instead of references. It says a check happens for this role whatever the references say, that references are still asked of anyone shortlisted, and that the village covers its cost. Other roles keep their words exactly as before. An always-checked role has its own consent wording version, so a tick given on the other roles' words is refused there and asked again.

### What you must do

Nothing.

### Does it touch your data

One migration, `0454_a_step_keeps_the_version_that_was_read`, adds one empty column to onboarding ticks (`onboarding_items.done_version`). Nothing existing is changed. Going back to 1.4.45 is safe: that release ignores the column.

---

## 1.4.45 (2026-12-02)

### What changed for your village

- **The Tower's desk writes to people who proposed for a role.** "Who it goes to" now offers everyone who proposed for a role, the people who proposed for chosen roles (and stages), or people you choose from the proposals. Only people who said yes to letters receive it, the count comes before the send, and only someone holding both the village's letters and the applicant desk can send it.
- **People accepted before 1.4.42 keep their own proposal words too.** On the first start of this release, each accepted person's own words from their proposal are copied into their profile, every part private. Nothing is overwritten and the proposals do not change. The counts, with no names, are in the admin audit trail.
- **The Gate's board is easier to work.** The tabs Questions and Joining are now Enquiries and Join requests. Open is each card's main button, and a click on a card's blank space opens it. An investor's card can let them in right there, with one plain question first and the same warning for an address nobody proved.
- **The Stage's investors become two doors:** new interest at the Gate, those let in at the Store. "Accept or decline on its page" now opens the forms desk instead of looping back to the board.
- **One setup road, part 1.** The guide and the map's styling move to the Purpose stone, and hosting moves to the Host stone, so each Make this yours step sits on the stone it belongs to.
- **Fixes.** The voice recorder closes its audio once (it raised "Cannot close a closed AudioContext"). Crash reports keep the whole chunk name and the exact line and column of our own frame, so a crash can be traced to its statement.

### What you must do

Nothing.

### Does it touch your data

No migration. The first start copies accepted people's proposal words into their own profile data, private, once. Going back to 1.4.44 is safe.

---

## 1.4.44 (2026-12-02)

### What changed for your village

- **Make power groups yourself, in plain words.** The Power groups tab in the Hall now lets an admin make a group (a name and what it is for), rename or reword it, and give it powers from a plain-language list you can search ("email" finds the email power). Type a person's name to see what they can do now and where each power comes from. Every change asks one plain question first and sends nothing until the yes. The capability gate stays the one authority; no power changes what it opens.
- **Your agent can rename a power group too,** only with your Yes in the app and your permission quoted in the audit, never for a group carrying a power on the never list.
- **The Hall opens on the Org chart.** All forms moves to the Fire, and the forms of people asking in still light the Gate alone, so each form is counted in one place. The Hall and the Gate keep breadcrumbs to it.
- **The Store is the home for investors who have been let in.** One card per person who holds a key, with when they were let in, what they can read, and "Close the door". New interest stays on the Gate's Investors tab, and letting someone in stays at the Gate.
- **The booking calendar accepts a delivery sent JSON-encoded twice,** and an event name with stray capitals or spaces. The signature is still checked over the exact bytes sent, before anything is read.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.43 is safe.

---

## 1.4.43 (2026-12-02)

### What changed for your village

- **A companion chat no longer asks for consent on every message.** A member whose guide is Sera, or whose role companion uses the outside engine, was asked Sera's consent line again after each "Yes, that is fine". The yes now answers the line the chat asked for, and it sticks.
- **The Seed Vault: you can see your backups run.** Each backup job sends the village a short note after every run, and the Host stone shows the notes as two seed jars, the code host copy and the offsite copy. A job a host marks as passed while it died at its first line now shows. It uses the backup token you already have; there is no new secret. The runbook has a new section, "The Seed Vault: backup heartbeats".
- **Build tools updated**, including terser 5.51.4, which closes a medium alert about source code leaking through source maps. It touched only the build, never a running village.

### What you must do

Nothing. To see your backup jars fill, point your backup jobs at the heartbeat (docs/RUNBOOK.md, "The Seed Vault").

### Does it touch your data

No migration. The Seed Vault keeps its notes in one settings document. Going back to 1.4.42 is safe.

---

## 1.4.42 (2026-12-02)

### What changed for your village

- **An accepted person keeps their own words from joining.** When a proposal to join is accepted, the person's own words (where they are based, their languages, their story, the three answers and Beyond the role) are copied into their own profile data. A copy, never a move: the proposal stays exactly as the deciders accepted it. References and the background check stay on the proposal and are never copied.
- **"Your words from joining" on the person's own profile**, under About you. They can read each part, edit it, and choose part by part what shows on their public profile. Every part starts private.
- **"In their own words" on a public profile** shows only the parts the person chose to show. A person who shows none draws nothing.
- Erasure removes the kept words with the rest of the person's data.

### What you must do

Nothing. People accepted before this release have no kept words yet: the step that would copy them is written and tested, and is not switched on.

### Does it touch your data

Yes, add-only. Migration 0453 adds one new table, `member_joining_words`. The previous release never reads it, so going back to 1.4.41 is safe.

---

## 1.4.41 (2026-12-02)

### What changed for your village

- **More rooms in the places they belong.** Meeting templates move from the Stage to the Library, and Village health from the Spring to the Greenhouse. The Hall's decision pages (Review, Proposed changes, Approvals, Decisions, a single decision, a change request, a proposal sent for consent, a structure review) wait at the Fire, and the Hall keeps "Changes to decide are at the Fire". Every old address still opens.
- **Every outside form lights the Gate.** The questions, joining and investor forms the Gate's board holds now light the Gate's lantern, read from the board's own tabs so the two cannot drift.
- **Names that no longer mislead.** The Stage's board is the "Village board" (the Gate keeps "The board"), the Greenhouse's library is the "Material Library", and the guide's drafts say what they are: roles and circles the guide proposed, waiting to be accepted or turned down.
- **The Store points to the investor page and vault in the Library.**
- **A role companion on Sera takes its card's companion name** (#2204, landed on main by the Sera bridge's owner).

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.40 is safe.

---

## 1.4.40 (2026-12-02)

### What changed for your village

- **The way back to the grounds.** Every place draws one "← The grounds" control in the same top-left corner, in a solid colour no other button uses, first for the keyboard.
- **The places' own words.** The Fire reads "What needs you, and what was decided"; the Hall reads "People, roles and powers".
- **Rooms in the places they belong:** Compare proposals moves from the Hall to the Gate; Feedback and Reports move to the Fire; the Art library to the Library, Badges to the Hall, Exchange and Crowdpool to the Store, Calls to the Tower. Each old address still works, and the place a room left keeps a link to it.
- **Letters to people who made a proposal.** Letters' "Who it is for" gains "People who proposed for a role": everyone, those for chosen roles, or people chosen by name, narrowed by stage. Only a holder of both the village's email and the forms power may choose it or see the names; an agent never chooses who a letter reaches. A letter reaches only someone who said yes to letters.
- **A letters tick on the role proposal,** unticked: "Yes, send me news and invitations from the village, like open calls and gatherings. I can stop any time." It becomes a yes only once the person confirms their address, and it never overwrites an answer already on file. A village can reword it.
- **Beyond the role, finished:** its answers join the 90-day tidy for withdrawn and not-adopted proposals, and a member's own season summary offers them back ("What you hoped, beyond the role"), never in the picture they share.
- **Power groups through the holder's agent,** on the holder's quoted permission and in-app Yes every time: making a group, giving it a power and seating someone, never the steward's veto, the break-glass, the admin flag, secrets, money, erasure or an agent account.
- **Also on main since 1.4.39:** the Sera bridge has its own owner (#2197).

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.39 is safe; a letters tick already recorded stays as an ordinary letters yes the older release reads.

---

## 1.4.39 (2026-12-01)

### What changed for your village

- **The booking calendar connects.** Deliveries from the outside booking calendar are read in its own field names (`event`, `booking_id`, `start`) as well as the platform's, so a booking, a move and a cancellation reach the applicant's story. A delivery with `ref` "TEST" answers that it was a test and leaves one admin-only line, never a step on anyone's story and never an email. A cancellation clears the time its booking set.
- **"No pay ceiling set yet"** shows to admins only, on an open paid role's card and its section of the Gate's Roles tab, and opens the card editor at "Total compensation up to".
- **A page's own share card.** In Admin, Pages, Whole site, each page can carry its own preview title, picture and sentence for when someone shares its link; a blank one falls back to the whole site's. The whole site's share picture now accepts an uploaded picture (it refused every upload before) and still refuses documents.
- **"Make a proposal"** is the founding proposal page's name in its browser tab and preview.
- **Beyond the role:** an optional step after the roles on the role proposal and the member's seat proposal, with four questions on the person's own growth, the team, the land and community around them, and gifts beyond the role. Written or spoken, kept as written, never required. Reviewers see the answers folded before the consent round, the person sees their own read-only, and an empty section shows nothing to anyone. Nothing sorts, filters, ranks or scores by them, and no model reads them. A village can reword each question.

- **Also in this release:** a Sera role placed through the Saberra links (#2165), and role companions connected to Sera: items, outcomes and chat, a member's chat only after they accept Sera's consent line, with the sync off until the Saberra module is connected (#2166). They landed on main just before this train.

### What you must do

Nothing. To give a page its own share card, fill its row in Admin, Pages, Whole site.

### Does it touch your data

No migration. Going back to 1.4.38 is safe; answers to the new questions sit in existing fields the older release passes over.

---

## 1.4.38 (2026-12-01)

### What changed for your village

- **Open votes reach the people who can vote.** Governance's "waiting for your voice" listed no open vote at all, because it looked for a ballot status ballots never carry. It now lists them under "Voting now".
- **The Fire is one list, for every member.** Each person sees only what is theirs to act on, which may be nothing. Vitals: "Waiting on you", "Due in the next 48 hours", "Waiting on others" and "Decided this week", each a door. Rooms show only to someone who can act in them. Under the all clear, "Want more to do here? Ask for a power or a role" opens the village's guide with the ask already typed: the guide names the powers or roles that fit and links where to ask. It never grants anything.
- **Approval cards say what changes, in plain words,** one sentence per change, with nothing that does not change. When the live words moved since a change was filed, the card says so and offers "file again on today's words": a new waiting proposal with the same edits, applied only when a person approves it.
- **Pay at the top of a role card:** "Up to $X a month", with the cash and token amounts, from the card's own pay ceiling and only to readers the card's pay setting allows. A card with no ceiling shows no amount.
- **Every proposal waits at the Gate,** a member's as much as anyone's. A person's own agent reads and hears what that person may: the voice on an application, its dictations, and a conversation's recording. Agent accounts and connector writes stay refused at the applicant door.
- **"Erase my details"** on the applicant's own page: the same erasure steps a member's erasure runs.
- **"Make a proposal"** in place of "apply" across the members' pages.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.37 is safe.

---

## 1.4.37 (2026-12-01)

### What changed for your village

- **Link previews show their picture.** A link to the village shared on LinkedIn, WhatsApp or iMessage drew a blank picture, because the visitor entrance refused the share card to the previewer. The share card now passes the entrance, and nothing else does. A link already shared keeps its old preview until the site refetches it (LinkedIn's Post Inspector does this).
- **One recorder for every voice box.** The microphone on every text box records the same way as the voice card: live words where the browser has them, and the village's speech server writes the words down when you stop ("Your words are in the box"). The "we hear no sound" warning now says which case it is (the microphone is muted, nothing heard yet from a named microphone, or the sound was lost) and never stops the recording.
- **A safer dependency:** the `ws` library that `viem` brings in moves to 8.23.1 (GHSA-37g9-w4hg-h9qr, memory exhaustion through unbounded pong replies).

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.36 is safe.

---

## 1.4.36 (2026-12-01)

### What changed for your village

- **A circle consents between meetings.** Send a proposal to the anchor circle for consent: each person says yes, a concern or an objection within the window (48 hours by default, a dial). Silence after the window counts as consent, unless the proposal was marked **High priority** when sent, which also needs at least one person's yes. Kinds the village tags as never-by-silence never close on silence. A trial dial (on by default) keeps anything from binding while the village tries it, and an optional daily digest gathers what waits.
- **The Gate is one board.** "The board" and "Coming in" are one place with tabs and counts: Roles, Ventures, Questions, Investors and Joining. Roles sit in role sections in vote order, the Kanban shows one column at a time on a phone, the filters sit in one chip row with the rest behind "More filters", and an empty tab says "Nothing waits here now." Questions, Investors and Joining hold the forms people send from outside, with the same votes, comments and story as a proposal; Investors shows only to admins and founders. A forms-desk link opens the board only for a kind of form the board holds; everything else stays in the Hall's "All forms".
- **Three new questions** on the role proposal, a member's seat proposal and Work with us: where you live, your years of experience, and whether you would live here. Reviewers read them on the card.
- **"Make a proposal" on the admin screens**, where they said "apply".
- **A shareable address in a language:** adding `?lang=es` to a link opens it in Spanish.
- **The front door loads less:** the first page's scripts are about 55 KB smaller.

### What you must do

Nothing. The consent between meetings starts in trial, so nothing binds until the village turns the trial off.

### Does it touch your data

Yes: migration 0452 adds three new tables for consent proposals, answers and their record. It only adds; going back to 1.4.35 is safe, and the older release leaves the new tables alone.

---

## 1.4.35 (2026-11-30)

### What changed for your village

- **The Gate says "proposal", never "application".** Every line on the Gate and the open-proposal page: "Everyone proposing", "Open the proposal", "Where this proposal stands", "Fern declined the proposal." The server's refusals read the same. "The applicant" still names the person.
- **Letters name a role, never a person.** A check-in letter to a visitor on a path says which role will write to them (the role the village names to welcome people), or "someone from our team" when the contact holds no role.
- **Today's card** moves the reader's focus to the day's focus in the same moment the reading appears.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.34 is safe.

---

## 1.4.34 (2026-11-30)

### What changed for your village

- **Accept a proposal at any step.** "Adopt" is now "Accept the proposal" (and "Decline the proposal"). Accepting before the conversations, the review or the Anchor Circle asks once, naming each step skipped, and the story records what was skipped. A member's status reads "Accepted".
- **The Anchor Circle letter** says what the circle does: each person in it says whether they consent within two business days, and the whole step usually takes up to 7 days (a dial). The village's name comes from its brand.
- **The Gate's cards** show where the person is, their years of experience and whether they would live here (older proposals say "not asked"), sit in one compact row of actions (about five to a laptop screen), and can be filtered by the reviewer: circle, step, arrived, language, references, conversation booked, not voted by me, comments, voice. Filters only hide; the order is still people's votes.
- **Notes on a card** show the step they were written at, and the same notes are on the proposal's own page.
- **Accepted people stay in Start** until a week after their start day. The waits line names the role that acts.
- **No booking link on the public role card.** It comes after a shortlist.
- **Powers moved from the Gate to the Hall.** The Gate's line reads "Everyone proposing to join or work with the village".
- **"Make a proposal" in place of "Apply"** on the role pages, the proposal form, the status page and the letters, with a tip: "As a contractor you're making a proposal for the work you want to bring."
- **A circle's consent asks go to people, never an agent account.** The member's "How the village is run" page draws in the night look.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.33 is safe; the new story steps sit in the existing steps table and the older release passes over them.

---

## 1.4.33 (2026-11-30)

### What changed for your village

- **The booking calendar can tell the village about bookings.** A signed delivery for each booking, change and cancellation shows in the applicant's story; a booking before a shortlist, with another address or after a decision is flagged on the card and changes nothing. Its secret has its own slot under Integrations. Booking links fill in the person's name and email.
- **Write to an applicant from their card,** as yourself, through the village's post office. The story records who wrote and when, never the words.
- **Open the next** opens the proposal waiting longest on you, and the member garden counts what waits on the welcoming host.
- **A first reply sent from Letters counts as the first reply,** and a shortlist "no" may be reopened, recorded in the story.
- **Scarlet may speak about money** where the reader may see it, switched on by default (Admin, Game Mechanics, Platform to turn it off). She never pays or moves value, and gives no figure for a named person.
- **/work-with-us takes every kind of proposal,** members' included, to the Gate. Its buttons say "Make proposal". Accepting an investor whose address nobody proved now asks first.
- **The Fire holds the review views** that were in the Hall. Every old address lands there.
- **The village's own speech server.** An admin can point dictation at an OpenAI-compatible speech server the village runs; the card says whether it answers. A comparison script times each engine.
- **For applicants:** a withdraw sends a one-line receipt; a lost status link can be sent again to the address on file (the answer never says whether an address exists); a resume link works on another device.
- **The admin side:** the companion menu fits its panel; the Store and the Watchtower count investors waiting for an answer; the inbox says how many proposals wait on you.
- **Steadier checks:** the browser smoke runs Firefox too.

### What you must do

Nothing. To use the booking calendar's deliveries or a speech server, set them under Integrations.

### Does it touch your data

No migration. Going back to 1.4.32 is safe.

---

## 1.4.32 (2026-11-30)

### What changed for your village

- **A booking link reaches an applicant only after a shortlist.** Every letter, reminder, the status page and "I've booked it" now ask one rule: a booking link appears only once the proposal is shortlisted (on the review-first track, once the team invites), never after a no and never once decided.
- **Long dictations are written in pieces as you speak.** A recording is sent to the server every 30 seconds, so a five-minute take is written seconds after you stop, where it used to take most of a minute. Limits count the take once, and nothing is kept.
- **Your own agent can draft letters** for a live proposal you deal with at the Gate, through the connector, without waiting on the village's AI approval. Agent accounts still cannot.
- **Your own agent can read the forms queue** through the connector. Every write there stays a person's.
- **Publishing an organisation draft is a person's press.** An agent or the connector is refused at every door that publishes a chart draft.
- **Contacts name roles, never people,** in two places in the platform's own docs and tests.
- **Dependencies:** lucide-react, unpdf and viem updated; three GitHub Actions updated; a test library updated.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.31 is safe.

---

## 1.4.31 (2026-11-30)

### What changed for your village

- **The applicant's story reads right in every case.** When a role sets no conversation, it says the review went straight on. Letters sent in the same second read in the order they were sent. A member's application opened at the Gate shows its own story, with a link back to the open proposal. The empty row between a card's comments and its story is gone.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.30 is safe.

---

## 1.4.30 (2026-11-30)

### What changed for your village

- **A clearer refusal at the Gate.** A signed-in person who is not on the onboarding team is told so, with one sentence, in place of being asked to sign in. Who may read the Gate is unchanged.
- **Work with us reads well with a screen reader:** the reciprocity choices say which are chosen, and their hint is in Spanish on a Spanish page.
- **Steadier checks:** a lasting test of the applicant's whole journey (every way in, desktop and phone, Chromium and WebKit) runs inside the existing browser smoke, and the smoke can now check a silent dictation take.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.29 is safe.

---

## 1.4.29 (2026-11-30)

### What changed for your village

- **The applicant's story tracks every point.** It now shows when a reference was claimed and by whom, when a role actually began after a later start, a member's own application with the same steps as an outside one, and one person's story across both doors (an outside application and the member application that followed it, linked each way). Vote history (cast, changed, withdrawn) and who removed a comment or a note, and when, are kept; the words of a removed comment are never kept. Vote events show only to the onboarding team, as totals do.
- **"Waits on me" on the Gate's board:** a filter for cards waiting on you more than 3, 7, 14 or 30 days. It hides cards and never reorders them: the order is still people's votes.
- **Live words while you dictate.** Where the browser's speech engine works, your words show as you talk, and the server's text replaces them when you stop. The server now works out which language you are speaking, so English on a Spanish page comes back in English. A long recording says about how long it will take. When the live engine is missing or silent, or the microphone gives no sound, the page says so while you can still fix it, and the recording goes on.
- **Clearer Gate words:** the shortlist says when the references letter really goes, and an agent account is told it reads no application.
- **The Store:** its person pickers offer people, never an agent account, and on a phone the Store's own page comes before its side cards.

### What you must do

Nothing.

### Does it touch your data

Yes, by adding only. `0451_a_card_keeps_its_votes_and_removals.sql` adds two tables (`gate_card_vote_history`, `application_removals`); review clearing and member erasure remove their rows. Going back to 1.4.28 is safe: the older release does not read them.

---

## 1.4.28 (2026-11-30)

### What changed for your village

- **Every applicant's whole story is on their card.** One press on any Gate card shows everything the platform records about that application, in order and in plain words: submitted, confirmed, each reply and review, conversations opened, booked and written up, references, refinements, the circle's answers, terms, the decision and the invitation, and every letter with whether it was sent, is waiting, or did not go and why. It says who acted and when, who it waits on and for how many days, and opens or decides in one press. It never shows a score, a reason or a note's words, and it answers only to the people who can already open the card. The same story is on the one-application page.
- **The story keeps what used to be lost:** who decided, each booking (a correction no longer overwrites the first), each new invitation, and a withdraw made from the visitor profile.
- **Agent accounts are refused at every applicant door,** including the forms desk and the investor keys.
- **The final conversation can always be written up,** even when a role names no interviewers. When the final conversation is also the first, its letter now goes. When it cannot open yet, the Next act says why.
- **Asking for references says the letter went only when it did.**
- **A holder of the onboarding role who is not an admin reaches every page of the Gate,** the board included, from the place itself.
- **Clearer words for applicants:** a confirm link opened twice says the application may already be in, and a restored draft names everything it never keeps.
- **Steadier checks:** a lasting test of the admin side of applications, run in the existing CI.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.27 is safe: the new records (who decided, each booking, each new invitation) sit in the existing steps table, and the older release passes over the two new kinds of step.

---

## 1.4.27 (2026-11-30)

### What changed for your village

- **Voice recordings are kept with an application unless the applicant says no.** The box "Keep my voice recordings with my application" now starts checked. Unchecking it first shows what is lost (the people deciding hear nothing, and if the words did not come through the application may arrive empty), with Keep them and Uncheck anyway. Retention is unchanged: recordings go with the application, and at the latest 90 days after the decision.
- **The line about who writes the words down is true for each path:** the server where the village transcribes, the browser's own engine elsewhere.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.26 is safe.

---

## 1.4.26 (2026-11-30)

### What changed for your village

- **Votes, comments and tags on the Gate's cards, and a kanban.** Anyone who sees the Gate's cards can vote a card up or down, and the cards are ordered by people's votes. A vote only sorts: it moves nobody and sends nothing, and no software scores or ranks anyone. The onboarding team sees the totals; everyone else sees only the order. Each card takes notes the applicant never sees, carries its step's name, and the Kanban view shows every card by step.
- **Investor keys can be closed from a page.** The Stage's Investors view reads who holds a key from the keys themselves and closes one with a press, sending nothing to the person. Deleting an answer closes the key it opened unless another accepted answer still lets that person in, and erasing a member closes their keys.
- **The platform sees when a release does not reach a village.** After each release, a check asks every village it is told to watch which version it serves, and opens an issue naming any village still behind after 45 minutes. A village's address stays in a repository setting, never in the code or the logs. Every script the image ships is now tested running on its own.
- **Dictation works in every box that shows the microphone.** Wherever the village writes recordings down, the button records and the server writes the words, for signed-in people through a new door with the village's own limits (20 an hour and 40 a day per person, 200 a day for the village, each a dial; 0 turns it off and the browser's own engine takes over). A silent recording is never written down as words: the page says no sound was heard and asks to check the microphone. No audio is kept, and agent accounts cannot use the door.
- **The Store opens on its command centre.** Six tiles (left this moon, payouts waiting, invoices waiting, outstanding, this moon in and out, investors) from the same read the Sun Watchtower uses, each a door to its room; currencies are never added together. Below them: what needs you here, the picture of money in, the purse and money out, and the payouts waiting as cards that open the cash desk. Nothing on the page moves value. A new Investors room lists who holds a key, read from the keys themselves like the Stage (a closed key drops out of the list and the count), and says what an investor may see; capital plans are never among it.
- **The Admin Garden's views get one home table** for the regroup, so an old address keeps landing on a view after it moves. Nothing a person sees changes yet.
- **Scarlet can tell you about the applications you may open,** and help you work through them: how many, how many at each step, and each one's details, exactly as the Gate shows them to you. She never hears an applicant's voice or reads any score, rank or vote, and she does not judge or rank anyone. The connector's inbox now refuses every queue the connector could not read directly.
- **A stop that holds for an agent account.** On the agent's card in the Nest, a stop takes a reason and one confirm; a stopped agent gets no key and cannot sign in, and everything Sign out everywhere ends ends with it. Only Lift the stop lifts it.
- **An agent's approved write waits for its holder's yes in the app.** When an agent says a person approved a write, the write waits in that person's Your work until they press yes; a yes is good for an hour. The full-access panel and the approved-writes list say per row whether a person confirmed it in the app.
- **Mail an agent sends through the connector says so at its foot,** in the recipient's language when it is known (English with Spanish beneath when it is not). A scheduled letter keeps the line, and a retry sends exactly what was first written.

### What you must do

Nothing.

### Does it touch your data

Yes, by adding only. `0447_gate_card_votes_and_comments.sql` adds two tables (`gate_card_votes`, `gate_card_comments`). `0448_agent_stop.sql` adds three nullable columns to `users` (`agent_stopped_at`, `agent_stopped_by`, `agent_stop_reason`). `0449_agent_write_confirmations.sql` adds one table (`agent_write_confirmations`). `0450_letter_agent_mark.sql` adds one nullable column to `comms_letters` (`agent_holder`). Going back to 1.4.25 is safe: the older release does not read them.

---

## 1.4.25 (2026-11-30)

### What changed for your village

- **The Sun Watchtower holds every total.** Every number the Admin Garden knows comes from one read, and the Watchtower shows them all, grouped by building, each opening the place where you act on it. A failed read says so; nothing shows 0 when it is not known.
- **A group's powers keep the village's holdings.** Removing a power from a group that holds it for the village is refused, with a sentence naming the vote that moves it instead.
- **The stage floor is shown.** Where someone holds a power group without the stage it asks, their card and the powers view say so. Nothing new is refused.
- **Agent records say who said yes.** An approval an agent records is written as the agent's statement, never as a fact.
- **A planter is never asked to co-sign their own key.**
- **The Store reads this moon's money in and out,** per currency, and keeps a short list of the village's capital plans, seen by everyone the Store opens for and never by investors.
- **Steadier checks:** the browser smoke waits for a place's own redirect before it moves on.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.24 is safe.

---

## 1.4.24 (2026-11-30)

### What changed for your village

- **Powers have clear sources.** A village can make a steward with exactly the powers that title holds, record a power given directly to one person, and see where every power someone holds comes from. Setting a role's pay goes through one door, the holder of the role pay power; founders hold it by name.
- **Letters say what really happened.** After a press at the Gate, the page says whether the letter was sent, queued or not sent, and before the press it says when no email can go because mail is not connected.
- **Agents stay out of applicants and admissions.** An agent account can never change a form's status (which can admit a member or pay a reward), and it cannot read or draft letters about applicants. A person's own agent through the connector keeps what its person may do.
- **The onboarding role sees who is asking to come in.** Holders of the onboarding role can read the entrance's list; acting on an entry still asks its own power.
- **A steadier check:** a canvas test that could fail under load is fixed at its cause.

### What you must do

Nothing.

### Does it touch your data

Yes, one migration on the way up: **0446** adds three new tables (titles people hold, powers given directly, and the record of both). Nothing is removed or changed, so going back to 1.4.23 still works; the older release simply does not read the new tables.

---

## 1.4.23 (2026-11-30)

### What changed for your village

- **Steadier checks behind every release.** A test that could fail on a timing coincidence is fixed, and the report of flaky tests no longer counts a skipped run as a pass.
- **Every garden place is pressed before a release.** The browser smoke check now opens the Admin Garden and presses each of its twelve places.
- **The Admin Garden's design notes are tidied** for the next builders.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.22 is safe.

---

## 1.4.22 (2026-11-30)

### What changed for your village

- **A role's settings problems speak your language.** When a role's settings or an application's terms have a problem, the message now appears in the reader's language (Spanish waits for a native read).
- **Releases reach you sooner.** A release now publishes the image its checks already tested, with no second build, and the rollback check runs alongside.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.21 is safe.

---

## 1.4.21 (2026-11-29)

### What changed for your village

- **The Sun Watchtower gives numbers.** Applications says how many wait on you, and What needs you counts applications too.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.20 is safe.

---

## 1.4.20 (2026-11-29)

### What changed for your village

- **The Gate opens on a board of everyone applying:** a column per step in arrival order, the total, and a number per column. Drag a card to the next step or use Move to; nothing is sent before the one confirm, and a shortlist says its letter goes once References and proposal starts.
- **The Hall holds the village's organisation:** players, power groups, the org chart, role discovery, the art library, the handover and voting weights moved from the Gate to the Hall, at the same addresses. A raised hand and an erasure request light the Hall.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.19 is safe.

---

## 1.4.19 (2026-11-29)

### What changed for your village

- **Size Scarlet's panel by dragging its inner edge,** and her corner arrows open her over the whole grounds and bring her back. The width is kept for you in this browser.
- **The Gate's next act says only what is true.** A shortlist says a letter goes once References and proposal starts, and an application that is not yours says it is with its own team.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.18 is safe.

---

## 1.4.18 (2026-11-29)

### What changed for your village

- **A page that could not read says so.** In the Gate, the Macaw Nest, the Hall's decisions, the Ceiba's hand over, the Tower's week and the Store, a read that failed now says it did not load, with Try again, and a read that is not yours says so; none of them says "nothing" when it could not look. A read that hangs gives up after fifteen seconds.
- **The Gate lights only for what waits on you.**
- **Search finds every building and view, people, roles and circles,** and a setting opens in the Greenhouse's Dials.
- **The Sun Watchtower has its own painting.**

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.17 is safe.

---

## 1.4.17 (2026-11-29)

### What changed for your village

- **The Sun Watchtower: the village's vitals in one building.** A twelfth building on the grounds opens eight vitals at a glance: what needs you, applications, money, the season, the road to launch, mail, health and agents. Each one is read fresh from its own building, says "Not known" when it could not read and "Closed to you" when it is not yours to see, and opens its building when you press it.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.16 is safe.

---

## 1.4.16 (2026-11-29)

### What changed for your village

- **The Admin Garden is on for every village.** Admin opens on the grounds, and every admin page opens inside its place. "See the old admin dashboard" stays one press away until the old admin is retired, and a village that wants the old admin for now sets "The garden in Admin" to off under Dials. A village that already chose keeps its choice.

- **A role holder who is not an admin can open an application from the Gate.** "Open <name>'s application" did nothing for them in 1.4.14 and 1.4.15; it now opens the application inside the Gate.
- **The "Guide first / Dashboard" switch is gone from the band.** The guide still docks and opens wide from her own corner arrow, Ctrl+/ and the header's helper button.

### What you must do

Nothing. To keep the old admin for now, set "The garden in Admin" to off under Dials.

### Does it touch your data

No migration. Going back to 1.4.15 is safe.

---

## 1.4.15 (2026-11-29)

### What changed for your village

- **The grounds never say "Nothing needs you" when they could not look.** With the Admin Garden on, the strip under the grounds says it could not read what waits, and to reload, when that read fails, and says it is reading while the read is on its way. Only an answered read with nothing waiting says nothing needs you.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.14 is safe.

---

## 1.4.14 (2026-11-29)

### What changed for your village

- **People who hold a role but are not admins can open Admin** and see only the places their powers cover.
- **Applicants' data is held to people.** An account marked as an agent's reads no application and acts on none, whatever title it holds, and a change made through a member's own agent connector is refused at every applicant page; that member's own agent may still read for them. Compare no longer counts applicants.
- **Garden polish from the first live use:** a link to a place opens that place, a card names a page instead of its key, the Greenhouse lists each room once, crashes caused by browser add-ons are no longer counted, and sound labels such as "(music)" never reach an applicant's written words.

### What you must do

Nothing. The Admin Garden still follows each village's own switch ("The garden in Admin" under Dials).

### Does it touch your data

No migration. Going back to 1.4.13 is safe.

---

## 1.4.13 (2026-11-29)

### What changed for your village

- **The admin pages beside Admin open in their places.** With the Admin Garden switched on, the treasury, the open applications, the village board and the other admin pages that live outside Admin open inside the place they belong to. With the garden off, every page is exactly as it was.
- **The Hall is a place.** The review list becomes the Hall, with its own views (Waiting, Held, Decided, Batches, Approvals, Decisions), the next thing waiting on top, and its groups. A form, a report or a moon recap can be decided on its card in the Hall.
- **A form has one set of buttons in the garden.** Accept, Decline, Tomorrow, Next week, Redirect and Remove each set the form's state, so there is no separate status picker. The old admin keeps its picker until it is retired.
- **The garden's finishing touches.** The Greenhouse has one Find across every setting, the Stage says plainly what a signed-out visitor sees, the Fire's rows fit one line on a phone, and a page you may not read says who may read it instead of "didn't load".
- **Voice recordings are written down again.** Since 1.3.21 the image carried the speech model in a form the server could not open, so every applicant's recording failed to be written down (the recordings themselves were kept). The model now ships readable, the image build checks it, and Admin, Integrations only calls this server's own Whisper ready when it can really run.
- **The role that welcomes people runs the applicant process.** A person holding the village's welcoming role reads every application, moves it through its stages, sends the replies, edits role cards' own text, and accepts or declines applicants beside the people who hold the seating power. Until the village is handed the seating power, the role's people decide; once the village holds it, its ballot decides. They can also play applicants' recordings on the admin desk. An agent account never does any of this.

### What you must do

Nothing. The garden follows your village's own switch, and the welcoming role is the one your village already names.

### Does it touch your data

No migration. Going back to 1.4.12 is safe.

---

## 1.4.12 (2026-11-29)

### What changed for your village

- **The Admin Garden's places.** With the garden switched on, every place on the grounds opens to its own work: the Gate for who comes in, the Macaw Nest for what agents did and who directed them, the Fire for what waits on you, the Library, the Spring, the Greenhouse for the village's settings, the Tower for messages, the Store for money and the Stage. Each keeps today's pages inside it, and nothing about who may do what changes. The garden stays off until a village turns it on.
- **Settings say who may change them.** The game settings now come from one rule that says, for each setting, whether you may change it here or propose it to the village.

### What you must do

Nothing. The garden follows your village's own switch.

### Does it touch your data

No migration. Going back to 1.4.11 is safe.

---

## 1.4.11 (2026-11-29)

### What changed for your village

- **The road to launch, step by step.** Fourteen stones lead a village from its first setting to its launch vote, each saying what it needs and opening the page that does it. A card before the vote says plainly who can open it and what still waits. The Setup Wizard moves out of Admin into the road.
- **The Admin Garden's layout.** With the garden switched on, the grounds take two thirds of the screen with Find anything and Scarlet in a side panel, and a place's quick row never covers its neighbour. The garden stays off until a village turns it on.
- **Voice clips.** Every answer in an application can hold several clips, each up to 5 minutes, and a village's clip length defaults to 3 minutes.
- **Faster, surer releases.** Each check run builds the app once and tests that build everywhere, a change that only moves the version passes at once, and a release can be tagged on the run that tested its exact tree.
- **A registry for helpers.** One generated map of every route, page, setting, power and module, with what each does and who may use it, kept true by a check.

### What you must do

Nothing. The road and the garden follow your village's own settings.

### Does it touch your data

No migration. Going back to 1.4.10 is safe.

---

## 1.4.10 (2026-11-28)

### What changed for your village

- **The road to launch.** The launch vote carries on three founding members' yes, and the rule is the village's to change. A village that already issues holds one ratifying vote and does not restart issuance. The launch turns the season the vote's document named, or refuses and says why, so a refused launch never reads as carried. A page shows what changes when the vote carries, and a rehearsal script walks it.
- **Founders.** Any founder may give the founder role until the launch vote carries, and the last founder cannot be stood down in that window. A founder stood down before the vote carries loses their yes. The launch number is never below three.
- **Agents.** An agent account never changes a role, holds the founder role, sits on a launch roll or votes. The rules that keep agents off the six value routes, the erasure route and the ballot vote now match a path whatever its letter case, and every route that can reach the ledger is on one list a test keeps complete.
- **Sera's pay.** Opening a role's pay from Sera's list takes the person to it, with her figure filled in and labelled, and fireflies around the figure and the button. Nothing saves without the press. Whoever holds the power to set role pay sees Sera's pay rows, and only those. Several new roles can be taken at once, never ticked for the person.
- **Applying.** A line on the voice card and before sending says the team uses AI to help with admin work while choosing who joins stays between people. Voice notes are capped at 5 minutes. The first reply has its button, so an application can pass Received, and the link to the full proposal works.
- **Admin pages.** Letters say how people opt in when nobody has. Game Mechanics finds every dial. Ctrl K opens a module's dial where it lives. A refused save offers a proposal. Seasons ask before removing and name the terms a save would end. The Review Hall counts its true numbers.
- **Smaller.** Admin code no longer rides members' pages, and the size gate now measures the members' side and the admin side apart.
- **The Admin Garden arrives, switched off.** The garden, its grounds and its places are in the platform behind one switch, off by default, so Admin looks and works as before until a village turns it on. The guide's dock beside every Admin screen arrives the same way.
- **Every text box grows and takes voice.** A box grows with your words to about two thirds of the screen, or half inside a panel, then scrolls. Every text box offers voice to text, which puts your words where the cursor is and never sends anything by itself. The mic is left off passwords, codes, card and bank fields, emails and numbers.
- **Agents and votes.** An agent account is on no ballot roll, never counts toward a quorum, never gives or receives a delegated vote, and an account holding the founder role cannot be marked as an agent.
- **Review Hall.** Each kind of row opens the tab that decides it, Find by code looks through recent decisions and says where it looked, and the feedback list says when it shows only the newest 300.
- **Smaller fixes.** The second signature on a production key is a person's act alone. Counter offers save on every MySQL-family database.

### What you must do

Nothing. The launch rules are village variables with defaults.

### Does it touch your data

No migration. Going back to 1.4.9 is safe.

---

## 1.4.9 (2026-11-28)

### What changed for your village

- **The applicant's journey, part 3.** One email at each stage with the next step and who acts, in the village's frame with a button to the applicant's page. The applicant's page and profile card show the same next step, with "I've booked it" for a call, a way to refine the proposal at every stage, and a quiet way to withdraw. After the final conversation the applicant sends the proposal to the anchor circle, which is asked for consent only then. Reference contacts stay with the interviewers and the people who place roles. A role card's "Apply by" date sets when applications are reviewed. A role taken through the conversations starts on the first all-hands day on or after the next season begins, or at adoption when the welcoming role says so. An undecided application closes after 90 days.
- **Sera's pay suggestions open the role's own pay control.** A pay row in Sera's list opens that role's pay setter, one role at a time, and "who sets pay" names the people who hold that power. Nothing is prefilled and nothing saves without the person's own press.
- **Three plainer lines.** The empty Quest Board, the empty live room and the Module Library's opening line read in one voice.
- **Under the hood.** The Admin Garden's band and its switches arrive as pieces nothing uses yet, and a timer on How we work together is cancelled when the page closes.

### What you must do

Nothing. To use the stage emails, the village's email must be set up as before. The welcoming role, the all-hands day, time and link, and the reminder days are village variables with defaults.

### Does it touch your data

No migration. Going back to 1.4.8 is safe.

---

## 1.4.8 (2026-11-28)

### What changed for your village

- **A calmer review list.** On the admin review page each queue shows its first rows with "Show all", blocked items come first with their reason, a queue that did not load reads "unknown" and never zero, and Sera's differences are one row that opens her list. Reports, reported photographs, departures and invitation requests join the list, each shown only to the people who could already open it. Every row carries a tag for where it came from, and the tags filter the list.
- **One count of what waits on you.** The review list, admin Home and the menu's small count now read the same numbers, counted before the list is cut into pages.
- **Proposed changes live in the review list.** The page of batches an agent proposes is now the review list's Batches view. The old address still opens it.
- **Admin has fewer thin tabs.** Four small admin tabs fold into the controls they belonged to, old addresses land in the right place, and five broken links and labels are fixed.
- **A module's menu entry is the village's to name and place.** Turning a module on shows "In the menu as" and "Where", prefilled with the defaults. Admin's Menu page has a "Module entries" list to rename or move any of them later. Menu rules still hold, and a renamed page is found in search under both names.
- **Admin search knows every admin act.** A registry of admin acts feeds admin search and Find anything for admins, so a function is found by what it does.
- **Chat boxes on a phone.** After a reply lands, Send stays above the keyboard. Wide touch screens and very short screens are handled, and pinch-zoom is no longer read as a keyboard.
- **The role-access notice opens the season plan.**
- **Under the hood.** A test records who may call each admin route and fails when a gate changes.

### What you must do

Nothing.

### Does it touch your data

No migration. Menu names and places are kept in the menu settings the village already has. Going back to 1.4.7 is safe.

---

## 1.4.7 (2026-11-28)

### What changed for your village

- **Find anything.** One search for pages, roles, quests and people a reader may see: the icon in the header, Ctrl or Cmd K, and the first row of the phone's More sheet. When the words miss, the village's guide suggests where to look, from the reader's own list of places and nothing else. A wrong address offers "Search the village" too.
- **A calmer menu.** Join comes first. The phone's More sheet shows one group at a time with its tabs in thumb's reach, a Recent row, and speed cards a member edits by holding a card or tapping "+". Village Tools, Pay and Protocols have their places, folders can carry the village's own names, a breadcrumb shows where a page sits, and a small count says what waits on you.
- **The profile's My work and My roles.** One door to Quests replaces the quest board summary, and each role is one card. On a phone My moon comes first, with a line that jumps to each role. A link to a part of the profile lands on it and stays there, and a reload returns you to where you were.
- **Chat boxes that grow, with voice.** Every chat with the guide or a companion grows with the message up to about two thirds of the screen, then scrolls inside. The mic fills the box and never sends by itself. Send stays above a phone's keyboard. A draft is kept for its writer only and cleared on sign-out.
- **Where a village stands on its way to launch.** Journey to Launch and the admin strip say plainly where the village stands, and show only the buttons the village can use. A village that is already issuing is told so, with the way to change it by its highest vote.
- **Renewal notices open the season plan.** "Your role carries on into the next moon" linked to an address with no page. It opens your plan now, and notices already sent do too.
- **A role card can link to its companion.** A role card may carry an optional "Talk to this role's companion" link.
- **Under the hood.** The Admin Garden's look arrives as pieces nothing uses yet, with its paintings.

### What you must do

Nothing. To use the guide in search, the village's AI key must be set as before; without it search works on its own.

### Does it touch your data

No migration. Speed cards and what a member has read stay in their own preferences. Going back to 1.4.6 is safe.

---

## 1.4.6 (2026-11-28)

### What changed for your village

- **Tooltips sit on the word.** An explained word now carries a quiet dotted underline and opens its note on a tap, a click or the keyboard. The small marks beside words are gone everywhere, and a paragraph no longer moves when a note opens. On a phone a tap opens the word under the finger, and links and buttons keep their own taps.
- **Role types say what they mean.** On a role, each "Plays as" chip explains its type in the village's own words.
- **The crowd pool counts days in the village's time zone,** so the days left match the closing date beside them.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.5 is safe.

---

## 1.4.5 (2026-11-28)

### What changed for your village

- **The helpful page fits a phone.** On a wrong address, each suggestion's place in the menu stays on one line on a phone, so the way home stays on the first screen.
- **The glow waits for you.** When a link lands on part of a page, the glow now starts once that part is on screen and still, so a slow page no longer glows out of sight.
- **How the menu is used reads plainly.** Suggestions say the count ("all 5 visits"), a past season is named as itself, single days and visits read as one, and two pages with the same name show their address.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.4.4 is safe.

---

## 1.4.4 (2026-11-27)

### What changed for your village

- **A helpful page when an address is wrong.** A mistyped or old address now offers up to three pages the reader may open, nearest first, each with where it sits in the menu, and a gold door home. A visitor is never offered member or admin pages.
- **You land where a link points.** Following a link to a part of a page gives that part a short, quiet glow, and a still outline with reduced motion. Focus never moves.
- **How the menu is used.** Admins get a "How the menu is used" tab: the most opened pages this season or a past one, the pages no one opened, and gentle suggestions once there are enough visits to read.

### What you must do

Nothing.

### Does it touch your data

No migration. Page visits the village already counts are read, and going back to 1.4.3 is safe.

---

## 1.4.3 (2026-11-27)

### What changed for your village

- **How roles are going, its own page.** Admins and circle leads open `/admin/role-progress` from a new button on admin Today, from each circle's page, or from the menu. It tracks role applications live: how many sit at each stage right now and how long the oldest has waited, the median time at each stage, conversations booked, and the measures from before. Admins see every circle and a circle lead sees their own. Counts only, no names. It no longer sits at the end of Circles, and the old addresses take you to the new page.

### What you must do

Nothing.

### Does it touch your data

No migration. The page reads stamps the village already keeps, so going back to 1.4.2 is safe.

---

## 1.4.2 (2026-11-27)

### What changed for your village

- **"I've read this" on How we work together.** A member ticks the box at the end of the chapter and it folds to one line, "How we work together, read on <date>", with Read it again. Their profile keeps a "What you have read" card with the date and a link back. A visitor sees the chapter as before. Only the member sees their own read.

### What you must do

Nothing.

### Does it touch your data

No migration. The read is kept in each member's own preferences, and going back to 1.4.1 still works: the older version ignores it.

---

## 1.4.1 (2026-11-27)

### What changed for your village

- **One Treasury in Govern.** The treasury pages (/treasury, /cash-payouts, /pricing) are now one tab at /governance/treasury, opening on this moon's purse and what is left. A treasurer gets one door per desk they hold: End of Moon pay with its review queue and settings, cash to pay out, quest prices, and minting. A member reads the budget line by line and can suggest a change to it. The old addresses open the right desk.
- **Plain menu labels.** Launch Plan and Command Centre lose their emoji.

### What you must do

Nothing.

### Does it touch your data

No. No migration in this release, and going back to 1.4.0 still works.

---

## 1.4.0 (2026-11-27)

### What changed for your village

- **An applicant's path, end to end.** An application now moves through six clear stages: received, our review, references, your proposal, the final conversation and agreement. The applicant sees where they stand, who acts next and what happens after, can add their references and refine their proposal between conversations, and books each conversation from the link of the role that holds it.
- **Private notes for each conversation.** The people who hold an applicant's conversations keep notes, transcripts, recordings and files with that conversation, and are told when new ones arrive. The applicant never sees them, and nobody outside the conversation's own interviewers and the people who decide does.
- **The team walks each application one stage at a time.** A walkthrough names who acts next and the one act, keeps every version of the proposal with its time, and opens the final conversation only once the references are followed up and the conversations are written up. Nothing moves an application without a person, and nothing scores or ranks anyone.

### What you must do

Nothing.

### Does it touch your data

Yes, lightly. Migration 0444 adds one new table for the conversation notes. It only adds; going back to 1.3.99 still works, and the older version ignores the table.

---

## 1.3.99 (2026-11-27)

### What changed for your village

- **A menu shaped by who is reading it.** The menu has four groups: Village (the place: Library, Village health, Places and homes), Community (the people and the story), Join (first for a visitor) and Govern (how the village is run, renamed from Governance). Each level shows five rows or fewer, with folders for the rest, and every page is still reachable. A signed-out visitor sees no Wallet, Village health, Library or Game Mechanics. Quests appear in both Village and Govern. Your First Walk is gone, and its address opens the home page. The footer follows the same groups, and the Module Library is last.
- **Your own quick cards.** The cards at the top of the phone's More sheet hold six places. Press and hold a card to rearrange, remove or add one, the way a phone's home screen works; a + on an empty place opens a picker with search and the pages you open most.
- **Pull a card.** A member who has added their Human Design or Gene Keys lines can draw one card a day at /profile/today-card. It is the same card all day on every device, and it reads in three short rows: the sky and your card, your design today, and what waits on you in the village. The guide reads the card only after the member's own yes for the card, and an admin never sees it. The card is also a quick card in the More sheet for members with lines.
- **A lighter app.** The production build no longer ships an unused label on each of about 14,000 translations, about 260 KB less to download. Every word reads the same in English and Spanish.

### What you must do

Nothing. Each member's quick cards start as the four you know.

### Does it touch your data

No migration in this release. Each member's quick cards are kept in their own preferences, and going back to 1.3.98 still works: the older version ignores them.

---

## 1.3.98 (2026-11-27)

### What changed for your village

- **Rights and agreements on one page.** /rights holds four chapters: Resident rights, Steward rights, Good Neighbor criteria and Leaving Well. The wording of every agreement is unchanged. Each chapter prints in full, and a member can begin their own departure from Leaving Well. /resident-rights, /steward-rights, /good-neighbor and /exit-policy open their chapter.
- **One season page.** /season holds the season, your plan, joining and alignment as tabs. A renew link opens your plan on the role to renew, and the old season addresses open the right tab. Between seasons it says when the next one begins.
- **Printing.** The site's own header, footer and path strip stay off paper, and the calendar and the rites packet print again.

### What you must do

Nothing. If your village saved its own name for the Good Neighbor page, it still shows.

### Does it touch your data

No. No migration in this release, and going back to 1.3.97 still works.

---

## 1.3.97 (2026-11-27)

### What changed for your village

- **Approvals live in Your work, change requests in Decisions.** What waits for your sign-off is a section of Govern > Your work, and change requests are a kind of decision, listed under Decisions with each one at its own address. /approvals and /changes open the new places, and links already sent keep working.
- **Share feedback with the guide.** Reporting a bug or asking for a feature now happens in the guide's panel. A member can add a screenshot and draw on it to point at the spot; location data is removed, and only admins can see the picture. Everything goes into the village's own feedback queue. /feedback opens the panel.
- **Places and photographs on one page.** /places holds every place, all photos and, for curators, the reports queue, with a viewer that steps through a place's photos. /photographs opens the new place.

### What you must do

Nothing.

### Does it touch your data

Yes, lightly. Migration 0443 adds a feedback kind and an optional screenshot file to feedback. It only adds; nothing is rewritten. Going back to 1.3.96 still works: the older version ignores the new column.

---

## 1.3.96 (2026-11-27)

### What changed for your village

- **Game Mechanics now lives inside How we work together.** /governance/how reads first as how the village works together, in panels a member can fold away once read, then (for members only) the full rules of the game behind its own heading, each part folded so people can go straight to what they need. A member sees "Skip to the game mechanics" at the top. A signed-out visitor sees only how we work together. /game-mechanics opens the new place and keeps its ?dial= and ?focus= links.

### What you must do

Nothing.

### Does it touch your data

No. No migration in this release, and going back to 1.3.95 still works.

---

## 1.3.95 (2026-11-27)

### What changed for your village

- **How roles are going lives with the circles.** The admins' numbers for each circle (applied, answered, first reply, seated, still in the role and the rest) now sit on Circles & Roles: a row per circle for the chosen season, and each circle's own page shows its two chains of five steps. Counts from fewer than three people stay hidden, and a step nobody is due for reads "not yet". /role-measures opens the new place.
- **The weathered map reaches every band.** In light mode with the weathered map on, the setup strip under the header, the More and Paths sheets, the footer, dialogs and notices draw as worn paper too.

### What you must do

Nothing.

### Does it touch your data

No. No migration in this release, and going back to 1.3.94 still works.

---

## 1.3.94 (2026-11-27)

### What changed for your village

- **A Treasury in Govern.** The cash budget lives in Governance as its own Treasury tab, at /governance/treasury. Every member reads it; whoever holds the budget power changes it and uploads the sheet there. /budget opens the new place.
- **A role card names the drafts waiting on it.** Whoever may edit a role sees "A change to this role is waiting:" with a link to each open draft, so nobody edits a card live while a draft of it waits.
- **A new role gets its own id.** When a proposed role asks for an id a retired role still holds, it takes the next free one, and the rest of the draft follows it.
- **The review page lists a draft once**, and a link carrying a code or draft id (`?find=`) opens the review page with the search made.

### What you must do

Nothing.

### Does it touch your data

No. No migration in this release, and going back to 1.3.93 still works.

---

## 1.3.93 (2026-11-27)

### What changed for your village

- **A weathered map for light mode.** The light mode paper setting's old-map choice, now called "Weathered map" in Admin, draws aged, mottled paper with no grid. Cards are worn pages with seven different torn edges, five stain places and three foxing spots, so neighbours never look alike, and a page looks the same on every visit. A small compass mark sits under each page's main heading. Dark mode and Admin are unchanged, and high contrast and print get the plain page.
- **A lighter build.** The member pages ship in eight shared files instead of many small ones, so the whole build takes 100 KB less room and a first visit loads a little less.

### What you must do

Nothing. To use the weathered map, choose it under Admin, Game Mechanics, "Light mode's paper".

### Does it touch your data

No. No migration in this release, and going back to 1.3.92 still works.

---

## 1.3.92 (2026-11-27)

### What changed for your village

- **An investor gate, off until you turn it on.** With the village variable `investors.gate` on, the investor page shows only a welcome line and an interest form to anyone the village has not let in. The form asks for a name and an email (filled in from the entrance when the visitor already gave them) and offers optional questions: investor type, country, accreditation (self-reported), check size, structure, time horizon, thesis, interests, experience and how they heard. Answers land on the Form Submissions desk. Accepting a request only opens the investor page to that person: no account, no invite, no email. The server holds back every investor word, the summary, the packet, the investor FAQ and the page's own default text from anyone not let in.

### What you must do

Nothing. To gate your investor page, turn on `investors.gate` in Admin, Game Mechanics.

### Does it touch your data

One new table, `investor_access`, added on the way up (migration 0440). Nothing is removed or changed, so going back to 1.3.91 still works.

---

## 1.3.91 (2026-11-27)

### What changed for your village

- **Quests, end to end.** A member can take back work they turned in until it is approved, and the stewards are told. The profile lists every quest a member is doing and the open quests suited to their roles. A quest's steps can each ask for words, photos or documents, and a ticked step must be filled before the quest is turned in; reordering the steps clears the ticks. "Work to check" shows in Today, and in the admin inbox, only while something waits.
- **The home page.** Every path picture fills its card. The season reads as one card: its name once, a ring of goals met, a time line to its close, and one Plan your season button. "Who comes here" is the last section.
- **One guide in the corner.** The corner menu shows a member's own companions and one row for the village guide, in the guide's own name and picture, with Admin help inside it for an admin. Every animal picture is round. The guide's knowledge files no longer name a guide.
- **A clean peek at the map.** The home page's map window shows the village's own map, with buildings sized to the window and no controls in it.

### What you must do

Nothing. An admin can tick which quest steps need a submission in the quest editor.

### Does it touch your data

One new column on quests and one new table for what members give per step (migration 0439), added on the way up. Nothing is removed or changed, so going back to 1.3.90 still works.

---

## 1.3.90 (2026-11-27)

### What changed for your village

- **Paths and Menu at the top of a phone.** The phone's top bar reads logo, Paths, bell, Menu. Paths opens the village's paths, each with its picture and one line; Menu opens the same sheet as More, and works for a visitor too. Wide screens are unchanged.

### What you must do

Nothing.

### Does it touch your data

No. No migration in this release, and going back to 1.3.89 still works.

---

## 1.3.89 (2026-11-27)

### What changed for your village

- **The entrance on a phone.** The header scrolls away with the page, and the form's card drops its blur and its rise, so scrolling over the video is smooth. Wide screens are unchanged.
- **Talk to your guide.** The chat box says one line: "<name> is your Village Guide". Where the words go is still said, with the Yes button, before a member agrees.
- **The top of the roles page.** A reader there is already on the team's page, so the first tile is "Join the cap table", to the investor page. A village with that page switched off keeps "Join the Core Team".
- **Gratitude first.** In the treasury the Gratitude purse sits at the top, above cash.
- **One card per quest.** Each "Coming when you finish" quest in the treasury opens its own page. A member who took a quest reads "You took this quest" there, with a jump to the next step, and can put a quest back before turning it in.
- **Goal and terms checks in the reader's language.** The checks on a role's goals and terms carry a code, so they read in Spanish too.

### What you must do

Nothing.

### Does it touch your data

No. No migration in this release, and going back to 1.3.88 still works.

---

## 1.3.88 (2026-11-27)

### What changed for your village

- **Governance is the village's dashboard.** Review is now Governance, with its own addresses; old links keep working. Its pages read in short steps and bullets.
- **The Now view.** /governance opens on what the village is deciding now, and a guest first reads the village's own line about who owns and governs it, editable under Pages.
- **Every draft has a page.** "Read the draft" opens the draft itself: what it changes, before and after for each field, edits kept as revisions with a note, leaving one change out, and the publish, vote and withdraw buttons.
- **A lighter first page.** The first page's own code now ships as one file, so a visit loads less and the whole build takes 116 KB less room.

### What you must do

Nothing.

### Does it touch your data

One new table, `org_draft_revisions`, added on the way up (migration 0437), which keeps a draft's edits. Nothing is removed or changed, so going back to 1.3.87 still works.

---

## 1.3.87 (2026-11-27)

### What changed for your village

- **Make this yours, step one.** Setup starts with "Bring your agent or guide", and the guide's Review and save goes through the one save bar.
- **A word before a proposal lapses.** An agent's proposal shows when it lapses, and the people who may decide it get a notice in the bell a day before.
- **Sea chart's wayfinding.** In the light chart look, the current menu section and the breadcrumb trail take a nautical style; a role page now marks "Circles & Roles" as the way there.
- **Apply by, plainly, on phones too.**
- **More Spanish:** the proposal wizard's checks and the role application checks.
- **Steadier checks:** the generated files' commit no longer runs a full check of its own, the duplicate run on release branches is gone, each pull request is told its size against the limit, and two tests that could fail by chance are fixed.

### What you must do

Nothing.

### Does it touch your data

None. No migration in this release, so going back to 1.3.86 still works.

---

## 1.3.86 (2026-11-26)

### What changed for your village

- **Pay stays with those who may read terms.** The proposed-changes list showed a role's pay to anyone who could open it. It now shows pay only to people with the right to read terms; everyone else sees that pay changes, with no figure, and nothing they save can erase it.
- **A fix to the platform's own checks:** the step that tidies generated files after each release no longer stops on a missing test database.

### What you must do

Nothing.

### Does it touch your data

No. Going back to 1.3.85 still works.

---

## 1.3.85 (2026-11-26)

### What changed for your village

- **The menu shows where you are.** The section a page belongs to lights up in the menu bar and on the phone, and deeper pages carry a short trail back.
- **Faces on Roles.** A founding role shows its holder's portrait when that person has chosen to show it on their profile, and the initial otherwise.
- **Each village chooses its first-visit look.** A new setting picks light or dark for someone arriving for the first time; the platform default is light.
- **Reading copies of binding pages.** The Love Letter's sections, both rights pages and Good Neighbor can carry a Spanish reading copy, clearly marked: the English text stays the binding version.
- **"Join the Core Team"** on the team path's cards.
- **More Spanish:** the player card's role health, open proposals and signs, the role words' headings, role-proposal reads, circle consent, consent round answers and application stages, the digest's batched line, and the voting day on the decide doors.
- **Drafts remember what they changed.** A role or circle change now records the card as it stood when the change was drafted, ready for a page that shows each draft's before and after.
- **Steadier checks.** Fixes to how the platform checks its own changes, so a release cannot leave the main line broken, and a reservation test that miscounted emails now counts only its own.

### What you must do

Nothing. A village that wants dark for first visits sets it under the look settings.

### Does it touch your data

One new optional column, `org_draft_changes.base_json`, added on the way up (migration 0436). Nothing is removed or changed, so going back to 1.3.84 still works.

---

## 1.3.84 (2026-11-26)

### What changed for your village

- **Dark is the first-visit default.** Someone arriving for the first time sees the night look; the switch in the header still changes it, and their choice is remembered.
- **The entrance video plays on iPhone.** Safari now starts it, and if a phone still refuses, the still picture shows instead of the browser's play button.
- **Sea chart's paper shows.** The texture, grid and torn edges now load, and a sheet's torn edge is its own edge.
- **Calmer pages.** The mycelium threads are gone, the apply-by date is a plain line, and the macaw in the corner button is larger.
- **A lighter download.** More small pieces of the site now travel together.

### What you must do

Nothing.

### Does it touch your data

No. Going back to 1.3.83 still works.

---

## 1.3.83 (2026-11-26)

### What changed for your village

- **Emails in the reader's language.** The mail the platform already sends (the sign-in code, confirming an address, setting a password, adding an address, the welcome, a reservation received, and notice emails) now goes out in Spanish to a member who reads in Spanish. Anyone with no language set gets exactly the English they got before. No new emails, and nobody new receives one.
- **The player card in Spanish.** It is translated on the server, so the download does not grow.
- **Spanish speaks with usted everywhere,** including the applicant mails and the sentences written in code.
- **Sync with Sera works again.** Sera changed how it replies on 3 November, and the village could no longer read the replies. It now reads both forms, so the sync history fills again with the key already saved in Integrations.
- **Fix:** in Sea chart, the band on the Governance page matches the chart paper.

### What you must do

Nothing.

### Does it touch your data

No. Going back to 1.3.82 still works.

---

## 1.3.82 (2026-11-26)

### What changed for your village

- **More Spanish:** the proposal wizard, the Live Sessions room, the live sessions pages and the meeting rhythm.
- **Spanish speaks with usted.** The Spanish across the site now uses the courteous usted throughout.
- **A lighter download.** Small pieces of the site that shipped as separate files now travel together.

### What you must do

Nothing.

### Does it touch your data

No. Going back to 1.3.81 still works.

---

## 1.3.81 (2026-11-26)

### What changed for your village

- **More Spanish:** a role card's parameter rows, the module builder's steps, and the moon recap.
- **A lighter download.** Words that already ship in English are no longer sent a second time.
- **Fix:** the macaw in the corner button sits in the centre of its circle.

### What you must do

Nothing.

### Does it touch your data

No. Going back to 1.3.80 still works.

---

## 1.3.80 (2026-11-26)

### What changed for your village

- **The menu and the village's own words in Spanish.** The whole menu, the footer and the account menu follow the reader's language. The village's path names, their lines and sentences, season and character names, and circle names and purposes can now carry Spanish translations the village accepts. A circle's Spanish name only reaches people who can already see that circle.
- **More Spanish:** the circle card and the meeting agenda library.
- **Notices in the reader's language.** A new notice can carry a stable label beside its English, so the bell can show it in Spanish; the first are the season plan reminders. Older notices keep their English. When a member's record is anonymised, the label is cleared with it.
- **Sea chart**, an optional old-map look for light mode, as a village setting that is off by default.
- **Fixes:** the meeting page no longer runs off a phone screen; the paid-role label wraps; the threads between cards on the roles page stay in the gaps once the page's font has loaded.

### What you must do

Nothing.

### Does it touch your data

One new optional column, `notifications.words`, added on the way up (migration 0435). Nothing is removed or changed, so going back to 1.3.79 still works.

---

## 1.3.79 (2026-11-26)

### What changed for your village

- **Much more of the site in Spanish.** The notification bell, the visitor pages, role cards, task boards, role proposals and decisions, onboarding, the module library, health measures, constitution laws, role term presets, the game rules page and the living map's labels now follow the reader's language. Spanish drafts are marked for a native speaker's review.
- **One save bar across Admin.** Tokens, the org chart's role editors and Players/Members now wait for Save; changing someone's access no longer happens on a single tap.
- **Admin's night look reads clearly**, and warning red is a shade deeper so it reads on grey and on its own tint.
- **The entrance on iPhone.** "Come in" sits above the tab bar, and the name field stays below the header after it.
- **Governance, groundwork.** The data behind the coming Governance page (what waits for your voice, your voice and rights), with nothing visible yet.

### What you must do

Nothing.

### Does it touch your data

No database changes. Going back to 1.3.78 still works.

---

## 1.3.78 (2026-11-26)

### What changed for your village

- **Withdraw an org chart draft.** Admin's review list gains a Withdraw button on each org chart draft row, with a confirm. A withdrawn draft can never be published, a vote running on it is called off, and the withdrawal is recorded. When two open drafts change the same role, seat or circle, the row says so, so nobody publishes the out-of-date one. Only those who decide drafts see either.
- **Admin reads clearly, round two.** Hints, codes, lists and "Remove" text in seven more Admin panels now meet contrast in light and dark, and the FAQ editor's arrows read clearly.

### What you must do

Nothing.

### Does it touch your data

No database changes. Going back to 1.3.77 still works.

---

## 1.3.77 (2026-11-26)

### What changed for your village

- **Org chart drafts are for those who decide them.** A plain member could read open org chart drafts, and saw them listed on the review page. Drafts are now read only by an admin or by someone holding the power to decide org changes. On the seats-ending list, a holder's name and focus show only to someone the village lets see people.
- **Admin reads clearly in every mode.** Admin's panels and search no longer draw dark ink on a dark ground in dark mode; faint grey hints and red "Remove" text across Admin are now readable; every icon-only button has a name for screen readers; Admin › Words no longer sends a preview when it opens.
- **A new entrance.** The first screen is the village's video, with the welcome and a "Come in" door; the form rises over the video on a glass card as the visitor scrolls. The plain band above the video is gone, and the text holds its contrast over every frame. A visitor on the entrance no longer triggers refused reads in the background, and the corner button waits until they are past it. The three entrance video settings keep working as they are.
- **For QA:** a separate, read-only admin live view for a QA holder who is also an admin. Its token is minted on its own, lives one day, refuses every write at the database, refuses exports, secrets and tokens, and writes one audit line an hour. The live QA script gains a matching admin mode that blurs people's details in screenshots.

### What you must do

Nothing.

### Does it touch your data

No database changes. Going back to 1.3.76 still works.

---

## 1.3.76 (2026-11-25)

### What changed for your village

- **Admin Tools opens again.** The Tools tab crashed whenever a tool had never been checked; it now draws every tool.
- **Admin search finds the page first.** Typing a tab's own name and pressing Enter opens that tab, never a setting with a longer name (Introductions, Library, Pricing desk and Cash budget were the misses).
- **Member pages ask only what they may.** Pages read the viewer's own powers once and skip admin reads the viewer cannot pass, so members no longer collect refusals in the background; every page keeps its own honest "not open to you yet" text.
- **Design passes.** /claim draws in the village's look; the co-creators guide and /badges read in dark mode.
- **No dead links on a fresh village.** With the story pages off, the Love Letter and Reserve pages no longer link to them.

### What you must do

Nothing.

### Does it touch your data

No database changes. Going back to 1.3.75 still works.

---

## 1.3.75 (2026-11-25)

### What changed for your village

- **Members stay signed in on every page.** A member who signed in on a device that never went through the visitor entrance saw some pages fail to load; every page now carries the member's sign-in with its reads.
- **One name each.** "Quests" everywhere (the footer, the quests page, every back link) and "Crowd pooling" in place of "Our raisings". The Exchange is now part of the Wallet page; old /tokens links still open it.
- **Phone doors.** More is the phone's one menu, and the corner holds your companions and help. Icons are larger, and the corner's guide is a scarlet macaw in flight.
- **Admin.** Today's "Needs you now" reads the review list; the project history page reads in light and dark; settings panels show their stored values from the first moment, so an early edit is never lost. Changes an agent files through the connector meet the review engine first: a value already live, a repeat of one discarded recently, or a lookalike name waits in Held for a person.
- **Quieter, tidier pages.** Header menus and the notification panel in the village's look; the home map card is one link; a confirm link with no token sends nothing; on a village with its story pages off, the Love Letter and Reserve pages no longer link to pages that are not there.
- **For QA:** the read-only live view no longer records page visits and reads the profile as a plain member, and the live QA script has one token mode.

### What you must do

Nothing.

### Does it touch your data

No database changes. Going back to 1.3.74 still works.

---

## 1.3.74 (2026-11-25)

### What changed for your village

- **One save bar on Make this yours.** Your words for things, notices, the menu and the other panels on Make this yours now feed the single bottom save bar: edits across panels gather into one count and one Save writes each of them.
- **Links that behave like links.** Ten places that rendered a link inside a link (on the quests, circles, governance, good neighbour and guide pages) are now single links that take focus cleanly, and the joining journey's steps open from the keyboard.
- **Honest pages, second round.** Eleven more pages, among them contribute, village health, network, exit policy and campaigns, say when a read failed in place of "nothing here yet" or a loader that never stops.

### What you must do

Nothing.

### Does it touch your data

No database changes. Going back to 1.3.73 still works.

---

## 1.3.73 (2026-11-25)

### What changed for your village

- **The review page decides more on its rows.** Org chart drafts are listed (including ones made in Admin or by an agent), each with its preview and a Publish button on the row; every row says what it is and what deciding it does, with its button named by its verb; groups show counts.
- **Admin search bar.** A search field at the top of Admin (also / and Ctrl K) finds any setting by everyday words and opens it with its main button ready, with recent places and a phone sheet. Searching never changes anything.
- **One save bar in Admin begins.** Module settings panels now raise the single bottom bar ("changes not saved yet", Discard, Save) in place of their own Save buttons, one Save for the whole page, with a guard before leaving unsaved changes.
- **Launch list fixes.** "Name your village" checks the actual name, the mailing postal address is on the list, and the secrets key is required on the setup path.
- **Profile follow-ups as one list.** Tasks waiting, asks of you and what you asked of a role sit in one list on Today (Today, Coming up, Waiting on others), closed with one tick. The week calendar says so when it fails to load.
- **New icons.** Home is a taller earthship, Your path takes the stepping stones, and Quests has a new leaf compass.
- **Honest pages and dark mode.** Events, gratitude, team, forum and messages say when they failed to load in place of "nothing here yet"; fixed light greys re-theme in dark mode across the site; doors to calls, the map and proposing a role show only while their module is on.
- **Faster checks for everyone who builds the platform:** the test suite runs in six parallel shards.

### What you must do

Nothing.

### Does it touch your data

No database changes. Going back to 1.3.72 still works.

---

## 1.3.72 (2026-11-25)

### What changed for your village

- **Decide on the review page.** /admin/review now has Held and Decided tabs, decides proposed changes right on the page, and finds decided items by code. Two waiting changes that would write the same thing ask a person to choose one first (an agent never may), and a change drafted against an older version shows what is live now before it can be accepted.
- **Search in Admin, and mail settings that show their state.** Every Admin control and steward page has a stable address and the words people search for it by, filtered by what each person may use. Mail settings now open with "Mail now": whether mail is live, who it sends as, the last test's outcome in the server's words, and Send me a test, Pause all and Sent mail always in view. The test's outcome updates in place until the delivery report arrives, and disconnecting delivery reports sits in a danger zone with a confirm.
- **A warmer entrance.** New words on the entrance, the privacy notice as a short list, and a background video behind the entrance card when the village sets one (three new settings: a desktop video, a phone video, and a still image for reduced motion).
- **The app sign-in page** (/oauth/authorize) in the village's look, readable in dark mode.

### What you must do

Nothing to upgrade. Optional: to show a video behind the entrance, set the three entrance background settings in Game Mechanics.

### Does it touch your data

No database changes. Going back to 1.3.71 still works.

---

## 1.3.71 (2026-11-25)

### What changed for your village

- **A new phone bar and Home icon.** The bottom bar reads Home, Your path, Roles, Quests, More by default, and Home is an earthship dome everywhere it appears. Gratitude, events and seasonal festivals get new drawings, four page icons are redrawn, and the sacred geometry behind the founding team section on the roles page is gone.
- **The profile, first steps of the new design.** Powers and entrusted roles fold away under a summary line, and a card no longer prints the parts its holder has not written (the holder sees one line inviting them to write them). A new Profile settings page gathers email addresses, time zone, agreements, notifications, language, light or dark, the guide and the agent panel, with a sidebar on a computer, a list on a phone, a search, and a "Who sees what" panel holding every privacy switch. Companions stand together in the corner as the village's animals, with Scarlet the scarlet macaw for new personal companions. A member with chart lines can pull today's card for themselves.
- **Words explained.** A small info mark beside the words the village explains (Formation, domain, Village Credits, Voice and others) opens a one-line meaning. The meanings are the village's own words, set under Admin, Identity, "Words you explain"; an empty one shows no mark.
- **One review page for deciders.** /admin/review lists everything waiting on a decision across every queue, with a door to where each is decided and a find by code.
- **A visitor keeps a profile.** A verified portal visitor can sign back in with a code or Google, see and download what they gave, withdraw or edit an application, ask for an invitation, and delete their record. Invitation requests land in Admin, Portal visitors, where a steward can promote or decline.
- **Brevo on one card.** The list number sits beside the key on the Brevo card, the card describes the Yes step correctly, and "set by" shows a name.
- **Agents read safely.** The village can let its full-access agent read without a list of paths ("Reads open", off until a person turns it on), while secrets, applicant data, money, contact details and sign-ins stay closed, and pages that show more to admins answer an agent as they would a plain member. A new QA role power lets a seated person look at the live game read-only, past the entrance, as a plain member.
- **Who Holds the Voice** reads clearly in dark mode.

### What you must do

Nothing to upgrade. Optional, after it is live:

- To let a role promote visitors to members, give it `member.superVouch` under Admin, Powers.
- To use "Reads open", turn it on beside the agent's full access in Admin, Players, Agents.
- To use the live QA view, make a QA role on the org chart, tick QA viewers on its card, and seat people in it.
- To show the word tips, write your meanings under Admin, Identity, "Words you explain".

### Does it touch your data

Yes, adding only. Migration 0434 adds the `portal_visitors` table. A boot step adds an empty "QA viewers" power group held by nobody, and untouched default companions take their new look. Going back to 1.3.70 still works.

---

## 1.3.70 (2026-11-25)

### What changed for your village

- **Up-to-date libraries.** Fourteen routine updates to the libraries the platform is built on (icons, animation, styling, payments plumbing, PDF reading, the test runner and others), plus the newer page simulator the tests run in. Nothing a member sees changes; what a visitor loads first is the same size within a few kilobytes.
- **Steadier checks for everyone who builds the platform:** the browser smoke test no longer picks a port that browsers refuse to open, which failed about one run in fifty, and the nightly rehearsal's cache steps run on the current runtime.

### What you must do

Nothing.

### Does it touch your data

No. No database changes. Going back to 1.3.69 still works.

---

## 1.3.69 (2026-11-25)

### What changed for your village

- **Every door on the public pages lands somewhere real.** On the roles page, the founding seeder and gifts tiles show only while their story pages are served, a newcomer is never sent to a members-only form to start a venture or propose a role, and the open roles tally reads "open now" and "opening next" so the numbers add up to the heading. For a visitor the circles picture is a still figure that says the living map opens to members, and the gratitude wall says plainly that nobody has carried a thanks yet when only the example lines are showing.
- **Small accessibility fixes:** the phone menu and the feedback buttons tell screen readers their state, the header's village name wraps on a narrow phone, the light bottom bar no longer lets page text show through, and a browser with scripts turned off sees a line saying so.
- **Steadier checks for everyone who builds the platform:** the browser smoke test asks the exact address the server listens on and names the reason when a boot fails, and the generated docs check after each merge now runs to the end.

### What you must do

Nothing.

### Does it touch your data

No. No database changes. Going back to 1.3.68 still works.

---

## 1.3.68 (2026-11-25)

### What changed for your village

- **Motion that rests and never hides content.** Every fade-in now grows in through the shared motion style, so a reader who asks for reduced motion sees every word at once. The gratitude glow takes two breaths and rests, night motes rest after 20 seconds and keep to the margins, and the circles network dims behind the words on a phone. Thank-yous arrive instantly, and every line icon draws at the same weight.
- **Colours and focus in light and dark.** A village with no brand colour of its own now takes Golden Hour by day and Canopy at Night in the welcome page and footer. Keyboard focus rings are clearly visible on the header and the bottom bar in both modes, the path strip shows focus, and the mode switch's spoken name starts with the word you see. The companion's welcome keeps the night in dark mode and waits until you stop tapping before it opens.
- **A steadier shell.** While a page loads, the header and bottom bar stay in place and only the content area shows a loader. With story pages off, the front door no longer waits on a large shared file.
- **A quieter entrance.** While a visitor has not passed the entrance, the page no longer asks the server for areas it cannot read, and each gated page has one main landmark.
- **The review inbox, two more steps** (not yet visible): every decision on the review page and by the full-access agent records its outcome, and deciders get one combined read and a find by code.

### What you must do

Nothing.

### Does it touch your data

No new tables. A one-time backfill records the outcomes of past review decisions. Going back to 1.3.67 still works.

---

## 1.3.67 (2026-11-25)

### What changed for your village

- **Crash alerts only for real problems.** The server now drops the same noise the page does (dropped connections, scripts injected by in-app browsers and extensions, pages from before a deploy), so browsers still running an old version are covered too. Every other report is recorded once per kind of crash, and emails only when it comes from the village's own code or when three different visitors hit it within an hour. At most one email per kind of crash per day, with a running count, and a daily digest of the rest only when there is something in it. The email names the page, the kind of browser, the count and why it was sent. Kept 30 days (`ops.crash_keep_days`). Replayed against a real day of alerts: 45 emails would have been none.
- **Top pages get their icons in the menus:** the header menus, the account menu and the phone drawer show each page's icon from the living family.
- **Faster delivery for everyone who builds the platform:** a release is never re-tested from scratch because a documentation update followed it, a release can be tagged straight from the tested batch when the code is identical, and draft pull requests no longer run the checks.
- **Smaller download total:** small pieces loaded later now share files, and the total size ceiling is 8000 KB. What a visitor loads first is unchanged.
- **Spanish translations come in small files per change,** folded into the catalog after each merge, so changes stop colliding over one file.
- **The start of the review inbox's storage** (nothing visible yet).

### What you must do

Nothing.

### Does it touch your data

Yes, by adding only. New tables for crash signatures and sightings (no IP addresses are stored), and for the review inbox's staging and outcomes, plus three new nullable columns on suggested changes. Nothing is removed or rewritten, so going back to 1.3.66 still works.

---

## 1.3.66 (2026-11-25)

### What changed for your village

- **A visitor entrance, off until a person turns it on** (`entrance.required`). Before seeing the game site, a visitor gives a name and an email, or continues with Google. Shared links still work: after entering, the visitor lands on the page they asked for. An email visitor gets a 6-digit code and may look around for a short while (3 minutes or 3 pages, both adjustable), then confirms the code to keep exploring. Keeping in touch is its own Yes or No step, and only a confirmed address that said Yes reaches the email list. Sign-in, application status, legal pages and link previews stay open. Admin, Portal visitors lists each visitor, the page they first asked for and the pages they opened, with "Invite to join" and "Make member". The privacy line has its own contact setting (`entrance.privacy_contact`). Visitors never get an account; joining stays by invitation.
- **The living map can be for members only** through the map module's own setting, with a calm page for everyone else.
- **One account, more than one email address.** A member proves a second address with a code, can sign in with either, and chooses where village mail goes.
- **New icons from the living family.** The tab bar reads lotus, stepping stones (Quests), cell (Roles) and the player's own path, with one icon per path everywhere; Circles moves to More. Approved icons replace stock ones across the pages.
- **A bottom bar that can follow what players use,** off by default (`nav.responsive_bar`). Pages are counted per day with nobody in the count, and each player's personal page is chosen on their own device.
- **Living motion, parts 5 and 6:** air, canopy light, spores and fireflies; the living network behind Circles; Bloom as the monoline lotus.
- **Role cards say the commitment plainly:** "Full time", "Part time or fractional", "Full or part time", with ", contract" where it applies.
- **The full-access role's agent** can change settings and send email on its holder's yes, with recipients shown first. Secrets, money, removing members, sign-in powers and applicant data stay a person's act.
- **Privacy and newcomers:** /team shows visitors first names only, /messages is for members, and a newcomer's menu no longer offers Badges or the Cash Budget.
- **Smaller fixes:** /steward asks its question in an inline form; empty Decisions, Introductions and Events say "Coming soon"; module-off pages show a heading; crash alerts ignore dropped connections and scripts injected by in-app browsers; two unreliable tests fixed at their causes; the start of the review inbox engine (nothing visible yet).

### What you must do

Nothing to upgrade. To use the entrance, set `entrance.privacy_contact`, then turn on `entrance.required`. To make the map members only, set the map module to Members.

### Does it touch your data

Yes, by adding only. New tables for portal visitors and their codes, extra email addresses and daily page counts, and new nullable columns. Nothing is removed or rewritten, so going back to 1.3.65 still works.

---

## 1.3.65 (2026-11-24)

### What changed for your village

- **Light and dark modes for everybody.** Light mode (Golden Hour) is the default and dark mode is Canopy at Night, with a quiet switch at the top of every page. The logo recolours itself in light mode. An installed app opens on light mode's ground. Season goals show as cards, and the shell uses the sacred-geometry glyphs.
- **Spanish, first pass, across the whole site:** the shell, the public pages, member and applicant pages, and Admin. Every Spanish line is marked for a native speaker's review. Village words outside the pages (the homepage hero, the footer line, the visit words) can now take a translation in Admin, Content translations.
- **Living motion, parts 1 to 4:** gentle, organic movement that grows in as you read (Germinate, Touch, Sprout, Breathe, Mycelium, Root), soft page-to-page changes and a living tab bar. Everything rests for anyone whose device asks for reduced motion.
- **A faster first page:** about 73 KB less script loads before a visitor sees anything.
- **More pages in the house look:** /photographs, /request-membership, /modules and /work-with-us, plus the guide chat.

### What you must do

Nothing.

### Does it touch your data

No. There is no migration.

---

## 1.3.64 (2026-11-24)

### What changed for your village

- **Crash alerts can go to a shared inbox.** An address on `ops.crash_alert_recipients` that is nobody's account gets the crash email; admins and founders on the list also see the notice in the app. A page that reloads itself after a deploy, or a fetch the network dropped, is no longer reported as a crash.
- **A Nationality line on every open role**, set once by the village (`org.role_card_nationality`, blank shows nothing). The value splits on `|` into lines.
- **Members choose whether visitors see their first name** (on by default). Turned off, every page a visitor reads shows "A member".
- **The refresh screen wears the village's own logo** and says "We're growing".
- **Link previews get a proper share card:** a 1200 by 630 picture made from whichever picture Admin, Pages, Whole site names.
- **The investor pack button waits** until at least one document is in the pack.
- **Spanish:** sign-in, register, forgot password and Feedback read in Spanish. One list of the platform's languages, and each village chooses which to offer (Admin, Settings, Language). Spanish stays on.
- **More pages in the house look:** /propose-quest and the email preference pages. Applicant letters make every link tappable and the one main act a button.
- **Fixed:** the member-task bridge job crashed whenever it gave up on a message.
- **Fixed:** on the review page, two translation changes to different fields no longer warn that accepting one would put back the other's words.

### What you must do

Nothing. To send crash alerts to a shared inbox, put its address on `ops.crash_alert_recipients`.

### Does it touch your data

No. There is no migration.

---

## 1.3.63 (2026-11-24)

### What changed for your village

- **An applicant's path no longer leads to a refusal.** "Propose your roles for next season" and its reminder bell now reach only people who can propose roles, which opens at the member rung.
- **Live sessions say plainly that they are for members**, with no "Try again" button and no start form an applicant could not use.
- **Module Library** sits in a member's header bar and no longer shows to applicants.
- **After sending on a phone,** the quest, partner and venture forms bring their thank-you into view and a screen reader hears it.
- **Pooling Resources (/campaigns)** in the house look.

### What you must do

Nothing.

### Does it touch your data

No. There is no migration.

---

## 1.3.62 (2026-11-24)

### What changed for your village

- **Applications speak in moon cycles everywhere.** The application's steps, its confirmation and update letters, the thank-you pages and the status page now say "within one moon cycle", from `org.reply_window_moons`. `org.applicant_reply_days` stays as a floor: a village that once promised a longer wait never promises a shorter one.
- **More pages in the house look:** Seasonal Festivals, the steward and resident rights pages, Leaving Well, sign-in and password reset, Feedback and Places.
- **The Google sign-in button reads clearly** on the night pages.
- **The gratitude wall is offered to visitors** in the menu and footer, while the phone tab bar keeps Roles. Game Mechanics in the footer is for members.
- **The season goals count** is shown to members only.

### What you must do

Nothing.

### Does it touch your data

No. There is no migration.

---

## 1.3.61 (2026-11-24)

### What changed for your village

- **A new landing page.** The hero headline and the sentence under it are two new fields in Admin, Make this site yours, Identity ("Homepage headline" and "Homepage sentence under the headline"). Blank keeps the words from Admin, Pages, Home. The two hero buttons are gone, since the path cards sit right below.
- **Eight ways in.** The top row keeps the four paths. "Four ways to build" now shows once, at the bottom of the page: the Founding team card, then Start a venture, Become a partner and Propose a quest, each redrawn in the founding card's style with its own painting.
- **No reply promise before anyone sends.** After sending, every application and proposal says "You'll hear from us within one moon cycle". The new setting `org.reply_window_moons` (1 to 6, default 1) sets that window.
- **A quieter front door for visitors.** Areas still being built are hidden from people who are not yet members and show "Coming soon" to members. The Prosperity packet comes through a form.
- **A friendlier refresh screen.** When a page needs a refresh after a new version goes out, it says nothing is broken, offers one big Refresh button, and shows a public-domain quote that changes each time.
- **Pages redrawn in the house look:** the Prosperity path, What We Look After (/powers, calmer for visitors), How We Create, Good Neighbor and Team. No night page scrolls sideways on a phone or tablet any more.
- **A home-screen icon for iPhones,** made from the village's own favicon.
- **A lighter build:** long copy in lazily loaded pages moved out of the code, so the site's total size dropped by about 380 KB with no page slower to open.

### What you must do

Nothing. To set your homepage words, fill the two new Identity fields in Admin.

### Does it touch your data

No. There is no migration.

---

## 1.3.60 (2026-11-24)

### What changed for your village

- **Save and finish later.** An application can be saved on any step. The applicant gets a private link, shown with a copy button and emailed once through the village's own mail, that brings back every answer, reference, file and step. An unsent draft is never shown to the team, and it is deleted 30 days after the last save.
- **The waitlist takes numbers copied from WhatsApp or a phone's contacts.** It used to refuse them when they carried invisible characters. A refusal now shows on its own field, in the reader's language, and scrolls into view on a phone.
- **Founding role cards on /roles start closed** on every screen, and a second press closes one on a desktop.
- **Tours paused.** While the new setting `org.tours_resumed` is off, the application's first step and the steward path's first steps show only the webinar or call, and hide any step naming a tour, a land visit, a potluck or a shared meal. Nothing is deleted.
- **The application's first step** no longer links to the steward path.
- **/powers is public**, with the first names of the people holding each role, and nothing more. A member who keeps their roles private is left out. The village-wide `org.public_people` switch still applies.
- **The gratitude wall shows visitors first names only**, with no profile links or portraits. Members see no change.
- **The festivals page** follows the season's goals with "If you can help us meet these, consider the Village Steward path."
- **The investor page in the night look**, phone first, with the investment summary and the home page's roadmap redrawn to match. Three new optional sections in Admin, Pages: the reasons to invest, a "not an offer" line (a neutral one shows by default) and the risks.
- **Crash alerts go to the accounts you choose.** The new setting `ops.crash_alert_recipients` lists the admin or founder emails that hear about crashes. Blank keeps today's behaviour, every admin and founder.
- **A page left open across a release refreshes itself** instead of showing an error and emailing the admins. It reloads once, quietly.
- **Spanish:** an unnamed village guide is called by a Spanish label, and the founders' "Name your guide" note is translated. A guide's own name is never translated.

### What you must do

Nothing. Tours stay paused until you turn on `org.tours_resumed` (Admin, Game Mechanics). To narrow crash alerts, set `ops.crash_alert_recipients` (Admin, Game Mechanics).

### Does it touch your data

Yes, by adding only. Migration 0423 adds the table `application_drafts`. Nothing existing changes, so going back to an earlier version leaves the new table unused.

---

## 1.3.59 (2026-11-24)

### What changed for your village

- **A venture can redeem its credits, switched off.** The person seated in a venture's role asks to turn credits the venture holds into money: how many, in which of the village's currencies, and where the money should go. The credits are held at once. Somebody holding the redemption key pays the venture outside the platform, confirms with the payment's reference and, if it differs, what actually went out, and only then are the held credits destroyed. A refusal or a cancel gives them back. Members never cash out.
- **Only a real holder of the redemption key decides.** Nobody seated in the venture's role and not the person who asked can confirm, and an admin cannot stand in: while nobody holds the key a request waits and the admins are told nobody can confirm it.
- **One credit is worth one unit of the first listed currency** (USD by default). A venture paid in another listed currency is converted at the day's rate, and both the rate asked and the rate actually paid are written on the redemption.
- **A cap per cycle across every venture** (100 credits to start), counting requests still waiting and confirmed ones. 0 means zero.
- **Where to pay is sealed** with the village's secrets key, and everybody but the venture's own people and the key holders sees its last four characters. A village without that key takes a payment reference instead.
- **Requests never expire.** After a week waiting, and each week after, the key holders are told again.
- **The operator's card** gets a Redeem action and its requests; **the profile's Treasury tab** gets the queue of venture redemptions. The venture's history now reads "Held for a redemption" where it read "paid out".
- A new village's Treasury role carries the redemption key from its first boot. A running village is not changed: it gives the key to a role by its own decision.
- **A lead role names its own related roles.** The role editor has a field to choose the roles a lead role's card lists under "Related roles this role will onboard", up to 12, in order, from any circle. Left empty, the card keeps the list it shows today.
- **Example quests carry an Example stamp and cannot be taken.** While no real quest is open, /quests says "Quests coming soon" with a Propose a quest button, and admins can mark any quest as an example.
- **The home page's Village Steward card is the founding team's door,** marked Paid role, and the separate Founding team card is gone.

### What you must do

Nothing. It stays off until you turn on `ledger.org_redemption_open` (Admin, Game Mechanics, Ledger), which waits for your legal review. Before that, give the redemption key to the role that pays, set `ledger.org_redemption_currencies` (for example `USD,CRC`) and `ledger.org_redemption_moon_cap`, and check `VILLAGE_SECRETS_KEY` is set if ventures should give account details.

### Does it touch your data

Yes, by adding only. Migration 0420 adds the table `org_redemptions` and the ledger account `sys:org-redemption-hold`. Nothing existing changes, so going back to an earlier version leaves the new table unused.

---

## 1.3.58 (2026-11-24)

### What changed for your village

- **The photos on the home page's path cards show the people in them.** The cards drew a thin strip cut from the middle of each picture, so a portrait could show only sky or cut people off at the eyes. Each card now draws its picture in a frame near the photo's own shape (square on a phone, a little taller than wide on a computer), kept a little above the middle, where faces usually sit. A picture far from that shape, like a wide landscape, is shown whole on a soft ground.
- **The founding team card has a picture too.** It shows a painting from the nature library, in the same frame as the other cards, so the row reads as one.
- **You can choose where each card keeps its focus.** In Admin, Make it yours, Pictures, the investor, steward, resident and prosperity pictures each have a new optional box: two percentages, across then down (for example 50% 30%). Blank keeps 50% 40%. A small preview under it shows the card's square cut.

### What you must do

Nothing. Set a focus only if a card's crop does not suit its photo.

### Does it touch your data

No. The focus is saved with your other pictures in the brand settings, and no table changes.

---

## 1.3.57 (2026-11-24)

### What changed for your village

- **A page to pay and receive credits, at `/pay`.** Members pay each other by searching a name or @handle, from a row of people they paid lately, or by scanning someone's code or opening their request link. They type the amount on a pad in credits, check who, how much, the note and what they will have left, then get a receipt. Receive shows the member's own code and a link that fills in their name and, if they like, an amount and what it is for. A phone shares the link through its share sheet; a computer copies it.
- **Credits shown in your own money.** Beside every credit amount a member reads the same value in the currency they chose to see money in, or the village's own currency, at what the village has set one credit to be worth. Members spend credits and never cash them out here, and credits never expire, so the page has no cash-out button and no expiry.
- **Search shows little and lists nobody.** It is for members, needs two letters, matches the start of a handle or of a word in a name, and shows at most six people, by name and handle only. Somebody who is not a member yet is paid by their link or code.
- **Ventures appear once venture payments are on.** With `ledger.org_accounts_open` on, a venture can be found by its name, paid by its link and shows in the recent row, except to the people who run it. Off, nothing about ventures appears.
- **The profile's send-by-email form is replaced** by a door to the new page on the Treasury tab, and its Send button opens the page too.
- **The app downloads a little less.** The build now groups small lazy chunks, which frees about 124 KB of the published files. Nothing looks or works differently.

### What you must do

Nothing to keep things as they are. To show a money value beside credits, set what a credit is worth in Admin, settings: `redemption.currencies` (for example USD), `redemption.rate_source` set to "set" and `redemption.rate_per_token` (for example 1). For colones beside dollars the village also needs a CRC rate in its daily rates, which the public rate feed does not carry.

### Does it touch your data

No. Payments are written to the ledger the same way the old form wrote them, and no table changes.

## 1.3.56 (2026-11-23)

### What changed for your village

- **Role cards say what they pay up front.** The status pill on an open role says its kind: "Open paid role" on a paid track, "Open role" otherwise. Under the name, the pay split shows as a thin bar with a one-line legend ("60% cash · 40% tokens · 0% credits, not in use yet"), from the village's stored split or the card's own. Cash and tokens show only above 0%; credits always show. No amount until the card is opened. Volunteer roles say "Volunteer role".
- **A new look for the closed role card.** On a phone the role's painting is a 4:3 band across the top; on a wider screen it fills the card's left edge, full height, as the Upcoming roles cards do. The role's name is a heading. Related roles are chips that wrap.
- **An apply-by date.** A role can carry a last day to apply, shown on the front of its card on its own gold tile ("Apply by Mon 30 Nov") until that day passes, with circle, commitment and place on one line beside their signs. Set it in the role editor.
- **"Compensation" for role pay.** The card, the application's pay step and the counter-offer screens say compensation where they said price, and "This is a paid role", "How compensation works" and "You and compensation" where they said rewards. "Rewarded" is kept for quests. Housing, events and services keep "price".
- **"Related roles this role will onboard"** replaces "Roles to be added".
- **Upcoming roles that will be paid say "Upcoming paid role"** in their pill.
- **A card cannot state a different split by hand.** Saving card words that name a pay split different from the stored one is refused, with the stored split named, so the card and the pay never disagree.
- **Four ways to build the village.** Join the team, Start a venture, Become a partner and Propose a quest, as compact tiles at the top of /roles, as cards on the home page and at the end of /roles, and as a short list beside the application's roles and after an application or a waitlist sign-up. On /roles, Join the team and Start a venture scroll down to the founding team and the open ventures and move focus to their headings; everywhere else they link to `/roles#founding-team` and `/roles#open-ventures`. In the application the quest route reads "Offer a one-off piece of work".
- **Become a partner** (`/partner`): a form for someone who already runs a project or business, with no account needed. On send it lists every problem at once, each linked to its field, and moves focus to the first one. It goes to the holders of the role named in the new `org.partnerships_role` setting, else the business inbox in the email settings.
- **One reply promise.** The four ways say when you hear back once under the group, from the same setting as the application's thank-you page, `org.applicant_reply_days`, so the two numbers can never disagree.
- **Open ventures** are explained in one sentence with a "Start a venture" button. Ventures open now come first with an outlined gold "Open now" pill; the others read "Accepting proposals".
- **The footer's Work with us** goes to the four ways at the top of /roles, beside a Become a partner link.

### What you must do

Nothing. To show a deadline, add an apply-by date in the role editor. To send partner proposals to a role, paste its id into `org.partnerships_role` (Admin, settings).

### Does it touch your data

No. The apply-by date is stored with the card's other sections.

## 1.3.55 (2026-11-23)

### What changed for your village

- **A venture can hold its own credits (switched off).** A venture on the village's chart can have its own account for Amora credits. Members can pay a venture with credits, and the people seated in the venture's role see its balance and history on their profile. An admin opens accounts in Admin, Tokens, Venture accounts. Nothing appears until an admin turns on `ledger.org_accounts_open`, and a gathering's seat fees go to its venture only when `ledger.org_service_routing` is also on. A venture's own operator cannot pay their own venture.
- **A rehearsal of the credits loop.** `scripts/rehearse-credits-loop.mjs` walks issuance to a venture's balance on a scratch or staging village, and refuses to run without the village's name typed to confirm.

### What you must do

Nothing. Both dials ship off.

### Does it touch your data

Yes, by adding only. Two new tables, `org_accounts` and `org_account_services`, are created; no existing table changes and neither table holds a balance. Going back to 1.3.54 leaves them unused.

## 1.3.54 (2026-11-23)

### What changed for your village

- **35 more paintings in the art library, of the south Pacific coast around Dominical.** The animals seen at and around the land, and more ocean life: the white-tailed deer, peccary, tamandua, armadillo, tayra, jaguarundi, spider monkey and spectacled caiman; the fiery-billed aracari, yellow-throated toucan, spectacled owl, king vulture, Montezuma oropendola, orange-collared manakin, turquoise cotinga, Baird's trogon, boat-billed heron, ringed kingfisher, frigatebird and brown pelican; bottlenose and spotted dolphins, green and hawksbill turtles, manta and spotted eagle rays, roosterfish, parrotfish, octopus, Sally lightfoot crab, a sea star and the yellow-bellied sea snake; and the gumbo limbo and hot lips plants. The library holds 83.
- **The Art library filter shows Land, Birds, Ocean and Plants.**
- **A Digital Companion named "heron" or "caiman" now shows the boat-billed heron or the spectacled caiman**, and "owl", "dolphin", "ray", "crab" and the other new animals each find their painting.

## 1.3.53 (2026-11-23)

### What changed for your village

- **The daily failures email can be switched off, one person at a time.** Admins and founders each have an "Operations reports" row in their notification settings, and an admin can switch it off for another admin or founder in Admin, Players ("Ops report email"). Only the daily list of actions that did not go through stops; the bell notice still arrives, and payment and security alerts still come straight away.

### What you must do

Nothing. Everybody keeps the daily email until they or an admin switch it off.

### Does it touch your data

No. The setting lives with each member's other email preferences.

## 1.3.52 (2026-11-21)

### What changed for your village

- **Upcoming role cards line up.** The two cards in a row on /roles are the same height, with their buttons along the bottom, and the early button now reads "Apply early": the role is already named on the card. A screen reader still hears which role it is.
- **A split you type on the application is kept.** On a slow device, a share typed into the split right after the page settled could jump back to the village's split. It now stays as typed.

### What you must do

Nothing.

### Does it touch your data

No.

## 1.3.51 (2026-11-21)

### What changed for your village

- **The last small tap targets are a full finger's height.** The "Remember my answers on this device" tick box on the role application now has a tap area as large as its words, the "Join Community Call" buttons on the investor and prosperity journeys are 44px tall, and so is "How we create together" on the resident journey.

### What you must do

Nothing.

### Does it touch your data

No.

## 1.3.50 (2026-11-21)

### What changed for your village

- **Nine paintings repainted.** An audit of all 48 found a great green macaw with three wings, a hammerhead with one eye and its mouth on the side of its head, leafcutter ants with leaves floating over their backs, cacao pods hanging from twig tips, coffee cherries on stalks, a tree fern with a twisted trunk, guanacaste pods drawn as beans, a mangrove with roots under the water, and a basilisk with a doubtful leg. Each is repainted in the same style, and browsers fetch the new file at once.
- **An expanded venture shows its painting.** Opening a venture on /roles showed the full role card with its character drawing. The card now shows the role's painting, the same one as its row, and falls back to the character only if the painting cannot load.
- **An open waitlist keeps its painting in shape.** Opening "Join the waitlist" on an upcoming role used to stretch its painting into a tall sliver down the side of the form. The painting now sits beside the role's name as a portrait, and the form takes the full width.
- **Easier to tap on a phone.** The tick boxes on the role application, the waitlist and the love letter are larger, with a full finger's height of row around each. The "mark as done" circles on the investor and prosperity journeys, "Forgot your password?", "How we create together", the goal links on the home page and the visit form's fields are all a full finger's height.
- **Upcoming roles sit two to a row on a wide screen**, like the ventures, and a role with its waitlist open takes the whole row. "Apply early" is now a button beside "Join the waitlist".
- **The role card's "How we work" tab is now "How we co-create".**
- **Paintings load faster and update themselves.** Thumbnails and strips load a half-size copy of their painting, about a third of the bytes. Every painting's address now carries a fingerprint of its file, so a repainted painting reaches every reader the moment it ships, and browsers can keep each one for a year. `node scripts/nature-art-sizes.mjs` makes the copies and the fingerprints after any painting changes, and a test fails until it is run.
- **Desktop menus are easier to hit.** The top menu's items and the "your next step" link are at least 24px tall.

### What you must do

Nothing.

### Does it touch your data

No.

## 1.3.49 (2026-11-21)

### What changed for your village

- **Upcoming roles and open ventures get their own painting too.** 1.3.48 let the listed roles choose first, which left out the coming-soon roles and ventures a visitor also sees on /roles, so two of them could still share a painting. Every role on /roles now chooses before the hidden ones.

## 1.3.48 (2026-11-21)

### What changed for your village

- **No two roles a visitor can see share a painting.** The roles on /roles now choose their paintings before unlisted and rested roles, so each shown card has its own. A painting an admin picked in the Art library still wins.
- **The timeline's bars close on a second tap.** Tapping or clicking a bar on the founding roles' timeline opens its dates; tapping it again closes them, on a phone and on a desktop.
- **The timeline is easier to tap on a phone.** Its bars and its "Dates as a list" line are a full finger's height on a touch screen.

## 1.3.47 (2026-11-21)

### What changed for your village

- **Every role card has a painted animal or plant of Costa Rica.** 48 paintings in the style of the character cards: the founding cards, the roles opening next, the open ventures and every upcoming role show one, and no two roles share one.
- **An Art library in Admin** (Who runs this village) shows all 48 and which role uses each, and lets you pick a different painting for any role.
- **Open ventures sit in two columns on a desktop**; an opened venture takes the full width.
- **Companions can be painted.** A member can choose any of the 48 as their companion's look, and a role card's Digital Companion named after one of the animals shows its painting.

## 1.3.46 (2026-11-21)

### What changed for your village

- **The founding roles' shared timeline sits right under the founding roles**, folded. Open it to see every role's dated deliverables on one timeline.

## 1.3.45 (2026-11-21)

### What changed for your village

- **/roles shows the full role cards again**, as the village approved them in 1.3.41, with the role in one minute and every founding section. They now come in order: Open roles, then Open ventures, then Upcoming roles. Each role sits in its own clear frame, so you always know which card you are reading. The compact index cards from 1.3.42 are gone.
- **A lead role lists "Roles to be added:"**, the roles still to come under it. Each one opens its waitlist.
- **What stays:**
  - On a phone, Apply sits right under the role's name, clear of the tab bar.
  - Coming-soon roles offer "Join the waitlist" and "Apply early".
  - Each role keeps its own share page at /roles/<role>, and old role links still find it.

## 1.3.44 (2026-11-21)

### What changed for your village

- **"Pay to be determined" is a kind of pay on offer.** A paid role can open for applications while its pay is still being set, and its card reads "Pay to be determined". It records no amount: no invoice line, total, contract price or payout reads a figure from it. Choosing it in the editor clears any typed amount.

## 1.3.43 (2026-11-20)

### What changed for your village

- **/roles has three groups: Open roles, Open ventures and Upcoming roles**, in that order, each with a clear heading. Venture cards carry an "Open venture" badge and a "Bring your venture" button that uses the same apply form. With no venture open, the group says so and links to proposing one.
- **Coming-soon cards say "Join the waitlist"** beside "Apply early".
- **The apply form explains the ramp-up**: start lower and step up, for example half time the first month and full time the second.
- **When Continue is blocked, a list of what is missing appears just above the button.** Each line opens its step and puts you in the field.
- **"Your first day" is now "Your first moon"**, drawn as a numbered path. It says you and the circle reshape your deliverables timeline together, and the paid first cycle comes last.
- **Get to know us** says "webinar recording" and "webinar call", and every event time carries a "your time" note.
- **The village token is named in full, for example "Amora tokens"**, wherever it was shortened to the village's name alone.
- **A coming-soon role or an open venture can be listed once its card says its purpose and what it looks after.** An open role still needs its whole card, pay on offer included.
- **On a phone, "Apply for this role" sits right under the role's name** on its own page, clear of the bottom tab bar. The browser check now proves on iPhone, in both WebKit and Chromium, that nothing covers the button.
- **Proposals that could never land are refused when they are filed, not when someone accepts them.** That covers a new role carrying words that change only by consent, and a card asking to be listed before it is ready. The refusal says what is missing.

## 1.3.42 (2026-11-20)

### What changed for your village

- **/roles is an index of compact role cards.** Each card shows the role's name, its circle, the role in one minute, and its state. The full role now lives on its own page at /roles/<role>, so the list stays short and easy to scan.
- **Coming-soon roles show their name once**, with two choices: be told when the role opens, or apply early.
- **On a phone, Apply is on the first screen of a role's page**, under the role in one minute. The fact tiles and long notes come after it.
- **A hint above the "Why you, and why now" starters:** "Click one, then talk or type. Then click the next."
- **The optional self-knowledge box now asks for any way of working you should know about**: "Your Human Design, Gene Keys, or other ways of working we should know about (optional)". It is still never shown to the people who decide.

## 1.3.41 (2026-11-20)

### What changed for your village

- **Taking on several people for one role.** A role's limit now follows its total commitment (100% unless the role sets another), not only its number of places, so three people at 30% fit a one-place role. A decider may still go above the limit after one question: "This is above the limit set for this role, continue anyway?", with the numbers shown. Each choice to go above is recorded, and nobody goes over the limit without it.
- **Saving a split.** In Compare Proposals, a decider can save which deliverables each person will hold. It shows in Compare and on each person's admin proposal page, and never to the person it is about, the public or agents.
- **Quest approvers see the quest part of Compare**, with no role applications and no pay.
- **New connector powers for the village's own AI coordinator:**
  - Withdraw agenda items the holder may withdraw.
  - Read which power groups a role carries.
  - Add a power group to a seat with a person's approval quoted, never the veto, the break-glass or anything to do with money, and never removing one.
- **A full-access switch for one role's agent.** Off unless a person turns it on in Admin, Players, Agents, and it is tied to a role, not a person: it reaches only an agent whose holder sits in that role, and stops the moment the seat changes hands. With it on, the agent can make admin changes and accept or discard review-page items for the holder, each shown first and carrying the holder's approval in the audit. Secrets, erasure, money, the agent accounts, the veto and break-glass, and sending letters or email stay a person's act. Turning it on or off is recorded and the Anchor Circle is told.

### What you must do

Nothing. The full-access switch stays off until a person turns it on.

### Does it touch your data

No migration. Saved splits and over-limit choices sit in each proposal's existing record, and the switch is one stored setting.

---

## 1.3.40 (2026-11-20)

### What changed for your village

- **Rate limits count each visitor, not everyone at once.** Behind the hosting edge, the waitlist, the role card's reads, the founding team and the member companion's cost cap all counted every visitor as one, so five waitlist sign-ups in an hour from anybody closed the waitlist to the whole village. Each now counts the visitor's own address, the same rule sign-in already uses.
- **Apply is on a phone's first screen.** On a role card, Apply and "Start a conversation" sit right under the role's goal. A solid bar along the bottom offers Apply only while those are off the screen, so one Apply shows at a time and the goal is never covered.
- **Fewer words on "The terms".** The split explainer and the longer commitment hint are gone from that step. Every consent and agreement line stays.
- **Recordings are said on Review.** Review & submit now says how many recordings there are and whether each goes, with a way back to tick one. Before, an unticked recording was dropped at Send with nothing said.
- **Small fixes from an applicant walk-through:**
  - The phone's step marks are read aloud.
  - Growing boxes no longer clip their last line.
  - A file that is too big is marked on its own row.
  - "Start a conversation" shows a problem under the box it names, and marks a role that is not open yet.
  - A refusal that names no answer is plain words, not a dead link.
  - 32 more Spanish lines on the way in.
- **For people who run the platform:** the bot that rebuilds the generated docs can push with a deploy key, so main can require green CI.

### What you must do

Nothing.

### Does it touch your data

No. There is no migration.

---

## 1.3.39 (2026-11-20)

### What changed for your village

- **Compare proposals side by side.** A new admin section, Compare Proposals, lists every role application and quest idea waiting for a decision, grouped by circle. Tick up to four from one circle and read them in columns: who, the role, how it came in, commitment, aim, what they would deliver, their terms and dates, with a link to each full proposal. On a phone the columns become cards you swipe.
- **A split helper for taking on several people for one role.** Mark who you consider qualified, and the helper shows where their deliverables overlap, what only one person offered, what nobody offered yet, and whether their commitments add up to what the role needs. It suggests ways to share the work so no piece is held twice, and every piece can be moved by hand. It works by plain written rules, reads deliverables and commitments only, and never chooses, ranks or scores anyone. Each row opens that person's proposal with the suggested commitment typed into the counter-offer, and nothing changes until a person saves it there.

### What you must do

Nothing. To seat more people on a role than it has places, raise its number of places in the Org Chart first.

### Does it touch your data

No. There is no migration, and the new section only reads.

---

## 1.3.38 (2026-11-20)

### What changed for your village

- **The role in one minute.** Every role card opens with a short panel: the role's goal, its next three deliverables by date, and three facts (commitment, price, where). Each is said once on the card.
- **Five tabs on every role card:** The role, Deliverables, How we work, You and rewards, The path in. Old links to a piece still open the tab that holds it. On a phone, Apply sits in a bar along the bottom of the card.
- **The roles on one timeline.** The roles page draws each role as a lane, with today as one line through all of them and shared gates marked once. Tap a bar for its dates and what it feeds. "Dates as a list" is still there.
- **The timeline reads cleanly on a phone.** Today has a row of its own, gate names never cover each other and stay inside the chart, and the dotted lines sit exactly on their dates without crossing any words. On a phone the Apply bar is solid and appears once the role's goal has scrolled by, so the first screen shows the goal whole. A tab with nothing to show says so in one line, and the phone tab rail fades at the edge to show there is more.
- **A page for each role** at `/roles/<name>`, with a link to share it and a preview picture when the link is pasted. Old role links still work.
- **The village's shared goal** shows as its own banner on the card, and words like consent, steward and Founding Seeder carry a small tip the first time they appear. A village can add its own words in Admin.
- **Apply early for a role that is coming soon.** The waitlist comes first, then "Apply early". Reviewers see "An early application".
- **Start a conversation.** For someone short on time: name, email, a link to their work, a few lines on why, and up to three roles. A decider can turn it into a link to the full proposal.
- **Fewer words on the application.** The form is about a third shorter, with every consent and legal sentence kept. It opens with "6 steps. About 25 minutes. You can answer by voice." The confirmation says when we reply, taken from the village's own reply setting.

### What you must do

Nothing.

### Does it touch your data

No migration. A deliverable may carry an optional "feeds" line, stored with the role's existing data.

---

## 1.3.37 (2026-11-20)

### What changed for your village

- **Letters to the people waiting for a role.** The admin waitlist is grouped by role with a count. "Write to everyone waiting for" a role opens a draft with the role's name and card link filled in. Nothing is sent until a person presses a second button that names how many people it goes to, and one press reaches at most 150. Every letter carries a one-click link off the waitlist that the sender cannot remove, and the log keeps who sent what and when, with no addresses.
- **A box to say yes to letters.** The waitlist sign-up has an optional tick, unticked by default: "Yes, write to me about this role and other ways into the village. One click takes me off." Letters go only to people who ticked it, as ordinary mail that honours unsubscribes, Pause all and the daily limit. People who signed up before the tick existed are never written to. While Comms is in Preview or Off the send button stays closed and says which switch opens it.
- **A kind no.** A declined applicant's letter now ends with three ways to stay close: the waitlist, quests, and the resident path, in English and Spanish. It can be switched off.
- **A conversation guide for reviewers.** The role's selection criteria, worded as questions, with a notes box beside each. It has no score, rank or rating, only reviewers and the final call see it, and the notes are deleted with the review.
- **The nightly rehearsal follows the new role cards** and passes every act again.

### What you must do

Nothing. To send waitlist letters, Comms must be set to Members or Public.

### Does it touch your data

Yes, by adding only. Migration 0417 adds a table for reviewers' conversation notes, and 0418 adds two empty columns to the waitlist for the yes to letters and its date. The previous release ignores both, so going back is safe.

---

## 1.3.36 (2026-11-20)

### What changed for your village

- **Role cards read cleanly.** Where a role is held is said on one line. The last conversation in a role's path is called "the final conversation". The pay split has one heading. A card opens at the part you clicked, and on a phone the card's tabs sit in one row.
- **Short codes on the review page.** Every waiting proposal shows a short code in its corner: `B-27` is a batch and `B-27.2` the second change in it. Tap it to copy. A code is given when the proposal is filed and never changes or comes back. Older proposals are numbered in the order they were filed. A "Find a code" box opens the batch, rings the card and scrolls to it. Agents that propose changes get the codes back and cite them, and only a person accepts a change, as before.

### What you must do

Nothing.

### Does it touch your data

Yes, by adding only. Migration 0416 adds three empty columns for the codes, and the codes for older proposals are filled in the first time the review page or the agents' queue is read. The previous release ignores the new columns, so going back is safe.

---

## 1.3.35 (2026-11-20)

### What changed for your village

- **Room for seven minutes of talking, shown and never cut.** On the role application, "Why you, and why now" holds 8,000 characters and every box that takes voice holds at least 7,500 (about seven minutes of speech). The other applicant limits are tripled: answers, titles and lists. Every limit lives in one place (`shared/applyLimits.ts`) that the page, the server and transcription all read.
- **Nothing is cut without warning.** Text over a limit is kept in full and shown, and sending waits with a sentence saying how much to trim. Spoken words that would overflow a box are kept whole, with an offer to add them. Speech is no longer cut in any form on the site. Each limited box shows a counter at all times, with a calm notice at 80% and a stronger one at 95%, and a small "?" by each box explains the kinds of limit in plain words.
- **Recordings: up to 7 minutes each, and unmissable.** Beside the mic: "You can record up to 7 minutes each time." While recording, the time left is always shown. A gentle notice comes at 1 minute left, and a stronger one with a vibration at 30 seconds. At 7:00 the recording stops and keeps every word: "That's 7 minutes, the most for one recording. Your words are kept. Record again to add more."
- **Full uploads get through.** Files and recordings are written to disk as they arrive, so the server's memory is no longer the limit. Each file and recording now uploads on its own before the application is sent, so a slow phone connection stays inside the host's time limit for one upload. An application can carry up to 6 files, 6 recordings and 24 answer clips (doubled). Admins can see the server's memory, free disk and upload limits on a new capacity view.
- **The form grows with what people say.** Every box that takes voice is a multi-line box that grows to fit the whole answer.
- **"Remember my answers on this device" starts ticked**, with "On a shared device, untick it." beside it. A person who unticks it keeps that choice on that browser, and nothing clears a saved draft except the person's own untick or Forget.
- **Coming-soon roles go to their waitlist.** A coming-soon role cannot be applied for, alone or added to another role: its Apply link and the picker lead to "Join the waitlist for <role>" on the roles page, and the server refuses an application that names one.
- **References: at least two, we prefer three.** When references are given (leaving them all blank still means a background check), at least two are needed and up to six can be given on the form, ten on the status page. Members applying for their first long-term role are asked for references too. A member application's references are deleted 90 days after it is decided.
- The My Moon pay board names the contribution token in the village's own word.

### What you must do

Nothing is required. One migration (0415) widens the reference columns; it applies by itself at boot.

---

## 1.3.34 (2026-11-20)

### What changed for your village

- **The village's words can be proposed.** An agent working for the village can now put the village's own words (the vocabulary, such as what the contribution token is called, and the menu and notice wording) on the review page as a proposal. A person reads it beside the words in force and accepts or discards it, and "put it back" works on these too.
- **Seat terms wording can be read and proposed.** An agent can read a role's terms wording (the bonus wording among them, and the commitment) and propose new wording. It never sees or proposes an amount, a currency or a pay shape; everything else in the terms is written back exactly as the role holds it.
- **Agents can see what is waiting on the review page**, without the content: each item's batch, kind, summary and state. An agent can discard drafts it filed itself and no longer needs, so superseded drafts stop piling up for a person to clear.
- **Unchanged:** only a person accepts a proposal. Nothing that moves value, seats or unseats a person, touches secrets, powers, erasure or agent accounts, or sends a letter can be proposed by an agent. A design for letting a person delegate acceptance of wording changes is written up for decision (`docs/AGENT_ACCEPTANCE_DESIGN.md`) and is not built.

### What you must do

Nothing. Everything applies by itself. No migrations since v1.3.33.

---

## 1.3.33 (2026-11-19)

### What changed for your village

- **Role cards read as cards.** Lists show as bullets with the label before a colon in bold. "Why it matters" becomes "What {village} needs from you", with the village's shared lines first and then the role's own. "Not mine to hold" reads "Goes to the {circle}". "Bring me" sits beside what the role decides. The pay band, what it pays and "Value in equals value out." each appear once.
- **Dated deliverables, as a timeline.** A role can carry up to 12 dated deliverables (`sections.deliverables`), drawn as a timeline chart with a text list beside it; the founding team gets one combined chart. A card with no dated rows reads as before.
- **One shared rhythm, written once.** Four new village settings hold text every card shares: the shared lines (`org.role_card_shared`), the weekly and moon rhythm everyone attends (`org.role_card_rhythm`), the default onboarding steps (`org.role_card_onboarding`) and when the first review happens (`org.role_card_first_review`). Each card shows the shared rhythm first, then its own.
- **"Once you're selected"**, a new tab after "Holding it well", lists the onboarding steps (the village default, or the role's own).
- **Where the role is held, in the village's words** (`sections.where`), in place of the fixed on the land or remote label.
- **How to book each conversation** shows on the public card, from the interviewing role's own booking setting, which may now be a WhatsApp link or simply the word "whatsapp".
- **Coming-soon roles have a waitlist.** On the roles page they now sit under the open roles, each saying it is not open yet and may change, with a "Notify me" form: email, an optional WhatsApp number and which roles interest the person. Sign-ups are kept privately, readable only by admins, removed when a member is erased, and nothing is sent from them. The one-circle introduction shows only while the village has a single live circle.

### What you must do

Nothing is required. Fill the four new settings and the role cards' new sections when you are ready; until then cards read as before. One migration (0414) adds the waitlist table; it applies by itself at boot.

---

## 1.3.32 (2026-11-19)

### What changed for your village

- **No page can start before its words have arrived.** The crash that stopped applicants opening the role application in iPhone Safari (fixed for one page in 1.3.27) came from a page's code starting while it was still waiting for its English text. Seventeen more pieces of the site had the same shape. Now every page fetches its words first and only then starts, so nothing can be read before it exists, and a missing words file fails with a clear error instead of a blank. A new build check fails any release that brings the old shape back.
- **We hear about crashes before people tell us.** When a page shows its crash screen, it now sends one short report: what broke, where in the code, the page path and the browser. It never sends what was typed, what is saved on the device, links' query strings or anything personal. Admins see these on Village Health and get an alert, and repeats are rate limited.
- **Every release is tried in real browsers first.** A smoke test now renders 25 key pages in Chromium and in WebKit (the engine behind iPhone Safari) and sends one test application with a long answer, and the build fails if any page crashes or any email goes out. A test application is marked by a server-only token, checked like a real one and deleted at once: never emailed, never counted, never shown to reviewers.

### What you must do

Nothing is required. To run the browser smoke test against your own staging server, set `SMOKE_TEST_TOKEN` there (never on production); `docs/FORK_RUNBOOK.md` has the steps. No migrations since v1.3.31.

---

## 1.3.31 (2026-11-19)

### What changed for your village

- **The "moon" tip opens on the word you tap.** On a phone, when two dotted words sat on neighbouring lines (as on the role selection page), a tap on one could open or close the other's tip. A tap now goes to the word whose text is nearest your finger, and a tap no longer opens a tip twice. Keyboard focus still opens it.
- **Plain words when there is no signal.** Sign-in, the password pages and the member pages and panels showed the browser's own error ("Failed to fetch" or "Load failed") when the connection dropped. They now say "Nothing answered. Check your connection and try again.", and what was typed stays in place.
- **The application's safety net tells the truth about saving.** After a failed send, it said "Your answers are safe on this device" even when nothing was saved, because answers are kept on the device only when "Remember my answers on this device" is ticked. It now says so only when the answers are really stored; otherwise it says "Your answers are still on this page, so keep it open."

### What you must do

Nothing. Everything applies by itself. No migrations since v1.3.30.

---

## 1.3.30 (2026-11-19)

### What changed for your village

- **Room for honest answers in "Why you, and why now".** The role application's why box asks four things (what you have built before, why this role, why now, and what you would bring in your first month), and it held only 1200 characters. It now holds 4000, about 1000 for each prompt, and the counter, the voice drafts, the server's check and the drafting helper all read the same limit.
- **A long why is accepted all the way through.** When the village adopts a proposal, its why becomes the application's note, which was capped at 2000; it now holds 4000 too, so a why that was accepted when sent can no longer be refused at the decision. A voice clip spoken into the box keeps as many words as the box holds.
- **A saved draft loads whole.** Reading an applicant's saved answers on their device no longer cuts any text: the why, the story, the aim, the Human Design or Gene Keys answer and the value items come back exactly as saved.

### What you must do

Nothing. Everything applies by itself. No migrations since v1.3.29.

---

## 1.3.29 (2026-11-19)

### What changed for your village

- **A guided path from a role application to a decision.** Each open application's page now opens with a walkthrough: the stages (received, our review, shortlist, references, follow-ups and intuition conversations, final conversation, decision), who acts next by role, and one main action for each stage. A new admin desk lists every open application by stage, then by the date it arrived, with a count for each stage. Nothing ranks applicants, and nothing in this path calls an AI.
- **Shortlist.** After our review, a person who can place people in roles answers whether the application is shortlisted. A "no" only records the answer; a decline still goes through the usual decline and its letter.
- **References from people aligned with the work.** A shortlisted applicant gets one letter, in their language, asking for up to five references: people connected with this work who might also be allies or partners. They add them on their own status page.
- **Follow-ups by the right person.** Each reference starts with the village's follow-up role, and the team can give it to another role or a member. Only that owner writes the notes and marks it followed up. This runs alongside the intuition conversations; neither waits for the other.
- **Everything in one place for the final call.** The village's final-call role reads the scorecards, the references and the follow-up notes together, adds the final conversation, and then adopts or declines in the usual way.
- **References stay private.** Contact details reach only the reviewers, the final-call role and that reference's owner, and are removed with the rest of the application when it is anonymised or cleared.

### What you must do

Set two roles in Admin, Game Mechanics, "The village's people": the role that follows up references (`org.reference_followup_role`) and the role that makes the final call (`org.final_call_role`). Until the first is set, each reference waits for the team to pick who follows up. Until the second is set, the people who can place people in roles make the final call. One migration (0412) adds the references table; it applies by itself at boot.

---

## 1.3.28 (2026-11-19)

### What changed for your village

- **Member and applicant pages call the non-cash share of pay the village's contribution token.** No member or applicant page says "equity" for it any more. The name comes from a new word in Admin, Make it yours, "Your words for things": the contribution token. It reads in full in a sentence and short on a tile or a narrow cell (the full word without a trailing "Tokens"). With no word set, a village reads its token's registry name, unless that name says "equity"; then it reads "Contribution tokens". It is one token whether a contributor earns it or an investor buys it with cash, and the same token as its Hypha mirror.
- **Every mention carries a plain tip.** The contribution token's tip says what it tracks, that what it becomes is still being defined with legal advice, and that it is at risk. Village Credits carry a tip saying they are usage tokens, on the first mention in a passage.
- **Admin pages and the token registry keep their names.** The pricing desk, role pay, the Treasurer's and Finance desks, the review page, invoices and the server's words are unchanged.
- **End of Moon still pays the right share.** A pay share labelled with any of the token's names (the registry name, or the village's word in full or short) pays in that token, and a label that says "equity" is still read, so contracts stored before today keep working.

### What you must do

Nothing is required. To show your own name for the contribution token, set the word in Admin, Make it yours, "Your words for things". No migrations since v1.3.27.

---

## 1.3.27 (2026-11-19)

### What changed for your village

- **The role application no longer crashes on the voice step.** On iPhone and iPad (Safari, and in-app browsers such as WhatsApp's), /propose-a-role could show an error page instead of the form, at random, in a fresh browser too. The voice step's later half was loaded from two places at once, and Safari could start using it before it had finished loading. It now loads from one place, and the "Write down my words automatically" switch lives in the page's own code, so it is always ready. An applicant's saved answers on their device are not touched: reloading the page brings the form back with them.

- **A way out when sending an application fails.** If a role application cannot be sent (the connection drops, the send times out, or the server refuses for a reason the applicant cannot fix in a field), the page now says so and offers "Try again", "Download my application" (one file with every answer, made on the device) and "Email it to us". The email line shows only when the village has a contact email set (Admin, "Contact email for enquiries"). The saved draft is cleared only after a confirmed send. Every failed send now leaves one log line on the server, with nothing personal in it.

### What you must do

Nothing. Everything applies by itself. No migrations since v1.3.26.

---

## 1.3.26 (2026-11-18)

### What changed for your village

- **The moon tip opens on a phone tap.** On a phone, tapping a dotted "moon" did nothing, and a click drew a tip nobody could see. A tap now opens the tip and a second tap closes it. A tap or click elsewhere, a scroll or Escape also closes it. The tip now sits outside the card, so a dialog or a card cannot hide or clip it. On a phone it shows as a sheet along the foot of the screen; from 640px wide it sits over the word, or under it near the top of the page.
- **The phone's "How compensation is shaped" block says what the side panel says.** It shows the applicant's own split for each role, or the village's split in one line when there is none, and the one-line footnote about pay at risk. The village's longer pay note (`org.pay_shape_note`) and the old "Of this, ... we settle the split together" sentence no longer show on this step.
- **Choosing a role says moon.** The /roles/select page says "each moon and this season" and "Each moon you share what you'll bring the next moon", with the tip on "moon".
- **Journey steps wear the tip.** On the steward journey, a step or extra description that says moon now carries the tip on the word. Those descriptions are the village's own words, so the tip follows whatever the village wrote.

### What you must do

Nothing. Everything applies by itself.

### Does it touch your data

No. There are no migrations in this release and no stored data changes. `org.pay_shape_note` stays where it is; this step just no longer shows it.

Going back to 1.3.25 is safe. The database is the same, and 1.3.25 runs on it unchanged. You would only lose the changes above.

### Merged pull requests

- #1463 Moon word opens on a phone tap; phone terms say the rail's split; moon on the explainer pages

---

## 1.3.25 (2026-11-18)

### What changed for your village

- **Applicant pay and rhythm say moon, with a tip on the word.** Where an applicant sets or reads pay for a role priced per moon, every "moon" now carries a small tip: "We work in moon cycles, from new moon to new moon." It opens on hover, focus or tap and closes on Escape. It shows on the listed price and band, the commitment slider, the split total, the price ask and its popup, the Review & submit lines, the contract price and the value explainer. A role priced per month shows no tip. The explainer ("Each moon you recap what you delivered") and the goals list (first moon, each moon, mid-moon, "A day in this moon (optional)") say moon again, and so do the goal refusals. The "Adjust the price" dialog now loads the first time someone opens it, so the page loads lighter.
- **The words for notice kinds load when the bell opens.** Each notice kind's description and its batched line now load the first time a member opens the bell, or hovers or focuses it, so every page's first view is lighter. Until they load, a batched row reads a plain line with its count ("6 more notices."). How notices are sent, grouped, emailed and counted does not change.
- **Season places, a new module that ships off.** A village that does not turn it on sees no change.
  - Season crew: every season starts fresh. A member applies for the running or next season, naming a circle or none. Each circle's picker, the holder of the role named in `season_crew.picker_role` (or the circle's crew when it is blank or nobody holds it), picks from everyone who applied, up to the number of places the circle sets for that season. Two circles cannot pick the same person. With `season_crew.needs_place` on, a circle needs a season place before it picks.
  - Circles taking part: a circle proposes to take part in a season. A seat holder outside the circle adopts it, declines it or puts it to the village; with no such holder, a village ballot opens at once. `season_places.who` sets whether circles or single members take part, and `season_places.free_after` lets a circle that has served that many seasons skip the proposal.
  - A cap with a waitlist: `season_places.cap` sets the places in a season (blank is no cap, 0 is none). Over the cap a circle waits in order, takes the first place that frees, and its crew is told. Raising the cap fills the new places within the hour; lowering it removes nobody.
  - Circles at a gathering: a holder of `event.manage` can let a one-off gathering take circles, with its own cap and waitlist, and can require a season place. A circle's picker signs it up. People still answer the gathering as people.
  - What a role asks first: `roles.prerequisites` lets a role ask for paid products or finished quests before anyone applies, up to 12 items. The door names each missing item, and a reversed payment does not count.
  - Three new member pages: joining the season, the season's circles and gatherings, and a role's path (what it asks first, who holds it, its fee in the village's currency). Every number is a game variable the village can propose and vote on.
- **Proposals for several roles, the follow-up to 1.3.24.**
  - The draft saved on the device keeps the roles added to a proposal, each with its commitment, price and split.
  - The goals belong to the proposal and count for every role. Deciders no longer see "No goal" for an added role, and each role's agreement carries the proposal's goals.
  - Deciders can counter each role's price, and the commitment of every role after the first. "Terms we offer" shows one row per role. The applicant answers these with the other changed terms, and adopting warns while a countered value is not yet agreed. An agreed countered price becomes the contract's price, held to the same 120% cap as a price ask.
  - Putting a proposal to the village opens one ballot for all its roles. The ballot names every role, and when it closes every role's application is settled together. A candidate who withdraws one role takes the vote with it, and the other roles go back to waiting for a decision.
  - Review & submit shows each role's price and split, and the prices added together. The apply page's side panel shows the applicant's own split for each role in place of the fixed share tiles.
  - The "Choose a role" picker offers open roles, held roles still recruiting (marked "More players welcome") and roles coming soon (marked "(coming soon)"). It never offers a fully held role.
  - The role card's footnote says each thing once: "*At 100% commitment. Your first moon starts lower and follows what you deliver. Equity and credit terms are still being written and are subject to legal review."

### What you must do

Nothing. Everything applies by itself, and season places stay off until your village turns them on. If you mean to go back to 1.3.24 later, read the cases below first.

### Does it touch your data

Three migrations, all for season places.

- `0408_season_places.sql` adds two new tables, `season_places` and `season_place_locks`.
- `0409_event_circle_places.sql` adds two new tables, `event_circle_settings` and `event_circle_places`.
- `0410_season_crew.sql` adds two new tables, `season_crew_applications` and `season_crew_berths`.

They add six tables and change no existing table or row. Proposals for several roles need no migration: a role's counter-offer is kept in the counter-offer as `roles`, and the applications one proposal makes are linked in their answers as `together`.

Going back to 1.3.24 is safe. 1.3.24 never reads the six new tables, lists the season places module as unknown and ignores it, and never reads the two new keys. Four cases to know about:

- A counter-offer on a role's price or later commitment is not seen on 1.3.24. If a decider edits the counter-offer or the applicant answers it on 1.3.24, the role counters are dropped, and adopting on 1.3.24 ignores them. Settle countered proposals before going back.
- On 1.3.24 the applications of one proposal go to separate votes again. A ballot already open for the group still closes, and 1.3.24 settles only the application it was opened on, leaving the others with no vote of their own. Let those votes close before going back.
- A season places ballot that closes on 1.3.24 is marked done without placing the circle. Let open season places ballots close first.
- On 1.3.24 the season places pages, their waitlists and the role prerequisites stop working; the data stays, and comes back on 1.3.25.

### Merged pull requests

- #1459 Applicant pay and goals say moon, with a tooltip on the word
- #1458 Load notice kinds' words when the bell opens, off every page's first view
- #1371 Season places: season crew picked by each circle, a cap with a waitlist, circle caps per gathering, role prerequisites (0408-0410)
- #1461 Open proposals, multi-role follow-up: draft keeps added roles, goals for every role, counter-offers per role, one vote for all roles

---

## 1.3.24 (2026-11-18)

### What changed for your village

- **A role held with no application owes nothing until the Treasurer agrees terms.** Settlement used to owe every person seated on a role that states cash, with no adopted application behind the seat, the role's whole cash amount every cycle: no proposed price, no commitment, and nobody confirming it. That step is gone. Such a person is now owed nothing for the role until the Treasurer agrees terms with them through an application the village adopts; after that, their End of Moon invoice is confirmed like anyone else's. A new recommended launch row, "Set terms for roles held without an application", names those roles and links to Cash To Pay Out. It only reads; it changes nothing. People who hold a role through an adopted application are unchanged.
- **A village admin acting as themselves is no longer throttled on role edits and draft decisions.** The per-person limits on the role editor, on publishing a draft by power and on the arrangement door no longer apply to a person who is a village admin. That includes the role cards applied one by one when an admin accepts a batch of proposed changes, which used to count against the admin's limit of 30 role saves. An agent keeps every limit, even one holding an admin's grant: a request through the connector, one made with an agent token, or an account marked as an agent. Every other limit is unchanged.
- **When a decider accepts, the applicant's proposed split goes into the contract.** If the applicant changed the split and it still fits the role's shape (the same shares in the same order, whole percents adding to 100), the contract records their split. Otherwise it records the split the card showed, as before. The contract's amount does not change; End of Moon shares it by these percents. On the role card, the fixed split tiles (for example 60/40/0) are gone wherever the editable split shows, so there is one place to read and change the split. Inside an application and for deciders, where the split cannot be edited, the tiles stay.
- **Launch security rows, and the issuance cap after launch.**
  - A new blocking launch row, "Keep the founder password long, or unset". It passes when `ADMIN_PASSWORD` is unset, because both ways in it opens then stay shut, or when it is at least 20 characters. It fails when the password is blank, still the placeholder, or shorter than 20. The row never shows the password or its length.
  - A new recommended launch row, "Keep a way back in", checks that `BREAK_GLASS_ADMIN_EMAIL` is set. It never shows the address.
  - Once the Game starts, the cap on hand-minting each cycle (`ledger.admin_mint_cycle_cap`) changes only by the village's vote, or by a founder-steward who broke the glass. Before launch the founder sets it as before.
  - The issuance cap's wording is now exact: it names the five doors the cap refuses, says the other doors that mint are counted and never refused, and says work pay and the gratitude pool are not counted.
- **Funding rounds, the rulings on step four. The module still ships off.** A village that has not turned funding rounds on sees no change.
  - A new pot counts every member's whole Voice by default. Counting only Voice earned through work is still there, and a holder of `pot.steward` switches a pot between the two. Existing pots keep what they count.
  - While a round's divergence vote runs, the larger of the two sides' costs is held back from the pot's free money, so another round on the same pot cannot spend it first. Settling the vote releases it.
  - A carried divergence vote now takes effect when the round closes.
  - A member who joins after the round's Voice froze can still tick. Their tick is a signal with zero Voice, counted in neither count nor the quorum, and the page tells them so.
- **Caps on voting weight by source, off by default.** A village that weighs votes by a token can now cap how much of one member's balance a ballot counts from cash put in, and separately from every other contribution. Each cap has its own switch and whole-token number (`governance.weight_cap_cash_on` and `governance.weight_cap_cash`, the same pair for other), set by the founder before the Game starts and only by a proposal after. The cap is counted when a ballot opens and never at the mint, so the ledger keeps every contribution in full, and raising a cap counts the full balance again from the next ballot. Each ballot's roll records the figures each weight was counted from, so anyone can check it. A hand-mint now asks whether it was cash or another contribution, and the grants list shows it; a grant waiting for a co-sign keeps its tag. A former member's standing now says their Voice is resting and that a ballot counts none of it until they are admitted back, in place of a weight no ballot would give them.
- **One proposal for up to three roles, across circles.** A person can now propose for up to three roles in one proposal, in any circles. Each role has its own commitment, price and split, and the page shows the total across them; the prices add up. Deciders review each role's terms, the minimum and the hidden cap are judged per role, and when the proposal is adopted the village writes one agreement for each role, in one step.

### What you must do

- **If your village pays anyone automatically for a role they hold without an application, that payment stops on this release.** Before you upgrade, look at who settlement pays for a role that states cash with no adopted application, and settle any cycle you mean to pay the old way. After the upgrade, open the launch row "Set terms for roles held without an application" (or Admin, Cash To Pay Out) to see those roles, and have the Treasurer agree terms with each person through an application the village adopts. Until then they are owed nothing for the role. Tell them first, so the change does not reach them as a missing payment.
- **Check the founder password.** If `ADMIN_PASSWORD` is set and shorter than 20 characters, or still the placeholder, the new launch row fails. Make it at least 20 characters, or delete it if nobody needs the founder-password way back in. Set `BREAK_GLASS_ADMIN_EMAIL` if you have not.
- **After launch, the hand-mint cap moves by vote.** If you meant to change `ledger.admin_mint_cycle_cap` yourself after the Game started, it now goes to the village as a proposal.

Everything else applies by itself. The caps by source stay off until your village turns them on, and funding rounds stay off unless your village turns them on.

### Does it touch your data

Two migrations.

- `0403_a_pot_counts_all_voice.sql` changes the default of `funding_pots.counted_voice` to `all` and adds one nullable column, `funding_rounds.reserved_minor`. It changes no existing row: a pot keeps the count it holds.
- `0407_weight_caps_by_source.sql` adds four nullable columns to `ballot_electorate` (`held_weight`, `held_cash`, `cap_cash`, `cap_other`) and one column to `admin_mint_requests`, `contribution_kind`, NOT NULL with the default `other`. The four are empty on every ballot opened before this release and on any ballot opened with no cap by source. Every waiting hand-mint request reads `other`, which is what every hand-mint meant before the tag existed.

Neither removes or narrows anything. No migration came with the other changes.

Going back to 1.3.23 is safe. 1.3.23 names its columns when it writes a pot, a ballot roll or a hand-mint request, so the new columns take their default or stay empty, and it reads a pot set to count all Voice as it always could. A proposal with more than one role stays readable on 1.3.23, because the first role's terms sit where a one-role proposal keeps them. Four cases to know about:

- A proposal with more than one role that is adopted on 1.3.23 becomes one application for all its roles, priced from the first role with a band at the first role's commitment, with the card's split. Decide those proposals before going back, or wait to adopt them until you are on 1.3.24 again. 1.3.23 also refuses a new or edited proposal with more than one role.
- On 1.3.23 a hand-seated holder of a cash role is owed the role's cash again at the next settlement.
- With funding rounds on, 1.3.23 ignores the money held back for a running divergence vote, so another round on the same pot could spend it. Let any open divergence vote settle first.
- With a cap by source on, 1.3.23 counts whole balances on ballots it opens, and a cash-tagged hand-mint request approved on 1.3.23 posts as an ordinary hand-mint.

### Merged pull requests

- #1450 A role held with no application owes nothing until the Treasurer sets terms
- #1453 Uncap a village admin's own role edits and draft decisions; agents stay throttled
- #1454 Adoption writes the applicant's proposed split; the editable split replaces the card's split tiles
- #1455 Launch security checks: admin password floor, break-glass presence, issuance cap after launch
- #1456 Funding rounds S4 rulings: all Voice by default, divergence lands at close, held quests reserve money, newer members signal
- #1368 Cap voting weight by source (cash, other), counted at ballot open; resting Voice shown
- #1457 Open proposals: several roles in one proposal, each with its own commitment, price, split and agreement

---

## 1.3.23 (2026-11-18)

### What changed for your village

- **"Holding it now" on /roles is a roster, with the org chart beside it.** Each person who holds a role has one card: a gold crest with their initial (never a face), their first name, their circle as the team, and every role they hold. People are listed alphabetically and no card carries a number, score or rank. A role the village names nobody for keeps its own "Filled" card, and an agent gets one marked card per role. Beside the roster, a small picture of the org chart (the one from /circles) links into /circles; on a phone it is one row, for example "See the org chart / Anchor Circle: 9 held, 3 open". The Team sheet and Formation views, the tally, the filters and every other section of the page are unchanged.
- **Applicant screens say month, and promise no home.** On the role card and in the application's goals step, applicants now read "month" where they used to read "moon": "Each month you recap what you delivered, and pay follows what you deliver", "Your goals for your first month in" the role, and "Add at least one goal for your first month." The equity line now reads "a share of ownership in the village", with no promise of a home. A role whose price is set per moon still shows "a moon" on its price and band lines, because a moon and a month are paid differently; that wording waits for a decision.
- **A held role that is still recruiting keeps its Apply.** When every place in a role is taken but the role is still recruiting, it stays with the held roles and shows "More players welcome" and an Apply link, on its roster card, under a lead's card and on the open card in the directory. The village now accepts an application to such a role. Nobody is seated past the role's count: adopting the application still waits for a free place. A full role that is not recruiting still refuses applications, as before.
- **An End of Moon invoice paid with no cash reaches Paid.** An approved invoice whose every line is paid in Earned Equity and Credits, with no cash share, used to stay at Approved forever, because only a cash transfer ever marked an invoice Paid. It now turns Paid once every token share it owes has posted, or at approval when it owes none, and the member gets the usual notice. Nothing new moves tokens; the shares still post the way they always have. An invoice with any cash share still waits for its cash transfer.
- **The role card's slider and the application, fixed after the 1.3.22 check.**
  - The ramp-up box ticks only from the box and its words. Before, a tap anywhere on its tile could tick it, which on a phone happened by accident under the new split fields. Moving to another role starts the box unticked.
  - The slider's band line shows at every commitment, 100% included, for example "Band at 100%: $9,623 to $12,029 a month in total comp".
  - "At N%, the suggested price is ..." follows the slider. At 100% the sentence is left out, because the listed price already says it. Inside an application, it uses the commitment the person chose, else the role's minimum, in place of a fixed 50%.
  - The line telling a person to send one application for each role is gone, since an application carries one role. It now says: "Each role is priced at the commitment you give it, and the prices add up: two roles at 50% are rewarded like one whole role."
- **The Treasurer's Cash Budget has its page.** Admin, Money and agreements, now has a Cash Budget tab, and every member can open /budget, reached from the account menu and the Treasury page. Everyone sees this moon's cash budget: planned, already promised and left, each line, and why any line is not counted. The holder of the pay role (role.pay) also gets the editor: upload a CSV file or cells pasted from a spreadsheet, preview what will be added, changed and withdrawn, then save; add or edit one line; withdraw and restore a line. A refused row shows the server's own sentence, by row and cell. There is no screen yet for rate locks, period notes, source switches, circle envelopes or a moon other than the current one.
- **Funding rounds, step four. The module still ships off.** A village that has not turned funding rounds on sees no change. In a round, the power count now weighs each member only by Voice earned through work; Voice from donations, investment and backing counts for nothing there. When choosing opens, the roll and each member's counted Voice are written down once, and the harvest counts only those frozen figures. A member who joins after that cannot tick in that round. If the power count and the people's count fund different quests, the quests both counts fund go ahead at once, the disputed ones are held, and a 48-hour village vote on the ordinary ballot decides them: carried, the other count funds its side; anything else, the pot's deciding count does. The round page shows a member their own frozen Voice, "Held for the village's vote" and the vote's state.

### What you must do

Nothing. Every change above applies by itself. Funding rounds stay off unless your village turns them on, and the module is still held for review.

### Does it touch your data

One migration, `0402_a_round_freezes_its_voice.sql`. It adds a new table, `funding_round_voice`, and six new nullable columns on `funding_rounds` (when the Voice froze, the mint sources it could not classify, and the divergence vote's ballot, result, note and settled time). It changes no existing row and removes nothing. On a village that has never run a funding round, both stay empty.

Going back to 1.3.22 is safe. 1.3.22 never queries `funding_round_voice`, it reads a round through a list of the fields it knows, so the new columns are ignored, and it creates a round by naming only the columns it knows, so the new ones stay empty. An invoice marked Paid, and an application sent to a full role that is recruiting, use states 1.3.22 already knows. Two cases to know about, only for a village that turned funding rounds on: a round that harvests on 1.3.22 counts the old way, from live ballot weight, and ignores its frozen Voice; and a divergence vote still open when you go back closes on 1.3.22 with nothing carried out, so its held quests stay held. Let any open divergence vote settle before going back.

### Merged pull requests

- #1444 Roles: holding it now as a roster, with the org chart beside it
- #1445 Role card and apply flow: month in place of moon, no home promised
- #1446 Roles: a held role that is still recruiting keeps its Apply
- #1447 Pay: a 0%-cash End of Moon invoice reaches Paid once its token shares issue
- #1448 Slider and apply flow fixes from the 1.3.22 check
- #1449 Give the cash budget its page: Admin tab and /budget
- #1451 Funding rounds S4: work-only Voice, a snapshot frozen when choose opens, and the 48-hour divergence vote

---

## 1.3.22 (2026-11-18)

### What changed for your village

- **A role card that can be shared has a commitment slider, and the pay band follows it.** On a role that one person can take at less than full time, the card's Rewards piece now has a "Your commitment" slider in the same steps the application accepts. Below 100%, while the village shows pay ranges, the band under the listed price is worked at that commitment, for example "Band at 60%: $5,773 to $7,217 a month in total comp". A role that takes a whole person shows no slider, only the split below.
- **A person can change the cash, equity and credits split and send it with their application.** Under the slider, the card shows how the total is split into the village's own shares (the role's split, else the village's). Each share has a percent field and, when the reader may see the price, an amount field: typing a percent updates its amount, typing an amount updates its percent, and the other shares move in proportion so the split still adds up to 100% and to the total. "Use the village's split" puts it back. The card says plainly when a total sits above or below the band. The Apply link carries the commitment and a changed split into the application's price step, which has the same control, and Review & submit shows "Your split". The server checks the split against the role's shares and price and saves it with the application, together with the split the village offered at that commitment, worked by the server and never taken from the form. No 120% cap amount is shown anywhere in this; the server still refuses a price over the cap.
- **The people deciding see the offered split beside the proposed one.** An application that carries a split shows a "Cash, equity and credits" table with each share as offered and as proposed, percent and amount. A split the applicant changed carries a "Split changed by applicant" badge and its changed shares are marked; an untouched split shows no badge. Nothing ranks or judges the change, and the contract still sets the pay.
- **The village connector says plainly what it never sends.** Its instructions to an agent, the sign-in page a member sees when connecting one, and its documentation now say it never sends money or recaps, approves, issues or pays anything. Before, they said it never sends anything, which stopped being true once a handed-on task started emailing the role's holders. Nothing the connector can do changed.

### What you must do

Nothing. The slider and the split appear on role cards by themselves, using each role's split in force and the village's pay range setting. A village that hides pay ranges still hides the band.

### Does it touch your data

No migration. An application sent on 1.3.22 with a split keeps it as one more key, `paySplit`, inside the application's existing stored body, beside the other answers. Anonymising an application removes it, as it removes the price the person asked for.

Going back to 1.3.21 is safe. 1.3.21 reads each application's body through a list of the keys it knows and leaves the rest alone, so an application carrying a split opens, is decided and is invited as before, and its split stays stored without being shown. 1.3.21 changes stored applications only one named key at a time, so it never writes the split away. One difference while on 1.3.21: anonymising an application does not remove its split (shares and amounts, with no name or address), and a later 1.3.22 does not go back over an application already anonymised.

### Merged pull requests

- #1441 Role card commitment slider and an editable cash, equity and credits split that carries into the application
- #1442 Connector says plainly what it never sends

---

## 1.3.21 (2026-11-17)

### What changed for your village

- **The review page lists waiting changes oldest first, and flags changes that write the same thing.** Waiting batches and the changes in them now read from the oldest proposal to the newest, and the page says so. The history of decided changes stays newest first. When two waiting changes write the same thing (the same page words, setting, role card field, variable, season goals and so on), each card names the other one and a summary at the top counts them. A change is marked stale when something accepted after it was proposed wrote the same thing, and its card says accepting it would put back older words. Accepting a change that a later one also writes asks once on its card, and Accept all says so in its one question. Nothing is blocked or rejected: the reviewer decides.
- **Making a role from the review page explains every refusal.** Accepting a proposal that makes a new role could show "Internal server error", and a retry then failed again on the role the first try had already made. Now every problem is checked before the role is saved (an unknown or dormant circle, an id already in use or retired, a name or field that is too long, seats, order, criticality, yes-or-no fields, accountabilities and the card's parameters) and each one answers with a plain sentence. The same checks run when the proposal is filed and again before it is accepted. A retry whose earlier try already made the same role is recorded as done, with a note, so nothing is made twice. If the role is saved but something after it is not (a value, or a season pattern), the accept succeeds and the review page shows a warning saying what was left out. A failure with no sentence now shows a short reference the steward can quote, and the detail is in the server log.
- **The voice step writes down recordings with no key needed, and plays on every browser.** The image now carries its own speech-to-text (whisper.cpp with a small multilingual model), so a village transcribes recordings on its own server, with nothing sent anywhere. For speed, an admin can paste a free Groq key under Admin, Integrations; an OpenAI key also works, and the picker there shows which service is in use or turns transcription Off. Applicant takes and the short clips beside answers are written down automatically, behind a clear "Write down my words automatically" switch the applicant can turn off; words they typed are never written over. Admins and the people deciding get "Write down the words" beside each kept recording and a "Transcribe all waiting" button; those words are saved labelled as an AI transcript the applicant has not checked, and deleted with the recording. Recordings stop clearly at 5:00, Safari plays an MP4 copy, and the player shows a new take's full length before play. Takes and clips have separate limits.
- **A role card shows its pay band, and explains how pay is set.** When a village shows pay ranges, the Rewards piece reads the band under the listed price, for example "Band: $9,623 to $12,029 a month in total comp". A "Value in equals value out." callout opens a short explainer of how the price is set, the contractor agreement and what the village is aiming for. The proposal cap (120% of the listed price) is still enforced but no longer shown to applicants as an amount, on the card, the price step or Review & submit.
- **A circle can keep several named meetings.** A circle that meets more than once a week, for example "Monday all-staff" and "Thursday steward sync", can now set a rhythm for each, with its own name, day, time and length. Its existing rhythm stays as its first one. An agenda item can wait for one named meeting, or for the circle's next meeting whichever it is, as every existing item already does. A circle's own calendar can be read through a title word, so only events whose title carries that word count; blank keeps every timed event, as today.
- **Agenda items can be proposed for review.** A new proposal kind, `session_agenda`, carries agenda items for a circle. Accepted with a meeting named, they go on that meeting's agenda; with none named, they land on the circle's open agenda, which works for a circle with no rhythm at all. The connector can read the circles' meetings to fill one in.
- **A member's own AI agent can add agenda items.** A new connector scope, `sessions.write`, opens one tool, `add_agenda_item`: an item in the agenda library for a circle, or for none in particular, added as the member after their yes to the exact item. It brings nothing into a session and changes no agenda already set; a person does that in the room. Nothing changes until a member ticks the scope when they connect their agent.
- **A member's own AI agent can hand a task to a role.** The connector tool `hand_task_to_role`, under the existing `tasks.write` scope, sends a new task to a role exactly as the profile's form does, after the member's yes to the exact task and role. The role's holders still accept, suggest a change or decline it; nothing is accepted on its own.
- **A task handed to a role arrives by email.** Being handed a task, and a suggested change or a decline on one you sent, now follow the member's Task emails preference (immediate by default). An accept and a done go in the daily digest. Before, all five showed in the bell only. A member who set Task emails to Off hears nothing new.
- For maintainers: a release can now be tagged by running the `tag-release.yml` workflow with the version. It checks five things before it tags: the version is a plain X.Y.Z, the commit is on main, `package.json`, `PLATFORM_VERSION`, a changelog section and the compose file's default image all name it, no such tag exists yet, and CI passed on a push run at that exact commit. Then it pushes the tag and the usual release build runs. Villages see no difference.

### What you must do

Nothing, but know that voice transcription is now ON by default: recordings are written down on your own server with no key, and nothing leaves it. To stop it, choose Off under Admin, Integrations. The image is about 70 MB larger for the speech model. Each circle's existing rhythm, agenda items and attached calendars keep working as they did. The `sessions.write` scope is offered only when a member connects their agent.

### Does it touch your data

Yes, one expand-only migration:

| Migration | What it does | Does going back to 1.3.20 undo it |
|---|---|---|
| `0401_a_circle_keeps_several_rhythms` | Adds a new table for a circle's further rhythms, and three columns that start blank: a name on each existing rhythm, the meeting an agenda item waits for, and the title word on a circle's calendar. Changes no existing value. | No. The new table and columns stay, and 1.3.20 ignores them, so going back is safe. Each circle keeps its first rhythm as before; rhythms added on 1.3.21 wait unread, and agenda items tied to one meeting show for the circle's next meeting. |

### Merged pull requests

- #1431 Review page: oldest first, and flag changes that write the same thing
- #1432 A new role from the review page: a sentence for every refusal, and no failure for a role that stands
- #1433 Voice step: written down on every browser, played on every browser, cut off clearly at 5:00
- #1434 Several named rhythms per circle, agenda items for one meeting or the open agenda, a calendar title filter, and the session_agenda proposal kind
- #1435 Connector agenda tool (sessions.write) and handoff emails
- #1436 Tag a release by dispatching tag-release.yml
- #1437 Connector tool hand_task_to_role (tasks.write)
- #1438 Role card pay band, the Value callout, and no cap amount shown to applicants
- #1440 Voice step: transcription with no key (on-server Whisper), Groq free tier, automatic with an opt-out, transcribe kept recordings

---

## 1.3.20 (2026-11-17)

### What changed for your village

- **An accepted change can be put back, by the same review.** On the review page, an accepted change now keeps what was live just before it, and its card offers "Propose putting it back". That files a new proposal carrying the earlier value, marked "Puts back an earlier change". It changes nothing by itself: someone accepts it like any other proposal. Some changes cannot be put back this way, and the card says why in one line: a change that made something new or took something away, season goals, a field the change added, a change accepted before this release (nothing was kept then), and a change that already has a put-back waiting.
- **Each side of the no-sign band is its own village setting.** The band is the range around the valuation engine's suggested pay or price where one person's word is enough. It was the same distance under and over the suggestion. Two settings in Admin now set each side: "How far under the suggestion one person may set pay" (`valuation.band_below_pct`) and its partner for above (`valuation.band_above_pct`), each a whole percent from 0 to 100. Setting 20 under and 0 over, for example, gives a band from 80% to 100% of the suggestion. Both are blank by default, and blank follows the valuation model, so the band stays where it was. The role pay screen and the pricing desk now say the band in words.
- Two form tests now wait for the coming-soon note, which loads after the form. Villages see no difference.
- **The voice step on a role proposal keeps every recording.** When the browser ends a recording on its own (a call, another app, the screen locking), the take is kept and the card says why, where before it could freeze on "Stop recording" with nothing to play. A take that reaches the five-minute limit says so. A browser with no speech engine, such as Firefox, says so when recording starts, and the recording still counts on its own. Safari records in its own format, words are no longer dropped when the live transcript pauses, a recording that cannot play offers "Save a copy", and leaving the page while recording asks first. Recordings are about half the size they were, so five minutes is about 2.5 MB.

### What you must do

Nothing. Both band settings start blank, so nothing moves until a village sets one. Accepted changes from before this release show "nothing kept" and offer no put-back.

### Does it touch your data

Yes, one expand-only migration:

| Migration | What it does | Does going back to 1.3.19 undo it |
|---|---|---|
| `0400_a_proposal_keeps_what_was_live` | Adds two empty columns to proposed changes (what was live before an accept, and which change a proposal puts back) and an index on the second. Changes no existing value. From now on each accept fills in the first column. | No. The columns and the index stay and 1.3.19 ignores them, so going back is safe. Values kept while on 1.3.20 stay in place. |

### Merged pull requests

- #1421 Review page: propose putting an accepted change back
- #1427 Batch 191: ProposeARole tests wait for the lazy note (#1426)
- #1428 Let a village set each side of the valuation engine's no-sign band
- #1430 Voice step: keep every take, say why it stopped, and work without a speech engine

---

## 1.3.19 (2026-11-16)

### What changed for your village

- **Roles can show as Coming soon, Future venture, Held or Unlisted, besides Open.**
  - **Coming soon** roles are listed under the steward who leads their circle, as "Roles this steward will build", with a Coming soon tag. People can apply now through the same form. The card, the form and the confirmation all say: "We're focused on our three lead hires first. You're welcome to apply now; interviews for this role may take a little while to start."
  - **Future ventures** have their own section, with no lead. The card, the form and the confirmation show the five parts of a pitch.
  - **Held** roles show as held, with no Apply button.
  - **Unlisted** roles stay hidden, as before.
- **In Admin:** each role card has a "Who sees this role" choice and a circle picker. Moving a role keeps its id and history. Each circle has a "Lead role" picker, which decides whose list its coming-soon roles appear under. A circle with nothing left to show disappears for visitors.

### What you must do

Nothing. Every role keeps the state it had. Nothing becomes Coming soon or a Future venture until someone sets it.

### Does it touch your data

Yes, one expand-only migration:

| Migration | What it does | Does going back to 1.3.18 undo it |
|---|---|---|
| `0399_a_role_can_be_coming_soon` | Adds two role columns, coming soon and future venture, both off by default. Changes no existing value. | No. The columns stay and 1.3.18 ignores them, so going back is safe. |

### Merged pull requests

- #1424 Batch 190: roles coming soon and future venture (#1419)

---

## 1.3.18 (2026-11-17)

### What changed for your village

- **Interviews book with the person who holds them.** Each member can save their own booking link on their profile. An applicant's next conversation now offers the link of whoever holds that interviewing seat, named as "Role (First, First)", then the role's own link, then "We'll write to you with times". No email address is ever shown. Every scorecard now asks for a gut answer (yes, no or not sure, with one optional line). It is required, the applicant never sees it, and nothing counts it.
- **Role applications cannot be missed.** Admin's Today counts and lists every waiting role application, from people with an account and from people without one, with a link straight to each. The Inbox shows the same list.
- **Each role card chooses who sees its listed price.** It can follow the village switch (the default, so nothing changes until someone picks), show the price to everyone, or hide it from all but admins and the card's editors. A new village setting, off by default, can show each share's amount ("up to this much in cash and this much in equity a month").
- **Hand a task to a role.** From their profile a member can send a task to one of the village's roles, with a note and an optional date. The role's holders accept it, suggest a change, or decline with a reason. The sender hears each answer and sees where every task they sent stands.
- **Priorities everyone can see.** Each person shares one top priority a week, set on their profile or in the Monday meeting, and Friday's meeting marks it done, partly or carried over. The season's group priorities sit on one ordered board that the circle orders by vote. Whoever raised a tension with a role can see its place in that role's line and roughly when it will be picked up.
- **The review page for proposed changes is easier to read.** Each batch and each change shows as a card, with the change as before and after, plain flags (a public page, money words, a calendar event and the like), filters, and a history of what was decided and by whom. Accepting works as it did.
- **Season goals keep their links when reworded.** Rewording or moving a goal in a proposal keeps it the same goal, so the quests, moon items and tasks linked to it stay linked. An admin can also move links left behind by an earlier rewording onto the goal that replaced it.
- **Rites and invitations** (a new module, off by default): rites the village names, spoken ones sworn in a ceremony with witnesses present or on a call, a mark each member draws, a buddy beside each newcomer, an inviter's own line on an invitation, and a member's lasting door code for a printed QR.
- **Fonts load only from places the village trusts:** its own uploads, Google Fonts and the village's own site.
- **Smaller fixes.** A member's cash owed shows its cents, the same figure the Treasurer sees. A quest valued at zero shows what it pays and no longer reads "Worth $0.00". The public game rules page no longer says money can buy tokens in a village where the exchange is off. On the hidden map, a paid planting needs its own photo and two members vouching, with at most 5 a week (a dial). Only the person who started a protocol run, or someone who ticked a step on it, can end it.

### What you must do

Nothing. If you want applicants to see a different price on a role card, or each share's amount, set it in the role editor under "The listed price on the card".

### Does it touch your data

Yes, one expand-only migration:

| Migration | What it does | Does going back to 1.3.17 undo it |
|---|---|---|
| `0393_rites_and_invitations` | Adds 9 new tables for rites and invitations. Changes no existing table or value. | No. The tables stay and the previous release ignores them, so going back is safe. |

### Merged pull requests

- #1390 Rites and invitations (module, off)
- #1394 Game Mechanics says nothing about buying tokens where the exchange is off
- #1400 A quest valued at zero shows what it pays
- #1406 Batch 186: Protocols and Hidden map audit follow-ups
- #1409 Batch 187: members see cents (#1407)
- #1410 Season goals proposals keep goal ids when a goal is reworded or moved
- #1411 Book each conversation with its interviewer, and add a gut check to the scorecard
- #1412 Give each role card its own say over who sees its listed price
- #1414 Hand a task to a role: holders accept, suggest a change, or decline
- #1415 A season's goal links move off a goal id a rewording replaced
- #1416 Priorities everyone can see: weekly top priority, a priority board, an ask's place in line
- #1417 Review page as cards: batches, before and after, flags, filters, history
- #1418 Batch 188: role applications on Admin Today and Inbox (#1413)
- #1420 Batch 189: font hosts allowlist and the Spanish online-voice line (#1408)

---

## 1.3.17 (2026-11-16)

### What changed for your village

- **Only the person who proved an email address can take an applicant's role.** An account that signed up with someone's address but never confirmed it now counts as no account: adoption sends the real invitation, and that invitation takes over the unproven account. A link handed to the person adopting no longer proves the address; only a link that went by email does. When email is set up, the adopter no longer sees the link at all.
- **The hidden map is complete** (still off by default, members only): its page, where a photo's location is read for the pin and then stripped from the image; return visits that can open a claim on a quest the village names; and capture with no signal, kept on the phone and sent when signal returns.

### What you must do

Nothing.

### Does it touch your data

No migration. Going back to 1.3.16 is safe.

### Merged pull requests

- #1378 Hidden map, slice 2: the page
- #1380 Hidden map, slice 3: return visits
- #1382 Hidden map, slice 4: capture with no signal
- #1403 Batch 185: applicant identity (#1354)

---

## 1.3.16 (2026-11-16)

### What changed for your village

- **A Treasury page for whoever holds the money powers.** `/treasury` opens to members who hold `token.mint`, `cash.pay` or approve-alone, without needing admin. "Pay by member" is on it: each member's USD pay (owed, claimed, sent from escrow) and their Earned Equity and Credits to approve or adjust.
- **AI spending has limits you can set.** Admin dials cap what one account may use (25% of the village's share by default), what visitors may use (150 a day, 40 an hour), and how many documents the assistant reads (6, up to 12). If the village-wide cap can't be checked, AI requests stop instead of running unmetered.
- **Weak secrets are flagged.** A sign-in secret (`AUTH_TOKEN_SECRET`) shorter than 32 characters still boots but shows red on the launch plan; only a brand-new village with no members refuses to start with one. An `ADMIN_PASSWORD` shorter than 20 characters closes the first-admin and export doors until it is changed.
- **Make it yours, further** (each one off until a village sets it): a dark page and its own colours, with every colour pair measured for contrast; the game's own colours (paper, stamps, the map, places); its own menu labels, grouping and phone tabs; its own stock faces and portrait style; a font for each role (headings, body, accent, labels), its own sounds and its art direction; its own nouns for village, circle, members, gathering and the like, and its own words on notices and in letters; the words around the app (empty-board lines and the like); how the guide speaks; and the letter members sign opened to visitors, one paragraph per part.
- **Two new modules, both off by default.** *Protocols*: checklists a village walks the same way every time, working on a phone with no signal. *Hidden map*: a members-only map where each member sees their own pins until others vouch for 7 of them (a votable dial), then the whole map opens to them.
- **Smaller downloads.** Module card art is served by the server instead of riding in the app bundle (616 KB less).
- A code-scanning finding (CodeQL #489) is fixed.
- 1.3.15 also carried the Treasury naming fix (#1381) and a 168 KB bundle saving (#1383).

### What you must do

- **Self-hosters:** `docker-compose.yml` now publishes the app on `127.0.0.1` only, so put a reverse proxy in front of it. Set `VILLAGE_BIND=0.0.0.0` to publish on every interface as before.
- Check that `AUTH_TOKEN_SECRET` is at least 32 characters and `ADMIN_PASSWORD` at least 20. The launch plan shows red if the secret is too short.

### Does it touch your data

Yes, two expand-only migrations: `0389_a_village_keeps_its_protocols` (4 new tables) and `0392_a_hidden_map_opens_to_those_who_plant` (7 new tables). The previous release never reads them, so going back to 1.3.15 is safe; the tables stay and are ignored.

### Merged pull requests

- #1384 Module card art served from the server (-616 KB)
- #1396 Batch 183: AI budget and dials (#1350), CodeQL 489 (#1376), self-host and sign-in hardening (#1353)
- #1398 The letter members sign, opened to visitors (G15)
- #1393 Words around the app; unused tokens leave member pages (G7, G12)
- #1389 How the guide speaks (G13)
- #1377 Protocols module
- #1385 Dark page and village colours (G1)
- #1388 A village's own stock faces (G10)
- #1369 Hidden map, slice 1
- #1395 A village's menu and phone tabs (G5)
- #1391 The game's own colours (G3)
- #1401 Batch 184: Treasury page (#1366) and Pay by member (#1399)
- #1392 Fonts by role, a village's own sounds and art direction (G2, G8, G9)
- #1397 A village's own nouns and words on notices and letters (G4, G6)

---

## 1.3.15 (2026-11-16)

### What changed for your village

- **Founders and Treasurers can create tokens after launch.** A new power, `token.mint`, moves at launch to the steward and Treasury roles (and to them for villages that started before the launch ballot existed). A bare admin can no longer mint after launch, and agents never can. Every mint needs a reason, the cycle cap and co-sign rules still apply, and minting to yourself waits for a second holder. Stewards can pass the power to the village later.
- **After launch, the vote thresholds change only by vote** (the founder-steward break-glass excepted).
- **Treasurer pay, in one place.** Admin, Cash payouts, "Pay by member": pick a month and see each member's USD pay as owed, claimed or sent from escrow (date, reference, who recorded it), with totals. Beside it, their Earned Equity and Credits from End of Moon: a Treasurer or founder approves them, or changes them up or down with a reason, within 120% of the whole line. The member sees the change on My Moon ("Your token pay") and can reply. When two or more people can confirm, someone else confirms a change. Approved tokens issue at launch, and at once after it. Pay owed from before this release waits for the same review.
- **Supply chain:** every workflow step is pinned to an exact version, and the map prototype no longer loads outside code.
- **Calendar repeats** are bounded, and a bad "nth weekday" gets a clear refusal.

### What you must do

Treasurers: review each member's Equity and Credits in "Pay by member" after End of Moon. Nothing issues until you approve it.

### Does it touch your data

Yes, one expand-only migration: `0388_moon_reward_reviews` adds a new table. The previous release never reads it, so going back to 1.3.14 is safe; the table stays and is ignored.

### Merged pull requests

- #1367 Batch 181: token.mint and vote thresholds (#1332), supply chain (#1351), calendar guards (#1362)
- #1379 Batch 182: Treasurer pay server (#1349) and page (#1358)

---

## 1.3.14 (2026-11-16)

### What changed for your village

- **Security fixes before launch** (from the final audit):
  - Google sign-in binds its handoff to the browser that started it, with `__Host-` cookies.
  - The launch vote needs at least 3 people, and an admin can no longer close it early as "no quorum" or withdraw it once others have voted.
  - Powers a badge gave before the handover no longer outlast it; the launch seats only the people on its slate.
  - End of Moon: no double token pay with the hourly role settlement; a Treasurer can't set their own pay line or go past its range or the cap; an approved invoice can't be voided with its payments left live.
  - Seating someone into a group that opens the admin panel needs the person seating them to be able to open it.
  - Your founder's personal details are removed from the public code.
- **Launch rehearsal fixes:**
  - Earned Equity and Credits from pay approved before the launch are issued when the launch vote carries, and retried hourly after.
  - Clearer pay words on invoices and the member's pay, and a Treasury tab for members.
- **Calendar:** events can repeat on the nth weekday of the month (for example the first Friday).
- **Applicants:** a new-invitation door, a letter when an application closes, and an opt-in AI draft.
- **Accepted proposals show live** (gatherings, dials), and a failed accept says so.
- **The hatchery** speaks in a kinder browser voice; design and public-page fixes.

### What you must do

Nothing.

### Does it touch your data

No database migrations. Starting this release does not change your database.

### Merged pull requests

- #1363 Batch 179: launch rehearsal fixes (#1352, #1331, #1334, #1339, #1342)
- #1364 Batch 180: security fixes (#1330, #1333, #1335, #1336, #1338, #1340, #1341, #1345, #1346) and the launch vote (#1343)
- #1347, #1348, #1355, #1356, #1357, #1360

---

## 1.3.13 (2026-11-15)

### What changed for your village

- **Translated village content.** Role cards, their sections and page content can carry a translation for each language the village offers. A reader sees their language when a translation is up to date with the English, and the English otherwise. A machine draft is marked as machine translation until a person approves it. Whoever can edit the English can approve or improve a translation, and any member can suggest one. Legal and binding pages are never translated this way. Machine drafts are off unless the server sets `CONTENT_MACHINE_DRAFTS=on`, and they name the AI service they use.
- **Six focus steps.** `{focus}` in a role's qualities now reads one of six lines, at 10, 30, 50, 60, 80 and 100% commitment, following the applicant's chosen share.
- **Equity and credits always shown.** The role card's footnote keeps the equity and credits terms for every village for now.
- **The application names the split.** "Of this, X% is paid in cash, Y% in Earned Equity and Z% in credits by default; we settle the split together", built from the role's split.
- **A finished companion welcome stays finished,** even when an old tab tries to save over it.

### What you must do

Nothing. To offer machine drafts, set `CONTENT_MACHINE_DRAFTS=on` on the server.

### Does it touch your data

Yes, one expand-only migration: `0387_content_translations` adds a new table. The previous release never reads it, so going back to 1.3.12 is safe; the table stays and is ignored.

### Merged pull requests

- #1337 Batch 178: translated village content (#1316, #1319, #1320), equity and credits terms always on (#1325), six focus bands (#1326), application split line (#1327), finished welcome stays finished (#1329)

---

## 1.3.12 (2026-11-15)

### What changed for your village

- **A role's price is the whole reward, and End of Moon pays it that way.** When the Treasurer confirms a pay line, it is shared by the split the person's card showed (their contract's, else the role's, else the village's default). Only the cash share is owed in cash. Earned Equity and Credits are recorded to be issued, once per line, and they issue when the village's Game has started. The invoice shows the three parts and bills the cash share, listing Equity and Credits as "Also earned, nothing to pay". With no split anywhere, the line is all cash and the Treasurer is told so.
- **Adoption writes the split.** A contract adopted through a role application now records the split the card showed.
- **A month with a split change is paid by days.** If someone's split across roles changes mid-month, each split pays for the days it was in place.
- **Two people for a changed amount.** When two or more people can confirm pay, a changed amount must be confirmed by someone other than the person who proposed it. Founders and stewards who hold "approve alone" can confirm.
- **Footnote wording.** Role cards say "Your first month often starts lower and follows what you deliver."

### What you must do

Nothing. Treasurers: at End of Moon, check each line's split before you confirm.

### Does it touch your data

No database migrations. Starting this release does not change your database.

### Merged pull requests

- #1324 Batch 177: End of Moon shares pay into cash, Earned Equity and Credits (#1318), days-weighted split, two-person pay changes, approve-alone confirms, footnote (#1321)

---

## 1.3.11 (2026-11-15)

### What changed for your village

- **A second application starts from the first.** Someone applying to another role finds the form filled with what they wrote before (their details, value items, ways they got to know you, and the text of their voice notes, never the recordings or the price ask), with a line saying so. They can change anything.
- **The focus line follows the commitment.** A village can write `{focus}` on its own line in a role's qualities. The card then reads "Fully focused: … is your main work" at 60% and above, and "Focused: … is a main part of your work" below, and it changes as the applicant moves their share. Cards without `{focus}` are unchanged.
- **Spanish role picking.** On the role selection page the term date reads in the page's language, and the term line, season intro and commitment tip no longer mention the moon.

### What you must do

Nothing. To use the new focus line, replace a fixed focus line in a role's qualities with `{focus}`.

### Does it touch your data

No database migrations. Starting this release does not change your database.

### Merged pull requests

- #1314 Batch 175: Spanish role selection term dates and season intro (#1313)
- #1322 Batch 176: a second application carries over the first (#1317), focus line follows the commitment (#1315)

---

## 1.3.10 (2026-11-15)

### What changed for your village

- **People seated through a role application can now be paid.** When an application is adopted, its contract now records the price: the accepted ask, or the listed price if the person chose to negotiate, never above the cap. Before this, End of Moon had nothing to pay them.
- **Roles show a cap at 120% of the listed price.** A role listed at $13,000 a month for the full role accepts proposals up to $15,600. The role card, the price popup and the review step show it, and the server refuses an ask above it. The same cap bounds a scaled End of Moon line, which the Treasurer still confirms.
- **The application uses the same pay math as End of Moon.** Taking on several roles at different commitments shows each role's pay scaled once, never cut twice.
- **No automatic role pay at the start of a month.** A seat paid through End of Moon is no longer owed its full role cash when a new month begins, with no Treasurer involved.
- **Sturdier forms.** A broken request gets a clear error instead of a crash, hidden and look-alike characters are cleaned from applications, the same application is not kept twice, and odd price asks (negative, not a number, too large, or "negotiate" with an amount) are refused with a reason.
- **Deleting an account also removes their words from pay records.** Amounts and dates stay as the payment record.
- **Spanish on slow phones.** Spanish now applies even when it arrives late, and retries if it fails to load. The companion, voice consent and more screens are translated, and an offline error says so honestly.
- **Clearer words** on role cards, the application and /steward, from a steelman review.

### What you must do

Nothing. Treasurers: lines capped at 120% are marked, so check them at End of Moon.

### Does it touch your data

No database migrations. Starting this release does not change your database.

### Merged pull requests

- #1310 Batch 173: QA fixes from the steelman and three new perspectives (#1298, #1299, #1300, #1302, #1303, #1304, #1305, #1306, #1307, #1308)
- #1311 Batch 174: pay in the application, 120% cap, adoption writes pay, no settlement on End of Moon seats (#1301), Spanish when it loads late (#1309)

---

## 1.3.9 (2026-11-15)

### What changed for your village

- **Roles paid separately no longer have the commitment taken off twice.** When someone's roles are paid through separate agreements, the commitment split now scales each agreement against the commitment it was priced at, so the commitment counts once. Two roles each priced at 50% for $6,500, held by someone giving 100% split evenly, now pay $13,000 in all instead of $6,500.
- **The Treasurer sees more.** Each scaled line at End of Moon now shows the time given and the commitment it was priced at, next to the base, share and scaled amount. Nothing pays until a Treasurer confirms it.
- **Still safe when data is missing.** No split, a split that doesn't add to 100, no total commitment, or an agreement with no priced commitment all leave pay as the agreement states it.

### What you must do

Nothing. Treasurers: there is no cap, so a role priced at a small commitment that is given much more time pays more. Check those lines at End of Moon.

### Does it touch your data

No database migrations. Starting this release does not change your database.

### Merged pull requests

- #1296 Batch 172 (1.3.9): pay split applies the commitment once (#1295)

---

## 1.3.8 (2026-11-15)

### What changed for your village

- **Pages load much faster on phones.** On a slow phone the home page's main picture shows in about 5 seconds instead of 14, and it no longer jumps around while loading. Pictures are sent at the size they are shown, so the home page downloads about a third less.
- **Each key page loads only what it needs.** Voice, companion and chart code no longer load on the home page, /roles, the application or /steward. A build check now keeps each of those pages under its own size budget.
- **Small fixes.** An unknown address returns a proper not-found, /index.html sends you to the home page, and /health shows the orphan-file count right after a restart.

### What you must do

Nothing. Villages behind Cloudflare can add one cache rule for the translation files (docs/PROVISIONING.md, section 9b) to make first visits faster.

### Does it touch your data

No database migrations. Starting this release does not change your database.

### Merged pull requests

- #1293 Batch 171 (1.3.8): page speed, first-view bundling, image resize, real 404

---

## 1.3.7 (2026-11-15)

A release of fixes from six quality sweeps across the last ten days' work.

### What changed for your village

- **Pay is safer.** A member paid on separate applications whose amount the Treasurer changed could never be confirmed; that works now. A confirm is refused if the amounts changed since the Treasurer looked, nobody can confirm their own pay, goals still open count against progress, the far-off flag needs a fair sample, and a figure Finance set is no longer halved by a split.
- **Applications are safer and more private.** An address we have stopped emailing (bounced or erased) can no longer slip an application through; an unconfirmed address is never linked to the member who owns it; agents never read voice transcripts or suggestions; uploads have a total size cap; erasing an account now reaches that person's applications; and voice notes are heard by the deciders and admins, as the consent now says.
- **The application form reads and works better.** The email is checked as you go, the review shows your price and your notes on the role, the phone button bar no longer covers what you type, buttons are bigger and named, and focus stays where you are. Prices say their period, and a role held by one person no longer shows their exact share in public.
- **Words match the village.** No more "Lead" on the founding roles, the price says your proposal sets your pay, the Anchor Circle is the one circle for now, and "filling first" replaces "hiring first". New strings are now in Spanish.
- **Never a blank page.** If the village can't be reached the site says so and tries again; offline is told apart from an update; a missing file's not-found is never cached; /reset keeps you signed in and waits for you.
- **Smaller fixes.** A host who pressed quickly could get the wrong gathering length; a role card's "Last edited" date follows the village's time zone; the companion welcome keeps keyboard focus and asks before it speaks; the connector can now make approved role-card word edits and set the pay note.

### What you must do

Nothing.

### Does it touch your data

No database migrations. Starting this release does not change your database.

### Merged pull requests

- #1288 Batch 170 (1.3.7): open-proposal security, pay QA fixes, a11y, copy sweep, resilience
- #1287 Batch 169: Spanish strings, a11y fixes, release-notify, role-card price fixes
- #1282 Batch 168 (1.3.7): connector words, newsletter line, sessions length fix, /reset keeps sign-in

---

## 1.3.6 (2026-11-15)

### What changed for your village

- **The founding team is hired first.** The roles page and the application form say plainly that the founding roles are being filled first, and show the roles opening next.
- **"Get to know us" points somewhere.** The application's first step now offers a way in for each item: watch the last community call, join the next call, book a land tour, come to the next potluck. Each link can be set in Admin, and upcoming public events fill in their date and place by themselves; an item with nothing set stays hidden. It also offers a fork: new here? explore the Steward path first; already a strong fit? carry on with the application. Links open in a new tab, so the draft is kept.

### What you must do

To show the get-to-know-us links, set them in Admin under the founding team (recording, call, tour, potluck); until then they stay hidden.

### Does it touch your data

No database migrations. Starting this release does not change your database.

### Merged pull requests

- #1267 Batch 167: hire the founding team first + Get to know us

---

## 1.3.5 (2026-11-15)

### What changed for your village

- **Meet your companion.** A guided, playful welcome on the member profile: the member meets their companion, names it, chooses its personality and voice, and is shown around each part of their profile. They can skip and pick it up later from Today, and quiet and reduced-motion modes are there.
- **Optional lenses, private to the member.** A member may tell their companion about frameworks they like (for example Gene Keys, a Vedic chart, personality types, or how they like to be helped) so it speaks in a way that suits them. Lenses are optional, member-only, consent-based, never used to judge anyone, and deleted with the member's data. No birth details are stored.

### What you must do

Nothing.

### Does it touch your data

This release adds 1 database migration(s). Each runs by itself when the new image starts, before the village answers anyone. Before the image is published, release.yml checks that the previous release can still run over the schema they produce (docs/RELEASING.md):

- `0386_companion_persona_and_lenses.sql`

### Merged pull requests

- #1264 Batch 166: Meet your companion (persona, private lenses, guided welcome; migration 0386)

---

## 1.3.4 (2026-11-15)

### What changed for your village

- **Applications are voice-first.** Every free-text answer on the public role application has a mic. Applicants are invited to record a voice note (up to 3 of 5 minutes) and short clips beside each answer; with their consent the recordings are kept with the application and deciders can play them, on the decision page and in Admin's applications panel. Recordings are deleted with the application, and at the latest 90 days after the decision. The browser's own speech service turns speech into text.
- **AI can draft the answers from what the applicant said.** Only the transcript is sent, never the audio. Drafts fill only empty answers, and nothing goes into the form until the applicant presses "Use this". The AI never judges or ranks anyone.
- **A suggested price, and room to propose another.** The application suggests a monthly price from the role's band and the applicant's commitment. As a contractor, the applicant can take it, propose a higher or lower price with a reason, or choose to negotiate on the first call. Deciders see the suggestion, the proposal and the difference.
- **Paid on what we truly accomplish.** Role holders are told plainly that goals guide the work and pay follows what is delivered. At the End of Moon the review shows what was agreed beside what was delivered (goals done and other tasks taken on), flags a large gap, and lets the Treasurer propose an adjusted amount with a reason. Nothing is paid until the Treasurer confirms.
- **Fixes.** The founding team and role card read better on phones; a payer being added in End of Moon settings is no longer wiped when the saved list finishes loading.

### What you must do

Nothing. The new far-off dial (`moon_review.far_off_pct`) defaults to 25, and the clip limits default to 12 of 60 seconds; both can be changed in Admin.

### Does it touch your data

No database migrations. Starting this release does not change your database.

### Merged pull requests

- #1259 Batch 165: agreed vs delivered at End of Moon, proposed amount with a reason (Treasurer-confirmed)
- #1257 Payers editor: seed drafts once per loaded document (a new payer is never wiped)
- #1258 Batch 164: voice-first applications (mic, voice note, AI draft, per-answer clips)
- #1254 Batch 163: suggested price and adjust popup
- #1253 Batch 162: role-card layout fixes from the 1.3.2 live test

---

## 1.3.3 (2026-11-14)

### What changed for your village

- **A role can be shared, and proposals can be for part of it.** Each role can set a minimum commitment and a target total. The card shows the pay for the full role and what it pays at a given commitment; the application form offers commitments from the minimum to 100% and shows a live "up to" amount; applicants may name a monthly ask or choose to negotiate on the first call. The founding team shows how much of each role is held, and a role can be held beyond 100% when several people share it.
- **The commitment split can scale pay, with the Treasurer's confirmation.** When a member's roles are paid through separate applications, each role's pay follows its share of their time, and nothing is paid until the Treasurer confirms it at the End of Moon review. Roles paid as one are unchanged.
- **A page recovers by itself after an update.** A page left open across a release reloads once to fetch the new version, and shows a reload card instead of a blank page if that fails. Anyone can open `/reset` to clear the site from their device; drafts are kept.

### What you must do

Nothing. A role with no minimum or target set behaves exactly as before.

### Does it touch your data

This release adds 1 database migration(s). Each runs by itself when the new image starts, before the village answers anyone. Before the image is published, release.yml checks that the previous release can still run over the schema they produce (docs/RELEASING.md):

- `0385_role_commitment_range.sql`

### Merged pull requests

- #1248 Batch 161 (1.3.3): pay split, shared-role commitment range (0385), stale-page recovery
- #1241 Tests: wait for late-rendered UI in two flaky tests (moon review payer, steward thumb reach)

---

## 1.3.2 (2026-11-14)

### What changed for your village

- **Role cards you can explore piece by piece.** Each open role opens as a card that shows its purpose, what it looks after, what it delivers and how it rewards, one piece at a time, with an image and icons, or all at once.
- **The founding team, at a glance.** The roles page shows the Anchor Circle as a team sheet, or as a formation, with each role's domains and which places are open. Anyone can see it; holders appear by first name only, while the village shows people publicly.
- **Shape the role as you apply.** On each piece of a role card, an applicant can say what they would change, what is missing, or how they would deliver it. Their suggestions travel with the application, and deciders read them beside each piece.

### What you must do

Nothing.

### Does it touch your data

No database migrations. Starting this release does not change your database.

### Merged pull requests

- #1240 Batch 160: role cards (card, team sheet, founding team, per-piece suggestions)

---

## 1.3.1 (2026-11-14)

### What changed for your village

- **A role application is kept even when its confirmation email cannot be sent.** Before, a failed email threw the application away and told the applicant to try later. Now it is kept and reaches the deciders marked "email address not confirmed", the applicant is told it arrived, admins get a notice in the app, and the confirmation is tried again every hour for a week.
- **One commitment across all your roles.** The profile's Your roles card now holds how much of yourself you give, as one percentage, with an optional split across your roles. The split is shown and saved; it does not change pay in this release.
- **Your Progression is shorter.** It shows six powers first, with an icon for each kind, and the rest under "Show me everything".
- **A role card's "Last edited" now moves** when an admin or an agent edits the card.
- Developers on Windows can build and typecheck again (a file-name clash was renamed).

### What you must do

Nothing.

### Does it touch your data

This release adds 1 database migration(s). Each runs by itself when the new image starts, before the village answers anyone. Before the image is published, release.yml checks that the previous release can still run over the schema they produce (docs/RELEASING.md):

- `0384_commitment_split_across_roles.sql`

### Merged pull requests

- #1234 Batch 151: admin and agent role writes move Last edited
- #1236 Batch 159: profile commitment split + Progression top six (migration 0384)
- #1233 Fix the Windows build: rename moonSpiral.ts, keep release-train.mjs LF
- #1228 Batch 150: keep a role application when its confirmation email fails

---

## 1.3.0 (2026-11-13)

**Village OS moved to the ReGen Civics organisation, and nine new modules
arrived.** The code is now at github.com/ReGen-Civics/village-os, and the
image is published as `ghcr.io/regen-civics/village-os`. Links to the old
repository address redirect. **1.2.0 and every older release stay at the old
image address, `ghcr.io/rieki777/village-os`**, unchanged and still pullable.

**Village OS is now licensed AGPL-3.0-or-later.** It was MIT. The site footer
links to the source, which is what the licence asks of a village that runs the
code for others.

266 pull requests landed on `main` since 1.2.0, and together they make 94
database changes and add nine modules. 99 of those pull requests are landing
batches (their branch is named `wt/batch...`), and the smaller pull requests
each batch carries are not counted again. This release was drafted as 1.2.1
and never published under that number.

**How these numbers were counted**, from git and nothing else. Pull requests:
`git log --first-parent --merges cfaa41f..10328fc` (1.2.0 to the `main` this
release carries) has 220 `Merge pull request #N` subjects, and
`git log --first-parent --no-merges` over the same range has 46 squash commits
ending `(#N)`: 266 numbers, none twice. On this release branch,
`git log --merges --first-parent cfaa41f..HEAD` shows only nine of them (#413
to #440), because the other 257 arrive inside its merges of `main`. #750
was reverted and landed again as #759, and both count. Two more commits
reached `main` with no pull request: that revert, and a fix to the profile's
moon cycle. The documents bot's 21 `Regenerate the generated docs` commits are
not counted either. Migrations: `git diff --name-only --diff-filter=A v1.2.0
HEAD -- drizzle/` lists 94 files (167 at 1.2.0, 261 now), and
`--diff-filter=MDR` lists none, so no migration that shipped in 1.2.0 was
edited. Modules: `shared/modules.ts` adds `canvas`, `comms`,
`conflict-evolution`, `funding-rounds`, `gene-keys`, `moon-review`, `places`,
`session-card` and `sessions`. None of them is core, so all nine ship off.

### What changed for your village

**Nine new modules, all off until you turn them on**

- **Live Sessions.** A circle holds a working call together: an arrival round,
  an agenda the circle consents to, a page and a clock for each item, and every
  action held by a person or a seat. After the call each action carries on in
  a task board, with task emails. Arrival words are erased when the session
  closes.
- **Village Comms.** The village's email in one place: reminders for the
  gatherings people said yes to, a few emails along the path a person chose,
  guest RSVPs, a live vote on a session time, and letters to the people who
  agreed to get them. It needs a Resend account and a verified sending domain,
  and Admin, Comms, Settings walks through both.
- **Gene Keys.** Each member can find their Gene Keys lines and Human Design
  type, and their Sun, Moon and rising signs, from birth details read on their
  own device. No birth date, time or place is stored. The lines show as a seal
  on their portrait unless they hide them, and "Who complements me" shows a
  member only people who also said yes.
- **Session Card.** Anyone in a live session can pull a card at the start, as
  often as they like. It reads the day's sky and weaves in the Gene Keys of the
  people present who said yes. Each person's own line stays private until they
  share it, and the cards are deleted when the session closes.
- **End-of-Moon Review.** Once a moon, each member who holds a role gathers
  what they delivered, checks it against their role cards and the season
  goals, and sends a recap. Two different people approve, neither of them the
  member. The one interim exception, the Treasury power group approving its
  own, is marked on every such approval.
- **Funding Rounds.** The village chooses together which quests the season
  funds, within a pot. Members share rough ideas, shape them into quests, and
  tick the ones they would fund. The count shows what Voice chose and what one
  member, one vote chose, and a funded idea becomes a quest. A round runs four
  stages: seed, grow, choose and harvest. Any member can back a proposed quest
  with a pledge, shown with their name and open to withdraw until choosing
  closes.
- **Living Places.** Every place on the land as a living invitation: what it
  is, which stage it has reached from idea to built, which permits it waits
  on, the roles that care for it, and how to step forward as its steward. A
  place keeps the key the living map already uses for it.
- **Governance Canvas.** The village reads how it governs itself, block by
  block, on the twelve blocks of the canvas: a reading per block that is kept
  every time, a Baseline view, a Decision Matrix, anyone's suggestion for how a
  block is answered, and a notebook where a member keeps their own documents
  and may offer one to the village.
- **Conflict Evolution.** A conflict agreement the village writes and changes
  by vote: where a conflict goes, who takes it and who covers, how soon a
  member hears back, and a private ask to the ombuds.

**Every village's email**, whether or not Village Comms is on: each email is
recorded before it goes, carries a one-click stop and a preferences page, and
an address that bounces or complains stops being written to.

**Inside Live Sessions**

- A circle keeps a meeting rhythm, and Coming up on `/sessions` shows its next
  meeting. A circle can attach its own Google, Apple or Outlook calendar, and a
  member can follow circles on their own calendar.
- An agenda library holds what members bring for a circle's next session. A
  tension raised with a role, and a decision whose review date has come, each
  become an item there.
- In the room, everyone votes agenda items up or down until the facilitator
  sets the order. The facilitator can fill in for a member, who is told and
  can undo it. A proposal can be checked. Someone who sleeps on a proposal
  names a time to answer by, and a night left unanswered by then counts as no
  objection.
- Meeting templates, weekly priorities and wins that name the season goal they
  serve, and an advice process: before deciding something that touches others,
  a member asks the circle it touches.
- Enter the room from its card, discard an open session, and delete a closed
  record.

**Seats and seasons**

- A seat can say what it offers whoever holds it: how long it runs, its
  rhythm, what it records as pay, and its quests. Members can read it.
- A member can apply for one to five seats on terms, as one proposal. Whoever
  holds the seat power approves it, or the village votes. **Waiting on you**
  on the task board shows what needs an answer.
- **Your season:** each member says which seats they keep, hand back or apply
  for, and what they commit to.
- **Align:** a member aligns with a seat's terms in one click, the Aligned
  register shows what is in force, and aligned terms can change and end.
  Signing the Love Letter aligns a member with the words they read.

**Roles, circles and proposals**

- Each role has a card on its holder's profile: what it looks after, what to
  bring it, what it does not hold, how its work is done, and the sections of
  the CCOS Role Card. These words change by consent, through an org chart
  draft.
- Any member can raise a tension with a role. It reaches the role's holders,
  and only they and the member who raised it read it until a holder brings it
  to the circle.
- Each circle has a card at `/circles/<id>` with its charter, which changes by
  consent, and a governance layer that sets where it sits on the circles map.
- A member drafts their roles for next season. Every live holder of a role in
  the circles concerned is asked to consent or object within two business
  days. Somebody with no account can propose for a role through the village's
  public link or a link made for them, and no account is made for them until
  a proposal is adopted.

- **The role journey.** Only roles a steward has listed can be found, and a
  listed role carries its full card: the season goals it serves, its track,
  how it is selected, its languages, where it is worked and a booking link.
  One editor, Edit this role, changes the card. A visitor who is signed out can
  apply for an open role, and a member picks their roles in steps, with art,
  the five archetypes first. Each application is reviewed in order: the
  interviewing roles a role names are asked one after another, each scores,
  and a recusal is kept. The confidentiality agreement's PDF can be attached
  for signed-in members only. A member keeps a time zone, and a holder whose
  role runs by the moon files to carry on, which one person renews for the
  whole village.
- A new holder has an onboarding path in phases the village names, with a
  buddy and check-ins that only the holder, the buddy and the onboarding
  role read. Each role names the access it needs, raised as a task when the
  role starts and again when it ends.
- Role proposals: open ones can be for this moon, are hardened against floods,
  and give the applicant a status page, updates by email and on their profile,
  a reply promise and a kind no. A proposal asks for the first moon's goals as
  an interactive list.
- **Apply to the founding team** in six steps, with an About you step for
  references and background-check consent. Our review comes before the
  conversations: an invite, or a warm not-invited letter. A role that holds
  money or works near children can be always background-checked, and the
  check's wording says the village covers its cost. The founding offer shows
  the 60/40/0 rewards with their fine print, and how we see conflict.
- The eight terms come with our suggestion, with commitment in place of hours.
  The ops steward can offer terms back, with history, and the candidate
  answers on their status page. Sera drafts a first version of the aim, goals
  and story on request.
- Applicant emails and pages follow the applicant's language, and the joining
  pages are in Spanish. The first hour after yes is planned, and the joining
  form is six stones.
- **Agents can apply for and hold roles**, with a member who keeps each one
  and is shown beside it. The roles an agent may hold are set on the role.
  What a connected agent proposes waits for a person: a seating or a drafted
  letter lands in an approvals inbox.
- A role can be marked for the characters it suits, and the roles page shows
  founding roles first.
- **Commitment percent:** quests and roles size what they ask of a person as
  a number from 1 to 100, and a member records what they can give as a dated
  history that is never edited.

**Circles and the map**

- Circles show operating ones first, forming ones below, and one anchor marked
  everywhere. A draft can set a circle's standing and mark the anchor.
- Each circle has a hearth page: the roles round a fire, when we meet, what we
  tend, who holds what and what we decided. The living map draws hearths, the
  threads between them, and opt-in lights where people meet today.
- The map places seats by the village's own keys, not by circle name, serves
  its images as their own files and fetches construction sprites and
  satellite plates only when they are shown. The Enter the Land gate stands on
  the land, drawn as a plan.

**The village's structure**

- A batch of structure changes, from a person or an outside service, is
  reviewed on the map, its duplicates settled, and accepted as one draft.
- Whoever holds the new decide power publishes that draft, or puts it to the
  village as a vote.
- People can be carried across to a new chart, and the empty old circles
  retired.
- In Admin the org chart is nested (circles, roles, role) with one floating
  save bar. A change to an org draft waits for a publish.
- **Sera sync review:** one read-only list on `/review` shows where the outside
  service's chart and the village's differ. A person answers each difference:
  take the service's value into a draft, keep ours, edit it, or settle many
  together. A role the service archived is never made again, and a role a sync
  made matches itself.

**Deciding together**

- Holding an org seat grants the Power groups linked to it, for as long as the
  seat is held. Only the holders of `power.assign` hand out powers, and the
  members' powers page names every power and who holds it today. A power that
  matures waits a week before it crosses to the village, and any steward can
  stop it. An everyday power passes to the village as its stage floor, and
  nobody loses it. Five held-back keys move onto a role only at the village's
  highest tier.
- Operator powers reach the admin routes their power names. Every member can
  read the admin panel, and change nothing.
- **Change requests:** a member gathers several changes into one request,
  with a review round before the vote. Every setting shows its own history:
  who, when, why and the vote. The pages are `/changes` and `/changes/:id`.
  Suggest to edit sends a suggestion to the place a dial names.
- A ballot that too few answered is asked again once, at half its quorum,
  when the village turns on `governance.quorum_fallback`. A vote-weight cap,
  off by default, bounds one member's share of the vote.
- A village can change its name, its currency (at the highest tier), its
  badges and its minting rules by vote, and can vote one copy of its database
  to a named steward. A Hypha outcome that names no space waits for a person,
  and can always go to the village's vote after launch.
- The Governance page shows who holds the Voice as groups, and this season's
  votes. The launch's head count is a village dial, and the launch vote may
  carry the site address.
- Governance cannot be paused into a state nothing can undo. A launch never
  re-points a power the village already holds. A seat whose term ran out holds
  nothing on the pages members read.

**Members**

- **Waiting on you** also holds asks: one member can ask another to review,
  edit, approve or finish something.
- **Your list:** a member's own task list on their profile, which a steward
  turns on for each member, and which can bring in their tasks from the
  organisational memory library.
- **Companions:** every member gets a personal companion, and one for each
  role they hold (`companions.role_ids`, all roles by default). A companion
  brings questions, and drafts that wait for the member's yes. Before a
  member's words first go to a model on the platform's borrowed key, their
  companion names the provider and the operator and asks.

- **Profile Today** and the first 14 days: one next step everywhere, Your path
  on the profile, and the status page as a Seed of Life. Fireflies arrive
  where the bell's number was, and the Gathering fills a Seed of Life when a
  member says they will be there. The calendar shows the moon as a spiral of
  days, the moon garden shows the season, and the commons draws season goals
  as circles where moss spreads.
- **Gratitude threads:** a thanks is a thread between two people, newest first,
  with no count. An open work board shows goal threads.
- Two training pages, `/training/steward` and `/training/resident`, each with
  its own words in Admin. Steward the village is one flow built on eleven
  steps.
- **Proposed changes:** an agent can propose a change to any Admin setting.
  A person reads every proposal beside what is live, edits it in place, and
  accepts a selection, each through the setting's own route as that person.
- Companions follow the member's chosen guide, and Sera is on every guide
  surface, with a microphone and Talk it out on long text.

**Running the village**

- **The platform's timezone is UTC.** It was the first village's clock. A
  village that never chose or confirmed its timezone in Admin, Seasons moves
  to UTC with this release: season turns, role terms, the claims window, the
  calendar and the weekly brief follow. The Launch Plan's timezone row now has
  to be answered before a launch vote. A village that chose or confirmed its
  zone keeps it.
- Whoever holds the Founders Circle or steward power group can open the admin
  panel, for as long as the holding lasts. It gives admin access only: no
  decide power and no veto.
- Handing a power to the village, or a launch selection, waits for a second,
  different signer whenever two or more people may sign. The five riskiest
  powers ask each signer to confirm twice.
- After launch, saving a keystone secret in Admin, Integrations waits for a
  second person's co-sign, or for a cooling-off pause when nobody else can
  co-sign.
- **The setup game** at `/setup-game` plays the village's real setup, starting
  with email, for founders and admins.
- **Every village's pages are its own.** The journey pages, How We Govern, the
  path and stage words and Circles start neutral in a new village, and a new
  village starts with an empty Command Centre. An established village keeps
  the words it shows today.
- **Agents:** the Operations agent and the organisational memory's agent hold
  accounts of their own, which never hold a seat. A member can connect
  Claude's custom connectors to the village, through an OAuth 2.1 sign-in and
  a connector that runs every tool through the member's own access.
- **Village Tokens:** Admin, Tokens names each token and says what it means in
  the village's own words, and a badge's multiplier names the token it
  multiplies.
- **The connector:** its switch is first in Game Mechanics, and a panel walks
  a member through adding it to their Claude after they save a key. Behind one
  village switch, `agents.lead_approved_writes`, a person's approval lets an
  agent write role-card words, org drafts, seatings and a few wording
  switches. Every approval carries the person's note and is recorded in Admin
  and in Sera. Erasure, money, members, personal data and secrets are never
  open to an agent.
- Every page paints from the palette set in Admin, and the role card and the
  night sheet re-theme live.
- Four more keys have a slot under Admin, Integrations: the Hypha voice
  secret, Google sign-in's client pair, the channel crash alerts go to, and
  the satellite provider the village chooses.
- **A language selector** in the top banner and on every page without the site
  header. The catalogs are served by the village, and a ratchet counts any
  hardcoded English.
- An admin can export the whole village with the admin password. The launch
  vote document names the admin doors that close, and the launch row
  `site-address` waits for `FRONTEND_URL` (below).

**Quests, building and the investor path**

- A next-step box follows every claim, and both ways to claim pass one gate.
  A quest that asks something of the body says so: skill badges gate tools,
  heights and machines, and a member says their age band once. Minimum ages
  are an opt-in setting and off by default. Roles open to every character
  show again, and the Module Library has the builder's journey as a section.
- **The investor path** keeps what a village offers, who raised a hand, what a
  person said yes to, and when a home or a parcel changed hands, in words and
  dates and with no amounts, which stay in the ledger. Two badges, Homeowner
  and Neighbour, come with it.

**Value and work**

- **Invoice rails (#975, #991).** An invoice is followed from sending to
  approval to payment, and the Treasury card syncs read-only. The email that
  carried an invoice is recorded without its body or attachment.
- **The valuation engine.** It gives a suggested figure for a piece of work, and
  the figure a person sets is saved beside that suggestion. Each saved version
  of the village's model is kept.
- **The pricing desk.** A page at `/pricing` for whoever holds the pay-setting
  power. The server refuses everyone else.
- **Budgets.** The Treasurer uploads a cash budget in Admin. It is kept line by
  line, with each import, a note per period, the sources it comes from and an
  envelope per circle.
- **The price kept at claim (#1000).** A claim keeps the terms the quest had
  when it was taken.
- **Earned Equity's three rules switched on, amount blank (#892, #896, #992).**
  A running village has each of its three rules queued to go on from the next
  cycle with no amount written. A rule the village already switched on, or
  already has a change queued for, is left alone.

**Finding your way**

- The words on every page were rewritten so the village guides a member
  through it like a game, and **the Trail** shows a member their next step on
  every page.
- A **Start here** card on the profile shows the one next step to membership,
  a quest or a seat. **My tasks** is in the menus, a notice opens its task,
  and It's done works from the bell.
- **Role cards:** each seat has a card on `/roles`, `/circles`, the setup
  wizard and `/review`, and `/roles?seat=<id>` opens one seat's card.
- The menus are regrouped under Village and Decide, and the Module Library is
  on the bar.
- Joining: the Love Letter's thank-you says what happens next, a signed-in
  request to join names its account, and a yes to a request stops the "still
  with us" emails. The Love Letter is a member's door, and no one is a Member
  before it.
- The village pulse is in plain words, with no setting keys or stage lines in
  public.

**Look and feel**

- A design rule, with a gate, holds the joining flow to the profile's look.
  The pages where people decide sit in the night world, empty states give one
  door, the 404 is in the night world, tap targets are 44px, and nature art
  (fireflies, the Seed of Life, fern, moon) replaces white-framed characters.
- Pages download less: eight font families are served from one variable file
  each, and long text moved out of the lazy chunks.

**The Journal**, for villages that turned it on: an entry is shared with the
village's organisational memory, under code-names, unless its author keeps it
private. **Nothing leaves the village in this release.** The connection is not
built yet, so the village only records what would cross. An entry written
under 1.2.0 keeps its setting, and one its author marked `internal` or `clear`
then now counts as shared. The Journal has a door on the member's profile.

**The Living Map:** a second round of QA fixes (79 of the 80 confirmed
defects), the village's own circles and seats drawn live, crown bar chips the
founders choose, a blank slate for a village with no published map that its
founder's agent can draft from the masterplan, and a treasury chip for
members.

**Saberra villages** get a setup panel, Sync now, seats placed in their
circles, and a polling schedule with a report of each run. Stewards also get
the bridge board as quests on `/modules/saberra`, the outside service's
quests in the quest review queue, a sync health alert, a member's tasks
exported and removed there before that member's erasure, and matching of
members by a keyed hash, which is off by default. Members and stewards read
the service's name as Organisational Memory.

**Security and setup**

- Every page except the Living Map's own artifact sends a content security
  policy: only the village's own scripts run, with Cloudflare's Web Analytics
  beacon. `CSP_MODE` switches it to report-only.
- Sign-up sends a letter that proves the address. A Google sign-in onto an
  account whose password was never proved ends that password, signs its other
  devices out, and tells the member by letter.
- The web server framework (express) moved to 5.3.0, which fixes a critical
  advisory in how it reads proxy addresses (GHSA-jqcg-44mw-7w3h), and two high
  advisories in body-parser (GHSA-27r3-jxmh-p828) and multer
  (GHSA-q7qp-rjg7-q26m) are fixed.
- The public rules feed listed the blockchain RPC address together with its
  key. It now withholds the key. A dedicated Base endpoint is now a sealed
  secret in Admin, Integrations, and a failed chain read no longer writes the
  key into the log.
- The page a member returns to after signing in passes one strict rule
  everywhere, so a crafted link cannot send them outside the village.
- A link the village emails, its sitemap and its calendar address read the
  `Host` header only, never `X-Forwarded-Host`, which a caller writes.
- The tool checker closes IPv6 routes to private addresses. The public form
  doors decide an attachment by its bytes, and one address is heard three
  times a day. A cookie sent twice signs nobody in, and signing in is not
  being admitted: the named ballot roll is for voters. A seat's journal reads
  to members with no names in it.
- A ledger that does not add up at boot shows a page, not a 502. A call to
  the outside governance service has a deadline, and a reply has a size.
- A malformed `VILLAGE_SECRETS_KEY` is named, with what is wrong with it,
  before anything else.
- The setup prompt has your AI assistant find the latest release once and use
  that version for the guides, the download and the image.
- Dependency updates, including the test runner, the animation library and
  the PDF reader, with no change a member sees.

### What you must do

- **Pull from the new address.** On one computer with `docker-compose.yml`,
  set `VILLAGE_OS_IMAGE` in `.env` to `ghcr.io/regen-civics/village-os:1.3.0`,
  then `docker compose pull && docker compose up -d`. On a hosting provider,
  change the image to `ghcr.io/regen-civics/village-os:1.3.0` and redeploy.
  Going back to 1.2.0 means naming the old address (`docs/UPGRADING.md`).
- **Answer the timezone row.** Open the Launch Plan before upgrading. If its
  timezone row is not green, choose your zone (or press This is right) on the
  Seasons tab. Otherwise your village runs on UTC from 1.3.0.
- **If a proxy or CDN in front of your village adds a script to its pages,**
  set `CSP_MODE=report-only` before you upgrade. From 1.3.0 a page runs only
  the village's own scripts and Cloudflare's Web Analytics beacon, so any other
  added script stops running. `CSP_REPORT_URI` names an https address for the
  browsers' reports, if you want them.
- **If your village set a blockchain RPC key,** rotate it. Earlier releases
  published it.
- **Set `FRONTEND_URL`.** A village that has not set it cannot put its launch
  vote until it says where it lives, because the server no longer learns its
  address from the first request it hears. A village already launched is
  unaffected.
- **If you do not want connected agents to make approved writes,** set
  `agents.lead_approved_writes` to off in Game Mechanics, Connector. It is on
  from 1.3.0, and opens nothing by itself: a person's approval note is still
  needed for every write.
- **If your village runs the Journal and Saberra together,** tell members that
  a new entry is shared under a code-name unless they keep it private.
- **If you forked the repository,** the licence is now AGPL-3.0-or-later (it
  was MIT), so read `LICENSE` and `NOTICE`, and point your `upstream` remote at
  `https://github.com/ReGen-Civics/village-os.git`. A fork that builds with its
  own Dockerfile or deploy script ships `server/assets/` beside `dist/`, as the
  stock `Dockerfile` does, or the stock character art falls back to sigils.
- Nothing else. The nine new modules stay off until you turn them on, and
  Village Comms asks for its settings when you do. `RESEND_WEBHOOK_SECRET`,
  `PLATFORM_ASSISTANT_OPERATOR`, `BASE_RPC_URL` and `CSP_REPORT_URI` are new
  and optional. Comms Settings can create the webhook and store its secret for
  you, and the Base endpoint can be set in Admin, Integrations.

### Does it touch your data

**Yes. 94 database changes**, applied by the village itself as 1.3.0 starts,
before it answers anyone. Every one adds tables, columns, indexes, rows or
enum values. Three of them add rows to tables 1.2.0 already reads: 0266 (one
token and three system accounts), 0287 (one badge) and 0349 (two badges), and
those rows stay if you go back. None of the 94 rewrites a value you already
have, so going back to 1.2.0 leaves them in place and 1.2.0 ignores them.

**Live Sessions**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0238_a_circle_holds_a_live_session.sql` | Six tables for Live Sessions | No; 1.2.0 ignores them |
| `0255_a_task_keeps_going_after_the_call.sql` | Three tables for the task board, filled from closed sessions (none, on a village coming from 1.2.0) | No; 1.2.0 ignores them |
| `0264_a_circle_keeps_an_agenda_library.sql` | Two tables: the agenda library, and each time a session took an item from it | No; 1.2.0 ignores them |
| `0271_a_circle_keeps_a_rhythm.sql` | A table of each circle's meeting rhythm | No; 1.2.0 ignores it |
| `0275_a_member_follows_circles_on_their_calendar.sql` | Two tables: the circles a member follows on their calendar, and the key to their calendar address, stored only as a hash | No; 1.2.0 ignores them |
| `0277_a_circle_attaches_its_own_calendar.sql` | A table saying which outside calendar belongs to which circle | No; 1.2.0 ignores it |
| `0279_an_agenda_item_remembers_where_it_came_from.sql` | A table saying which agenda item came from which tension | No; 1.2.0 ignores it |
| `0280_a_decision_names_when_it_is_reviewed.sql` | A table of review dates for decisions | No; 1.2.0 ignores it |
| `0281_a_night_has_an_answer_by_time.sql` | An empty column on `live_session_responses` for the time a member will answer by | No; 1.2.0 ignores it |
| `0284_a_member_asks_a_circle_for_advice.sql` | Two tables for the advice process: each request, and each person asked | No; 1.2.0 ignores them |
| `0288_a_facilitator_fills_in_for_a_member.sql` | A table of every time a facilitator filled in for a member | No; 1.2.0 ignores it |
| `0290_the_room_votes_its_agenda.sql` | A table of agenda votes | No; 1.2.0 ignores it |
| `0291_a_circle_keeps_its_meeting_templates.sql` | Four tables: meeting templates, which sessions used them, a meeting's priorities, and what was shared around a talking stick | No; 1.2.0 ignores them |
| `0292_a_priority_serves_the_season.sql` | Two empty columns naming the season goal a priority or a win serves | No; 1.2.0 ignores them |
| `0297_a_proposal_can_be_checked.sql` | A table of the latest check of each proposal, its words kept only as a hash | No; 1.2.0 ignores it |
| `0298_a_season_goal_keeps_its_name.sql` | Six columns, on tables this release made, that link priorities, wins and agenda items to a season goal by id and tell tensions apart. Its backfill runs at boot (below) | No; 1.2.0 ignores them |

**Village Comms**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0244_every_email_is_recorded_before_it_is_sent.sql` | Nine tables: every email sent, the address book and its permissions, the stop list, delivery reports, editable words and journeys | No; 1.2.0 ignores them |
| `0245_a_gathering_asks_when_and_remembers_who_came.sql` | Eight tables for gatherings: guest requests, attendance, recaps, feedback and time votes | No; 1.2.0 ignores them |
| `0246_a_path_remembers_who_walks_it.sql` | Three tables: who walks a path, and letters with their recipients | No; 1.2.0 ignores them |
| `0371_an_address_remembers_its_language.sql` | An empty column on `comms_contacts` for the language a person used on the site when they gave their address | No; 1.2.0 ignores it |

**Seats, terms and seasons**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0256_a_seat_offers_its_terms.sql` | Three empty columns on `org_roles` for the terms a seat offers | No; 1.2.0 ignores them |
| `0257_a_member_applies_for_seats_on_terms.sql` | A table of seat applications, and an empty column with an index on `org_role_assignments` | No; 1.2.0 ignores them |
| `0258_a_member_plans_their_season.sql` | A table of season plans | No; 1.2.0 ignores it |
| `0259_a_member_aligns_with_seat_terms.sql` | Four tables: the words members align with, who must align, each alignment, and its seal | No; 1.2.0 ignores them |
| `0260_aligned_terms_can_end.sql` | A table of how aligned terms end | No; 1.2.0 ignores it |
| `0267_a_player_card_carries_its_own_words.sql` | Three empty columns on `season_plans` (0258) for a member's own words, and a table of how each moon feels | No; 1.2.0 ignores them |

**Roles, circles and the structure**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0243_a_draft_can_retire_a_circle.sql` | `rest_circle`, a new kind of structure change, in `org_draft_changes`.`op` | No; 1.2.0 never writes it |
| `0268_a_role_carries_its_handover_words.sql` | Three empty columns on `org_roles`: what to bring a role, what it does not hold, and its runbook | No; 1.2.0 ignores them |
| `0269_a_role_hears_a_tension.sql` | A table of tensions raised with a role | No; 1.2.0 ignores it |
| `0270_a_circle_keeps_its_charter.sql` | A table of circle charters, and `update_circle`, a new kind of structure change, in `org_draft_changes`.`op` | No; 1.2.0 ignores the table and never writes the value |
| `0273_a_member_drafts_their_roles_for_next_season.sql` | Two tables: members' drafts of next season's roles, and comments on them | No; 1.2.0 ignores them |
| `0274_a_role_card_speaks_ccos.sql` | Seven empty columns on `org_roles` for the CCOS Role Card sections | No; 1.2.0 ignores them |
| `0276_a_circle_consents_to_a_role_proposal.sql` | A table of the holders asked to consent to a role proposal, and an empty column for the decision in words | No; 1.2.0 ignores them |
| `0286_a_circle_has_a_governance_layer.sql` | An empty column on `circles` for its governance layer. The map stays as it is until somebody sets one | No; 1.2.0 ignores it |
| `0305_a_stranger_can_propose_for_a_role.sql` | Two tables: role proposals from people with no account, and the links made for them | No; 1.2.0 ignores them |
| `0322_a_seat_carries_power_groups.sql` | A table saying which Power group whoever holds an org seat holds. No row is seeded, so no one's powers change | No; 1.2.0 ignores it |
| `0337_sera_snapshots.sql` | A table keeping what the outside governance service holds, whole, after each read | No; 1.2.0 ignores it |
| `0361_a_sera_difference_is_answered.sql` | Two tables for answered differences from the outside service and its links, and two empty columns on `external_proposals` | No; 1.2.0 ignores them |
| `0362_a_role_can_be_listed_and_carry_its_card.sql` | Thirteen empty columns on `org_roles`: whether it is listed, and the parameters of its full card. An unset listing reads as listed | No; 1.2.0 ignores them |
| `0364_an_application_is_reviewed_in_order.sql` | Four tables: the steps of an application, its interviews, their scores and recusals | No; 1.2.0 ignores them |
| `0365_a_new_holder_has_a_path.sql` | Three tables: a new holder's onboarding path, its items and its check-ins | No; 1.2.0 ignores them |
| `0366_a_role_carries_on_by_the_moon_and_its_access_is_tracked.sql` | Two tables: a holder's carry-on for the next moon, and the access a role raises when it starts and ends. No credential is kept | No; 1.2.0 ignores them |
| `0367_a_member_keeps_a_time_zone.sql` | A table of each member's time zone | No; 1.2.0 ignores it |
| `0368_agent_proposals_wait_for_a_person.sql` | A table of what a connected agent proposes, which waits for a person | No; 1.2.0 ignores it |
| `0369_a_member_proposal_keeps_its_answers.sql` | An empty column on `seat_applications` for the answers the member door asks | No; 1.2.0 ignores it |
| `0370_a_role_can_be_always_background_checked.sql` | A column on `org_roles`, 0 by default, marking a role always background-checked | No; 1.2.0 ignores it |
| `0372_a_circle_can_be_the_anchor.sql` | A column on `circles`, 0 by default, marking the anchor | No; 1.2.0 ignores it |
| `0373_a_draft_can_set_a_circles_standing.sql` | `set_circle_standing`, a new kind of structure change, in `org_draft_changes`.`op`. Every old value stays | No; 1.2.0 never writes it |
| `0374_an_agent_can_hold_a_role.sql` | Two empty columns: who may hold a role (a person, an agent, or either) and the member who keeps a seated agent | No; 1.2.0 ignores them |

**Gene Keys and Session Card**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0272_a_member_keeps_their_gene_keys.sql` | A table of each member's Gene Keys lines and Human Design type. No birth date, time or place | No; 1.2.0 ignores it |
| `0287_gene_keys_find_a_badge_and_a_match.sql` | Two switches on that table, both off until the member says yes, and one badge row, `lines-found`, in `badges`. A village that already has a badge with that id keeps its own | No; the badge row stays, and 1.2.0 does not know the metric it counts by |
| `0296_a_session_pulls_a_card.sql` | Two tables for session cards and each person's line on them, and a switch on `member_gene_keys` | No; 1.2.0 ignores them |
| `0308_a_card_asks_its_own_yes.sql` | A second switch on `member_gene_keys`, off for everybody, and an index on `session_cards` | No; 1.2.0 ignores them |
| `0309_a_member_keeps_their_signs.sql` | Three empty columns on `member_gene_keys` for the Sun, Moon and rising signs | No; 1.2.0 ignores them |

**Value and work**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0265_work_carries_its_value.sql` | Three empty columns each on `quests` and `org_roles` | No; 1.2.0 ignores them |
| `0266_a_village_earns_equity_it_can_claim_on_hypha.sql` | One token row, `earned-equity`, in `tokens`, and three system accounts in `ledger_accounts` | No; the rows stay |
| `0278_a_badge_multiplies_named_tokens.sql` | An empty column on `badges` naming the token a multiplier applies to. The old `multiplier` column stays | No; 1.2.0 ignores it |
| `0283_a_token_says_what_it_means.sql` | An empty column on `tokens` for what a token means, in the village's own words | No; 1.2.0 ignores it |
| `0285_work_records_the_cash_it_owes.sql` | Two empty columns each on `quests` and `org_roles`, and a table, `cash_owed` | No; 1.2.0 ignores them |
| `0294_a_member_sees_what_landed_once.sql` | A table of the arrivals each member has already been shown | No; 1.2.0 ignores it |
| `0335_an_invoice_is_tracked_to_payment.sql` | Four tables for tracking an invoice from sending to payment and a read-only treasury sync. No email body or attachment is kept | No; 1.2.0 ignores them |
| `0336_a_valuation_is_kept_with_its_working.sql` | Two tables: each saved version of the village's valuation model, and each figure set beside the suggestion it came from | No; 1.2.0 ignores them |
| `0342_a_claim_keeps_the_price_it_was_taken_at.sql` | An empty column on `quest_claims` for the terms a claim was taken at. A claim taken before has none | No; 1.2.0 ignores it |
| `0360_budget_lines.sql` | Five tables: budget lines, each import of them, the sources that feed them, an envelope per circle, and a note per period | No; 1.2.0 ignores them |
| `0383_commitment_percent_as_data.sql` | A column on `quests` (empty), two on `org_roles` (one empty, one 0 by default), and a table of what a member says they can give, kept as a dated history | No; 1.2.0 ignores them |

**Members' own lists, asks and companions**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0295_a_member_keeps_companions.sql` | Three tables: a member's companions, what each one brings, and each chat | No; 1.2.0 ignores them |
| `0299_a_member_can_ask_another.sql` | A table of one member's asks of another | No; 1.2.0 ignores it |
| `0310_a_member_keeps_their_own_list.sql` | Three tables for Your list: the tasks, their history, and each member's switch, which starts off | No; 1.2.0 ignores them |
| `0311_a_library_person_is_a_member.sql` | Two tables: which organisational memory person is which member, and tasks nobody owns yet | No; 1.2.0 ignores them |
| `0312_a_member_tells_the_library_why.sql` | Five tables for the feedback bridge to the knowledge library, and two columns on tables 0310 and 0311 made | No; 1.2.0 ignores them |
| `0314_a_member_tags_a_task_to_a_role.sql` | Two empty columns on `member_tasks` for a role and a season goal | No; 1.2.0 ignores them |
| `0316_a_task_says_who_asked.sql` | Three empty columns: who asked for a library task, and the role it sits with | No; 1.2.0 ignores them |
| `0320_a_member_is_matched_by_a_keyed_hash.sql` | A table of members the keyed-hash match could not link on its own. No email and no hash is stored | No; 1.2.0 ignores it |

**End-of-Moon Review**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0313_a_member_reviews_their_moon.sql` | Five tables: `moon_recaps`, `moon_recap_items`, `moon_invoices`, `member_pay_routes` and `moon_review_events` | No; 1.2.0 ignores them |
| `0315_an_approval_can_be_the_members_own.sql` | A `self_approved` mark, 0 by default, on three of those tables | No; 1.2.0 ignores them |
| `0317_a_member_sets_the_next_moons_goals.sql` | A table of moon goals, and columns on recap items and recaps for how each piece of work ended and the score | No; 1.2.0 ignores them |
| `0318_a_moon_keeps_its_rhythm.sql` | Four columns on recap items and recaps, and a table of the reminders sent | No; 1.2.0 ignores them |

**The Journal, accounts, powers and erasure**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0261_a_journal_crosses_under_a_code_name.sql` | Two tables: members' code-names, and the outbox of what would cross to organisational memory | No; 1.2.0 ignores them |
| `0282_an_erasure_remembers_who_it_is_for.sql` | An empty column on `member_erasures` that holds who an unfinished erasure is for, cleared when it finishes | No; 1.2.0 ignores it |
| `0304_a_member_proves_their_address.sql` | An empty column on `users`, `email_verified_at`. No backfill, so every existing account starts unproved | No; 1.2.0 ignores it |
| `0306_a_second_person_signs_a_keystone.sql` | A table of keystone secrets waiting for a second person | No; 1.2.0 ignores it |
| `0307_a_power_group_can_carry_admin_access.sql` | A switch on `roles`, `grants_admin`, turned on for `founders-circle` and `steward-circle` only | No; 1.2.0 never reads it, so admin access follows each account's own role again |
| `0321_agents_in_the_village.sql` | A column on `users` marking agent accounts, three tables for the connector sign-in and what an agent did, and `sera` added to `sera_person_links`.`how` | No; 1.2.0 ignores them |

**Deciding together**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0330_a_member_gathers_changes.sql` | Three tables: change requests, the changes in each, and their notes | No; 1.2.0 ignores them |
| `0334_a_quiet_vote_is_asked_again.sql` | Two columns on `ballots`: the ballot a re-run follows, and a switch for the quorum fallback, off by default | No; 1.2.0 ignores them |
| `0379_proposed_changes.sql` | Two tables: a titled group of proposed changes, and each change with what was proposed, the person's edits and what was accepted | No; 1.2.0 ignores them |

**Funding Rounds, Living Places, the Canvas and the investor path**

| File in `drizzle/` | What it adds | Undone by going back? |
|---|---|---|
| `0338_the_village_chooses_which_quests_to_fund.sql` | Seven tables: pots, their receipts, rounds, ideas, marks, earmarks, and `interaction_events` | No; 1.2.0 ignores them |
| `0348_a_backer_pledges_to_a_quest.sql` | A table of pledges to a proposed quest | No; 1.2.0 ignores it |
| `0349_investor_path_invitations_and_milestones.sql` | Six tables for what a village offers, who raised a hand, what a person said yes to, and when a home or parcel changed hands, with no amount in any of them. Two badge rows, `homeowner` and `neighbour`, in `badges`. A village that already has a badge with either id keeps its own | No; the badge rows stay |
| `0354_every_place_is_a_living_invitation.sql` | Six tables: places, their zones, stage changes, permits, links and steward claims | No; 1.2.0 ignores them |
| `0356_a_quest_says_what_it_asks_of_the_body.sql` | Three tables: what a quest asks of the body, each member's age band, and the slots of a claim | No; 1.2.0 ignores them |
| `0357_a_village_reads_its_canvas.sql` | A table of every reading of a canvas block, never rewritten | No; 1.2.0 ignores it |
| `0358_a_canvas_answer_can_be_proposed.sql` | Two tables: suggestions for a block's answer, and the Decision Matrix rows | No; 1.2.0 ignores them |
| `0359_a_member_keeps_a_notebook.sql` | Three tables: a member's documents, the files kept whole, and the canvas resources picked | No; 1.2.0 ignores them |

**Once at boot, outside `drizzle/`.** The first time 1.3.0 starts, the server
also makes these changes in its own code, each one once. Some of them do
change what you have:

| Change | What it does | Undone by going back? |
|---|---|---|
| The Base RPC endpoint | With a usable `VILLAGE_SECRETS_KEY`, a dedicated endpoint stored in the `tokens.base_rpc_url` setting is sealed into Admin, Integrations, and the old setting is cleared. Amendment-ledger lines that recorded the key keep the address with the key removed. With no usable key nothing moves | **No.** 1.2.0 reads the cleared setting and uses the public Base node until the endpoint is typed in again |
| Finished erasures | Every member already erased is given the erasure steps added since their sweep ran: their agent token, open invite link, places at gatherings, a vouch for somebody still waiting, a group they owned, a voice handed to them, and an old tombstone's public handle | **No** |
| Power group keys | The seeded Treasury group gets `cash.pay`, `moon.approve_own`, `role.pay` and `pot.steward`, the founders' and stewards' groups get `moon.approve_alone`, and the Steward Circle gets `org.seat`, `org.decide` and `proposal.decide`. A village without those groups gets nothing. `power.assign` is given to no existing village | **No.** The keys stay on the groups |
| Redemption ceilings | A redemption ceiling stored as 0, which meant no ceiling, becomes blank, which is still no ceiling. From now on 0 means zero | **No.** 1.2.0 reads the blank as no ceiling |
| Gratitude's words | Two retired phrases the platform wrote itself ("Earn Gratitude for contributions", "Gratitude Economy") are swapped, character for character, for "See what each quest pays" and "Village Economy". A sentence a person wrote is never touched | **No** |
| An established village's words | A village that already holds page words of its own keeps the path and stage, How We Govern and Circles words it shows today, written into its stored content. A village that used the first Command Centre plan keeps that plan as its own | Harmless either way: these are the words and the plan it already shows |
| The address book and paths | Fills the new Comms tables from members' accounts, form submissions and housing requests, and records who is already on a path. Sends nothing and grants nothing | No; 1.2.0 ignores them |
| Season goal ids | Gives each link 0298 made by words the id those words derive, on tables this release made | No; 1.2.0 ignores them |
| Earned Equity's rules | Each of the three Earned Equity rules that is off and has no change queued is queued to go on from the next cycle, with its amount blank. A rule the village already switched on is left alone | **No.** The queued change stays |

**What the village keeps from now on:** every email it sends is recorded, with
its words, for 18 months by default (`comms.retention_months`). A password
link's words are never stored, and erasing a member clears theirs at once.

The release workflow runs `node scripts/check-migration-compat.mjs --base
v1.2.0` against a populated 1.2.0 database before the image is published.
Take the backup in `docs/UPGRADING.md` anyway.

### For operators

- **The image moved.** `release.yml` publishes to
  `ghcr.io/regen-civics/village-os` from 1.3.0 on, so it can only run from the
  transferred repository. The first publish creates the package under the
  organisation; check it is public with the `curl` in `ops/RELEASES.md`.
- **The pinned `VILLAGE_OS_RELEASE` changes with the version.** The
  regencivics.earth card moves `VILLAGE_OS_RELEASE` from `"1.2.0"` to
  `"1.3.0"` and `VILLAGE_OS_RELEASE_COMMIT` to the commit `v1.3.0` points at;
  the release job prints both (`docs/RELEASING.md`, step 8). For this release
  only, the card's `VILLAGE_OS_REPO_URL` and its setup prompt's raw address
  also change owner, from `Rieki777` to `ReGen-Civics`. Anyone else who pins
  `VILLAGE_OS_RELEASE` moves it the same way, because that number picks the
  starter kit, the guide and the prompt.
- `release.yml` refuses a tag whose `docker-compose.yml` starts a different
  image, because the starter kit carries that file.
  `scripts/setup-prompt-contract.test.mjs` holds the setup prompt's single
  `---` line, which the card's copy button depends on.
- The fleet ledger's home is `ReGen-Civics/village-os-ops`.
- A nightly rehearsal (`.github/workflows/rehearsal.yml`) has five people walk
  the joining path against a throwaway server. It holds no secrets and needs
  GitHub Actions enabled on the repository. `ci.yml` also gains a design-rule
  step and a larger total budget for the built files.
- **A migration statement waits at most `MIGRATION_LOCK_WAIT_SECONDS` (10)
  for its table** and is retried a bounded number of times in the same boot,
  then the boot fails naming the file and the statement, and the next boot
  resumes there (`server/db/migrate.ts`). A lock timeout in a deploy log means
  retry the deploy. Never edit the SQL.
- `scripts/check-migration-sql.mjs` refuses a SQL function no migration has
  run on production, after 0298's `SHA1()` passed every gate and failed a
  deploy. 0298 was shortened on `main` after that and its backfill moved to
  boot; an instance that ran its first six statements resumes it without
  replaying anything (`server/db/migrateShrink.test.ts`). A village on a
  tagged release never ran it.

---

## 1.2.0 (2026-10-03)

**The release that makes a village yours to run.** Village OS is now public,
free and open source, with a setup path anybody can follow on their own
computer or hosting provider, and a new village starts clean instead of
wearing the first village's story.

This is a large release: more than 230 changes on `main` and 60 database
changes since 1.1.0. Read `docs/UPGRADING.md` before you move, take the backup it describes,
and move from 1.1.0 straight to 1.2.0.

### What changed for your village

**Running it yourself**

- **The platform has a name: Village OS.** `/api/platform/info` reports it as
  `product`, and reports the true version, 1.2.0. (Its `platform` field keeps
  its old value on purpose: other villages and the hub match it exactly.)
- **One computer is enough.** `docker-compose.yml` runs the village and its
  MySQL database together, with a volume for uploads. `START_HERE.md` walks
  through it, and `node scripts/fork-init.mjs --compose` writes every setting
  and secret for you.
- **A starter kit on every release page**: the guide, the setup prompt for
  your own AI assistant, the compose file, the settings template and the setup
  script, packaged from the release itself.
- **An AI assistant has one rule.** `AGENTS.md` is its front door: it explains
  each step and runs a command only after you say yes, and secrets never pass
  through it. `fork-init` no longer prints your founder password; you read it
  from `.env` yourself.
- **Claim your village from a phone.** Open `/claim`, type the one-time
  password, set your own. No shell, no curl.
- **A second way to sign in,** with Google, and `FOUNDER_EMAILS` settles the
  founder role on sign-in.
- **Members arrive by invitation.** A member who may vouch makes a one-use
  link from their profile, valid for fourteen days. Anybody else can ask to
  join.

**A new village starts clean**

- **The first village's own story pages are off in every new village**: its
  four journey pages, master plan, team, housing, visit and membership forms,
  rights pages and build history. "/" shows a plain welcome page with your
  village's own name, and the menus, footer and sitemap carry no links to
  them. A village that already served them keeps them (see the data note).
- **Neutral legal and membership wording to start from,** with places for
  your village's name, legal entity, data controller and contact, in
  `server/seeds/templates/`. Nothing applies it for you.
- **Your currency is yours to set.** It no longer defaults to another
  village's, and the Launch Plan asks for it. It asks for your timezone too,
  which still starts on the first village's clock until you choose one.
- **A new village gets artwork made from its own name,** and names its own
  cast: the word for the people who run it (Catalyst by default), and its own
  archetypes.

**Deciding together**

- Proposals from inside and outside the village, delegation that a member
  accepts, terms on every seat, a steward's veto that carries a reason, and a
  village that can hold a power itself so that giving it back is a vote.
- A launch is a proposal that names its stewards, and a village says what it
  is for before it launches.

**Value and work**

- **Every village was losing the first payout of its life.** Fixed. It does
  not recover payouts already missed.
- **Seats pay Village Credits by default,** and Village Credits count in
  hundredths.
- A member can redeem what they hold, a circle can hold its own treasury with
  two caps, and a member is vouched into membership.
- **Two people editing the same list no longer erase each other.**

**Place and people**

- A village can say where its land is, and the Living Map draws its own
  ground. Land parcels, places, photographs.
- A member can open a venture, find their own reservation, say how they are,
  and carry a portrait. Training records what was completed, and a module can
  be marked mandatory.
- Erasure goes further and records how far it got, and a failed update shows a
  page that explains itself instead of a blank error.
- **A Journal module**, off until a village turns it on: a member answers good
  questions in their own words, morning and evening, with a weekly team pulse
  and a kind road for feedback that would otherwise go unsaid.

### What you must do

- **Read `docs/UPGRADING.md`, then take the backup it describes.** This
  release changes your database.
- **Set `FOUNDER_EMAILS`** if your village uses Google sign-in.
- **Check your village's currency and timezone** in the Launch Plan
  (`/journey-to-launch`) after upgrading. A village that never set its
  currency was reading another village's, and now reads blank until it
  chooses.

### Does it touch your data

**Yes. 60 database changes**, applied by the village itself as the new version
starts, before it answers anyone. Almost all of them add tables and columns.
A few correct values that were wrong, and those corrections stay if you go
back to 1.1.0:

| Change | What it does | Undone by going back? |
|---|---|---|
| Ownership token rename | Corrects the token's name and identifier | **No** |
| Seat payouts | Switches the Gratitude payout default off for seats | **No** |
| Brochure pages | Writes `brochure-pages: on` in a database that already has members, so an existing village keeps its story pages. A new, empty database gets nothing, which means off | Harmless either way |

Going back works. Before anything is published, the release workflow applies
every one of them to a populated 1.1.0 database and confirms that every table,
column, type and constraint 1.1.0 needs is still there
(`node scripts/check-migration-compat.mjs --base v1.1.0`). It passed on
2026-10-02, and the tag runs it again before the image is published. Take the
backup anyway.

### For operators

- **The repository is public**, and the internal coordination notes that
  were in it moved to a private operations repository.
  `scripts/check-public-tree.mjs` now fails CI on internal notes, Railway
  hosts and ids, key paths, private keys and home-folder paths.
- The release workflow checks that the tag, `package.json` and
  `PLATFORM_VERSION` agree before it builds, and publishes the GitHub release
  with the starter kit, built with `git archive` from the tag.
- `.github/workflows/selfhost-smoke.yml` walks the compose path from a clean
  checkout on every change to it: boot, migrations, `/claim`, a founder
  account, a restart, and a backup and restore with the exact commands in
  `START_HERE.md`. Run it by hand with a published image to prove a release
  pulls and boots.
- The encrypted database backup must run from a private repository. On a
  public one, anybody can download the artifacts and read the logs.

---

## 1.1.0 (2026-08-31)

The first release you can name and pin.

### What you must do

Nothing. This is the first packaged release. If you are standing a village up
for the first time, `docs/PROVISIONING.md` is the walkthrough.

### Does it touch your data

No. 1.1.0 is the starting point, so there is nothing to migrate from.

### What changed for your village

Before this, there was one way to run a village: deploy whatever was newest
in the source repository at that moment. Two villages deployed on different
days were running different software, and neither could say which. From here
on, each release is packaged once, proved to start before it is published,
and kept available under its own number for as long as anyone needs it.

- **A version number.** Your village runs 1.1.0. Its `/health` page reports
  the exact commit inside that release, so the version and the running
  software can always be checked against each other.
- **An image published for anyone to pull.**
  `ghcr.io/rieki777/village-os:1.1.0`. The package is open by ruling, so a
  village that hosts itself needs no account, no invitation to the source
  repository, and no access token to run it. `ops/RELEASES.md` has the one
  setting that has to be flipped by hand the first time, and the one command
  that tells you whether it has been.
- **A release that was started before it was published.** Every release is
  built, started against an empty database, and asked to serve three real
  pages of the village. A release that cannot do all three is never
  published, so a broken build stops at the workshop door instead of
  reaching thirteen villages.
- **A way to hold still.** A village can stay on the version it is on while
  the rest of the fleet moves. `ops/RELEASES.md` has the two ways to do
  that, one for ReGen-hosted villages and one for self-hosted ones.
- **A shutdown that finishes what it started.** The image runs the server
  under a small supervisor so that a restart asks the server to stop and
  waits for it, rather than cutting it off mid-request.

### What is inside 1.1.0

This is the first packaged release, so the image carries everything the
platform has grown so far. The number is 1.1.0 rather than 1.0.0 because the
platform has been announcing itself as 1.1.0 to other villages for a while
already, on three of its own endpoints. Starting the tags at 1.0.0 would have
meant two different answers to "which version is this", which is the exact
confusion version numbers exist to prevent.

The 1.1.0 contract, which is what other villages and the hub read, adds three
public documents to what 1.0.0 offered:

- `/.well-known/village.json`, the discovery document.
- `/api/public/org.json`, the org structure as data.
- `/org/**.md`, the same structure as readable pages.

Nothing that another village already read changed shape, so a peer written
against 1.0.0 keeps working.

### For operators

- `Dockerfile` at the repository root builds the image. It re-derives the
  server's real runtime dependency list from the built bundle on every build
  and fails if any of it is unresolvable, so the list cannot go stale.
- `.github/workflows/release.yml` publishes it. Pushing an annotated tag
  `v1.1.0` cuts release 1.1.0. The workflow refuses to publish any commit
  that has not already passed the full test suite.
- `railway.toml` now carries a health check, so a deployment that cannot
  serve `/health` is marked failed and the previous deployment keeps serving.
  The timeout is 900 seconds because a first boot applies every migration
  before it listens, which was measured at 228 seconds against a cold
  database.
- `ops/roll.mjs` rolls a release across the fleet in ring order and halts at
  the first village that does not come back healthy. `ops/README.md` has the
  full procedure.
