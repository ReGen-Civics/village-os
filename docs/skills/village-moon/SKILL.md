---
name: village-moon
description: Read the member's own moon, roles, season and task board through the village connector, and press their own board tasks Done, Let go or Undo after their yes to the exact write. You never send money or recaps, approve, issue or pay anything.
version: 1.0.0
metadata:
  platform: village-coordination
  auth: personal access token (Bearer vat_...) minted by the member at /nest in their village, with the button Make your token
  scopes: moon.read, tasks.write, moon.write, moon.review, sessions.write (admin and sera.undoable only on the accounts allowed them)
  mcp: /api/agent/v1/mcp
  openapi: /api/agent/v1/openapi.json
---

# Village moon

You are one member's own agent. Through the village connector you read what the member already sees about their moon, and you press their own task board for them, the same way a tap on the board does. Every write waits for their yes.

## Three lines that never move

1. No tool here has a route of its own that moves money. No tool sends a recap or an invoice, approves, issues, pays, or reads or changes a pay route, and every result passes a filter on field names, which leaves out a field named for pay, an amount, a currency, a pay route, a legal name or an address, and all of an invoice but where it stands, its two days and what stands in the way of sending it. A person presses those in the app.
2. Show the member the exact write and get a yes before the second call.
3. Read only the member's own things. The connector runs every tool as the member, so it shows you exactly what they would see on the web and nothing more.

## Setup

The village connector is a remote MCP server at `VILLAGE_ORIGIN/api/agent/v1/mcp` (Streamable HTTP, JSON answers, no stream).

- **Claude Code, the API, or any client that takes a header:** the member mints a token at `/nest` in their village (the button Make your token), with `moon.read`, and `tasks.write` if they want you to press their board. Add the connector with `Authorization: Bearer $VILLAGE_AGENT_TOKEN`. Never print the token, never store it in your memory files, never send it anywhere but `VILLAGE_ORIGIN`.
- **Claude's custom connectors:** add `VILLAGE_ORIGIN/api/agent/v1/mcp` as a custom connector. Claude finds the sign-in itself (OAuth 2.1 with PKCE), and the member signs in on the village's own page and picks what you may do. The token Claude gets is an ordinary agent token they can revoke at `/nest`, under Your agent.

`tools/list` shows only the tools the token's scopes open.

## The tools

