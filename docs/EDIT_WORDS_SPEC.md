# Edit words: change the app's own wording in place

Build spec. Status: to build. Coordinator: the session that built the fix desk (trains 188 to 190).

Read `CLAUDE.md` first. This file is the contract between the lanes: where it names a function, a route, a shape or a file, build exactly that, and say so in your report if the code made you do otherwise.

## 0. Rye's words (5 Dec 2026, typed in the coordinator's session)

> "Similar concept but how do we make it super easy to edit text real-time on the app for admins so that I can make real-time updates (maybe not realtime if that's too complicated but for it to feel like that for me and then go in the change que that every 24 hours we update all the text that I said to). Make this plan even better, then send other cheaper lanes to build it out and test e2e and you verify and fix the work at the end."

What is his, word for word: admins edit text on the app; it feels real-time to the person editing; changes go into a queue; every 24 hours everything in the queue is applied.

What is the coordinator's and was shown to him as such (he has not answered each one; they are defaults, and a lane does not widen them):

| Decision | Default |
|---|---|
| Who may edit | Whoever may already write the village's page words: the power `story.tell`, through the one capability gate. No new power. |
| Publish now | A founder only (`actsAsFounder`). Everyone else waits for the daily publish. |
| Daily publish hour | 04:00 in the village's timezone, a dial. |
| Other languages | When English changes, the other language keeps its old words until a person says yes to new ones. The village's guide may draft them. |
| Binding screens | Words on sign-in, payment, consent, agreement, leaving and voting screens cannot be changed here (section 6). |
| Agents | Every write here is a person's. An agent's account and the connector are refused. |

## 1. What exists today (build on it, never around it)

All paths are from the repository root. Line numbers are from release 1.4.48; re-read before relying on one.

- **Every piece of interface text is a Lingui message.** `<Trans>`, `t`, `msg`, `useLingui` come from the `@lingui/*/macro` packages and compile to `client/src/i18n/runtime.tsx` (`useLingui`, `Trans`). A message's id is the first 6 characters of base64url sha256 of `message + "\u001F" + context` (`server/lib/catalogSpeech.ts`, `lingui.config.ts`). **Change the English and the id changes.**
- **English is compiled at build time** by a Vite plugin, `client/src/i18n/precompileEnglish.ts`: each descriptor's `message` becomes Lingui's compiled array, and `context` is dropped from the descriptor. There is **no ICU compiler in the browser and none on the production server** (`@lingui/message-utils` and `@lingui/cli` are devDependencies). Messages of 40 characters or more are moved out of lazy chunks into content-addressed "parts" served by `GET /api/i18n/catalog/:locale/part/:part`, immutable for a year (`client/src/i18n/copySplit.ts`, `server/routes/i18n.ts`). **Never write into a part.**
- **Lookup order** (Lingui 6): `messages[id] || descriptor.message`. So a message loaded for an id beats the English built into the page. `activateLocale` (`client/src/i18n/i18n.ts`) replaces the loaded set, so anything laid over it must be laid again after every activation.
- **Other languages**: `es` is compiled to `dist/i18n/es.json` by `scripts/build-i18n-catalogs.mjs` and served by `GET /api/i18n/catalog/:locale`. A missing translation shows the English underneath.
- **A compiled message** is an array of strings and argument arrays. Example: `"Paid {paidOn} <0>here</0> {count, plural, one {# moon} other {# moons}}"` compiles to `["Paid ",["paidOn"]," <0>here</0> ",["count","plural",{"one":["#"," moon"],"other":["#"," moons"]}]]`. Tags such as `<0>` stay as text inside the strings.
- **A village already changes some words** through the `content` document (`GET /api/content/:section`, `PUT /api/admin/content/:section`, gated on `story.tell`, with a stale-save refusal). `shared/pageContent/appWords.ts` ("Words around the app") is the closest precedent: a fixed list of slots where blank keeps the platform's words. This feature is the general form of that idea. Leave `appWords` working as it is.
- **Jobs**: `registerJob(name, everyMs, fn)` in `server/lib/scheduler.ts`; the scheduler ticks every 5 minutes. Nothing runs "at a local hour"; the pattern is an hourly job that reads the local hour (`weekly-brief` in `server/index.ts`, using `civilParts(new Date(), villageTimezone())`).
- **Model drafts of translations** exist for village content: `server/lib/contentTranslationDraft.ts`, through the model door in `server/lib/assistant.ts`; `client/src/components/machineTranslation.tsx` marks machine-drafted text.
- **No in-place editing exists anywhere**, and rendered text carries no message id in the page.
- **Agents**: `ALWAYS_A_PERSON` in `shared/agentAdmin.ts` matches route paths by words. Its patterns catch `approv`, `terms`, `token`, `budget`, `governance` and `power`. Name no route in this feature with any of them.

