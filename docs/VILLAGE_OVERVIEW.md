# The village, explained

Date: 2026-08-03. Sections 6 and 9, and the image line in section 7, were checked against the code
on the main branch and corrected on 2026-12-23. The other sections are as written in August and
have not been checked since.
Audience: humans deciding whether to run one, and machines deciding how to talk to one.
Companion docs: `ARCHITECTURE.md` (as-built detail), `MAIA_BRAIN_SPEC.md` (the assistant),
`COORDINATION_SUBSTRATE.md` (where this is going), `FORK_RUNBOOK.md` (how to stand one up).

If you read one section, read section 1. If you are a machine, skip to section 6.

---

## 1. What this is, in one page

A **village** is one running instance of this platform: one Node process, one MySQL
database, one domain. A community runs the published image and owns it; it forks
the repo only if it means to change the code. There is
no central server every village depends on, no shared user table, and no account
anyone must create to participate in the network.

The instance is not a website with a database behind it. **The instance IS the
backend**: the coordination record for a real place. Who is here, what work needs
doing, who decided what, what was contributed, what that was worth, and what the
community said it is for.

Five things the village keeps, and everything else is arrangement:

| | |
|---|---|
| **People** | members, their stage, what they can do |
| **Structure** | circles (domains of work) and the roles inside them |
| **Work** | quests: posted, claimed, done, consented to |
| **Recognition** | gratitude sent between people, settled per lunar cycle |
| **Value** | a double-entry ledger whose balances sum to zero, per token |

Around that sit the **modules**, four of which are core and always on
(quests, gratitude, progression, profiles). Every other one ships **off** and
a village turns on only what it will use: the map, a forum, messaging, events,
stays, a library, an exchange, governance and the rest. `MODULES.md` lists every
one.

And a guide, **Maia**, who reads the village and helps run it. She is section 5.

---

## 2. The loop the whole thing exists to run

Someone arrives. They find a path. They do something useful. A human consents to
it. Recognition follows the work. They do more.

Every design decision below serves that loop, so the loop is the thing to argue
with if you disagree with one of them.

Two properties of the loop are unusual and deliberate:

**Consent is a human act.** Quest credit lands only after the people involved
agree it should. No job, no scheduler, and no assistant can release value. The
gratitude cycle closes because a person closed it.

**Recognition is a signal, and value is separate.** Gratitude sent between members
does not move tokens. At each lunar cycle close, a pool is split in proportion to
the recognition received. The village sets the pool size; the community's
appreciation decides where it flows. That separation is what keeps appreciation
from becoming a price.

---

## 3. How a village is shaped

Five planes. Knowing which one a change belongs to is most of understanding the
system.

| Plane | Holds | Where |
|---|---|---|
| 1. **Behaviour** | how much, how often, which mode | `shared/gameVariables.ts`, DB stores only changed values |
| 2. **Identity** | names, images, personas, copy | the `brand` document, via the Setup Wizard |
| 3. **Modules** | which parts of the game exist, and their lifecycle | `module_settings` |
| 4. **Documents** | keyed JSON: launch state, email config, content | `app_config` |
| 5. **Secrets** | integration credentials | write-only, masked on read |

A **module lifecycle** is `off | preview | members | public`. Absent means off.
Dependencies are enforced, and a module cannot be switched off while value is
outstanding inside it: settle first.

**One capability gate** decides what anyone may do, and it is evaluated in a fixed
order: admin, then a warning badge's deny, then role, then badge grant, then
progression stage. A deny beats a role. Nothing is gated anywhere else, which is
why there is exactly one place to read when a permission surprises you.

---

## 4. What a village keeps, and what it never does

The rules below are enforced mechanically, asserted at boot, or both. They are the
reason a village's numbers mean something, and they do not bend for a feature.

- **Conservation.** For every token, balances across all accounts sum to zero. The
  server refuses to boot if that is ever false.
- **Fiat flows in only.** Tokens are never sold for money. The exchange is
  buy-only, so the extraction door does not exist to be walked through.
