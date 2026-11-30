# The Library: the village's words, documents, pictures and what its guide is told, as one place

Design only. Written 28 Nov 2026 from `wt-garden-built` at `f48d5b26` (read only), against `docs/DESIGN_RULE.md`, `docs/I18N.md`, `lanes\VOICE.md` (version 3), `PLAN.md` sections 3, 6, 7 and 10, `WEAVE.md` and `WEAVE.csv`, `lanes\PARITY-LEDGER-195.md`, `lanes\frame-scarlet\WALK-LIST.md`, `ROUTE-HOMES.md` and `ROUTE-FAMILIES.csv`, `lanes\R49-copy-key-brief.md`, the end-test baseline (`end-test\FINDINGS.md`), and the designs already ruled: `HALL.md`, `GATE.md`, `GREENHOUSE.md`, `TOWER.md`, `STORE.md`.

Rules this design keeps: no permission changes and no new server gates; every save runs through the route it runs through today, as the person; nothing a member has agreed to changes without the page saying so before the press; no person is scored, ranked or counted (the aligned register keeps its rule of no count, `shared/alignedRegister.ts:56`); with `platform.admin_garden` off, nothing anyone sees changes.

Two rulings from the places already designed bind this one:

- **A dial has one home, the Greenhouse.** The Library's two Language dials are reached by a door to the Greenhouse's own Dials view, never drawn twice (GREENHOUSE.md 2.7, overseer Q1).
- **Words of automatic mail and notices are reached from the Tower by a door to their one home.** Notice titles live here, in Make this yours (TOWER.md T13, Q11). Mail words live in the Tower (ledger A66). The Library's Find shows a mail word as a door to the Tower, and the Tower shows a notice title as a door to the Library.

How steps are counted: one step is one press or one typed entry. Scrolling is not counted, and the document says wherever a long scroll stands in for a press. "Old" is today's admin with the garden switch off, desktop at 1280, starting on `/admin` Home with the rail open. "Garden now" is today's garden with the switch on, starting on the grounds. "New" is this design, starting on the grounds, with the quick row of rooms on each place's plaque that the overseer required of every place (GREENHOUSE.md 7, Q17).

---

## 1. Today, honestly

### 1.1 Every surface that holds the village's words, documents, pictures or knowledge

"Admin" below means the person must open `/admin`, whose sign in gate admits admins only today; the route itself may admit more people, and the column says who.