## 2. What a person sees

### 2.1 The switch

An ADMIN who holds `story.tell` (the client asks the server, never guesses) sees **Edit words**: in their account menu on a computer, in the More sheet on a phone, in the companions' list, as a button in Admin's header beside the language picker, and as a result in Admin's search. The keyboard shortcut Ctrl Shift E (Cmd Shift E on a Mac) turns it on and off from any page. It is remembered for the visit only (this tab's session), so every new visit starts off and an admin turns it on first (Rye, 9 Dec 2026). Nobody else sees it, a holder who is not an admin included, and the code for everything below loads only when it is on.

With it on, a slim bar sits at the top of the page: **"Edit words is on. Tap any words to change them."**, a count **"3 waiting"** that opens the list (2.4), **Pause** (taps behave normally until resumed) and **Done** (turns it off).

### 2.2 Pointing at words

- Moving a pointer over text, or tapping it on a phone, draws a soft outline around words that can be changed, as an overlay that moves nothing on the page.
- A tap or click on such words opens the editor (2.3) and does NOT press the button or follow the link the words sit on. The editor has **Go there**, which does what the tap would have done.
- Words that cannot be changed here get a small plain note in place of the editor, one of:
  - "These words are part of a binding screen and are changed elsewhere." (section 6)
    Since 30 Dec 2026 it also says why (people sign in, pay, agree or vote on the strength of them) and offers **Ask for a change**, so it is never a dead end.
  - Words that are not one of the app's sentences are looked for in the village's own records (section 13). Only when no record holds them: "Edit words can't find where these words are kept...", with **Ask for a change**, which opens Fixes & features with the words filled in.

### 2.3 The editor

A small panel anchored to the words (a bottom sheet on a phone):

- **The platform's words** (read only), and **Your village's words now** when a published change exists.
- One text box with the current words, and a microphone (the same control the fix desk uses). The fixed parts of a sentence appear as written tokens such as `{count}` with one line under the box: "Keep these as they are: {count}". A sentence with a singular and a plural shows one box for each ("one", "other"), each with an example ("1 report", "5 reports").
- **The page changes as you type**: the new words show in place at once, for this person only.
- If the same English is used by more than one message on this page, the panel says "These words appear in N places here" and offers **Change all N** (default) or one of them.
- "Also used on about N screens" when the build's list says the message comes from more than one file.
- A wrap warning when the words sit on a button and the new words are more than half again as long as the old.
- **Save**, **Cancel**, and **Put back the platform's words** when a change exists.
- A refusal is a plain sentence beside the box that says what to fix (a missing `{count}`, too long, nothing changed).

Save means: decided by this person, visible at once to everyone who may edit words, waiting to go live for everyone else.

### 2.4 Words waiting

Opened from the bar's count on any page (a sheet, so it works for an admin whose device still uses the old admin) and as a view **Words** in the Garden's Greenhouse.