- **Caps fail closed.** Zero means zero, never unlimited.
- **Land is described, never tokenized.** The platform can record tenure and has
  no path to transfer it.
- **Settlement is human.** A scheduler may prepare, and only a person releases.
- **Nothing about a member leaves the village.** Not to peers, not to the platform
  team, not through the feedback relay, which sends content and never who wrote it.

---

## 5. Maia: the guide

Maia reads two brains and writes nothing directly.

**The shared brain** ships with the platform and is identical in every village:
distilled practitioner literature (sociocracy, governance, conflict, membership,
legal structures) plus the contracts for the modules that have one. It is counsel.

**The village brain** lives inside one village and never leaves it. Two shelves:

- **The brief**: what this village is for. Its aims, its land, its people, the
  work that has to happen, how decisions get made, its red lines. Seeded from the
  application, completed in conversation, confirmed section by section.
- **The record**: what has happened since. Call syntheses, decisions, closed
  cycles, and the questions members asked that nothing could answer.

**One rule orders them**: what this village said about itself outranks the
literature, and what is live in the database outranks both on questions of fact.
She cites which one each recommendation came from.

She reads live state through **named readers**, never SQL. Each reader declares
the module it needs, the capability it needs, and its audience, and it is checked
against the same gate the HTTP routes use. A reader the asker cannot use is never
described to her, so she cannot offer it and then fail.

She writes **drafts**. A proposed role or circle lands in a queue with its
reasoning and the brief section it cites. A human edits and accepts, and accepting
runs the same code the admin form runs. If a proposed role asks for a power no
existing role has, that escalation is confirmed one item at a time in plain
language ("this role could hide forum posts"), and anything left unticked is
stripped from what gets created.

She is bounded on purpose: she recommends turning a module on and never turns one
on; she proposes the fewest roles that cover the stated aims and says so when a
village is being asked to hold more structure than it has people for.

---

## 6. Integrating with a village

This section is for another system or model that wants to read or act on a
village. **Everything here is HTTP and JSON over the village's own domain.** There
is no SDK and no central API. Each village answers for itself, so an assistant
has to be given the village's address. Below, `VILLAGE_ORIGIN` stands for it.

### 6.1 Public, no authentication

These need no sign-in. They are how a village is discovered and understood from
outside. A village can keep some of them closed, and each row says when.

| Endpoint | Gives you |
|---|---|
| `GET /.well-known/village.json` | **Start here.** The discovery root, signed: `protocol`, `instanceId`, name, tagline, location, platform version and build, the village's **public signing key**, which document types it `supports`, `links` to the documents it publishes, and each module the village runs with its lifecycle. A module that is off or in preview is left out |
| `GET /api/public/org.json` | The org chart: circles and roles, **signed**, with an `updatedAt`. It carries counts and never people. Answered only while the village publishes its structure, which means the map module at `public` and the variable `map.public_structure` on. Otherwise `404` |
| `GET /org/index.md` | The same org chart as linked Markdown with YAML frontmatter, for a human or a model that would rather read than parse. Answered on the same condition |
| `GET /api/game/mechanics` | The village's rules as data: its behaviour variables, each with its bounds, default, current value, who may change it, and when a change takes effect. Plus the constitution and which modules are running. A variable marked members-only is left out for a caller who is not signed in. Closed while the village keeps a visitor entrance (below) |
| `GET /api/platform/info` | The v0 handshake. Kept answering forever; prefer the well-known document |
| `GET /api/network/published` | Needs and offers this village has chosen to publish. Answered to a visitor only while the network module is at `public`, otherwise `404`. Closed while the village keeps a visitor entrance (below) |
| `GET /health` | Liveness, the running build marker, and the verdict. `200` with `status: "ok"` means the village answered a `SELECT 1` through its live pool; `503` with `status: "degraded"` and a `database.error` in plain words means it did not, and the village is up but cannot serve members. `uploads` is a volume gauge and never part of the verdict |
| `GET /api/agent/v1/skills` | The front door of the agent surface (6.2): the skills this village serves to a member's agent, each with its address, and the address of the OpenAPI document |
| `GET /api/agent/v1/skills/<name>/SKILL.md` | One skill as Markdown: what an agent may read and write there, and how |
| `GET /api/agent/v1/openapi.json` | The agent API as an OpenAPI document |
| `GET /.well-known/oauth-protected-resource` and `GET /.well-known/oauth-authorization-server` | The two documents an assistant reads to sign a member in to the connector (6.2) |