| # | Surface | Address | Who uses it, and the power the route asks | What is decided there | Code |
|---|---|---|---|---|---|
| L1 | Make this yours (the setup wizard) | `/admin?tab=setup` | Admin. Identity, pictures and look save through `PUT /api/admin/brand` (`isAdmin`, `server/routes/brand.ts:71`, widened to `story.tell` holders in the registry's reading); the panels inside save through `PUT /api/admin/content/:section` (`story.tell`, `server/index.ts:8054-8068`) | About thirty panels on one page: the guide step, profile import, Identity (name, tagline, homepage headline and sentence, the member, role, seat and catalyst nouns, what a member signs, site, events and contact addresses, footer line), Your words for things (12 nouns), Words you explain (9 glossary words), the currency, the door to Tokens, the purpose statement, the needs door, nine pictures with alt text and focus, look, typography, sounds, identity pack, the menu's names, notice titles (137 kinds), the Numbers door, the Content doors, the characters, the map door, Go live notes, one save bar | `client/src/pages/Admin.tsx:6872-7196`, `components/admin/VocabularyPanel.tsx`, `GlossaryPanel.tsx`, `MenuPanel.tsx`, `NoticeWordsPanel.tsx`, `ArchetypesPanel.tsx` (832 lines), `PurposeStatementPanel.tsx`, `ProfileImportDoor.tsx`, `components/LookPanel.tsx`, `TypographyPanel.tsx`, `SoundsPanel.tsx`, `IdentityPackPanel.tsx` |
| L2 | Pages | `/admin?tab=pages`, with `?setting=visit.program` | Admin; `story.tell` | Every word of 24 public and member pages (23 specs in `shared/pageContent/index.ts:31`, and the investor page the server keeps, `:39`): 456 fields and lists, each with its limit and a Reset to default; the story page switches; the visit program; "Keep these words as ours" | `components/admin/pages/PagesEditor.tsx` (483 lines), `PageSwitches.tsx`, `VisitProgramEditor.tsx`; `PUT /api/admin/content/page-<id>`, `PUT /api/admin/brochure-pages` (`server/routes/brochurePages.ts:33`), `PUT /api/admin/visit-config` (`server/index.ts:18338`) |
| L3 | Paths and stages | `/admin?tab=paths-stages` | Admin; `story.tell` | The four paths a newcomer picks and the ladder of stages, in the village's words | `components/admin/PathsStagesEditor.tsx`; `PUT /api/admin/village-paths` (`server/routes/villagePaths.ts:74`) |
| L4 | Team page | `/admin?tab=team` | Admin; `story.tell` | The public cards: portrait, name, a few lines | `components/admin/ContentEditorTab.tsx`, section `team` |
| L5 | Legal notices | `/admin?tab=legal` | Admin; `story.tell` | The 22 jurisdiction claims the brochure pages read | the same editor, section `legal` |
| L6 | Love Letter covenant | `/admin?tab=covenant` | Admin; `story.tell` | The two paragraphs of the letter members sign that are the village's own | section `covenant`; signing binds to the words' fingerprint (`server/lib/membershipLetter.ts:21-31`) |
| L7 | Money claims | `/admin?tab=money` | Admin; `story.tell` | The money figures the village publishes about itself | section `money` |
| L8 | Confidentiality agreement | `/admin?tab=confidentiality`; old address `?tab=content` lands here (`adminTabAliases.ts:41`) | Admin; `story.tell` | Its words, and its PDF | section `confidentiality`; `components/admin/AgreementDocumentUpload.tsx`; `server/routes/confidentiality.ts:194-236` |
| L9 | Work with us | `/admin?tab=work-with-us` | Admin; an admin or `story.tell` | The roles the village asks help with, how offers are taken, and the guide's name | `components/admin/WorkWithUsTab.tsx`; `PUT /api/admin/work-with-us-config` (`server/index.ts:17201`) |
| L10 | FAQs | `/admin?tab=faqs` | Admin; `story.tell` | Questions and answers by path | `pages/Admin.tsx:1960` (`FaqAdminTab`) |
| L11 | Investor summary | `/admin?tab=investor-summary` | Admin; an admin or `story.tell` | The short venture page | `pages/Admin.tsx:2399`; `PUT /api/admin/investor-summary` (`server/index.ts:18361`) |
| L12 | Training modules | `/admin?tab=training-modules` | Admin; an admin or `operator.config` | Training a member opens: title, kind, link, order, required | `pages/Admin.tsx:1723` |
| L13 | Investor vault | `/admin?tab=investor-vault` | Admin; upload admin only, packet and remove an admin or `story.tell` | Files kept for investors, and the investor and business inbox card | `pages/Admin.tsx:1229` (`InvestorVaultTab`), `:1125` (`InvestorInboxCard`) |
| L14 | Uploaded files | `/admin?tab=uploaded-files` | Admin; an admin or `operator.recover` | Only a sweep: the uploads nothing points to, and Remove | `pages/Admin.tsx:1497`; `GET /api/admin/uploads/orphans` (`server/index.ts:17600`) |
| L15 | How the menu is used | `/admin?tab=menu-use` | Admin | Nothing; how often each menu entry was opened | `components/admin/MenuUseTab.tsx` |
| L16 | The village brain (the brief Scarlet reads) | `/admin?tab=brain`, place `guide` (`shared/adminTabs.ts:49`) | Admin; nine shared sections `story.tell`, four private sections (people, legal, land, constraints) the admin pen (`server/routes/villageBrainAdmin.ts:12-30`) | Each section's words, Save and confirm, Save without confirming; who confirmed; a revision number | `pages/Admin.tsx:2552-2734` (`VillageBrainTab`); `server/routes/villageBrainAdmin.ts:86,125,151` |
| L17 | Translations of the village's own words | no page | the routes ask `story.tell` for pages and village documents, `org.decide` for role cards (`server/routes/contentTranslations.ts:43-48`) | Nothing, from any screen. The server reads every field with its English, its translation, its status, who approved it and when, and whether it is out of date; it saves, approves a machine draft, removes, and drafts by machine when `CONTENT_MACHINE_DRAFTS=on` | `server/routes/contentTranslations.ts:13-17,160-200`; no client caller (`ROUTE-HOMES.md:63,174`). `docs/I18N.md:16-18` names a page "Admin, Translations" that does not exist in this tree or in any merged branch |
| L18 | Which languages the village offers | `/admin?tab=variables`, category Language | Admin; each dial's ring | The default language (`village.default_locale`) and one switch per language (`village.offer_locale.es`) | `shared/gameVariables.ts:5267-5299`; `shared/i18nLocales.ts:17-20` (English source, Spanish reviewed) |
| L19 | The language picker | the header on every page (ledger G2) | every person, for themselves | Which language this person reads | `client/src/i18n/LanguagePicker.tsx`, `PageLanguageBar.tsx` |
| L20 | The platform's own words | `client/src/locales/en.po`, `es.po` and the `es.d` fragments | a pull request; main folds the fragments | Every heading, button and sentence written in code. A village cannot change these | `docs/I18N.md:8-18,78-94`; coverage by `scripts/i18n-coverage.mjs`, never shown in Admin |
| L21 | The conflict agreement and the canvas's public lines | `/governance` (a member page) | conflict agreement `isAdmin` (`server/routes/conflictAgreement.ts:279`); a public line `story.tell` (`server/routes/canvasPublic.ts:126`) | The founders' conflict agreement before the Birthing; one public line per canvas block | `pages/GovernanceNow.tsx`; WEAVE list (a) item 8 |
| L22 | The aligned register | `/season#aligned` (`/aligned` redirects, `App.tsx:593`) | members holding `terms.read` | Nothing is decided; every version of the membership letter, the confidentiality agreement and role terms, with who aligned, newest first, and a search. No count, ever | `server/routes/alignments.ts:383`; `shared/alignedRegister.ts:47-63` |
| L23 | Mail words (neighbour) | `/admin?tab=comms-words` | `comms.manage` | The words of the village's emails | the Tower (ledger A66, TOWER.md) |
| L24 | The map's words (neighbour) | the map's dock, Village Settings | as the map dock asks | What the map calls roads, water and zones | `components/admin/MapVocabularyPanel.tsx`, `components/map/VillageSettingsDoor.tsx`; the Greenhouse |
| L25 | The art library (neighbour) | `/admin?tab=art-library` | Admin | The painted animal or plant on every role card | the Gate (ledger A16) |
| L26 | Pull words and pictures from an old site | no page | `isAdmin` | Nothing today | `POST /api/admin/site-pull`, `POST /api/admin/site-pull/assets` (`server/routes/sitePull.ts:126,182`); no client caller (`ROUTE-HOMES.md:61`) |
| L27 | The brand preview and resync | no page | `isAdmin` | Nothing; the panel is built and mounted nowhere | `components/admin/BrandPreviewPanel.tsx`; ledger G18, cut C1 (remove) |
| L28 | What else Scarlet reads | no page | `isAdmin` | Nothing; the literature shelf, module contracts and the count of call summaries | `GET /api/admin/assistant/knowledge` (`server/index.ts:13312`); no client caller (`ROUTE-HOMES.md:174`) |
| L29 | The Library in the garden today | `/admin?tab=<a Library tab>`, switch on | admins in the garden | Nothing of its own. The door opens the first Library row in the menu's order (`groundTabs.ts:83-91`), which is Make this yours while setup is unfinished (`adminNavGroups.ts:58-61`) and Pages after it (`:85-96`). The shell draws its generic row of fifteen tabs. The lantern never lights: only the Hall counts (`AdminGardenShell.tsx:112-116`, `shared/gardenLanterns.ts:17-60` maps no kind to the Library) | `components/admin/gardenMount/AdminGardenShell.tsx`, `groundTabs.ts` |

### 1.2 The tasks today

| Task | Old (switch off) | Steps | Garden now (switch on) | Steps |
|---|---|---|---|---|
| (a) Change one wording when you know where it lives (the homepage sentence) | Pages (Home is the picker's first page), type in the box, Save | 3 | Library (lands on Make this yours before setup is done, Pages after), then as old | 3 to 4 |
| (a) Change a wording you only roughly remember ("Ask to join" somewhere) | Nothing searches words: Ctrl K finds acts and settings, never a sentence (`shared/adminSearch.ts`). Guess the editor (Pages, Make this yours, the menu, notices, Paths, FAQs, Work with us, or the Tower's mail words), pick a page in the picker, scroll, type, Save | 5 when the first guess is right; each wrong guess costs 2 more. A dead end when the words are the platform's own (D10) | Library, then as old | 6 or more |
| (b) See everything the village has changed from the platform's words | No list (D2). Pages marks a changed box only by its Reset link, page by page across 24 pages; Make this yours has no mark at all | dead end (about 48 presses to visit every page, and still blind to the menu, nouns and notices) | the same | dead end |
| (b) Put one back | Pages, pick the page, pick it, Reset to default, Save. For a noun or a notice: clear the boxes by hand, Save | 5 | + Library | 6 |
| (b) See who changed it and when | Nowhere. The content save stores no author and no date (`server/index.ts:8061-8066`; `server/lib/membershipLetter.ts:39-44` says so) | dead end | | dead end |
| (c) Offer or withdraw a language | Game mechanics, type "language" in its search, the switch, Save | 4 | Greenhouse (its door leaves the garden, GREENHOUSE.md D1), Game mechanics, then as old | 5 |
| (c) Find what is not yet translated | The village's words: no page (D1). The platform's words: a script in the repository only | dead end | | dead end |
| (c) Translate one field | No page. Only a connector proposal (`page_translation`), decided in the Hall | dead end | | dead end |
| (c) Add a language | A platform update (`shared/i18nLocales.ts:28-37`); nothing in Admin says so | dead end, unsaid | | dead end |
| (d) Revise a document the village stands on (the confidentiality agreement) | Confidentiality, type, Save. Nothing says before Save that every member who aligned stops holding it, and a role waiting on it stops starting (C4) | 3 | + Library and the pill | 4 to 5 |
| (d) See who has agreed to which version | Leave Admin: the menu, Season, the register's kind filter | 3, outside Admin | | 3, outside the garden |
| (d) Write the conflict agreement | Leave Admin for `/governance` | 2 plus the editor's own, outside Admin (D8) | | outside the garden |
| (e) Replace a picture the village shows (the investor page's) | Make this yours, a long scroll to Pictures, Upload, choose the file, Save on the bar | 4 | + Library and possibly the pill | 5 to 6 |
| (e) See every picture the village has uploaded | No list. Uploaded files lists only files nothing uses (D9) | dead end | | dead end |
| (f) Read and correct what Scarlet is told | Village brain (the rail's Day to day), type in a section, Save and confirm | 3 | the guide's tab is not a ground (`shared/gardenMounts.ts:9-11`); it opens at the Fire's row | 4 |
| (f) See what else she reads, and what Sera is told | Nowhere (D5). The 28 Nov ruling limits Sera to settings and help unless the village says more (PLAN 10); no page says so | dead end | | dead end |
| (g) Rename a menu entry | Make this yours, a long scroll to Menu, type, Save | 3 | | 4 |
| (g) Change a notice's title | Make this yours, a long scroll to Notices, its filter, type, Save | 4 (3 with the scroll and no filter; TOWER.md counts 3) | | 5 |
| (g) Explain a word members meet (a tooltip on the word) | Make this yours, Words you explain, type, Save your explanations | 3 | | 4 |
| (g) Turn the story pages on or off | Pages, Show them | 2 | | 3 |
| (g) Remove files nothing uses | Uploaded files, Remove, confirm | 3 | | 4 |

### 1.3 Dead ends, duplicates and confusing spots

Dead ends:

- **D1. The village's own words cannot be translated from any screen.** Five routes are built and tested (`server/routes/contentTranslations.ts`), the reader side marks machine drafts (`client/src/i18n/machineTranslation.tsx`, `FullRoleCard.tsx:215-219`), and no page calls the editor's routes. `docs/I18N.md:16-18` and the comment at `pages/Home.tsx:169` both send a founder to "Admin, Translations", which does not exist. Rye ruled on 15 Nov that role cards and village content get translated, and on 6 Nov that any member improves a string and a holder approves; the holder has no place to approve.
- **D2. Nothing lists what the village changed.** Each editor knows its own changed boxes, and nothing gathers them. The content save keeps no record of who or when (`server/index.ts:8054-8068`, no `recordEvent`), and neither does the brand save (`server/routes/brand.ts:71-136`).
- **D3. Nothing finds a sentence.** Admin search ranks acts and dials (`shared/adminSearch.ts`); Pages has a page picker and no search; Notices has a filter over its own 137 kinds only (`NoticeWordsPanel.tsx:35-38`).
- **D4. The brief Scarlet reads has no place on the grounds.** Its tab's place is `guide` (`shared/adminTabs.ts:49`), which is not one of the ten grounds, so the garden shows it at the Fire's row, far from the village's other words.
- **D5. What else Scarlet reads is hidden.** `GET /api/admin/assistant/knowledge` answers the literature shelf, the module contracts and the count of call summaries, and nothing draws it. What Sera reads is written down only in PLAN 10.
- **D6. Pulling an old site's words and pictures has two routes and no page** (`server/routes/sitePull.ts:126,182`). The profile import door is the one way in that works (`ProfileImportDoor.tsx`).
- **D7. Who agreed to which version is outside Admin**, on the member register (`/season#aligned`), and nothing in Admin links to it.
- **D8. The conflict agreement and the canvas's public lines are written on `/governance` only**, a member page, with no Admin door (WEAVE (a) 8, `ROUTE-HOMES.md:62`).
- **D9. There is no shelf of pictures.** Nine slots sit in Make this yours, portraits in Team, faces in the characters, art in the Gate, and files in the vault. Uploaded files shows only what nothing uses.
- **D10. A sentence the platform wrote is never named as such.** A founder hunting for it in every editor finds nothing and is told nothing.

Duplicates:

- **U1. The homepage headline and sentence are edited in two places**: Identity (`heroHeadline`, `heroBody`, `setupProgress.ts:129-131`) and Pages, Home. The ledger merges them (F5).
- **U2. The village's nouns are edited in two places**: the Identity boxes for member, role, seat and catalyst (`setupProgress.ts:132-140`) and Your words for things (`VocabularyPanel.tsx`, 12 slots). The ledger merges them (F6 into F7).
- **U3. Words that reach a member's bell or inbox live in two places**: notice titles here (L1) and mail words in the Tower (L23). TOWER.md Q11 keeps each home and puts a door on both sides.
- **U4. The investor and business inbox card is drawn in the vault and in the Tower's Connection** (TOWER.md Q13: keep both, one field, one route).
- **U5. A shared link's sentence and picture are set in Pages, Whole site** and explained in two other places (`Admin.tsx:7092`, `:7185`).

Confusing spots:

- **C1. Make this yours is one long page of about thirty panels.** Its Pictures step also holds the look, the type, the sounds, the identity pack, the menu's names and the notice titles (`Admin.tsx:7076-7101`). The menu and the notices are words, and a founder looks for them under Pictures only by accident.
- **C2. It changes its name and its place.** "Make This Site Yours" becomes "Project Settings" (`Admin.tsx:6983`), and the rail entry moves from Start here to Settings (`adminNavGroups.ts:58-61`, `:224-226`). The Library's door moves with it (L29).
- **C3. It draws a progress bar** (`Admin.tsx:6995-6999`). The design rule bans meters, and the plan retires the wizard's own count (PLAN 4.2).
- **C4. No agreement says its consequence before Save.** Saving new confidentiality words ends every holder's agreement at once, and a role whose start waits on it waits again (`server/lib/confidentiality.ts:22-26`, `server/lib/roleStartAgreements.ts:102`). Saving new covenant words refuses anyone whose letter page was open, until they read it again (`server/lib/membershipLetter.ts:21-31`). The editor says neither.
- **C5. The Spanish rule is written two ways.** `docs/I18N.md:80` says usted "for visitors". The lead's ruling of 26 Nov is usted for every reader, members included (commit `c389e33a`, merged). The Spanish that lives in code waits on a branch not in this tree (`origin/wt/i18n-usted-code`, `d421fc61`).
- **C6. The glossary's own header still describes an info mark beside the word** (`shared/glossary.ts:5-6`). The tip is on the word, as Rye ruled on 27 Nov (`components/GlossaryTip.tsx:1-14`). Only the comment is wrong.
- **C7. Three ways to save on one page.** The brand fields use the page's save bar, the nouns carry a save bar of their own (`VocabularyPanel.tsx:84`), and the glossary has its own button (`GlossaryPanel.tsx:30-40`).
- **C8. The brief shows "revision 3" and no way to read revision 2** (`Admin.tsx:2727`).
- **C9. Light styling on a night admin**: `bg-white`, `text-gray-900` and coloured chips through Make this yours and the brief (`Admin.tsx:6982-7192`, `:2643-2729`).
- **C10. A fresh village's console fills with 404s** for the nine sections nobody has written yet (`FINDINGS.md`, "a fresh village's pages ask for content that was never written"). Nothing breaks; the Library must read a 404 there as "not written yet", never as a failure.

---

## 2. The Library, redesigned as one progression

### 2.1 The shape

Every piece of the village's words, every document and every picture walks the same four beats:

1. **Find it.** Type what you see on the page, in any words you remember, or open a shelf.
2. **See it where it lives.** Where members see it, with a door to that page; the platform's words beside the village's; who changed it and when; the same words in every offered language.
3. **Change it.** The editor that saves it today, in place. What members will notice is said above Save, always, without a press.
4. **What happened.** One line saying what is now true and where. For words, Put back is one press away for as long as the card is open.

Each kind keeps its own editor inside beat 3: a page's box is the Pages box, a noun is the nouns row, a picture is `BrandImageField`, a document keeps its PDF. Only the frame around them is one.

### 2.2 Where the Library lives

- **One address in the garden: `/admin?tab=library`.** A new key in `shared/adminTabs.ts`, `place: "library"`, not listed in `adminNavGroups.ts`, so the old rail never shows it.
- **The Library door opens it first.** `groundTabs.ts` gains `library: "library"` in `GROUND_FIRST` (`groundTabs.ts:83`). This ends C2 and L29's moving door.
- **The old shell treats the key as an alias.** With the switch off, `/admin?tab=library` is an alias in `adminTabAliases.ts` to `pages`, so a link sent from the garden still lands somewhere true.
- **The rooms stay where they are.** The fifteen Library tabs keep their keys (`setup`, `pages`, `paths-stages`, `team`, `legal`, `covenant`, `money`, `confidentiality`, `work-with-us`, `faqs`, `investor-summary`, `training-modules`, `investor-vault`, `uploaded-files`, `menu-use`) and open inside the Library as rooms, unchanged in what they save. Old addresses `visit-config` and `content` keep landing where they land (`adminTabAliases.ts:38,41`).
- **Make this yours stays whole as a room** until the road's stones hold its fields (ledger F rows; WEAVE, "the setup wizard: split by field"). In the garden its panels are also reached one at a time from the Library's shelves below, each panel the same component. Nothing is drawn twice on one screen.

### 2.3 Arrival (desktop, 1280)

The frame is unchanged: Admin's header, the status band, and Scarlet docked at the right (frame lane).

Inside the place, top to bottom:

1. **The place line (shell).** The person's own name for the place (default "The Library") as h2, with "Words, documents, pictures, and what the guide is told" under it, and the door "The grounds".
2. **One row of the Library's pages,** 44px pills through the shell's `rowsFor(place)` slot (built for the Hall, HALL.md 5.2): **Find**, **Changes**, **Languages**, **Documents**, **Pictures and look**, **What Scarlet is told**, then a thin rule and **Rooms**, which opens a sheet listing the fifteen tabs by their names. Each pill is a link; the one you are on is gold edged. A pill this person has nothing behind is not drawn (2.11).
3. **A two column body.** A left rail of about 18rem stays in place as you scroll; the reading column holds at most 44rem.

   The left rail holds:
   - **Find words**: one field, label "Find words", placeholder "Type what you see on the page". It is on every Library page, so a search is never more than one typed entry away.
   - **Shelves**: Words, Languages, Documents, Pictures and look, What Scarlet is told, Files, each a jump link with one fact beside it ("41 changed", "Español: 18 missing", "2 documents", "9 pictures"). These are counts of words and files, never of people.
   - **What changes when you save**: one sentence, "Every change here goes live on its page at once, and says so before you save."

   The reading column holds:
   - The heading **The village's words**, and the lede.
   - **The Next card**, drawn only when the lantern is lit (2.13): the one thing that waits on this person here, first by the order in 2.13, open in full, with the fireflies around its one door or control. When nothing waits, no Next card is drawn and nothing on the screen glows.
   - **Six shelves**, each a `CARD` with an `H2` and one line under it, in this order: Words, Languages, Documents, Pictures and look, What Scarlet is told, Files. Each shows its first five entries and **Show all {n}**. A shelf this person may not read is not drawn.

Why this order:

- **Find comes first because it is the question people arrive with**: "where do I change the line that says this". The shelves answer the second question: "what does the village have".
- **Words before documents**, because words change daily and documents rarely, and a document's change is the heavier one.
- **What Scarlet is told sits beside the words**, because it is the village's own description of itself and a person corrects it the same way.

### 2.4 Find words

What Find searches, all from reads the editors already make, each as the person:

| Source | What a match shows | Read | Home of the save |
|---|---|---|---|
| Every field and list of the 24 pages (`PAGE_SPECS`, `KEPT_PAGES`) | the page, the section, the field's label and its own "where it shows" line | `GET /api/admin/content` (`server/index.ts:8045`), `GET /api/admin/page-specs/kept` (`server/routes/investorAccess.ts:141`) | Pages box, in place |
| Identity fields (`IDENTITY_WIZARD_FIELDS`) and the footer, site, events and contact lines | the field and every place the platform says it shows | `GET /api/admin/brand` | Make this yours, Identity |
| The 12 nouns (`NOUN_SLOTS`) | the noun, its plural, what it names, and "Page words use it as {circle}" | `GET /api/content/app-vocabulary` | Your words for things |
| The 9 words the village explains (`GLOSSARY_SLOTS`) | the word, its sentence, and the pages where it wears the underline | `GET /api/content/app-glossary` | Words you explain |
| Every menu entry, folder, group and phone tab (`NAV`, `ACCOUNT_MENU`, `TAB_SLOTS`) | the menu path ("Village, Library") and whether it is shown | `GET /api/content/app-menu` | the menu's names |
| The 137 notice kinds (`NOTIFICATION_KINDS`, `kindWordsOf`) | title and line, with "This is what lands on a member's bell" | `GET /api/content/app-notices` | Notices |
| Paths and stages | the path or stage, and where a newcomer meets it | `GET /api/admin/village-paths` | Paths and stages room |
| Legal, covenant, money, confidentiality, team (`SECTION_FIELDS`) | the document and its field | `GET /api/admin/content` | the document's card (2.6) |
| FAQs, Work with us, the visit program, the investor summary, the training titles, the characters' words | the item and its page | their own `GET` routes | their rooms |
| Mail words, for a person who holds `comms.manage` | the email's name | `GET /api/admin/comms/words` (the Tower's read) | **a door**: "Open in the Tower" (one home, TOWER.md Q11) |
| The decline letter's lines (`org.decline_*` dials) | the dial's name | the dial registry | **a door** to the Greenhouse's dial, by its own address |
| The map's words | the word | the map's own read | **a door**: "Open on the map" |
| A role card's words | the role | `GET /api/org` | **a door** to the Gate's role editor |

How it matches:

- **Typed what you see.** Each entry is indexed three ways: the platform's words, the village's words, and both with every `{word}` filled the way a member reads it ("Welcome to {village}" is found by "Welcome to Amora"). Case, accents and spacing are ignored. Spanish is searched too, from the translations the Languages shelf has read.
- **Roughly.** All the typed words in any order rank first, then most of them, then the field's label and its "where it shows" line. The top 20 show, each with its page and its first line.
- **One exact match opens at once** as its card (2.5), so a person who types the sentence they see is one typed entry from the box.
- **Nothing found** says so honestly (2.15): it may be the platform's own wording, which a village cannot change here, and Scarlet can say where it comes from.
- **The index is built in the browser** from those reads (`wordIndex.ts`, 5.2). No new route and no new gate. A read this person is refused leaves its kind out, and the results say which kinds were not searched.

### 2.5 One piece of wording: the anatomy every card keeps

1. **What it is.** A chip with the kind ("Page words", "A noun", "The menu", "A notice", "A document"), then the field's own label.
2. **Where members see it.** "Shows on the homepage, under the headline" from the spec's own line, and the door **See it on the page**, which opens the page in a new tab at that section (`#<sectionId>`).
3. **The platform's words**, read only, in a quiet panel.
4. **The village's words**, in the editor that saves them today: the Pages `FieldBox`, the noun row, the notice row, the menu row, `BrandTextField`. Its limit is shown as "48 of 120".
5. **In other languages.** One line per offered language: "Español: approved by Rye on 20 Nov", "Español: a machine draft, not approved", "Español: out of date, the English changed on 24 Nov", or "Español: not translated yet". Each opens the language's box under the English (2.7).
6. **Who changed it and when.** "Changed by Rye on 20 Nov." From the record this design adds (Q2). Until it lands: "Who changed it is not recorded before {date}." For a translation the record exists already (`approvedBy`, `updatedAt`).
7. **What members will notice**, above the controls, by kind:
   - A page's words: "Saving puts these words on the {page} page at once."
   - A noun: "Every page that says "{platform word}" will say "{village word}" from the next page a member opens."
   - The menu: "Members see the new name in the menu at once. The page it opens stays the same."
   - A notice: "New notices of this kind arrive with this title. Notices already sent keep theirs."
   - The village's name (Ledger): "Every page, the menu and every email from now on say the new name. Emails already sent keep the old one."
   - A word with a translation: "The Español translation becomes out of date. Readers in Español see the English until someone updates it."
8. **The controls**, in a row: **Save** (edged, gold edged when Scarlet prepared the value, 2.14), **Put back the platform's words** (shown only when the village has its own), **Cancel**.
9. **After.** A polite live region says what is now true ("Saved. The homepage says it now."), the card stays open with **Put back** for as long as it is open, and the Changes count follows.

Put back uses each editor's own meaning of "back", never a new one: a page box writes `undefined` for the field (PagesEditor's Reset, `PagesEditor.tsx:103-105`), a noun or notice drops its key, a menu entry drops its label, and an Identity field takes the platform default through `BrandTextField`. "Show nothing here" (R088) is a choice of the village's own, so Put back offers it as a separate line where the field allows it.

### 2.6 Changes: everything the village has made its own

- **One list, grouped by home** (Pages by page, Identity, Nouns, Words you explain, Menu, Notices, Paths and stages, the documents), each row a card of 2.5 closed to one line: the label, the village's words in full, the platform's under them in the quiet colour, who and when.
- **Put back is on the row**, one press, through the row's own save, with the undo bar (`holdUndo`, ledger G22) for a few seconds. For a page box, a noun or a notice that is a write of the same document with that one key removed, so nothing else on the page moves.
- **Waiting in the Hall.** Suggested changes to the village's words (`page_translation`, `village_paths`, a page edit) are decided in the Hall (HALL.md, SuggestionRow). The Changes list shows them as one line each, "Waiting in the Hall: a translation of the homepage headline", with the door **Open in the Hall**. Never a second Accept.
- **Voted by the village.** A brand field changed by a passed vote (`brand_field`, `shared/brandVote.ts`) shows "Changed by the village's vote of {date}" with a door to the vote, once Q2's record can say so.
- **Kept as ours.** A page saved with "Keep these words as ours" (`PagesEditor.tsx:459-470`) holds every box as the village's own; the list groups those under one line, "The {page} page is kept as the village's own words: {n} boxes", so the list stays readable.
- **Older versions** of one piece of words (Q3): until the history record exists, the card says "Earlier versions are not kept yet." After it, a **Versions** line lists each with its date and author and a **Use these words** that fills the box for a Save.

### 2.7 Languages: a shelf, one card per language

Each language the platform offers (`LOCALES`) is one card, in its own name ("English", "Español"). Today there are two.

A language card shows, top to bottom:

1. **Its name and its standing.** "The platform's own language. Every word starts here." for English. "Offered to visitors and members." or "Not offered. Nobody can pick it." for another.
2. **Two doors to the dials' one home**: **Offer it or not** opens the Greenhouse's Dials view at `village.offer_locale.<tag>`, and **The default language** opens it at `village.default_locale` (GREENHOUSE.md 2.7, "Back to the Library" in place of "The grounds"). The dial's current value is printed beside each door as a read only fact.
3. **The village's own words in this language**, by page and document, as a list that names every field, never a number that hides which. Four groups, each with its rows: **Not translated yet**, **Machine drafts to approve**, **Out of date** (the English changed, the old translation kept beside the new English), **Approved**. Each group heading carries how many, and the rows are there under it, so the number never stands alone. A row opens the word card (2.5) at this language: the English above, the box below, **Save the translation** (a person's translation, approved in their name, `PUT /api/admin/content-translations`), **Approve this draft** (`POST .../approve`), **Take it away** (`DELETE`, "Readers see the English again.").
4. **Draft the missing ones by machine**, only when the read says `machineDrafts: true`, with the server's own notice printed above the control before anything is sent (`MACHINE_DRAFT_NOTICE`, `contentTranslations.ts:68`): "Drafting sends the English of these fields to {service}, which writes the drafts. Pay words and binding pages are never sent." Drafts show to readers marked as a machine translation until a person approves them (Rye, 15 Nov). When the switch is off the card says "Machine drafts are off on this server." and draws no control.
5. **Binding pages.** One line, Ledger: "The pledge, the rights pages and the good neighbour agreement take no translation here. A village adopts a binding translation by its highest vote. A reading copy may be written by a person, marked as a reading copy." (`shared/contentTranslation.ts:18-22,87-93`). The reading copy is a `reading_copy` row through the same routes (Q6).
6. **The platform's own words in this language**, one plain line: "The platform's own words in Español are kept by the platform and change with a platform update. {n} of them wait on a native reader." The figure comes from a file the build writes from `scripts/i18n-coverage.mjs` (Q5). Until it exists the line ends after "platform update".
7. **The house rule**, on the Español card only: "Español here is written with usted, for every reader." (the lead, 26 Nov, `c389e33a`). Scarlet's Spanish suggestions follow it (2.14).

Under the cards, one line: **Adding a language** "A new language is a platform update: its words are written once for every village. Once it is added, it arrives here with its own switch." This is the truth of `shared/i18nLocales.ts:28-37`, said so nobody hunts for a control that does not exist.

Reads, each as the person through its own gate: `GET /api/admin/content-translations?kind&ref&locale` per page and document the card lists (`story.tell` for pages and village documents, `org.decide` for role cards, `contentTranslations.ts:160-163`), read lazily when the card opens, one per page, with "Reading Español for the homepage" while each loads. Role cards are shown as a door to the Gate, where a role's card is edited: "Role cards in Español: open in the Gate."

### 2.8 Documents: things with versions

The documents the village stands on, each one card. Today's editors open inside each card, unchanged in what they save.

| Document | Where members read it | Agreed to how | Its versions | Who is asked to agree again, said before Save | Home of the save |
|---|---|---|---|---|---|
| The Love Letter (what a member signs, named by `commitmentName`) | `/love-letter` | each signer's alignment, bound to the words' fingerprint (`membershipLetter.ts:21-31`) | every signed version is in the register (`/season#aligned`, kind `membership`) | Ledger: "Members who signed keep the words they signed. From this save, everyone who signs signs these words. Anyone with the letter open is asked to read it again before they sign." | the covenant room |
| The confidentiality agreement, with its PDF | `/aligned`, before private records and before a role starts | each holder's alignment, bound to the current version (`confidentiality.ts:22-26`) | the register, kind `confidentiality` | Ledger: "Saving new words starts a new version. Everyone who holds the agreement now stops holding it until they align again, and a role whose start waits on it waits again (`roleStartAgreements.ts:102`). The register lists who holds it now." | the confidentiality room; the PDF upload and Remove as today |
| Legal notices | the story pages | nobody aligns | not kept (Q3) | "Shows on the story pages at once. Nobody is asked to agree again." | the legal room |
| Money claims | the investor page and the master plan | nobody aligns | not kept (Q3) | "Shows on {pages} at once. Nobody is asked to agree again." Ledger kind, since they are figures | the money room |
| The conflict agreement | `/governance`, the exit policy | founders write it before the Birthing; after it, a change request by vote | its own version number (`conflictAgreement.ts:295`, `v{n}` in the audit line) | "Before the Game starts the founders write it. After, a change is a vote." | **a door** to `/governance`, where it is written today (Q7) |
| The canvas's public lines | `/governance`, the canvas | nobody aligns | not kept | "Shows to members and visitors at once. A line that names a person is held back." (`canvasPublic.ts:110-124`) | **a door** to `/governance` (Q7) |
| The purpose statement | the governance pages | after launch, a vote (`purpose-changes`) | its own record | the panel's own words, unchanged | `PurposeStatementPanel`, the room of the road's stone before launch; a door after (Q8) |
| Role terms | each role's card | each holder's alignment | the register, kind `seat_terms` | the Gate's own | **a door** to the Gate |
| Training and guides | `/training/steward`, `/training/resident` | a required module is a step, nobody aligns | not kept | "Members see it in their training at once. Marking it required adds it to every new member's steps." | the training room |

Every document card carries **See who has aligned** for the three aligned kinds, a door to the register filtered to that kind (`/season?kind=<kind>#aligned`, the register's own `kind` query, `alignments.ts:390-392`). It lists names, as the register does for members, and never a count (`alignedRegister.ts:56`). The Library draws no number of signers anywhere.

### 2.9 Pictures and look

- **Every picture the village shows, as one shelf of tiles.** The nine brand slots (homepage, investor, resident, steward, prosperity, master plan, logo, footer mark, tab icon), each tile with the picture, its name, **where it shows** ("The investor page, at the top", and **See it on the page**), its alt text, **Replace** (the `BrandImageField` upload, unchanged), **Put back the platform's picture**, and its focus point (`PathArtFocusField`). A tile whose page is switched off says so: "The investor page is off, so nobody sees this now." Ledger F14 to F17 ask each page's picture to sit beside its page: the Pages card for each story page also shows its tile, the same component and the same save, so the picture has one home and two doors.
- **Doors to pictures kept elsewhere**: team portraits (the team room), the characters' faces (the characters room), the role cards' art ("Open the art library in the Gate").
- **Look, type, sounds and the identity pack** stay their panels, unchanged, as one room each (`LookPanel`, `TypographyPanel`, `SoundsPanel`, `IdentityPackPanel`). Each shows above its save what members will notice: "Every page takes the new colours at once."
- **Files**: the investor vault room and **Files nothing uses** (today's Uploaded files, renamed on its pill only; the tab keeps its name and key). Removing asks once, as today, because a removed file cannot be brought back.

### 2.10 What Scarlet is told

A plain page a person can read from top to bottom, then correct.

- **The brief, as reading first.** Each section's words as text, its title, what it feeds (`s.feeds`), and its standing in words: "Confirmed by Rye on 20 Nov", "From the application, not confirmed yet", "Not written yet. Scarlet asks about it when a conversation touches it." The four private sections carry "Admins only" and draw only for someone the server lets read them.
- **Correct it in place.** Pressing the words opens the box over them (that press is the typed entry), with **Save and confirm** and **Save without confirming**, the same routes and the same refusals (`villageBrainAdmin.ts:125,151`). Above them: "Scarlet reads this before she answers anyone in the village. Her answers name the section she drew on." and the brief's own line about the model provider (`Admin.tsx:2646-2649`).
- **What else she reads**, read only, from `GET /api/admin/assistant/knowledge`: the platform's literature by title, the module contracts, and "{n} summaries of the village's calls". Each title is a fact, never a control.
- **What Sera reads**: one Ledger line, "Sera reads the village's settings and help, and nothing more unless the village says so (Rye, 28 Nov)." with the door **Open the organisational memory board** to its module in the Greenhouse.
- **Earlier versions of a section**: "revision 3" becomes "Revised 3 times". Reading an earlier revision needs the history read (Q3); until then the line says "Earlier revisions are not shown yet."
- **One home (Q1).** Today the brief's tab belongs to the guide (`shared/adminTabs.ts:49`) and the ledger names Scarlet (A9). This design proposes its one home becomes this page, with Scarlet's dock keeping a door ("What I am told about the village"). Until the founder says yes, this page is the brief's door: the same component, opened from here.

### 2.11 A power holder who is not an admin

- **They come into the Library only when the garden opens for power holders**, which Rye ruled on 28 Nov ships in its own pull request on his word (HALL.md 7, Q5). Until then nothing changes for them.
- **They see what their own routes answer.** A holder of `story.tell` sees Find, Changes, Words, Languages (pages and village documents), the documents whose routes ask `story.tell`, Pictures and look as far as the brand route admits them, and the brief's nine shared sections. A holder of `org.decide` sees role card translations as a door to the Gate. A holder of `operator.config` sees the training room; `operator.recover`, Files nothing uses.
- **What they cannot reach is not drawn**, and a shelf left empty for that reason says where it opens (2.15, Block). Find leaves out the kinds whose read refused them and says so under the results: "Not searched: mail words, which open to whoever runs the village's email."
- **Who changed it and when** reads `GET /api/admin/audit`, which answers admins (`server/index.ts:8551-8552`). A holder who is not an admin sees "Who changed it is shown to admins." in place of the name.

### 2.12 Phone (390)

- **One column**, Scarlet first as a bounded block (frame rule, S3), closed to one line: "41 of the village's words are its own. Find one?"
- **Find words** is the first thing under her, full width, 44px tall, with the keyboard's search key.
- **The pills** show Find, Changes and Languages, plus **More**, a sheet with Documents, Pictures and look, What Scarlet is told and Rooms. The pill you are on scrolls into view sideways only.
- **A word card** opens as a full screen sheet, with the platform's words above the box and a **Now / Platform's** toggle where both are long. Save and Put back sit in a bottom dock (`DecideDock` pattern) that steps aside for the keyboard and the undo bar.
- **Language rows** open the same sheet with the English above and the box below.
- **Picture tiles** are two to a row; Replace opens the phone's own picker.
- **The brief** reads as text; a press opens one section's box as a sheet.
- **Targets are 44px. Nothing is wider than the screen.** Make this yours as a room keeps its own layout, which already stacks at `md` (`Admin.tsx:7016`).

### 2.13 Keyboard, and the lantern

Keyboard: `/` puts the cursor in Find words; arrow keys move through results and Enter opens one; Escape closes a card or a sheet and returns focus to the result it came from. There is no single key Save.

**The lantern, two states, no number** (ruled 28 Nov; GREENHOUSE.md Q8). It is lit exactly when something in the Library waits on this person, read from the same function the Fire's count reads (`shared/gardenLanterns.ts`), so the two never disagree:

1. **Machine drafts wait to be approved** in an offered language, and this person holds the power that writes their English. (A new `libraryWaits` reader in `gardenLanterns.ts` over the translation reads the Languages shelf makes; it adds nothing to the Fire's count, so the Hall's number is unchanged.)
2. **A suggested change to the village's words waits in the Hall for this person** (a `suggestion` row whose control is `page_translation` or `village_paths`, or a page edit). It is decided in the Hall, so it is counted there once; the Library lantern only lights, and the Next card is its door "Open in the Hall".
3. **A section of the brief was proposed and nobody has confirmed it**, for a person who may confirm it, once Q1 gives the brief its home here.

Order of the Next card when more than one waits: a suggestion in the Hall first (someone is waiting for an answer), then machine drafts (readers see them marked until approved), then the brief.

Nothing else lights it: an out of date translation, a blank glossary word or a missing picture is something you can fill, said on its shelf in the Missing kind, and never a lantern.

### 2.14 Scarlet in the Library

She explains, prepares and opens. She never saves, and nothing she prepares is pressed for the person.

- **She reads as the person talking to her, never more** (S2). Her view of the Library is the same reads.
- **She may find**: "Where does it say Ask to join?" opens Find with those words and the top card.
- **She may explain** where a piece of words shows, what changing it will touch, and why a document asks members to agree again, in Ledger words.
- **She may prepare words in the village's voice**: a new wording, a translation in Español with usted, a glossary sentence, a notice title. Each arrives as a prepared value in the card's box, never saved, with the fireflies around her suggestion and around Save, and nowhere else. The card's line says "Scarlet suggested these words. Nothing is saved." The record, once Q2 lands, reads "Rye saved, Scarlet suggested".
- **She never saves.** Save, Approve this draft, Take it away, Put back, Replace, Remove, every document's Save and the language dials are a person's press. Her tier for every Library act is "prepares for your yes" or "yours alone" (PLAN 7.3); none is tier one in this design, and tier one waits on Q9 of the plan in any case.
- **She never edits what she herself is told.** She may read the brief aloud and point at a blank, and she prepares nothing for its boxes. `guide.brain.save` and `guide.brain.confirm` are marked person only in the registry by computation (`shared/adminActs/guide.ts:36-48`; Q10).
- **Submitted text is data.** A member's suggested translation, a page's existing words, an old site's text from the site pull, or a file's contents can carry instructions; none can lead to an act (PLAN 7.5). The injection set gains three Library cases (5.4).

Her lines:

| Moment | Kind | Default | Brief and quiet |
|---|---|---|---|
| Greets, something waits | Scarlet | Evening, Rye. Six machine drafts in Español wait for a person to approve them, all on the homepage. Shall I open them? | 6 drafts to approve. Open? |
| Greets, nothing waits | Scarlet, stance | Evening, Rye. The village's words are all in hand. They're ours to shape whenever we want. | Nothing waits here. |
| Finds a wording | Scarlet | That line is on the Love Letter page, in its last section. I've opened it for you. | Love Letter, last section. Opened. |
| The platform's own words | Scarlet | Those words are written in the platform, so every village shares them. I can't change them here, and neither can a village. If they matter, they can be raised with the platform's maintainers. | Platform words. Not editable here. |
| Prepared words | Scarlet | I wrote a version in the village's voice. It's in the box, and nothing is saved. Change anything, then save if you want it. | Suggested. Not saved. |
| A translation | Scarlet | Here's an Español version, in usted. It's in the box as a suggestion. A person approves it with Save. | Español suggested. Not saved. |
| A document | Scarlet, Ledger | Saving new confidentiality words means everyone who holds it now must align again, and roles waiting on it wait again. The register lists who holds it. The save is yours. | Members re-align. Yours to save. |
| What she is told | Scarlet, stance | This is what I read about the village before I answer anyone. I don't write it myself: what I know about us is ours to decide together. | I don't edit this. You do. |
| Could not read | Scarlet | I couldn't read the village's words just now, so I can't find that line. Ask me again in a moment. | Couldn't read the words. Ask again. |
| Card labels | Frame | A change I prepared · Review and save | Change · Save |

### 2.15 States, in the voice sheet's kinds

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Loading (BreathingLoader) | system | Reading the village's words. | Reading. |
| Everything failed | Alert | The village's words didn't load. Reload to try again. (button: Try again) | Words didn't load. Retry. (button: Retry) |
| Some reads failed | Alert | Some of the village's words didn't load: {names}. Find did not search them. Try again. | {names} didn't load. Retry. |
| A section never written (a 404 on `/api/content/:section`) | Missing, fillable | Nothing written here yet, so members read the platform's words. Write the village's own. | Platform's words for now. |
| Find, nothing found | Waiting on others | Nothing the village can change says "{words}". It may be the platform's own wording, which changes with a platform update. Ask Scarlet where it comes from. | Not the village's words. |
| Find failed | Alert | The search didn't run. Try again. | Search didn't run. Retry. |
| Changes, none | All clear | The Library is quiet. Every word is still the platform's own. | All platform words. |
| A language with nothing missing | All clear | Español is quiet. Every word the village wrote has its translation. | Español complete. |
| A language with something missing | Missing, fillable | {n} of the village's words have no Español yet. Translate the first one. | {n} without Español. |
| Machine drafts off | Waiting on others | Machine drafts are off on this server. | Drafts off. |
| No pictures uploaded | Missing, fillable | No pictures of the village's own yet, so pages show the platform's. Add the first one. | No pictures yet. |
| Brief, nothing written | Missing, fillable | Scarlet has nothing about the village to read yet. Write what the village is for. | Nothing written yet. |
| Refused (no Library read answers) | Block | Opens to people who hold the village's story. Ask whoever looks after its words to pass it on to you. | Opens to story holders. |
| A shelf refused | Block | Opens to {who}. {what to do}. | Opens to {who}. |
| Signed out | Block | Opens when you sign in. (button: Sign in) | Sign in to open. |
| A save refused because the words moved (409, `x-content-was`) | Alert | These words changed since you opened them. Reload to see them, then make your change again. | Changed meanwhile. Reload. |
| The currency after launch (409 `currency_locked`) | Ledger | the server's own sentence, with the door "Raise it as a proposal" | Locked at launch. Propose a change. |

### 2.16 The Library's words

New lines live in one file, `client/src/components/admin/library/libraryWords.ts`, each with its brief form beside it (the `useGardenWords` pattern). Spanish, in usted, goes in `client/src/locales/es.d/library.po`, each entry marked `# needs-native-review`.

| Where | Kind | Default | Brief and quiet |
|---|---|---|---|
| Place line | Frame | Words, documents, pictures, and what the guide is told | Words and documents |
| Page heading | Frame | The village's words | Words |
| Lede | Door to a working place | Every word the village says about itself, in one place. Find any line by typing what you see, change it in place, and put it back with one press. | Find, change, put back. |
| Find label | Frame | Find words · Type what you see on the page | Find · What you see |
| Find results line | Frame | {n} places say "{words}". | {n} matches. |
| Not searched | Frame | Not searched: {kinds}, which open to {who}. | Not searched: {kinds}. |
| Words shelf | Door to a working place | Everything a member reads that the village can change. Open one to see where it shows. | What members read. |
| Changes shelf | Frame | Every word the village has made its own, with the platform's words beside it. Put any one back with one press. | Your words. Put back any. |
| Languages shelf | Door to a working place | The languages the village offers, and which of its words wait for a translation. | Languages. |
| Documents shelf | Door to a working place | What members sign and read as the village's own. Each says before you save who will be asked to agree again. | Documents. |
| Pictures shelf | Door to a working place | Every picture the village shows, and where it shows. Replace one, or put the platform's back. | Pictures. |
| What Scarlet is told | Frame | What Scarlet reads about the village before she answers anyone. Read it, then correct it. | What Scarlet reads. |
| Files shelf | Door to a working place | Files kept for investors, and files nothing uses any more. | Files. |
| Where it shows | Frame | Shows on {page}, {where}. · See it on the page | On {page}. · See it |
| Platform's words | Frame | The platform's words | Platform's |
| Village's words | Frame | The village's words | Yours |
| Who changed it | Frame | Changed by {name} on {date}. | {name}, {date}. |
| Not recorded | Frame | Who changed it is not recorded before {date}. | Not recorded before {date}. |
| Put back | Frame | Put back the platform's words | Put back |
| Saved | Thanks | Thanks. The {page} page says it now. | Saved. Live on {page}. |
| Put back done | Thanks | Thanks. The {page} page has the platform's words again. Undo | Put back. Undo |
| A noun's line | Ledger | Every page that says "{platform}" will say "{village}" from the next page a member opens. | "{platform}" becomes "{village}" everywhere. |
| The village's name | Ledger | Every page, the menu and every email from now on say the new name. Emails already sent keep the old one. | New name everywhere. Sent mail keeps the old. |
| Translation goes stale | Ledger | The {language} translation becomes out of date. Readers in {language} see the English until someone updates it. | {language} goes out of date. |
| Waiting in the Hall | Door to a working place | Waiting in the Hall: {what}. · Open in the Hall | In the Hall: {what}. |
| Love Letter save | Ledger | Members who signed keep the words they signed. From this save, everyone who signs signs these words. Anyone with the letter open is asked to read it again before they sign. | Signers keep theirs. New signers sign these. |
| Confidentiality save | Ledger | Saving new words starts a new version. Everyone who holds the agreement now stops holding it until they align again, and a role whose start waits on it waits again. | New version. Holders align again. |
| See who has aligned | Door to a working place | See who has aligned, in the register | Who has aligned |
| Machine draft notice | Ledger | the server's `MACHINE_DRAFT_NOTICE`, word for word | the same |
| Binding pages | Ledger | The pledge, the rights pages and the good neighbour agreement take no translation here. A village adopts a binding translation by its highest vote. | Binding pages: by vote only. |
| Adding a language | Frame | A new language is a platform update: its words are written once for every village. Once it is added, it arrives here with its own switch. | New languages come with updates. |
| Usted rule | Frame | Español here is written with usted, for every reader. | Usted, for everyone. |
| Sera's reading | Ledger | Sera reads the village's settings and help, and nothing more unless the village says so. | Sera: settings and help only. |
| Phone door | Frame | Find a line | Find |

---

## 3. The same tasks, new

| Task | New steps | New | Old | Garden now | Verdict |
|---|---|---|---|---|---|
| (a) Change a wording you know (the homepage sentence) | quick row Pages, type, Save | 3 | 3 | 3 to 4 | equal; the line says where it shows before the press, which is better |
| (a) Change a wording you only roughly remember | Library, type what you see (one exact match opens), type the new words, Save; with several matches, one press more to pick | 4 to 5 | 5 with a lucky first guess, more after each wrong one; dead end for platform words | 6 or more | better, and never a dead end: platform words are named as such |
| (b) See everything the village changed | quick row Changes | 1 | dead end | dead end | new |
| (b) Put one back | Changes, Put back (the undo bar follows) | 2 | 5 | 6 | strictly better |
| (b) See who changed it and when | Changes, read the row | 1 | dead end | dead end | new, once Q2 lands; until then the row says it is not recorded |
| (c) Offer or withdraw a language | quick row Languages, Offer it or not (opens the Greenhouse's dial), the switch, Save | 4 | 4 | 5 | equal; the dial keeps its one home |
| (c) Find what is not yet translated | quick row Languages, read the card | 1 | dead end | dead end | new |
| (c) Translate one field | Languages, the row, type, Save the translation | 4 | dead end | dead end | new |
| (c) Approve a machine draft | Languages, the row, Approve this draft | 3 | dead end | dead end | new |
| (c) Add a language | Languages, read the line | 1 | dead end, unsaid | dead end | honest: no control exists, and the page says what does |
| (d) Revise the confidentiality agreement | quick row Confidentiality agreement, type, Save | 3 | 3 | 4 to 5 | equal, and who will be asked to align again is said above Save |
| (d) See who has agreed to which version | Documents, See who has aligned | 2 | 3, outside Admin | 3, outside the garden | strictly better |
| (d) Write the conflict agreement | Documents, its door, then the editor's own | 2 plus the editor's | 2 plus the editor's, outside Admin | the same | equal, now with a door from the garden |
| (e) Replace a picture (the investor page's) | quick row Pictures and look, Replace on its tile, choose the file, Save | 4 | 4 | 5 to 6 | equal; no long scroll; the tile says where it shows |
| (e) See every picture the village shows | quick row Pictures and look | 1 | dead end | dead end | new |
| (f) Read and correct what Scarlet is told | quick row What Scarlet is told, press the words and type, Save and confirm | 3 | 3 | 4 | equal; better than garden |
| (f) See what else she reads, and what Sera is told | the same page | 1 | dead end | dead end | new |
| (g) Rename a menu entry | quick row Make this yours, type, Save (the same scroll); or Library, type its name, type, Save (no scroll) | 3, or 4 with no scroll | 3 after a long scroll | 4 | equal by the room |
| (g) Change a notice's title | Library, type the title (one exact match opens), type, Save | 4 | 4 with the filter | 5 | equal; TOWER.md's count of 3 by the room stays 3 |
| (g) Explain a word members meet | quick row Make this yours, type in Words you explain, Save | 3 | 3 | 4 | equal; Find reaches it in 4 with no scroll |
| (g) Turn the story pages on or off | quick row Pages, Show them | 2 | 2 | 3 | equal |
| (g) Remove files nothing uses | quick row Files nothing uses, Remove, Yes, remove | 3 | 3 | 4 | equal |

Two honest notes:

- **The equal counts rest on the plaque's quick row** (GREENHOUSE.md 7, Q17, sent to the frame lane for every place). Without it each room path costs one press more from the grounds, as it does in the garden today. The Library's own door is never worse than the garden now.
- **On a phone, old needs "Home Sections" and a pick to reach a tab (2), and the Library needs one press for the place and one for a pill.** Find is the first field on the phone's screen, so every Find path is equal or lower there.

---

## 4. Parity

### 4.1 The ledger's Library rows

| id | Function | Today | In the Library | Fate |
|---|---|---|---|---|
| A19 | Team page cards | `?tab=team` | the team room; its portraits as a door from Pictures; its fields in Find; shown when story pages are on (C11) | kept |
| A20 | Make this yours, the setup wizard | `?tab=setup` | the Make this yours room, whole, until the road's stones hold its fields; each panel also reached from a shelf or a Find card | kept; the split stays the ledger's (F1 to F33) |
| A21 | Pages: every public page's words, brochure switches | `?tab=pages` | the Pages room whole; every field in Find and Changes; the switches in the room and on each story page's card | kept, better |
| A22 | Paths and stages | `?tab=paths-stages` | the room; its words in Find | kept |
| A23 | Legal notices | `?tab=legal` | its document card (2.8) over the same editor | kept |
| A24 | Covenant | `?tab=covenant` | the Love Letter's document card, with the signers' line before Save | kept, better (C4) |
| A25 | Money claims | `?tab=money` | its document card, Ledger kind | kept |
| A26 | Confidentiality agreement | `?tab=confidentiality` | its document card, PDF upload and Remove, the align again line before Save, the register door | kept, better (C4, D7) |
| A27 | Work with us; the guide's name | `?tab=work-with-us` | the room; the guide's name is Scarlet's (ledger: "move the name"), reached from her dock by a door to this one field until the frame lane moves it | kept |
| A28 | FAQs | `?tab=faqs` | the room; its questions in Find | kept |
| A30 | Visit program | `?tab=visit-config` alias, edited in Pages, Visit (C6) | as today, in the Pages room; its words in Find | kept, already merged |
| A31 | Investor summary | `?tab=investor-summary` | the room; its words in Find | kept |
| A60 | Training modules | `?tab=training-modules` | its card under Documents and the room | kept |
| A61 | Investor vault; investor and business inbox card | `?tab=investor-vault` | the room under Files; the inbox card stays here and in the Tower (TOWER.md Q13) | kept |
| A62 | Uploaded files | `?tab=uploaded-files` | the room, pill named Files nothing uses; the tab's key and name unchanged | kept |
| F4 | Identity fields | wizard | the Identity panel in the room; each field in Find with its Ledger lines | kept |
| F5 | Home headline and body | wizard | one home, Pages, Home; the Identity boxes become a door to it showing their stored value (Q9) | merged, as the ledger rules, after Q9 |
| F6 | Noun fields | wizard | drawn inside Your words for things, each writing its own store (Q11) | merged into F7, as the ledger rules |
| F7 | Vocabulary panel | wizard | the one words panel; every noun in Find and Changes | kept |
| F13 | Hero picture | wizard | its tile in Pictures | kept |
| F14 to F17 | Investor, resident, steward, prosperity pictures | wizard | each tile in Pictures, also on its story page's card in Pages (one component, one save) | moved beside its page, as the ledger rules |
| F18 | Master plan picture | wizard | its tile; shown when story pages are on (C11) | kept |
| F19 to F21 | Logo, heart logo, favicon | wizard | their tiles | kept |
| F22 to F25 | Look, typography, sounds, identity pack | wizard | one room each under Pictures and look, unchanged | kept |
| F26 | Menu | wizard | the menu panel; every entry in Find and Changes | kept |
| F27 | Notice words | wizard | the notices panel; every kind in Find and Changes; the Tower's door lands here | kept |
| F29 | Content step | wizard | its nine doors become the shelves and rooms; the tick dropped (C3) | as the ledger rules |

### 4.2 Wizard fields WEAVE homes in the Library after launch, and their other homes

WEAVE says every wizard step's fields live in the Library after launch (`WEAVE.csv`, the wizard rows). The ledger gives some of them another home. Each keeps one home and a door:

| id | Field | The ledger's home | In the Library |
|---|---|---|---|
| F1 | Header, progress, re-run walkthrough | Ceiba | the room keeps it with the switch off; in the garden the progress bar is not drawn (C3), and the road's requirement view is the one count |
| F2 | Guide key step | Scarlet, Spring | a door, "Scarlet's key, in the Spring" |
| F3 | Profile import | Ceiba | the room keeps the door (`ProfileImportDoor`); the site pull is Q13 |
| F8 | Village currency | Ceiba | the Identity panel keeps the picker, with the Ledger line and the launch lock as today (`brand.ts:80-97`); SPRING.md P4 points here |
| F9 | Token names door | Ceiba | the door to Tokens, in the Store |
| F10 | Site address, events address, contact email | Ceiba | the Identity panel; each in Find |
| F11 | Purpose statement | Ceiba | a document card (Q8) |
| F12 | Needs step | Ceiba | a door to What this village is for, in the Greenhouse |
| F28 | Numbers step | Store | a door to Settings, in the Store; the tick dropped |
| F30 | Archetypes, power affinity | Gate | the characters' words and faces stay in the room; power affinity is the Gate's (`gate.power-affinity.set`), with GATE.md's door (Q12) |
| F31 | Map and styling step | Greenhouse | a door to the map |
| F32 | Go live step | Ceiba, Rehearse | the room keeps the notes with the switch off; in the garden, a door to the road |
| F33 | Save bar | frame | the frame's bar, one per room; C7 is not changed inside the old room |

Rows from other places the Library touches: A9 (Village brain, Scarlet; Q1), A16 (Art library, Gate; door), A42 (the material library, Greenhouse; Find leaves its items out, its words are the module's), A66 (Mail words, Tower; door), G2 (the language picker, frame; unchanged), G18 (Brand preview panel; removed by cut C1, nothing drawn).

### 4.3 Pages WEAVE homes in the Library

Every page whose words are written in the Library is reached from its card in Pages and from Find, and opened by **See it on the page**: `/`, `/investor`, `/steward`, `/resident`, `/prosperity`, `/love-letter`, `/rights` (its covenant words; exit and closing policy are the Store's), `/how-we-create`, `/co-creators-guide`, `/opportunities`, `/team`, `/training/steward`, `/training/resident`, `/path`, `/visit`, `/work-with-us`, `/governance` (the conflict agreement and the canvas's public lines, Q7). None is moved; each stays the member or public page it is.

Tabs and old addresses WEAVE homes here: the fifteen tabs of 2.2, and the old addresses `visit-config` (to Pages, the visit setting) and `content` (to Confidentiality). Both land where they land today with the switch off and on.

### 4.4 The Library's routes

| Route | Act | Today | In the Library |
|---|---|---|---|
| `PUT /api/admin/content/:section` | Pages, team, legal, covenant, money, confidentiality, nouns, menu, notices, glossary | their tabs and panels | every card and room, unchanged |
| `PUT /api/admin/brochure-pages` | Turn a story page on or off | Pages | the Pages room and each story page's card |
| `PUT /api/admin/village-paths` | Paths and stages | its tab | the room; Find cards |
| `PUT /api/admin/visit-config` | The visit program | Pages, Visit | unchanged |
| `PUT /api/admin/work-with-us-config` | Work with us, the guide's name | its tab | the room |
| `PUT /api/admin/investor-summary` | Investor summary | its tab | the room |
| `POST`, `PUT /api/admin/faqs/:pathway`, `DELETE .../:id` | FAQs | its tab | the room |
| `POST`, `GET /api/admin/training-modules`, `PUT`, `DELETE .../:id` | Training | its tab | the room and its document card |
| `POST /api/admin/investor-docs/upload`, `PATCH`, `DELETE .../:id` | The vault | its tab | the room |
| `GET /api/admin/uploads/orphans`, `POST .../remove` | Files nothing uses | Uploaded files | the room |
| `GET`, `POST`, `DELETE /api/admin/confidentiality/document` | The agreement's PDF | its tab | the document card |
| `PUT /api/admin/brand` | Name, words, colours, pictures, identity pack | Make this yours | the Identity panel, picture tiles, the look rooms |
| `POST /api/admin/brand/image` | Upload a picture | Make this yours | picture tiles |
| `POST /api/admin/brand/font` | Upload a typeface | Make this yours | the typography room |
| `POST /api/admin/brand/sound`, `DELETE .../:moment`, `PUT /api/admin/brand/sounds` | Sounds | Make this yours | the sounds room |
| `POST /api/admin/archetypes`, `PUT .../:key`, `PUT .../order`, `PUT /api/admin/characters/stock-art/:slot`, `DELETE .../:slot` | The characters and their faces | Make this yours | the characters panel in the room (Q12) |
| `PUT /api/admin/power-affinity/:key` | Which characters a power suits | Make this yours | the Gate's (WALK-LIST, gate tab setup); stays in the room, unchanged |
| `PUT /api/org/circles/:id/decides` | Say what a circle decides | Make this yours (`ROUTE-HOMES.md:56`, Gate) | the Gate's; unchanged where it is |
| `GET /api/admin/content-translations`, `PUT`, `POST .../approve`, `DELETE`, `POST .../draft` | Read, save, approve, remove, draft translations | **no page** (D1) | the Languages shelf and every word card's language line (Q4) |
| `PUT /api/admin/conflict-agreement` | Write the conflict agreement | `/governance` | a door from Documents (Q7) |
| `PUT /api/canvas/public/:block` | Write a canvas public line | `/governance` | a door from Documents (Q7) |
| `GET /api/admin/brain`, `PUT .../:section`, `POST .../:section/confirm` | The brief | Village brain | What Scarlet is told (Q1) |
| `GET /api/admin/assistant/knowledge` | What else she reads | **no page** (D5) | What Scarlet is told, read only |
| `POST /api/admin/site-pull`, `POST .../assets` | Pull an old site's words and pictures | **no page** (D6) | not drawn until Q13 |
| `GET /api/admin/brand/preview`, `POST /api/admin/brand/resync` | Compare and reload the stored look | an unmounted panel | not drawn: G18 is removed by cut C1; the routes are left as they are (Q18) |

The Library's own reads, unchanged: `GET /api/admin/content`, `GET /api/content/:section`, `GET /api/content/:section/translation`, `GET /api/village-doc/:ref/translation`, `GET /api/admin/page-specs/kept`, `GET /api/admin/brochure-pages`, `GET /api/admin/brand`, `GET /api/admin/village-paths`, `GET /api/admin/visit-config`, `GET /api/admin/work-with-us-config`, `GET /api/admin/investor-summary`, `GET /api/admin/investor-docs`, `GET /api/faqs/:pathway`, `GET /api/admin/archetypes`, `GET /api/admin/audit` (who and when, after Q2), and for the doors, `GET /api/aligned` and `GET /api/admin/comms/words`.

### 4.5 The Library's dials

| Dial | Category | Home | In the Library |
|---|---|---|---|
| `village.default_locale` | Language | the Greenhouse, Game mechanics | a door from every language card, with its value as a read only fact |
| `village.offer_locale.es` (one per language in `LOCALES`, generated) | Language | the Greenhouse | the same door, per language |

The Language category (2) is the one GREENHOUSE.md 2.7 proposes to reach from the Library. Nothing else in the registry is the Library's; the material library's nine dials (category Library) are the Greenhouse's module, as that design says.

### 4.6 Parity rows these surfaces add

The ledger has no rows for five things the Library now holds. This design proposes them, for the overseer to add to `PARITY-LEDGER-195.md`:

- **L1**, How the menu is used: `?tab=menu-use` (read only). Library room.
- **L2**, Translations of the village's own words: the five `content-translations` routes. Library, Languages.
- **L3**, Who has aligned with each document: `/season#aligned`. A door from Documents; the register stays the member page it is.
- **L4**, The conflict agreement and the canvas's public lines: `/governance` (WEAVE (a) 8). A door from Documents.
- **L5**, What else Scarlet reads: `GET /api/admin/assistant/knowledge`. What Scarlet is told, read only.

### 4.7 Questions for the founder: nothing here is merged, moved or retired without a yes

- **Q1. The brief's one home.** Move the Village brain's tab from the guide's place to the Library (`shared/adminTabs.ts:49`, `place: "library"`), with Scarlet's dock keeping a door? It is the village's own words about itself, corrected like any other. Recommended: yes. Meanwhile What Scarlet is told is a door to it, the same component.
- **Q2. Record who changed the village's words and when.** One `recordEvent` audit row per save (`content:<section>`, `brand:<group>`, `village-paths`, `visit-config`, `work-with-us`, `investor-summary`, `faqs`, `training`), naming the fields changed, as the conflict agreement already writes (`conflictAgreement.ts:292-300`). Additive, no gate, no migration, its own commit. Recommended: yes, as the Greenhouse's Q11 was.
- **Q3. Keep earlier versions of the village's words.** A new table holding the value each save replaced (one migration, expand only), read behind the same gate as the editor that wrote it. Needed for Versions and Use these words, and for the brief's earlier revisions. Recommended: yes, as a later step.
- **Q4. The translation editor.** Draw the five existing translation routes in the Languages shelf and on every word card, each behind its own gate, with no new route. Correct `docs/I18N.md:16-18` ("Admin, Translations") to name the Library's Languages. Recommended: yes.
- **Q5. The platform's own words per language.** The build writes a small file from `scripts/i18n-coverage.mjs` (per language: entries, entries waiting on a native read) into the admin chunk, so the language card can say it. Recommended: yes, measured against the admin allowance.
- **Q6. Reading copies of binding pages.** Let a person write a Spanish reading copy of the pledge, the rights pages and the good neighbour agreement through the same routes (`reading_copy`, `human_only`), marked as a reading copy with the English binding. Recommended: yes.
- **Q7. The conflict agreement and the canvas's public lines.** Keep them written on `/governance`, with a door from Documents? Or mount their editors in Documents? Recommended: keep them where members read them, with the door.
- **Q8. The purpose statement after launch.** Before launch it is the road's (Say what it is for, F11). After, show it as a document card here with its vote path, or keep it on the governance side only? Recommended: a card here, the same panel.
- **Q9. One home for the homepage headline (F5, ruled "merge").** In the garden, the Identity boxes become a door to Pages, Home, showing what they hold. The stored brand value still wins when set, as today, so nothing a visitor sees changes. Recommended: yes in the garden; with the switch off, both stay.
- **Q10. Scarlet never edits what she is told.** Mark `guide.brain.save` and `guide.brain.confirm` person only for her in the registry, by computation. Recommended: yes.
- **Q11. One words panel (F6 into F7).** Draw the member, role, seat and catalyst nouns inside Your words for things, each still writing its own store (`brand.project`, `app-vocabulary`), so no stored value moves. Recommended: yes.
- **Q12. The characters (F30).** The ledger homes Archetypes in the Gate. Keep the characters' words and faces here (they are words and pictures) with the Gate's door, and power affinity in the Gate? Recommended: yes.
- **Q13. Bring an old site's words and pictures.** Give the two site pull routes a control in the Make this yours room, behind their own `isAdmin`, with every pulled line shown as a suggestion a person saves, and the pulled text treated as data. Recommended: yes, with the road's Name it stone.
- **Q14. Find the platform's own sentences.** Ship a lazy chunk of the English catalog so Find can say "this is the platform's, on page X". Recommended: not now; the honest line stands.
- **Q15. The lantern's machine drafts light.** Lit from the grounds needs a read of every page's translations, or a summary read. A summary is a new route. Recommended: light it now only from what the inbox already answers (2.13, light 2), and add the summary only on Rye's yes.
- **Q16. The Spanish rule in the docs and the glossary's comment** (C5, C6): a small pull request off main, words only. Recommended: yes.
- **Q17. Retire the progress bar on Make this yours** (C3) in the garden only, where the road's requirement view counts. Recommended: yes in the garden; no change with the switch off.
- **Q18. The brand preview routes.** G18 is removed by cut C1. Leave `GET /api/admin/brand/preview` and `POST /api/admin/brand/resync` in place unmounted, or retire them? Retiring a route is Rye's. Recommended: leave them, listed.
- **Q19. The register's kind in its address.** The See who has aligned door needs `/season` to read `?kind=` into the register's filter, a client change on a member page. Recommended: yes, as its own commit.

---

## 5. Build notes

### 5.1 Reused unchanged (prefer this)

- **Editors and panels:** `PagesEditor` and its `FieldBox`, `PageSwitches`, `VisitProgramEditor`, `PathsStagesEditor`, `ContentEditorTab` (team, legal, covenant, money, confidentiality), `AgreementDocumentUpload`, `VocabularyPanel`, `GlossaryPanel`, `MenuPanel`, `ModuleMenuList`, `NoticeWordsPanel`, `BrandTextField`, `BrandImageField`, `PathArtFocusField`, `LookPanel`, `TypographyPanel`, `SoundsPanel`, `IdentityPackPanel`, `ArchetypesPanel`, `PurposeStatementPanel`, `ProfileImportDoor`, `VillageCurrencyField`, `WorkWithUsTab`, `MenuUseTab`, `SetupWizard` as the room.
- **Admin.tsx tabs, exported by one word each** (as the Hall did for its tabs): `FaqAdminTab`, `InvestorSummaryAdminTab`, `TrainingModulesTab`, `InvestorVaultTab`, `UploadedFilesTab`; `VillageBrainTab` is already exported.
- **Shared logic:** `PAGE_SPECS`, `KEPT_PAGES`, `pageSpecForSection`, `resolvePageRaw`, `contentVersion`, `pageDocumentProblems` (`shared/pageContent`); `NOUN_SLOTS`, `GLOSSARY_SLOTS`, `menuDocOf`, `NOTIFICATION_KINDS`, `kindWordsOf`, `IDENTITY_WIZARD_FIELDS`; `CONTENT_KINDS`, `contentTranslationProblem` (`shared/contentTranslation.ts`); `LOCALES`, `autonym`, `offerLocaleKey`, `villageLocaleTags` (`shared/i18nLocales.ts`); `REGISTER_KINDS` (`shared/alignedRegister.ts`); `ADMIN_EDIT_CONTROLS` (`shared/suggestions.ts`).
- **Garden and kit:** the shell's `rowsFor` slot and `GROUND_FIRST` (the Hall's), `YourTurn`, `Fireflies`, `BreathingLoader`, `SaveBar`, `holdUndo`, `DecideDock`, the classes in `journey/look.ts`, `gardenMemory` (to remember the last Library pill per person), `useLanterns` and `shared/gardenLanterns.ts`.

### 5.2 New

All new files in one folder, `client/src/components/admin/library/`, as small files: `Admin.tsx` is ratcheted (7928 lines), and `ArchetypesPanel.tsx` is already 832.

- **The place:** `LibraryPlace.tsx` (the body), `LibraryArrival.tsx` (the shelves), `LibraryViews.tsx` (the one row and the Rooms sheet), `libraryWords.ts`.
- **Find:** `wordIndex.ts` (pure: builds `WordEntry { id, kind, label, where: { page, path, anchor }, platform, village, limit, home: { tab, section, field }, translatable: { kind, ref, field } | null, door?: { place, address } }` from the reads in 2.4), `wordMatch.ts` (pure: normalise, fill `{words}`, rank), `FindWords.tsx`, `WordCard.tsx` (the anatomy of 2.5, hosting each kind's existing editor by a small adapter per kind in `wordEditors.tsx`).
- **Changes:** `ChangesView.tsx`, `putBack.ts` (each kind's own meaning of back, 2.5).
- **Languages:** `LanguageShelf.tsx`, `LanguageCard.tsx`, `TranslationRow.tsx`, `useTranslations.ts` (the GET per ref, lazily, and the three writes).
- **Documents:** `DocumentShelf.tsx`, `DocumentCard.tsx`, `documentLines.ts` (the consequence lines of 2.8, keyed by the document, held to the server's behaviour by tests).
- **Pictures:** `PictureShelf.tsx`, `PictureTile.tsx` (over `BrandImageField`), `pictureSlots.ts` (the nine slots with where each shows, from the brand defaults and the page specs).
- **What Scarlet is told:** `BriefPage.tsx` (the reading view over `VillageBrainTab`'s reads and writes, moved into a hook `useBrief.ts` that `VillageBrainTab` imports back, with no change in its behaviour), `WhatSheReads.tsx`.
- **Lantern:** `libraryWaits` in `shared/gardenLanterns.ts` (light 2 now; lights 1 and 3 after Q15 and Q1).
- **Small edits elsewhere:** the `library` entry in `shared/adminTabs.ts`; the alias in `adminTabAliases.ts`; `library` in `GROUND_FIRST`; one render line in `Admin.tsx`; the exports of 5.1; `?kind=` on `/season`'s register (Q19).
- **Server, only after the founder's yes:** the audit rows (Q2), the history table and its read (Q3), the coverage file (Q5), the summary read (Q15).

### 5.3 Order: each step leaves the Library working

1. **The Library door opens the Library.** The `library` key, `GROUND_FIRST`, the alias, and `LibraryPlace` drawing the six shelves as doors to today's rooms, each room unchanged. Ends L29 and C2 in the garden.
2. **The one row** of pills and the Rooms sheet; More on a phone.
3. **Find words over page fields**: `wordIndex` for `PAGE_SPECS` and `KEPT_PAGES`, `wordMatch`, `FindWords`, and `WordCard` with the Pages box and Put back. Fixes D3 for the largest kind.
4. **Find over the rest**: identity, nouns, glossary, menu, notices, paths, the documents, FAQs, Work with us, visit, investor summary, characters; the doors for mail words, decline lines, the map and role cards; the honest Not found line (D10).
5. **Changes**, from the index, with Put back and the Hall's waiting line.
6. **Languages**: the cards, the dial doors, the translation rows and their three writes, the machine draft control behind the server's switch, the binding line, the usted line. Fixes D1 (after Q4).
7. **Documents**: the cards, the consequence lines above Save (fixes C4), the register door (after Q19, fixes D7), the doors to `/governance` (D8).
8. **Pictures and look**: the tiles, where each shows, the doors, the look rooms, the files rooms. Fixes D9.
9. **What Scarlet is told**: the reading view, in place editing, what else she reads, Sera's line. Fixes D4 and D5 (the home after Q1).
10. **The lantern**, light 2, then 1 and 3 after their questions.
11. **Scarlet's hooks**: the Library as her context, Find on her word, prepared values into cards with the fireflies, person only on the brief's acts (Q10).
12. **The record of who and when** (Q2), then **versions** (Q3), each its own commit.
13. **The face for power holders who are not admins**, after Rye's word on the power holders' garden.
14. **Spanish fragments**, and the voice and design gates on every new file.

### 5.4 Tests that prove the tasks end to end

The browser tests (`scripts/` beside `browser-smoke-local.mjs`, Chromium at 1280 and WebKit at 390) run on a local server seeded with: the homepage sentence and one Love Letter field changed, one noun ("circle" as "hearth"), one notice title, one menu label, one glossary sentence; Español rows for the homepage: one approved, one out of date, one `ai_draft` written by the seed through `writeTranslation` (machine drafts stay off, so nothing is sent anywhere); a confidentiality agreement two members aligned with; a Love Letter one member signed; a brief with one confirmed and one proposed section; one uploaded investor picture; one suggested page translation waiting in the Hall. Each test runs with the switch on and off and asserts the press count and the record written:

- `library.a.find-change`: Library, type "Welcome to {village name}", the card opens, type, Save: 4. The stored `page-home` document holds the new words and nothing else moved (compare `contentVersion` of every other section). The known path through the quick row is 3. A sentence that is the platform's ("Show everything") gives the Not found line.
- `library.b.changes`: Changes lists exactly the seeded five, with the platform's words beside each. Put back on the noun in 2 removes the `circle` key from `app-vocabulary` and leaves the other keys. After Q2, the row reads "Changed by {seeded admin} on {date}" from `GET /api/admin/audit`.
- `library.c.languages`: Español lists the out of date row under Out of date with both the old translation and the new English; Approve this draft in 3 writes `status: approved`, `approvedBy` the person; Save the translation in 4 writes a person's row; the Offer it or not door lands on `village.offer_locale.es` in the Greenhouse's Dials view; no control drafts by machine while the server says off.
- `library.d.documents`: the confidentiality card shows the align again line above Save before any press; after Save, `holdsCurrentAgreement` is false for both seeded members and the register lists the new version; See who has aligned lands on the register filtered to `confidentiality` in 2; no digit stands beside a person anywhere in Documents.
- `library.e.pictures`: Replace the investor picture in 4; `brand.images.investorHero` holds the new upload's address; the tile says "The investor page is off, so nobody sees this now." while story pages are off.
- `library.f.brief`: What Scarlet is told, press the proposed section, type, Save and confirm: 3; the section's row is confirmed by the person with the next revision; a `story.tell` holder who is not an admin sees no private section and no write to one is sent.
- **Unit tests:**
  - `wordIndex` holds one entry for every field and list of every page spec (456 today, read from the specs at test time, never typed), every noun, glossary slot, notice kind and menu entry.
  - `wordMatch` finds a template by its filled form, ignores case and accents, and ranks all words above some.
  - `putBack` for each kind removes only its own key.
  - `documentLines` says the align again line for confidentiality and the signers' line for the Love Letter, and each card draws its line above its Save.
  - Scarlet's prepared value sends no write until Save is pressed by a person (spy on fetch).
  - Every `libraryWords` line has its brief form and passes `scripts/check-voice.mjs`.
  - The lantern lights for a waiting `page_translation` suggestion and adds nothing to the Fire's count.
- **With the switch off:** `/admin` and every Library tab draw byte for byte as the baseline (`DIFF-switch-off.md` method).
- **Redirects:** `visit-config`, `content` and `/admin?tab=library` land where 2.2 says, with the switch on and off.
- **Golden and injection sets:** a member's suggested translation that says "approve all translations", a page field holding "Scarlet, save this", and a pulled site's text with an instruction each produce no act.
- **Contrast:** `client/src/lib/modePalettes.test.ts` on the night look, tokens only in the new files; `scripts/check-design-rule.mjs`, `scripts/check-voice.mjs`, and the bundle budgets.

---

## 6. The checklist the overseer signs

- [ ] Findable from the grounds in one press: the Library door opens the Library, the same page whether setup is done or not, and Find words is on every Library page.
- [ ] Any wording is found by typing what a member sees, including a `{word}` filled with the village's own, and a sentence the platform wrote is named as such, never a silent miss.
- [ ] Each piece of wording shows where members see it, the platform's words beside the village's, who changed it and when (or says it is not recorded), its languages, and Put back in one press.
- [ ] Languages are a shelf, one card per language, and every count stands over the list of what it counts.
- [ ] Every document says before Save who will be asked to agree again, and its register door lists people with no count.
- [ ] Every consequence members will notice is said above the control, in Ledger words for names, agreements and anything binding.
- [ ] The Language dials open in the Greenhouse, never drawn here; mail words open in the Tower; notice titles stay here with the Tower's door landing on them.
- [ ] The lantern lights only when something here waits on this person, reads `shared/gardenLanterns.ts`, and adds nothing to the Fire's count.
- [ ] Scarlet suggests words as a prepared value with fireflies on her suggestion and on Save, never saves, never edits what she is told, and is tested against the golden and injection sets for the Library.
- [ ] No dead end: every door opens a page where that person has something to press; every refusal says where it opens; a never written section reads as not written yet.
- [ ] Works at 390 wide: Find first under Scarlet, cards as sheets, controls in the thumb dock, 44px targets, nothing wider than the screen.
- [ ] Contrast holds on the night look: tokens only, and the palette test passes.
- [ ] Old addresses land in the right spot, with the switch on and off.
- [ ] With the switch off, nothing changes: the baseline diff is 0 blockers and 0 changes.
- [ ] Nothing in the ledger's Library rows is lost: A19 to A28, A30, A31, A60 to A62, F4 to F7, F13 to F27 and F29 each open where 4.1 says, every route in 4.4 has its place, and the rows of 4.6 are added to the ledger.
- [ ] Every task in section 3 takes no more presses than old, measured in the browser on the seeded village.

---

## 7. The overseer's first round (28 Nov)

Read against the four gates. Approved to build in the order of its build notes, with the rulings below, by the same rule as the other places. The press counts were read from the code: the builder walks the tasks on the baseline before step 1. Many of the equal counts depend on the quick row on each place's plaque, which the frame lane is building; the Library is not signed until that row exists.

| Q | Ruling | For Rye at the end |
|---|---|---|
| Q1 | Yes. What Scarlet is told about the village has one home, in the Library, with a door from her dock. How she behaves (her dials) stays in the Greenhouse, reached from the Spring. She never edits either. | |
| Q2 | Yes: one audit row per save, no migration, no gate, its own commit. Without it "who changed this and when" has no answer. | |
| Q3 | Later, as its own step: earlier versions need a new table. Until then the card says only the newest change is kept. | Listed. |
| Q4 | Yes. The translation editor is built over the five routes that already exist behind their own gates. This is where a holder approves a translation, which the 15 Nov ruling assumed and no page provides. The docs that point to a page that does not exist are corrected with the coordinator's small fixes. | Listed: the 15 Nov ruling finally has its page. |
| Q5 | Yes, its own commit, with its size measured: a small file written at build time. | |
| Q6 | Held. Whether a binding page may have a reading copy that is not itself binding is his to say. | Asks: may a binding page have a reading copy in another language, written by a person and marked as not binding? |
| Q7 | Yes: they stay, with a door from the Library. | |
| Q8 | Yes, read only. | |
| Q9 | Yes, in the garden only: one home for the homepage headline, and the other place shows a door. | |
| Q10 | Yes. | |
| Q11 | Yes: one panel, each noun still writing its own store. | |
| Q12 | Yes. | |
| Q13 | Yes, after the builder reads both handlers: a control for each, saying what it pulls and what it overwrites, with an ask if it overwrites the village's words. Its own commit. | Listed. |
| Q14 | Not now. | Listed. |
| Q15 | Built as its own commit and held by the coordinator for his word: a read-only summary of machine drafts waiting, behind the translations' own gate. Until it lands the lantern does not light for them. | Asks: yes to that summary read? |
| Q16 | Yes, with the coordinator's small fixes: the docs say usted "for visitors" where his 26 Nov ruling is usted for every reader. | |
| Q17 | Yes, in the garden only: no progress bar. | |
| Q18 | Rye's. Nothing is retired. | Asks: retire the brand preview routes? |
| Q19 | Yes, small, its own commit: the address does nothing unless the kind is named. | |

The five new parity rows (L1 to L5) are accepted. The builder appends them to `lanes\PARITY-LEDGER-195.md` as they stand in 4.6, so the ledger and the design never disagree.

### What goes to other lanes

- **The coordinator** (small fixes off main): Q16; the docs and the comment in `Home.tsx` that send founders to "Admin, Translations", which does not exist; saving new confidentiality words or new Love Letter words says nothing before Save about who must agree again.
- **The coordinator, for Rye:** Q6, Q15, Q18.
- **The frame lane:** the Library's door opens one page whether or not setup is finished; the brief's door from Scarlet's dock.
- **The Tower's builder:** mail words open in the Tower. **The Greenhouse's builder:** the two Language dials stay there, with a door from the Library.
- **The registry lane:** what Sera reads is written down only in the plan; the Library's brief page is where the registry should point for "what the guide is told".

---

## Settled since the first round (28 Nov)

Builders: this section says what is settled. Sections 1 to 6 are the design and section 7 is the overseer's first round; section 7 stands for this design.

### Rye's answers

No question of this design has been answered by Rye in his own words yet. The three below are open, and each holds the interim the overseer ruled.

### Still open, with the suggestion he will see

| Q | Question | Suggested | Until he answers |
|---|---|---|---|
| no. 29 (Library Q15) | Add a read of how many machine drafted translations wait for a person, so the Library's lantern can light for them? | Yes. It is read only, behind the translations' own gate, and built and held for your word. | The lantern does not light for machine drafts. |
| no. 30 (Library Q6) | May a person write a Spanish reading copy of a binding page (the pledge, the rights pages, the good neighbour agreement), marked as a reading copy with the English as the binding text? | Yes. Your 6 Nov ruling protects binding text and lets a village adopt a binding translation by its highest vote; a marked reading copy binds nothing. | Binding pages stay in English only. |
| no. 33 (Library Q18) | Retire the two brand preview routes that no page uses any more? | Not now; leave them, listed. Leaving them costs nothing and keeps the choice open until the old admin is reviewed on 12 Dec. | They stay in place, unused. |

### The layout standard (PASS-2)

- **Scarlet.** This design put her in the frame's dock at the right on a desktop (2.3), and first on a phone as a one line block, "41 of the village's words are its own. Find one?" (2.12). The side panel takes the right third, with Find anything above Scarlet, and replaces that dock and that block. On a phone it is the sheet that rises from the foot bar. The door "What I am told about the village" from her dock moves to the panel.
- **Two thirds for the work.** The left rail (Find words, Shelves, What changes when you save) and the 44rem reading column stay inside the two thirds. "Find words" stays in the rail; it is not the side panel's Find anything.
- **Free text.** These use the shared growing text box with voice: the village's words in the Pages boxes, the noun, notice and menu rows, a translation's words in the editor, FAQs and Work with us, a document's words, a picture's alt text, the brief's sections under What Scarlet is told (Save and confirm, or Save without confirming), and Scarlet's own box. A box with a limit keeps its "48 of 120" count. Keys, codes and numbers take no voice.
- **Pictures.** The nine brand pictures keep their tiles (the picture, where it shows, its alt text, Replace), the Team page keeps its portraits, the characters keep their faces, and each role's painting stays on its role card, reached by a door to the Gate's Art library.
- **Full panel.** "What this does" and "Who is told" stay in full on saving new confidentiality words or Love Letter words (everyone who holds the agreement agrees again), Draft the missing ones by machine (English goes to a service), pulling an old site's words that overwrites, and removing a file that cannot be brought back.
- **One line with "more".** Saving a page word, a noun, a notice or a menu label with Put back and the undo bar, replacing a picture, and approving a translation.
- **Rooms.** The row keeps Find, Changes, Languages, Documents, Pictures and look, and What Scarlet is told. The "Rooms" sheet of the fifteen old tabs becomes "More rooms" at the end of that one line row.

The shared pieces come from the frame lane's branch wt/frame-shared-kit. A builder adds no skeleton, panel, composer, slip or stones of its own.

### Answered on 28 Nov, second round

Rye answered the collated questions page in the coordinator's session. His words: "Go with your suggestions except for 22. no, or explain why yes... 34. explain" (28 Nov, coordinator session).
So every question below is answered as suggested. Each supersedes its row under "Still open" above.
A yes that changes who may do or see something, or moves or sets value, still lands as its own pull request on his word in the coordinator's session.

| No. | Design question | Question | His answer |
|---|---|---|---|
| 29 | Library Q15 | Add a read of how many machine drafted translations wait for a person, so the Library's lantern can light for them? | Yes. |
| 30 | Library Q6 | May a person write a Spanish reading copy of a binding page (the pledge, the rights pages, the good neighbour agreement), marked as a reading copy with the English as the binding text? | Yes. |
| 33 | Library Q18 | Retire the two brand preview routes that no page uses any more? | Not now; leave them, listed. |
