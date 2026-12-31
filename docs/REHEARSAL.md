# The nightly rehearsal

Every night, five made-up people walk the whole joining path and the founder reviews an agent's proposed changes, on a freshly built server with an
empty scratch database. Each walks once on a phone (390px) and once on a desktop (1280px). The run
keeps a screenshot of every page they reach, captures every email the village sends them, and
compares tonight's screenshots with the last complete run's.

It answers one question each morning: **could a person get all the way through on main last night,
and how did it look and feel on each screen?**

Code: `scripts/rehearsal/`. Workflow: `.github/workflows/rehearsal.yml`. (This is unrelated to the
comms module's "rehearsal inbox", which is a mode for real email.)

## The six people

| id | who | what they do |
|---|---|---|
| `neighbour` | A Spanish-speaking neighbour, sent a link on a messaging app (`es-CR`) | Taps an old link to one role first: its page says kindly that the role is not there and names the roles open now, and its one door takes her to them. Then a broken link lands her on the 404, whose one door takes her home. Then she reads /roles, picks the Land Steward, fills the open proposal form, sends it, opens the confirm link from her email, reads her status page. |
| `professional` | A professional from the newsletter (`en-GB`) | Arrives on /steward, finds a role, opens the Finance Steward's card on the founding team and reads its five tabs (The role, Deliverables, How we co-create, The path in, You and compensation), comes back to the role by its own link, proposes from there with two terms to talk about, confirms, reads the status page. |
| `member` | An existing member | Reads the season page, where the village's goals are drawn as the commons with moss in the one reached. Opens the member's door (/role-proposals/new), answers each step, adds a seasonal goal when asked, submits for next season and confirms. |
| `steward` | The steward who decides | Opens the professional's proposal, invites them to the conversations (our review comes first), offers different terms (allowance and bonus), saves the revision, then adopts. Checks the applicant was emailed each time. Then answers the neighbour's application with the not-invited letter and checks it went. |
| `holder` | The professional again, adopted | Opens the invitation, makes an account, aligns with confidentiality and the terms, checks with the server that nothing still waits before the role starts, reads the profile, and finds our first 14 days there as a strip of days (the village's onboarding path, seeded through Admin). Finds her light on the map off on her settings, turns it on (checked with the server), and reads the circles map, whose today card names circles and never people. |
| `reviewer` | The founder, on the review page | An agent proposes a batch of three changes through the connector (a page, a role card, an FAQ). The founder opens `/admin/proposals`, edits the role's aim in place, selects the batch, accepts it, and the card and the lessons read show the edit. |
| `stranger` | Somebody sent a link, signed out, in Spanish, on a small phone (390 by 664 only) | The village keeps a portal entrance with a film behind it, for this walk alone. Opens `/quests` and one role's own address. On both, "Come in" must be whole and clear of the tab bar and lead to the name field; on the role's, the entrance says that role is just inside. The village is then put back as it was. |

They run in that order at 390, then again at 1280, because each depends on the one before (the
steward decides the professional's proposal, and the holder is that person adopted). Each width
uses its own people and its own email addresses, and the roles proposed for have two seats so both
adoptions land in an open seat.

The village is invented: "Example Village", four roles, three circles, one season, a
confidentiality agreement, and the two "before your role starts" dials turned on. It is built
through the founder's own routes in `scripts/rehearsal/seed.mjs`. Nothing in it names a real
village or person, and every address is on `example.test`.

## It never touches production

- The base URL must be `localhost`, `127.0.0.1` or `::1`, or the run refuses to start.
- The database must be a schema on a loopback MySQL whose name starts with `village_rehearsal`.
  The run drops and recreates it, so any other name is refused.
- Mail goes to the repository's fake Resend (`server/testkit/fakeResend.ts`). The AI endpoint is
  a stub that answers every call with the same canned draft.
- Every browser request that leaves loopback is aborted and listed in the run's `<run>/walks.json`.

`node --test scripts/rehearsal/rehearsal.test.mjs` holds the two refusals and the screenshot diff
to their word.

## Run it against MariaDB

The nightly run uses MySQL. A local MariaDB needs `SET GLOBAL character_set_server='utf8mb4'` first.

`SET GLOBAL` changes a server other lanes share, and each run drops and rebuilds a schema. On a machine where lanes
share one MariaDB, start a private one instead: `mariadb-install-db` into an empty folder with its own `--port`, run
`mariadbd` on it with `--character-set-server=utf8mb4`, and point `REHEARSAL_DB_SERVER` at it.

MariaDB has no JSON cast, so server SQL writes a JSON value with `JSON_EXTRACT(?, '$')` and never with
`CAST(? AS JSON)`. `server/noJsonCastInSql.test.ts` fails on a cast to JSON in any SQL string under `server/` and
in any `drizzle/*.sql` statement. Until 28 Nov 2026 the two counter-offer writes and the together write used the
cast, and the steward's "offer different terms" act answered 500 here. Those three routes were walked on MariaDB
12.3.2 with the fix; the whole rehearsal has not been walked on MariaDB since, so MySQL is still the engine it is
checked on.

## Run it locally

You need the built server, the docker MySQL on 3306, and a folder holding Playwright and axe-core.
They are tools of the rehearsal alone, so they stay out of `package.json`:

```
mkdir -p ../rehearsal-deps && cd ../rehearsal-deps
echo '{"name":"rehearsal-deps","private":true}' > package.json
npm install playwright@1.63.0 axe-core@4.10.2
npx playwright install chromium
cd -

pnpm build
REHEARSAL_DEPS=../rehearsal-deps node --import tsx scripts/rehearsal/run.mjs
```

It takes about five minutes. Useful options:

- `--width 390` or `--width 1280`: walk one width only.
- `--only neighbour,professional`: walk only these people (the steward needs the professional,
  and the holder needs both).
- `--keep`: leave the server and its seeded village up afterwards, to look around. The founder's
  token is written to the seed file in the run folder.
- `--baseline <dir>`: compare with these screenshots. By default a run compares with the latest
  complete run in `.rehearsal/runs/`.
- `--save-baseline <dir>`: copy this run's screenshots there, only when the run passed.
- `--entrance`: keep the portal entrance on. The neighbour and the professional come in through it (the form, the
  keep-in-touch question, a short look, the emailed code); the others are signed in and never meet it.

| variable | default | what it is |
|---|---|---|
| `REHEARSAL_DEPS` | none (tries a plain import) | the folder with `node_modules/playwright` and `node_modules/axe-core` |
| `REHEARSAL_DB_SERVER` | `mysql://root:ci-test@127.0.0.1:3306` | the MySQL server, without a schema |
| `REHEARSAL_SCHEMA` | `village_rehearsal` | the scratch schema, dropped and recreated each run |
| `REHEARSAL_PORT` | `5871` | the server's port |
| `REHEARSAL_BASE_URL` | `http://localhost:<port>` | the address the browsers use; must be loopback |

Two lanes rehearsing on one machine each need their own `REHEARSAL_PORT` and `REHEARSAL_SCHEMA`.

## Read a run

Each run is a folder under `.rehearsal/runs/<time>/` (in CI, the `rehearsal-<run id>` artifact):

- `<run>/summary.md`: start here. In CI it is also the run's summary page.
- `shots/`: one full-page screenshot per page reached, named `<person>-<phone|desktop>-<page>.png`.
  A failed act leaves a `FAILED-<act>` shot of where the person was stopped.
- `diff/`: for each screenshot that changed, the new page faded with the changed pixels in red.
- `<run>/emails.json`: every email sent, whole. `<run>/walks.json`: every act, page and check in detail.
  `<run>/summary.json`: the summary as data. `<run>/ai-calls.json`, `<run>/server.log`.

**What fails a run** is an act that did not complete: someone could not get through. The summary
names the person, the width and the act, and the exit code is 1 (2 when the rehearsal itself could
not start). A walk stops at its first failed act, because the rest depend on it. A walk that is still going
after five minutes is standing still: it fails by the name of the act or the page it stood at, and the next
person walks on in a browser of their own. After a whole-page picture the emulated touch screen is switched on
again and never off first, because switched off and on, a page stood still about once in fifty walks.

**The member's walk at 390, standing still at the page "first-step":** Chrome waits on a lock of its own as the tap ruler
first scrolls the list of roles to choose from. It is about one of these walks in seventy, and 664 walks made the way a
person goes, with no ruler and no pictures, never met it (23 Dec 2026). Nothing in the app is at fault: start the night
again.

**A control too small to press at 390 also fails the run.** Every control must give a finger 44px both ways
(`scripts/rehearsal/tapTargets.mjs`). What counts is what a finger reaches, not what is drawn: an unseen 44px box round a
small button counts, a label's whole row counts for its radio button, and a box that a parent clips or a neighbour covers
does not. The summary lists each one with the size it is drawn at and the size a finger gets. Two things are let off: a link
inside a running sentence, and the short named list `TAP_EXEMPT` in that file, where each entry says why. Fix the control
before you add to the list. The ruler measures a small page whose answers are known before anybody walks, so it cannot go
blind without stopping the run. What nobody meets on a walk is not measured: a page no walk opens, a closed panel or menu.
Where a look is there for one control, it names it (`meets`), and the run fails if that control leaves the page.

**Everything else is reported and fails nothing:**

- Console errors and failed requests, per person and width. Some are expected today (the password
  re-check before aligning answers 403 first, by design); read `<run>/walks.json` for which.
- Sideways scroll on any page.
- Axe violations: contrast, names, labels, landmarks and heading order.
- **An answer out of sight, at both widths:** after an act that sends something (a proposal, a letter, a form, a yes),
  the beginning of what the page says about it has to be on the screen without scrolling. The pictures are of the whole
  page and cannot show that it is not (`scripts/rehearsal/answers.mjs`).
- **Phone findings at 390:** sideways scroll, a control whose unseen 44px box lies over a neighbour (each
  reported once per walk, so the footer is not counted on every page), and a next act outside thumb
  reach: not kept on screen and not in the lower part of the first screen.
- **Desktop findings at 1280:** a journey page whose content spans under 600px with nothing beside
  it, which is a phone column stretched onto a desktop.
- Visual change: a screenshot whose pixels moved by more than 24 of 255 in any channel on more than
  0.5% of the page, or whose size changed. New and gone screenshots are listed too. Dates and ids
  move from night to night, so a small change on a page that shows them is expected; a large one
  is worth a look.

## When a page changes on purpose

The walks follow the pages as they are, with their labels and selectors. A pull request that
changes a page on purpose may stop a walk the next night. Update the act in
`scripts/rehearsal/personas.mjs` in the same pull request, and run the rehearsal locally for that
person before you push. The next complete run becomes the new baseline by itself.

Find things by what a person sees, a role and its name (`getByRole`), before a test id or a data attribute, so a small
redesign does not make a walk stale.

## In CI

`.github/workflows/rehearsal.yml` runs at 04:41 UTC every day and on demand (Actions, rehearsal,
Run workflow). It never runs on a pull request. It boots the same MySQL as `ci.yml`, builds, installs
Playwright and axe-core outside the repository at exact versions, restores the last complete run's
screenshots from the actions cache, rehearses, saves tonight's screenshots for tomorrow only when
the run passed, and uploads the run folder as an artifact kept for 14 days. A first run, or a run
after the cache expired, compares with nothing and says so.

## The launch rehearsal

A second, smaller rehearsal walks one thing: a whole launch. `scripts/rehearse-launch.mjs` takes a
throwaway village from set up to launched through the real routes of a freshly booted build, with
three founder accounts, and checks and writes down every step. Run it before a village holds its
launch vote, so the people holding the real one have read what each answer does.

```bash
pnpm build
node --import tsx scripts/rehearse-launch.mjs
```

It needs no browser. It takes about two minutes, most of it the migrations.

What it walks:

1. A founder sets the village up and clears the journey to launch.
2. The founder invites three people. Two are given the founder role and one stays a member.
3. The calendar is written with a founding season that has no end date and the next season queued.
4. By default the village is put in the state of one that was issuing before the launch vote
   existed. Its vote keeps the name Start the Game and never restarts issuance: the day it carries
   is the Game's birthday. `--first` rehearses a first launch, where the vote starts issuance.
5. The list of what the carry will change is read before the vote
   (`GET /api/admin/launch/carry-changes`).
6. A founder opens the vote and names who carries the steward role.
7. One yes, then a no that holds the vote, then a second yes that carries nothing while the no
   stands. The no is withdrawn by changing the answer, and that third yes carries the vote in the
   same request.
8. What the launch did: the launch on the record, the day issuance began unmoved, the season
   turned, the steward seated for the whole new season, Moon 1, the pay period unmoved, and one
   door tried from both sides.
9. A member takes up a role with tokens of its own. The server starts again with its jobs running,
   and the first moon's tokens reach them. Their time in the role is renewed inside that same moon
   and the job runs once more: the ledger holds one row for that person, role, moon and token.

The transcript goes to `.rehearsal/launch/<stamp>.md`, or wherever `--out` says. The exit code is 0
when every check held, 1 when any did not, and 2 when it could not start. `--keep` leaves the
scratch schema in place afterwards.

It never touches a real village, by the same two refusals as the nightly rehearsal
(`scripts/rehearsal/guard.mjs`): the server must be on this machine, and the database a scratch
schema on this machine whose name starts with `village_rehearsal`. It uses the MySQL that
`TEST_DATABASE_URL` in `.env` names, or `REHEARSAL_DB_SERVER`. It drops and recreates its schema
(`village_rehearsal_launch`) at the start, sends no mail and calls no AI.

GitHub runs it on every pull request that touches the launch and every night
(`.github/workflows/practice-launch.yml`), with a control that must fail. Run it by hand to read it.

## The roles rehearsal village (a village's real roles, walked by hand)

The nightly rehearsal walks an invented village. The roles rehearsal village holds a COPY of a real village's open
roles, so its whole hiring journey can be walked from both sides (the applicant's form, letters, status page and
profile; the reviewers' board, votes, comments, conversations, the circle's consent and the decision) without writing
to the live village or emailing anybody. On a live village an address may send three applications a day, a test
application shows to real reviewers, and every letter after the first goes to a real inbox.

```
pnpm build
node scripts/rehearsal/roles-snapshot.mjs --source https://<village host> --out roles-snapshot.json
node --import tsx scripts/rehearsal/roles-village.mjs --snapshot roles-snapshot.json
```

- `roles-snapshot.mjs` makes GET requests only, signed out: `/api/org`, `/api/org/founding-team`,
  `/api/open-proposals/form` and each role's `/api/org/role-card/:id`, once in English and once with
  `x-village-locale: es`. A village with a portal entrance refuses a stranger, and entering would write a visitor
  record there, so the script never enters: give it `ROLES_SOURCE_PASS` (the village's entrance pass) or
  `ROLES_SOURCE_COOKIE` (a `vos_portal=` cookie from a browser that has entered), or build the same file another
  read-only way.
- `roles-village.mjs` boots the built server on the scratch schema `village_rehearsal_roles` (the MySQL of
  `TEST_DATABASE_URL`, or `REHEARSAL_DB_SERVER`), port 5872, and seeds it through the founder's own routes: the
  circles, every role with its words, card parameters (recruiting, coming soon, conversations and interviewers) and
  sections, the village's card and pay words, and the village's approved Spanish, laid by matching English to Spanish
  (`spanishMatch.mjs`). Test people hold every role a card's conversations name and the Anchor Circle's roles; one is
  the admin. `<out>/village.json` names them with their passwords and tokens (default out: `.rehearsal/roles-village`).
  The server stays up until Ctrl-C.
- **Mail is captured, never sent.** Every email lands in `<out>/outbox/` as JSON and HTML, with its language and the
  server's own name for it (`comms_messages.origin`), listed newest first in an index page beside them.
- **The letters preview**: `--letters` (or `node --import tsx scripts/rehearsal/letters.mjs <out>` against a village
  that is up) walks made-up applicants through the server's own routes, in English and in Spanish, and writes
  `<out>/letters/index.html`: confirmation, status link, first reply, the invitation to book, each conversation,
  references, the circle, different terms, the decision, not invited, a decline after the invitation, withdrawal, a
  person's own letter, an early proposal and the waitlist. A step the server refused is listed in red with its answer.
- **The walk with screenshots**: with the village up, `node --import tsx scripts/rehearsal/roles-walk.mjs <out>`
  (`--lang en` or `es`; `REHEARSAL_DEPS` names the Playwright folder) turns the portal entrance on as a live village
  keeps it and walks one applicant per language from the entrance (typing the emailed code from the outbox) through
  /roles, the card, the six-step form, the confirm link, the status page at every stage, the visitor profile, the
  invitation and the seated member's profile, at 1440 and 390. At each stage it photographs the proposal's page as
  each interviewer and the admin read it, after votes, comments, conversations, the circle's consent, different
  terms and the decision. `<out>/walk/index.html` lays the pictures out, and a JSON record beside it keeps each page's heading,
  console errors and failed requests.