**A village may keep a visitor entrance.** It is one screen that asks a
visitor for their name and email before the pages behind it open. The variable
is `entrance.required`. It came in release 1.3.66 and is off unless a village
turns it on. While it is on, a read under `/api/` that the entrance does not
leave open answers `401` with `entrance_required` to a caller who has not
signed in or come through the entrance. Of the rows above, that closes
`GET /api/game/mechanics` and `GET /api/network/published`. The entrance
leaves every other row as it is.

**Branch on `supports`, never on version ordering.** A village that disabled a
module is differently shaped, not older, and semver cannot say that. `supports`
names the document types a village publishes. It does not name the agent
surface, which sits at the same paths on every village that has it. A `200`
from `GET /api/agent/v1/skills` shows the agent API, and a `200` from
`GET /.well-known/oauth-protected-resource` shows the connector.

**Verify signatures, do not trust the transport.** Published documents carry a
detached `proof` (`alg`, `kid`, `signedAt`, `signature`) and the matching public
key is in the well-known document, as both base64url and PEM. That matters
because a cached or relayed copy has no TLS connection to vouch for it: the
signature is what survives being handed around.

Where a village keeps no entrance, `GET /api/game/mechanics` remains the most
useful single call for deciding what kind of village this is, in numbers,
without asking anyone.

### 6.2 Authenticated, as a member

The table in 6.1 lists what is built for an outside reader. A village answers
other reads without sign-in as well, such as the data behind the pages a
visitor can open and the signed report of module use that the discovery root
links to. An integration that acts for a person acts as a member, and the one
capability gate decides what that member may do. **An integration has exactly
the reach of the member it acts for**, which is the property that makes it
safe to grant.

A member reaches a village in two ways. A **session** comes from signing in on
the village's own pages. A **personal access token** is made by the member for
their own agent, and it opens the agent surface further down.

With a session, the most useful endpoint for a model:

| Endpoint | Gives you |
|---|---|
| `GET /api/village/brain` | The village's own understanding, **as markdown**, audience-filtered, with an ETag. Add `?section=index` for the map of what is known and what is still blank, or `?section=<id>` for one part |

That endpoint exists because a markdown document is the most portable thing a
model can be handed. Each section carries frontmatter saying how far to trust it:

```markdown
---
section: work
status: confirmed
source: session0
audience: admin
confirmed_by: usr-1782864000000-4c9a1e
updated_at: 2026-08-14T09:22:00.000Z
---
# What has to happen here

Water lines get walked every Monday...
```

`status: proposed` means a human has not confirmed it yet. Treat a proposed
section as a draft and say so when you use it. `confirmed_by` is the account
id of whoever confirmed it, and the line is left out until somebody has.

#### The agent surface: `/api/agent/v1`

This is what a member's own agent or assistant uses. A village serves it at
`VILLAGE_ORIGIN/api/agent/v1`. There is no central endpoint and no shared
sign-in. It has two parts that share one kind of token: the agent API, which is
plain HTTP and JSON, and the connector, which is a remote MCP server. MCP is
the Model Context Protocol, which AI assistants use to reach tools.