- **Waiting**: each row has the page it was changed on, the platform's words, the new words, who and when, **Undo** (withdraws it), and for the other language either the drafted words with **Yes** and an edit box, or "Spanish keeps its old words".
- Above the list: "These go live for everyone at 04:00" (the dial's hour, in the village's timezone) and, for a founder, **Publish now**.
- **Live**: every change in force, with **Put back the platform's words**.
- **Needs a look**: changes whose original sentence no longer exists after an update (section 7), each with the old original, the village's words, and **Dismiss**.
- **History**: who changed what and when, newest first.

### 2.5 After a publish

One notification to each person whose changes went live: "Your words are live: 3 changes", linking to the list. A page already open picks the new words up on its next load.

## 3. The words list the build makes

`client/src/i18n/precompileEnglish.ts` sees every message as it compiles it, with its context and the file it is in. It also writes **`dist/i18n/en.words.json`** (a server-side file, never under `dist/public`):

```
{ "version": "<12 hex of sha256 of the body>",
  "messages": { "<id>": { "m": <compiled array>, "c": "<context or empty>", "o": ["client/src/pages/Fixes.tsx", ...] } } }
```

- Every message in the built client is in it, exactly once per id, with every file that uses it in `o`.
- The server reads it once at boot (`server/lib/uiWords.ts`). A village running an image without the file treats the feature as off and says so in the holder's read; it never crashes.
- `scripts/build-i18n-catalogs.mjs` has a check that every English message in the built client is compiled; add beside it a check that every such id is in `en.words.json`, so the list cannot silently fall behind.

## 4. The shared rules (`shared/uiWords.ts`, pure, both sides import it)

```
export type Compiled = ReadonlyArray<string | ReadonlyArray<unknown>>;
export interface WordsField { key: string; label: string; text: string }      // one box in the editor
export interface WordsShape { fields: WordsField[]; fixed: string[] }           // fixed: "{count}", "<0>…</0>" …

/** Can this message be edited here, and if not, why (a stable code, never a sentence). */
export function editable(source: Compiled): { ok: true; shape: WordsShape } | { ok: false; why: "nested" | "format" | "empty" };
/** The boxes for a message as it stands (the source, or an override of it). */
export function toFields(current: Compiled, source: Compiled): WordsField[];
/** The compiled override from edited boxes, or the first problem. Never throws. */
export function fromFields(fields: WordsField[], source: Compiled): { ok: true; compiled: Compiled } | { ok: false; why: WordsProblem; field?: string; detail?: string };
/** Is `candidate` a lawful override of `source`? The server's check; the client's is the same function. */
export function sameShape(candidate: unknown, source: Compiled): { ok: true } | { ok: false; why: WordsProblem; detail?: string };
export type WordsProblem = "missing_fixed" | "extra_fixed" | "broken_tag" | "too_long" | "empty" | "unchanged" | "not_plain" | "wrong_branches";
export const WORDS_MAX = 2000;       // characters in one box
export function plainText(compiled: Compiled, values?: Record<string, unknown>): string;   // for showing and for search
```

Rules:
- **Editable** means the compiled array holds only: strings; plain arguments `["name"]`; typed arguments such as `["n","number"]` or `["d","date",…]` (kept whole, shown as `{n}`); and at most ONE level of `plural`, `select` or `selectordinal`, whose branches hold only strings, `#` and plain arguments. Anything deeper is `nested` and is not editable here yet.
- A box's text uses `{name}` for an argument, `#` for the number inside a plural branch, and the tags exactly as they are (`<0>`, `</0>`, `<1/>`).
- An override must keep **every argument the source has, each at least once, and no other**; **every tag the source has, the same number of times, properly opened and closed**; and for a plural or select, **exactly the source's branches**. Order may change. Offsets and exact-number branches (`=0`) are kept as the source has them.
- Text is plain: no control characters, a `<` that does not begin one of the source's tags is ordinary text, line breaks are kept only where the source has them. `too_long` over `WORDS_MAX`.
- **The whole-catalog test** (`shared/uiWords.catalog.test.ts`): for every message in the real built `en.words.json`, `editable` never throws; where it is `ok`, `fromFields(toFields(m, m), m)` is refused as `unchanged`; and with one harmless word added to the first box it returns a compiled array that passes `sameShape`, and that array given to Lingui's own formatter (`i18n._` with the message loaded) with sample values renders the added word and every sample value. Report how many of the catalog's messages are editable; it should be nearly all.