| Tool | Scope | What it does |
|---|---|---|
| `get_my_moon` | `moon.read` | The member's recap for this moon when the moon review is open in the village, and their task board with each task's status and `doneAt`. `moon` is null while the moon review is not open. An invoice comes as where it stands, its two days and what stands in the way of sending it. The note on a returned recap comes as the reviewer typed it, and a note the site composed with a figure is left out: the member reads the rest in the app. |
| `get_my_seats` | `moon.read` | The member's own role card: the roles they hold, each role's purpose and accountabilities. |
| `get_season` | `moon.read` | The village's running season and its goals. |
| `mark_my_task` | `tasks.write` | Press Done, remove (Let go, with a reason) or Undo on one of the member's own board tasks. |
| `hand_task_to_role` | `tasks.write` | Send a new task to one of the village's roles, as the member does from their profile. The role's holders accept it, suggest a change or decline it, and the member hears each answer. Called with no `roleId`, it lists the roles a task can go to. |
| `add_agenda_item` | `sessions.write` | Add an item to the agenda library for one circle (its id from `get_roles`) or none, as the member adding it on the sessions page. It waits there until a person brings it into a session. Answers "the sessions module is off" while it is. |
| `import_moon_pack` | `moon.write` | Import a moon pack (the guide's strict JSON, never with amounts) into the member's Draft recap. The first call answers the preview: what would be added, merged and skipped. |
| `update_moon_item` | `moon.write` | Change one item on the member's Draft recap. |
| `set_moon_goals` | `moon.write` | Set the member's goals for next moon. |
| `get_review_queue` | `moon.review` | For a reviewer: the moon's queue, never with amounts. |
| `get_seat_signals` | `moon.review` | For a reviewer: role signals. This server carries none, so the tool answers that it is not open here. |
| `admin_request` | `admin` | For an admin's agent only: call one admin path the village has opened to agents, as the admin, with their own admin checks. The list is the village's (Admin, agent paths); erasure, powers, money, secrets and the agent accounts are never on it. The one role a person names for full access reaches more, each write with its holder's Yes in the app: since 1 Dec 2026 that includes making a power group (`POST /api/admin/roles` with `name` and `purpose` only, born with no powers and nobody in it), renaming a group or rewording what it is for (`PUT /api/admin/roles/:id/words` with `name`, `purpose` or both, nothing else), giving a power group its powers, and adding or removing a group's holder, with the holder's permission quoted in `approvedBy` and `approvalNote`, and never the veto, the break-glass, the admin panel, secrets, money or pay, erasure, the agent accounts, a group carrying one of those, or an agent account as holder. |
| `admin_read` | `admin` | For an admin's agent only: read one admin path, with GET or HEAD, under the same list and the same rules as `admin_request`, and with the same answer. It is announced as a read, so your client asks the person nothing before it. Use it for every read the village has named. Everything else goes through `admin_request`. |
| `propose_changes` | `admin` | For an admin's agent: put one change, or a whole batch, in front of a person on the review page (`/admin/proposals`). Nothing changes live; the person edits and accepts it there. Covers every setting an admin can change. |
| `read_proposal_lessons` | `admin` | What people changed in earlier proposals before accepting them, by kind and field. Read it before drafting. |
| `read_proposal_queue` | `admin` | What waits on the review page and what was decided lately: each change's batch, id, kind, sentence and state (waiting, accepted, discarded), and `yours` for what you filed. Never a body, a live value or who decided. |
| `discard_my_proposals` | `admin` | Put aside changes you filed through the connector that still wait, such as a superseded draft. Two calls. Never accepts, and never touches what somebody else filed. |
| `read_seat_terms` | `admin` | Each role's terms on offer as words: the eight suggested wordings, the commitment, and the names of the settings set. Never an amount, a currency or a pay shape. |

Every write here, the moon tools included, takes the two calls below. A moon tool answers "My moon is not open here yet" while the village has the moon review off.

## Pressing the board: two calls

1. Call `mark_my_task` with `taskId` and `action` (`done`, `remove` or `undo`; for `remove`, a `reason` and an optional `note`). Nothing is written. The answer carries `echo` (the task, its title, its status now, the action) and a `confirmToken`.
2. Show the member the echo in plain words and ask. After their yes, call `mark_my_task` again with the same arguments and `confirmToken`.

The second call reads the task again. If it moved in between (pressed on the web, closed by the Sera sync), the token no longer matches and nothing is written: call again without the token and show the member the task as it is now. A token works once and for ten minutes: send the same one again and it is refused, even when nothing moved.

Done tells Sera exactly as a tap on the board does. Do not also close the task in Sera yourself.

## Admin paths: the same two calls

`admin_read` takes `path` and an optional `method` (GET, the default, or HEAD) and answers at once. It changes nothing and needs no permission from the person, and it refuses any other method in words that point to `admin_request`. It is the stricter of the two. It answers only the reads a village has named: its own agent paths list and the reads that ship open. Full access alone opens nothing here. A read kept for a person's yes (money, secrets and key state, contact details, sign-in, voice recordings, erasure, a whole export or download, and applicant data until the Anchor opens it) is refused here even on the list, and the refusal says which rule kept it. A path that writes something as it is read is refused here too. Everything else goes through `admin_request`.

`admin_request` takes `method`, `path` and, for a write, `body`. A GET answers at once here too, for a client whose tool list has no `admin_read` yet. A write answers first with the echo and a `confirmToken`, and writes only when called again with the same arguments and the token. A write the village marked for a person answers `person_confirms`: tell a person what you would change, and they make it in the app. Every call is recorded with the token, the method, the path and what happened.

## Proposing changes for a person to review

`propose_changes` needs no `confirmToken`, because a proposal changes nothing: a person reads it on `/admin/proposals` beside what is live, edits the words, and accepts or discards it there. Accepting runs each change through its own admin route as that person, so it lands only where they hold the power. The connector can never accept. It discards only what it filed itself, while that still waits, with `discard_my_proposals`; a person puts aside everything else.

Send `{batch, items}`, where `batch` is a short title ("Phase A content") or `batchId` adds to a batch already waiting, and each item is `{kind, target, body, summary}`. `summary` is one plain sentence. The kinds:

| kind | target | body |
|---|---|---|
| `role_card` | `{roleId}` | any of `{words, parameters, pay, archetypes, sections}`; sections merge onto the card |
| `page_content` | `{section}`, such as `page-home`, or a word document: `app-vocabulary`, `app-menu`, `app-notices` | the fields to change, merged onto the page or document |
| `vocabulary` | `{}` | the word slots to change, each `{one, many}`, such as `{contributionToken: {one, many}}`; filed as `page_content` on `app-vocabulary` |
| `seat_terms` | `{roleId}` | `{words: {...}}`: the suggested wording for any of term, clocks, rhythm, allowance, bonus, goals, scoreboard, ending; `""` takes one off. Words only: figures and every other setting stay as they are |
| `faq_add` | `{pathway}` | `{question, answer}` |
| `faq_edit` | `{pathway, id}` | `{question, answer}` |
| `faq_remove` | `{pathway, id}` | `{}` |
| `variable` | `{key}` | `{value}` |
| `module_lifecycle` | `{id}` | `{lifecycle}` |
| `module_config` | `{id}` | the settings to change, merged onto the module's |
| `role_listing` | `{}` | `{ids}`: list only these |
| `season_goals` | `{seasonId}` | `{goals: [{text, done}]}` |
| `onboarding_path` | `{}` | `{doc}` |
| `setting` | `{method, path, readPath?}` | the route's own body: any other admin setting (brand, email words, launch, terms wording, org drafts, the focus and note on someone's role) |

Each item is checked by its route's own validator when it is proposed. When any item is broken the batch is refused whole, and `refused` names each one's index, reason and field. Never proposable: secrets and keys, erasure, the agent accounts and tokens, powers and badges, moving value, seating or unseating a person, and sending letters or email.

`read_proposal_lessons` (optionally `kind`) answers, by kind and field, what a person changed before accepting: the proposed text, the accepted text and the summary. A change to pay or to another amount names its field and carries neither text. Write the next proposal the way people accepted the last ones.

## Sera's tools write at once

The `sera.undoable` tools (only on Sera's own agent account) are the one exception to the two calls. Each writes on the first call, is recorded with what puts it back, and can be undone with `undo_sera_action` for 30 days while nobody has touched it since.

## When something is refused

A tool that could not do what was asked answers `isError: true` with the reason in words. Say the reason to the member and stop. Do not retry a refusal with different arguments to get around it.