**The token.** A member makes one at `/nest` in their own village, a page open
to every member since release 1.4.64, with a door to it in profile settings.
They name it and choose its scopes, which say what the agent may do. The value
begins `vat_`, is shown once, and travels as `Authorization: Bearer vat_...`.
A token made for an agent is honoured under `/api/agent/v1` and nowhere else.
**A token only narrows what its holder can already do.** Each call runs the
member's own route through the member's own gates, so an agent reads what the
member reads and no more. By default such a token lasts 90 days, and the
longest is 365. It ends sooner when the member revokes it, sets a new
password, or has their sessions ended by an admin. A member can make 5 tokens
a day and hold 10 live ones. One other kind of token exists: a read-only one
for the people a village asks to test its pages. It follows its own rules and
is not described here.

**The agent API.** Each route needs a token that carries its scope.

| Endpoint | Scope | Gives you |
|---|---|---|
| `GET /api/agent/v1/calendar` and `GET /api/agent/v1/calendar/<id>` | `calendar.read` | The village calendar as the member sees it, and one gathering |
| `GET /api/agent/v1/directory` and `GET /api/agent/v1/directory/search` | `directory.read` | The circles and roles as the member sees them, and a search for members by name or handle |
| `GET /api/agent/v1/me` and `GET /api/agent/v1/me/rsvps` | `me.read` | The member's own profile, and the gatherings they have answered |
| `POST /api/agent/v1/events/<id>/rsvp` | `rsvp.write` | Answers a gathering for the member, in two calls |
| `GET /api/agent/v1/map` and `POST /api/agent/v1/map/draft` | `map.draft` | For a member who may edit the map: the brief for drafting it, then a drafted map kept as the member's own draft, in two calls. It never publishes |

The calendar routes, the member's answered gatherings, the RSVP, the member
search and the two map routes answer `404` while their module is off, as they
do on the web. While a module is in preview, they answer an admin's token and
give every other token the same `404`. The OpenAPI document describes each
route. It is kept by hand, so where it and the code disagree, the code is
right. It also lists `POST /api/agent/v1/intents`, which is closed and writes
nothing today.

**The connector.** A remote MCP server at `POST /api/agent/v1/mcp`, in the
software since release 1.3.0. The transport is Streamable HTTP with no session
and no stream: one JSON-RPC message in, one JSON answer out, and `GET` and
`DELETE` answer `405`. It offers tools and nothing else, through `initialize`,
`ping`, `tools/list` and `tools/call`. `tools/list` shows only the tools the
token's scopes open. A tool whose module the village has not turned on still
lists, and says so when called. The list of tools is generated from the code:
read it in `docs/registry/tools.json` in the repository, and trust no count
typed by hand. That file follows the newest code, which can be ahead of the
release a village runs. A village's own `tools/list` shows what that village
has, for the scopes the token carries.

**Signing an assistant in.** A client that sends a header uses a token from
`/nest`. A client that signs in by itself is given the connector's address,
`VILLAGE_ORIGIN/api/agent/v1/mcp`, and no token. The member copies that
address from `/nest`, which also lists the steps for Claude, and adds it in
their assistant. A `POST` to the connector with no token answers `401`, and
its `WWW-Authenticate` header names `/.well-known/oauth-protected-resource`.
That document and `/.well-known/oauth-authorization-server` say where to go
next. The client registers itself at `POST /api/agent/v1/oauth/register`, with
a return address that is `https`, or `http` on localhost. The member signs in
on the village's own page, `/oauth/authorize`, and chooses what the assistant
may do. The client then exchanges the code at
`POST /api/agent/v1/oauth/token`. PKCE with S256 is required. Clients are
public, so no secret is issued. A code works once, within ten minutes. What
comes back is an ordinary `vat_` token that the member can revoke at `/nest`.
This sign-in was built for Claude's custom connectors, and the repository's
tests walk it with that client's return address.

**A write takes two calls.** The first writes nothing. It answers with an
`echo` of exactly what would be written and a `confirmToken`. The agent shows
the echo to the member and, after their yes, sends the same request again with
the token. The token lasts ten minutes and works once. If what would be written
changed in between, nothing is written. The skills give the exact fields. They
are kept by hand, like the OpenAPI document, so where a skill and the code
disagree, the code is right.