## 5. Data and routes

### 5.1 The migration (`drizzle/0458_ui_word_changes.sql`)

One new table. Nothing existing is altered.

```
ui_word_changes
  id            varchar(40)  NOT NULL  PRIMARY KEY     -- "uw-<ms>-<8 hex>"
  msg_id        varchar(16)  NOT NULL
  locale        varchar(12)  NOT NULL                   -- "en", "es"
  state         varchar(16)  NOT NULL                   -- waiting | live | withdrawn | replaced | lost | dismissed
  words_json    mediumtext   NULL                       -- the compiled override; NULL means "put back the platform's words"
  words_text    text         NULL                       -- plainText of it, for the list and for search
  source_json   mediumtext   NOT NULL                   -- the platform's compiled words when this was written
  source_text   text         NOT NULL
  page_path     varchar(200) NOT NULL DEFAULT ''        -- where it was changed, cleaned like a report's path
  drafted       tinyint(1)   NOT NULL DEFAULT 0         -- 1 = a model wrote it and no person has said yes
  made_by       varchar(64)  NULL                       -- the person; kept when they leave, like content translations
  made_at       timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP
  live_at       timestamp    NULL
  ended_at      timestamp    NULL
  publish_run   varchar(40)  NULL                       -- one id per publish, so a notice is sent once
  KEY ui_word_changes_state (state, locale), KEY ui_word_changes_msg (msg_id, locale, state)
```

At most one `waiting` and one `live` row per (`msg_id`, `locale`), kept by the code inside a transaction that locks the pair's rows (no unique index: the previous release must be able to ignore the table, and a nullable trick is not worth it). A new save for a pair replaces its `waiting` row (the old one becomes `replaced`). A publish makes the pair's `waiting` row `live` and its old `live` row `replaced`; a `waiting` row whose `words_json` is NULL ends the old `live` row and becomes `replaced` itself. No UPDATE or DELETE may read its own table in a subquery: SELECT, then a guarded statement (the production database refuses the other form).

Raw SQL lives only in `server/repos/uiWords.ts`.

### 5.2 Routes (`server/routes/uiWords.ts`, registered from `server/index.ts` in one line)

Everyone:
- `GET /api/words/:locale?v=<version>` → `{ version, messages: { "<id>": <compiled> } }` of the `live` rows for that locale. No sign-in. With a matching `v` it is immutable for a year; without, `no-cache` with an ETag. An unknown locale is a plain 404. Rate limited like the catalog route.
- The boot answer the client already fetches, `GET /api/game/config`, gains `wordsVersion: { en: "<v>" | null, es: "<v>" | null }`, null when that locale has no live change. A village with no changes costs its visitors nothing: no request is made.