A village can check a token. It cannot check that an agent asked its member
first. Some writes carry an approval, which is the agent's own statement of
who said yes and in what words. Such a write, made with a tool that only an
admin's token opens, also waits for the member who holds the token to press
Yes inside the village itself, on exactly what will be written.

These cases work another way.

- **Proposed changes.** The tool `propose_changes`, which only an admin's
  token opens, puts changes on the village's review page in one call. They
  wait there, and none takes effect until a person accepts it inside the
  village.
- **Moving an application on.** Since release 1.5.1 the tool
  `move_applications_on` files an ask in one call, and the member's own Yes
  inside the village makes the move. With the member's permission quoted from
  the chat, the agent makes the move in the two calls, and nothing is pressed
  inside the village.
- **Notes on a conversation.** Since release 1.5.1 the tool
  `add_conversation_notes` adds an agent's notes, or a transcript, to one
  conversation of an application. It needs the member's permission quoted
  from the chat and takes the two calls. Nothing is pressed inside the
  village.
- **An agent account.** This is an account a village gives to an agent of its
  own. It can hold a short list of tools that write at once. That list is
  fixed in the code and is itself the permission: these tools do not run the
  account's own routes. Each of those writes can be undone for 30 days, as
  long as nobody has changed it since.

**Limits to plan for.**

- A token may make 120 reads and 20 writes an hour. Each call counts, so a
  write that takes two calls spends two of the 20. The skills list, each skill
  and the OpenAPI document share 120 requests an hour for each address that
  asks. Registering a client is held to 20 an hour for each address, and
  exchanging a code to 60.
- The connector has no tool for the calendar, an RSVP, the member search or the
  map draft. Those live in the agent API, and the assistant sign-in does not
  offer their scopes. An assistant uses them through plain HTTP calls, with a
  token from `/nest`.
- A token from the assistant sign-in lasts 90 days, and there is no refresh
  token. After that the member signs in again.
- As shipped, no connector tool sends a recap or an invoice, takes one back,
  issues, approves or returns one, marks one paid, or reads or changes a pay
  route. A person presses those in the village. A recap is a member's account
  of what they delivered in a cycle. A pay route says how a member is paid,
  and holds their legal name and address.