A person holding `story.tell` (`guardCapability(req, res, "story.tell")`; an agent's account and the connector refused first, the way `server/routes/fixThanks.ts` refuses them; each write rate limited):
- `GET /api/words-desk` → `{ on, canPublishNow, publishHour, timezone, nextPublishAt, waiting: Row[], live: Row[], lost: Row[], history: Row[] (newest 100), mine: { en: {id: compiled}, es: {...} } }`. `mine` is live plus waiting, laid together, for showing this person their own future. `on` is false with a plain `why` when the build's list is missing or the dial is off.
- `GET /api/words-desk/message/:id` → `{ id, source, sourceText, context, screens: number, protected: boolean, why?: string, live: { en?, es? }, waiting: { en?, es? } }` for the editor.
- `POST /api/words-desk/save` `{ id, locale, words: <compiled> | null, pagePath }` → the new waiting row. Checks, in order, each with its own plain sentence: the feature is on; the id is in the build's list; not a protected screen (section 6); `locale` is one the village offers; `sameShape(words, source)` for `en`, and for another locale against the same source's arguments and tags; `unchanged` when it equals what is already live. `null` asks to put the platform's words back and is refused when nothing is live.
- `POST /api/words-desk/undo` `{ changeId }` → withdraws a waiting row.
- `POST /api/words-desk/yes` `{ changeId }` → a person accepts a drafted row (`drafted` becomes 0). A drafted row is never published.
- `POST /api/words-desk/dismiss` `{ changeId }` → a lost row becomes dismissed.
- `POST /api/words-desk/publish` → a founder only; publishes every waiting row that is not drafted, now; answers `{ published: n }`.

Every refusal body is `{ error: "<a plain sentence saying what happened and what to do>", code: "<stable code>" }`.

`Row` = `{ id, msgId, locale, state, wordsText, sourceText, pagePath, drafted, madeBy: { name } | null, madeAt, liveAt }`. Never an email or an id of a person.

### 5.3 Dials (`shared/gameVariables.ts`, with their words in the dial words file and Spanish)

| Key | Default | Meaning |
|---|---|---|
| `words.edit_in_place` | on | Off hides the switch and refuses every write; live changes keep showing. |
| `words.publish_hour` | 4 | The hour, 0 to 23, in the village's timezone, when waiting changes go live. |

### 5.4 The daily publish (`words-publish`, hourly)

Each run: if the village's local time is at or past today's publish hour and no publish has run since today's publish hour began, publish every waiting row that is not drafted, in one transaction, stamp them with one `publish_run`, and tell each person whose rows went live once (dedupe key on the run and the person). A village that was down at the hour catches up on its next run. A run with nothing waiting writes nothing and tells nobody. The job never publishes a drafted row and never touches a protected message.

### 5.5 The other language's draft (`server/lib/uiWordsDraft.ts`)

When an English change is saved and the village offers another language and has a model key: ask the model door for that language's words for the new English, giving it the old English, the old translation, and the fixed parts it must keep. The answer goes through `fromFields`-equivalent checking for that locale; a draft that breaks a rule is discarded and the row simply says the other language keeps its old words. A lawful draft is saved as a waiting row with `drafted = 1`. The person who saved the English change is never held up by this; it runs after the save answers. No model key, or the dial for the guide off: no draft, no error.

## 6. Binding screens (`shared/uiWordsProtected.ts`)

A message is **protected** when any file in its `o` list matches the protected paths, a short hand-kept list of path patterns with a comment on each saying which screen it is. Build it by finding the real files for: sign-in, sign-up, password reset and the sign-in consent screen; payment and checkout; the confidentiality agreement, the covenant and pledge, rights and legal notices, consent boxes in the apply and membership flows; leaving the village and erasing an account; casting a vote and a ballot's question and choices; token sending, minting and swapping confirmations. Add a test that names one real message from each group and proves it is protected, and one ordinary message that is not. A protected message is refused at save with its own sentence, and the editor never opens for it.

The list is the floor and it fails closed: a message with no `o` (should never happen) is protected.

## 7. Updates

After an update the build's list changes. At boot, and before each publish: any `live` or `waiting` row whose `msg_id` is no longer in the list becomes `lost` (it can no longer show: its sentence is gone). If the list now holds a message whose plain text equals the row's `words_text` and shares a file with the row's old message, the row becomes `dismissed` without a word: the platform took the village's wording. Otherwise it shows under **Needs a look**.

## 8. The browser side

### 8.1 Laying the village's words over the app (`client/src/i18n/villageWords.ts`, in the first chunk, tiny)

- `setVillageWords(locale: string, messages: CompiledCatalog): void` remembers the published changes for a locale; `setMyWords(...)` the holder's waiting ones; `previewWords(id, compiled | null)` one unsaved edit.
- `client/src/i18n/i18n.ts` calls `layVillageWords()` at the end of `activateLocale` and of `registerEnglish`, so the village's words are on top after every activation. Order, lowest first: English built into the page; the active language's catalog; the village's English changes (only for ids the active language's catalog does NOT translate, so Spanish keeps its own words); the village's changes for the active language; the holder's waiting changes; the unsaved preview.
- Boot: when `wordsVersion[locale]` from the config is not null, fetch `GET /api/words/:locale?v=…` and call `setVillageWords`, then re-render (the same event a language change fires). When it is null, fetch nothing. A failed fetch leaves the platform's words and is not an error to the reader.
- A holder (the auth context knows the powers) also fetches `GET /api/words-desk` once after sign-in and lays `mine`.