- Every tool result passes through a filter that works on field names. It
  leaves out a field when a word in its name contains a money word from a
  fixed list, such as amount, total, currency, fee, pay, price, salary, bank
  or tax. Words that only look like money, such as payload and feedback, are
  on a second list and stay. The filter also leaves out a field whose name
  contains route, legal name, address, private detail or currencies. The rule
  is `isRedactedKey` in `server/lib/agentMcp.ts`. In the same file,
  `redactToolResult` leaves out two whole names as well (an invoice line's
  arithmetic and a payer's authority note), keeps five keys of an invoice
  block (its status, its status line, the day it is expected, the day it was
  paid and what stands in the way of sending it), leaves out the note on a
  returned recap when it is one the site composes with a figure, and takes
  what was proposed and what was accepted out of a lesson's record of a
  field's change when the field says pay or another amount.

### 6.3 The shape to follow if you build on this

Three rules the platform holds itself to, and which any integration should inherit:

1. **Read through named views, never raw SQL.** Every consent rule in this system
   lives in the application layer: module state, capabilities, warning-badge
   denies, and the line that keeps example fixtures out of anything that reads as
   fact. A query that goes around them is correct SQL and a wrong answer.
2. **Write through a draft.** Propose, let a human accept, and let the accept run
   the same code a person clicking the form would have run. An agent that writes
   directly is a liability a community accepts once.
3. **Say which actor you are.** Events carry `actor_kind` of `human`, `agent`,
   `system` or `peer`. The first time a village dislikes something an integration
   did, someone has to be able to name which one and revoke exactly that one.

### 6.4 Village to village

Villages federate by **pull, never push**. Each publishes a plain JSON document;
each chooses which peers to read; a scheduled sync caches what it finds. No
central registry, no login between villages, no village that is a runtime
dependency of another. A peer's identity is learned at handshake and re-verified
every sync, because domains change hands and uuids do not.

Cached peer content is **untrusted display text authored by another deployment**.
It is never a fact about your village.

### 6.5 What a village will not do for you

- Hand over member data. No route in the agent API lists every member: an
  agent searches by name or handle and gets ten matches at most. By default a
  visitor can read the first names of the people who hold each role, and a
  village turns that off with the variable `org.public_people`. Reading more
  about them takes a signed-in member with the capability `map.viewPeople`.
- Let a member's agent change what is live in one call. A change takes the two
  calls, made so the member can say yes in between, or a person's yes given
  inside the village itself (6.2). The exception is the short list of tools
  that an agent account can hold: they write at once, and each write can be
  undone.
- Let an integration hold a permission the member it acts for does not have.
- Join a registry, or depend on one to keep working.

---

## 7. Running your own

The short version; `START_HERE.md` at the repository root is the guide and
`FORK_RUNBOOK.md` the long reference.

Run the published image, pinned to a release (`ghcr.io/regen-civics/village-os:<version>`;
the releases page, <https://github.com/ReGen-Civics/village-os/releases>, lists the versions),
on one machine with `docker-compose.yml` or on a hosting provider such as
Railway, with `DATABASE_URL` set. Nobody needs access to the repository for
that; a village forks it only to change the code. Migrations run at boot and fail
loudly if anything is wrong, so a village never serves over a broken schema. The
four core modules are on; everything else is off until you turn it on. Brand and
copy come from the Setup Wizard, so no code change is needed to make it yours.

You own the code, the data and the keys. AI features cost nothing until you add
your own Anthropic key; a deployment may be lent a platform key while it is being
built, and moving to your own is a launch item precisely because a borrowed key
can be rotated by someone else.

---

## 8. Glossary

| Term | Means |
|---|---|
| **Village** | one deployment: one process, one database, one community |
| **Circle** | a domain of work |
| **Role** | a position inside a circle, held by a member, carrying capabilities. Members say role (2026-10-21); the code and the stored ids keep `seat` |
| **Quest** | a unit of work, claimed and consented to |
| **Gratitude** | recognition sent between members; a signal, not a payment |
| **Cycle** | a lunar period; value settles when one closes |
| **Capability** | a permission key, granted by role, badge or stage |
| **Module** | an optional part of the game, with a lifecycle |
| **The brief** | what this village says it is for |
| **The record** | what has happened here since |
| **Draft** | something the assistant proposes and a human accepts |
| **Peer** | another village this one has chosen to read |

---

## 9. Status, honestly

**Built and running.** Everything in sections 1 through 6.2: the modules, the
ledger, the capability gate, the brain and its markdown endpoint, the reader
registry, the draft queue, and the assistant. Plus the first layer of the
protocol: `/.well-known/village.json` as a discovery root, an ed25519 key minted
at first boot, and a signed org chart published as both JSON and Markdown. And
the agent surface of section 6.2: a member's personal access tokens, the agent
API, and the connector with its sign-in. The connector and its sign-in came in
release 1.3.0.

**Designed and not yet built.** A cursored public event feed, portable role
attestations, and the single signed inbound door. `COORDINATION_SUBSTRATE.md`
argues for those and the order to build them in. It also sketches an MCP mount
and per-agent tokens. Both were built in another shape, the one section 6.2
describes.

**What that means for you today.** Discovery is real and verifiable without an
account, and so is the org chart wherever a village publishes its structure.
An integration that acts for a person needs a member: their session, or a
token they made for their own agent. A member's agent writes to a village only
as that member. A write takes two calls, made so the member can say yes in
between, and section 6.2 names the cases that work another way. That is
deliberate.

This section dates faster than the rest of the document. For the documents a
village publishes, the well-known document's `supports` array is the
machine-readable version of it, and it cannot go stale, so trust that over this
paragraph. `supports` does not name the agent surface: ask
`GET /api/agent/v1/skills` for the agent API and
`GET /.well-known/oauth-protected-resource` for the connector.