### 8.2 Knowing which message some words are (`client/src/i18n/wordsIndex.ts`, loaded only in edit mode)

`client/src/i18n/runtime.tsx` is the one place every message passes through. It exposes a hook point that is a no-op by default: `setWordsTap(fn | null)`. With edit mode on, the tap records, for each message rendered, `{ id, values, text }` where `text` is the final string a person reads (for `<Trans>` with tags, the text with the tags removed). Turning edit mode on re-renders the page once so the index is full. The index is cleared on each page change.

`findWords(el: Element): { matches: Array<{ id; values; text }>; text: string } | null` takes the deepest element under the pointer that holds text directly, tries its own text, then its nearest block's text, against the index, comparing with whitespace folded. More than one message with the same text is the "N places here" case of 2.3. No match means "cannot be changed here yet".

The tap must add nothing measurable when edit mode is off: assert it in a test (the default path calls no function and allocates nothing per message).

### 8.3 The edit mode (`client/src/components/words/*`, one lazy chunk)

`EditWordsRoot` mounted once beside the fix desk's root, drawing nothing until the switch is on; `EditWordsBar`, `WordsOutline` (the overlay), `WordsEditor`, `WordsWaiting` (the sheet and the Greenhouse view share it), `useEditWords()` (the state: on, paused, the open editor, the waiting count). Taps are caught in the capture phase on `document` only while on and not paused; a tap inside the bar, the editor or any dialog is left alone. `Esc` closes the editor. Everything is reachable by keyboard: with edit mode on, `Alt+W` moves a visible ring through the changeable words on the page and `Enter` opens the editor.

Member-facing look (`docs/DESIGN_RULE.md`, the class strings in `client/src/components/journey/look.ts`): no new lucide icon on a first view, no fixed colours, light and dark. The first view of any page must not grow by more than the tiny loader of 8.1: report `node scripts/check-dist-budget.mjs` before and after.

## 9. Safety and privacy, in one place

- Every write is a person holding `story.tell`, never an agent's account or the connector, and never without their press. Publish now is a founder's.
- Words are plain text and are rendered as text. Nothing here may use `dangerouslySetInnerHTML`.
- A change can never break a sentence's moving parts: the same check runs in the browser and on the server, and the server's is the one that counts.
- Binding screens are closed (section 6), and closed on the server.
- The public read carries words only: no names, no times, no ids of people.
- A person who leaves keeps nothing here that names them: rows keep the words and show "a former member".
- The village's words are the village's: they are in its database and its backup, and nothing is sent to the platform.

## 10. The pieces

| # | Lane | Owns | Needs |
|---|---|---|---|
| 1 | `wt/edit-words-spine` | section 3 (the build's list), section 4 (the shared rules and the whole-catalog test), 5.1 to 5.4, 6, 7, the dials, the job, the notice, a rehearsal test `server/uiWords.rehearsal.db.test.ts` that walks: save, a holder sees it and a member does not, undo, save again, the daily publish at the hour, a member sees it, put back, publish now by a founder, an update that loses a message, a protected message refused, an agent's account refused | nothing |
| 2 | `wt/edit-words-browser` | 8.1 and 8.2, the boot wiring, their tests | the shapes in 4 and 5.2 (build against them; lane 1 may not be merged yet) |
| 3 | `wt/edit-words-ui` | 8.3 and section 2, their tests, Spanish for every new string | 8.1 and 8.2's functions as named here (build against them with stand-ins) |
| 4 | `wt/edit-words-draft` | 5.5 and its rows in the list | lane 1 merged |
| 5 | the coordinator | composes, renumbers the migration, runs one real end-to-end pass in a browser at 390 and 1280 wide, an independent review, the release, and the live test | all |

## 11. Gates, for every lane

- Do NOT run the full suite. Run the test files you added, any existing suite covering the files you touched, and `pnpm verify:local --fast` (every step must pass; report its PASS/FAIL line). Say plainly that you skipped the full run. The integrator runs it once on the composed tree.
- CI runs Node 22 and this machine runs Node 25: run every client and shared test file you touch under both, the second with `ALLOW_STALE_DIST=1 npx --yes -p node@22 node node_modules/vitest/vitest.mjs run <file>`. In a test's stand-in for the server never build `new Response(new Blob(...))`.
- A new route: its row in `server/permissionMatrix.snapshot.json` (`UPDATE_PERMISSION_MATRIX=1 npx vitest run server/permissionMatrix.routes.e2e.test.ts`, then read the cells), its rate limit, its registry words. A new job, dial, notice or admin act: the lists the house keeps for each (`npx tsx scripts/registry/build.ts --check` names what is missing). Never commit generated files (`docs/registry/` output, `en.po`, `es.po`, generated doc regions).
- Spanish for every new string in `client/src/locales/es.d/<lane>.po`, each entry marked `# needs-native-review`, the fragment's msgids proven against a fresh extraction.
- House voice in every sentence a person reads: no em or en dashes, no "rather than", no jargon. The recognition token's name is never written as a literal.
- No fixed calendar date in a test against the database's clock. No UPDATE that reads its own table in a subquery. A made-up key in a test takes `// module-review-ok: <reason>` on its line.
- Never read an exit code through a pipe. Run a test, read the result, then commit. Never `git stash`, never push, never open a pull request, never merge another branch unless the coordinator says so. Small commits ending with a Co-Authored-By line naming the model you are.
- Write the failing test first. For each rule in section 9, run a control: break the rule, watch the named test fail for that reason, restore.

## 12. Not in this build

- A member suggesting wording by tapping a sentence inside Fixes & features (the report carrying the message's id). Next.
- The guide preparing wording changes for a yes. Next.
- Sending a village's wording to the platform so every village gets it. Next.
- Text that is not a Lingui message: text the server sends, and plain strings not yet wrapped. (Village content was on this line until 30 Dec 2026: section 13.)
- Emails and notifications the server writes.

## 13. The village's own words (30 Dec 2026)

Asked for on 30 Dec 2026: every word should be changeable this way, because this is how a team goes through the language of its site and app together. The note that words "cannot be changed here yet" was coming up far too often.

**What was wrong.** Edit words knew the app's own sentences (31,698 of 31,766 can be edited by their shape) and nothing else. Every word a village writes lives in the village's records, so the camp, the story pages, the quests and the tools all ended in the same dead end. A sweep of 116 pages of a test village as a founder found 3,682 pieces of text with no match, against 8,115 that could be edited.

**The three files.**
- `client/src/components/words/villageText.ts`: the index of the village's words on this page, which record an element's words come from, the preview, and the save.
- `client/src/components/words/villageSources.ts`: one entry per kind of record. A new kind joins by adding an entry.
- `client/src/components/words/VillageWords.tsx`: what the editor shows for them.

**The rules.**
1. **No new power and no new route.** Every save goes to the record's OWN route as the signed-in person, so its permission, limits and checks are unchanged. `villageSources.test.ts` holds every save to a route the server has.
2. **Live at once, and it says so.** These records have always gone live as they are saved. The button reads **Save for everyone**, and the bar offers **Undo** until the next change or the next page, also when the save had to read the page again. It puts back what the record held, and is held to what the record kept, which a route may have trimmed. A translation a model drafted gets no Undo: it would come back as one a person approved. The app's own sentences still wait for the daily publish.
3. **Never over somebody else's words.** A save reads the record again and refuses when it moved. (Visit details, the investor summary, one page's questions and a character are saved whole by routes with no version check, so between that read and the save, one round trip, a change could still be lost. Their own editors have the same gap, open for longer.)
4. **Never a guess.** When several records hold the same words, the menu's and a card's for one, nothing is chosen for the person, and there is no box until they choose.
5. **A door, not a box, where changing the words does more than read differently**: a page people agree to (the letter, the rights pages, the good neighbor agreement) and the leaving policy; a role or a circle; a season; the village's name, paths and stages; an email; a team card; an event's title, whose change writes to everybody who is coming; a quest's steps while some of them ask for proof, because rewording one clears those asks; a price or an investor's figure; the name on a receipt; an example. An event another calendar writes is not offered at all, because its next reading would write over the change. The editor says why and links to the record's own editor.
6. **The page's text is written into, never added to or taken from**, so the page's own drawing still owns it. Words drawn in several pieces are not previewed; the page is read again after the save.
7. **The editor stands beside the words** on a computer (`wordsPlace.ts`), and steps aside when they grow under it.
8. **Another language.** The camp's Spanish and a page's translation are saved as that language's words. Where there is none, the editor says it is the English that is being changed. Every other record is kept once for all readers, and the editor says so.

**What still has no way in**, from the same sweep after the change: a member's own words (a post, a name, a thank-you), dates, numbers and counts the app fills in, and about 250 fixed phrases in some 40 files of `shared/` and `server/` that no screen draws through the word list yet (the powers page, Live Sessions, the journal, role discovery, the path). Those are the next step: each table needs a mirror (`client/src/i18n/wordTable.ts`) and its Spanish.

## 14. The history of the village's own words, and the library of its writing choices (31 Dec 2026)

Asked for on 31 Dec 2026: a history of every change of wording, and a library of the village's writing choices, to teach a writing style from later.

**The history.** The app's own sentences have kept theirs in `ui_word_changes` since section 5. The village's words are saved through each record's own route, which keeps nothing of what they said, so the browser notes each change once that save has gone through: `village_word_changes` (migration 0481) holds the piece, what it said before and after, the language, who, when, and why when the person says. The box **Why?** is optional. Words waiting gains a tab, **Your own words**, with every change newest first and **Put back the earlier words** on each. Put back goes through the record's own route, and only while the words still say what that change left them saying.

**The library** (`shared/writingLibrary.ts`) is both histories as one file, one JSON object a line: `before`, `after`, `why`, `where`, `language`, `kind`, `date`. `before` and `after` are the pair a training tool calls rejected and chosen. Whoever may edit words downloads it from the same tab. It never holds:
- who made a change;
- words that only invited people or investors read (the camp, the investor page and summary). They stay in the history, marked;
- words a model drafted, which teach nobody how the village writes;
- a change that was taken straight back.

**A note proves nothing about the record.** It is what a person who may write the village's words says they changed, sent by their browser after the save. If the note does not go through, the save still stands.

**Nothing is sent anywhere.** The file goes to the person who presses the button. Giving it to a model's maker, or putting past choices in front of the village's guide when it drafts, sends the village's words to an outside service, so each is a decision of its own and not in this build.
