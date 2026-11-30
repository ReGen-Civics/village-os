# The Store's command centre: audit and design (6D, D1 to D7)

Design only. Written 30 Nov 2026 from `origin/main` at `fd88269e`, against `docs/admin-garden/README.md` sections 3 to 6D, `LAYOUT-STANDARD.md`, `QA-NINE-PASSES.md`, `designs/STORE.md` (read whole, checked against the code) and the code in `client/src/components/admin/store/`. Pictures are drawn from a local fixture with invented names and figures; no figure from any village is in this file or in the pictures.

Rye, 30 Nov 2026: "all things investors (outside the gate where new investor data is) should also show at the Store which should have a whole command center built off what we have in [two private dashboards] ... which may just be to link these documents to that dashboard there but consider what the store dashboard should look like to give a quick snapshot of financial vitals."

Nothing here moves value, changes who may do what, or adds an agent path. The village's capital-plan documents are village data: their titles and links are typed by an admin into the village's own database and are never in code, seeds, tests, docs or a pull request.

## 1. The audit (D3)

Presses for the commonest task are from `STORE.md` 1.3 (garden column) where they exist; they were read from the code and not re-walked in a browser for this note.

| The room | What it is for | Who, and how often | What it reads and writes | What it repeats | Presses today | The verdict |
|---|---|---|---|---|---|---|
| Now `place=store&view=now` | A person comes here to see what the village holds, owes and has promised | admins and the money powers' holders; daily | reads 15 existing routes (ledger proof, tokens, budgets, cash owed, moon queue, pay board, circle budgets, role accounts, postings owed, redemptions twice, departures, economy, grants); writes nothing | the Treasury's purses; the Ledger tab's proof | 1 (the Store door) | **Becomes the command centre** at the same address. Its three panels move one press down into a room "Held, owed, promised" (`view=books`), opened by the vitals that count from them. |
| Rail: Find a person, This moon, Needs you | Find one person; the moon's purse; what waits | as above; daily | `/treasury/mint-options`, `/budgets`, the garden read | This moon repeats the purse panel | 0 (always shown) | **Merged into the command centre:** This moon becomes the "Left this moon" vital, Needs you becomes D1 item 2 in the body, Find a person sits beside the heading. Other rooms keep the rail. |
| Pay `view=pay&id=<recap>` (hidden) | Walk one Moon recap from approved work to paid | `cash.pay`, `moon.approve*`; each moon's end | the moon queue and pay board; writes through the existing approve and transfer routes, each slip said before the press | Treasury `#end-of-moon` and `#cash`, Cash to pay out's invoices and Pay by member, My Moon's review queue (STORE.md U1) | 16 to 17 | **Keep; becomes a listed room "Pay"** with the waiting recaps as cards, the door of the "Payouts waiting" and "Invoices waiting" vitals. The merge of Cash to pay out into it waits for an acts-moved table. |
| The record `view=record` | See what moved, by whom and when | admins, money holders; weekly | cash paid, pay board, grants, the admin record | the Ledger tab is a proof, not a record | 2 | **Keep.** It feeds "Lately". |
| One person `view=person&id=` (hidden) | One person's money on one sheet | as above; rarely | redemptions, departures, cash lines | Pay by member, Departures | 2 (Find a person) | **Keep.** |
| Tokens `tab=tokens` (More rooms) | The token registry, hand mint, second signature, token jobs, role accounts | admins, `exchange.manage`, `token.mint`; rarely | `/api/admin/tokens*`, mint requests, org accounts | the mint desk on the Treasury's `#mint` (one component) | 2 | **Keep in More rooms.** The mint and the signature surface as the Mint room's door (STORE.md 5.3, a later step). |
| Ledger `tab=ledger` | The reconciliation proof | admins; rarely | `/api/admin/ledger/reconciliation` | none | 2 | **Becomes a line** (the verdict) under the books room; the tab stays as an alias. The readable ledger is Rye's yes no. 11, its own pull request. |
| Cash to pay out `tab=cash-payouts` | Invoices, Pay by member, cash owed, bank transfers, the export, the moon review's settings | `cash.pay`; weekly | `/api/cash-owed/*`, `/api/moon-review/*` | Pay (above) and the Treasury's `#cash` | 3 | **Keep in More rooms** until Pay carries every act; then merge with an alias. Not in this series. |
| Cycle close `tab=cycles` | Close the gratitude cycle, ask the village to settle the moon | admin, `operator.config`; each moon | cycles and settlement routes | none | 3 | **Keep.** A cycle waiting already reaches Needs you through the inbox. |
| Payments `tab=products` | Products, prices, confirm a purchase paid by hand | admin, `exchange.manage`; rarely | `/api/admin/products` | none | 3 | **Keep.** Its charges are the "in" side of the flow once that read exists (section 3). |
| How resources flow `tab=resources-admin` | Circle budgets | as named; monthly | resources and circle treasuries | the cash budget on the Treasury (U4) | 5 | **Keep;** the Budgets room later. |
| Departures `tab=exits-admin` | Settle and close a departure | admin, `operator.accounts`; rarely | `/api/admin/exits` | One person | 3 | **Keep.** Waiting departures are Needs you rows. |
| Settings `tab=settings` | Dues, land and money figures pages show | admin, `operator.config`; rarely | `PUT /api/admin/settings` | none | 3 | **Keep; question 8.** |
| Treasury `/governance/treasury` (outside) | The members' view of the moon's budget, and the holders' desks | every member reads; holders act | budgets, desks | Pay, Now | 2 to 8 | **Keep as the members' page** (STORE.md Q1: garden addresses land in the Store). |
| The Mint `/admin/mint` (outside) | Economy rules and the mint's dials | admins; rarely | `/api/admin/economy` | the dials on Game Mechanics (U3) | 2 | **Keep;** the Mint room later. |
| Redemption queues `/wallet`, `/profile#venture-redemptions` (outside) | Confirm a member or role account was paid outside the platform | `redemption.confirm`; as they come | redemption routes | none | 4 | **Keep;** counted in "Outstanding" and listed in Needs you. |
| Owed postings `/governance/work` (outside) | Pay a posting that did not go through | the claim's gate; rarely | quest-claim routes | none | 3 | **Keep;** a Needs you row. |
| Village economics `/journey-to-launch?view=economics`, `/project-history` (outside) | What comes in, goes out and is held, drawn twice (U5) | admins; rarely | its own document | each other | 2 | **Question 6.** |
| The Stage's Investors view `place=stage&view=investors` | Read who asked to read the investor page; let them in or close | `intake.moderate`; as they come | `GET /api/admin/submissions?type=investor-interest`; the status route | the Gate's investor route to come (6C) | 2 | **Keep.** New interest is decided where it is today. The Store's new Investors room **reads the same answer through the same pure function** (`investorGroups`), so the two never disagree, and decides nothing. |
| The board's document links (Stage, `POST /api/journey/resources`) | The founding team's working documents | admins; rarely | the journey document | Capital plans (new) in kind | 3 | **Question 4.** |
| Money dials (Greenhouse) | Change a money dial | `dial.set`; rarely | variables | the Mint page | 4 to 5 | **Stays in the Greenhouse;** the Store shows dials and never edits them (STORE.md Q26). |

**The journey (work order):** command centre, then Pay, Budgets, Mint, The record, Investors, Capital plans; then More rooms. Pay first because it is the only work with a clock.

**Duplicates this series removes:** the rail's This moon and the purse panel (one vital); the rail's Needs you and the body's (one list, in the body). Every other duplicate above (U1, U3, U4, U5) stays until its own merge pull request carries an acts-moved table. Nothing is cut.

## 2. The command centre (D1)

Pictures at 1440, 1280 and 390 are with the coordinator. Top to bottom:

1. **Vitals:** six tiles, the kit's `KitTile` from the vitals lane (pull request #2013), each a door.
2. **Needs you here:** the Store's slice of the Fire's list, each row with its next act; every press opens the slip first.
3. **The main picture: money in and out this moon.** In, the village's purse (planned, promised, left; what the treasury holds in each token; "the bank balance is not kept here"), Out; under it the waiting payouts as cards, each with its act. A sentence under the drawing says the same in words.
4. **Rooms**, in the order above, each with one line, and a count where something waits.
5. **Lately:** the record's newest rows, with Undo where the act has one (a capital plan added or removed).

### The vitals, each traced to its read

No new money read is invented. Two currencies are never added; two tokens are never added.

| Vital | Value | Read (existing unless said) | Door | Shown to | A failed read |
|---|---|---|---|---|---|
| Left this moon (`store.purse`, in #2013) | the purse's "left", with planned and promised in the line and a meter | `GET /api/budgets` | the moon's budget (Budgets room; until then the books room) | whoever the Store opens for and the budget read answers | "Not known", Try again |
| Payouts waiting | cash owed, per currency, and how many people and lines | `GET /api/cash-owed/queue` (`unpaid`), `cash.pay` | Pay, at cash owed | `cash.pay` holders | as above |
| Invoices waiting | how many Moon invoices wait for approval | `GET /api/moon-review/queue` | Pay, at invoices | the moon review's keys | as above |
| Outstanding | how many promises not yet issued, in how many tokens: token lines approved, grants waiting a second signer, redemptions waiting | `GET /api/moon-review/pay-board`, `GET /api/admin/mint-requests`, `GET /api/admin/redemptions`, `GET /api/admin/org-redemptions` | the books room, Promised | counts only the parts this person may read and names the parts closed to them | any part failed: "Not known" |
| This moon in and out | money in and money out since the moon began, per currency | **no honest read today**: the payments read and the paid list are capped at 100 rows, so a sum from them could be short. Needs one new read-only route (section 3) | The record | admin and `cash.pay` | until built: "Not known yet", no Try again |
| Investors | how many hold a key; whether the page is kept | `GET /api/admin/submissions?type=investor-interest` through `investorGroups`; `GET /api/admin/variables` for `investors.gate` | the Investors room | whoever may read the forms desk | "Not known" |

The count of what waits on this person (`store.waiting`, in #2013) heads "Needs you here" and lights the lantern; it is not a seventh tile.

### The Investors room

Rye's words put new investor data at the Gate and everything else about investors at the Store.

- **Tiles:** Hold a key (a number, question 2); The investor page (Kept or Open, the dial's state, door to the Greenhouse); New interest ("At the Gate", no number, door to where interest is decided today).
- **Who holds a key**, in the order they were let in, with how they were reached (account, proven address), and the line for a yes given to an address nobody proved. The same read and pure function as the Stage. When the powers lane's key list lands, both read it.
- **What investors may see:** the investor page, the summary and packet (key holders only), capital plans (never), investments by investor ("not kept on the platform": the platform holds no investment amounts; STORE.md no. 17 says the Fund appears as one investor once it exists).
- **No act here.** Closing a key is the powers lane's act; until it lands the room says where a key is closed today.

### Capital plans

A short list of the village's own planning documents: title, a line about it, the link (opened in a new tab), who may see it, last updated and by whom. Add, change and take out; nothing else.

- **Stored** as one `app_config` document, `store-capital-plans`, a list of at most 40 rows. No migration.
- **Two new routes**, read-only of money: `GET /api/admin/store/capital-plans` returns only the rows the caller may see; `PUT` replaces the list. Only `https://` survives (the journey links' rule). An agent account and the connector are refused both (proposed: the documents are the village's private planning).
- **Who may see a row:** "Everyone the Store opens for" or "Admins only" (question 3). Who may change the list: question 7.
- **The admin record** writes "a capital plan was added: {title}", never the link. Undo restores the last row taken out.
- Registered in `scripts/registry/words/route.json` and the act registry.

## 3. Slices, each its own pull request, after Rye's yes

1. **Vitals:** the five new Store vitals declared and answered by the one read from #2013, each with a failed-read test and a no-room test, each with a control. (Who edits `shared/gardenVitals.ts` is for the coordinator: it belongs to the vitals lane.)
2. **The command centre:** tiles, Needs you in the body, the flow picture, the rooms, Lately; the three panels move to `view=books`.
3. **Capital plans:** the document, the two routes, the room.
4. **Investors:** the room, reading `investorGroups` (moved to a place both buildings import, if the coordinator agrees).
5. **This moon in and out:** one read-only route that sums payments in and cash sent between the moon's first and last day, per currency, behind admin or `cash.pay`, on question 5's yes.

## 4. Questions for Rye

1. The command centre as drawn: six vitals, Needs you, money in and out as the picture, the rooms in work order, Lately. Yes?
2. The Investors vital says "5 hold a key". Key holders are people already let in, never applicants, and new interest stays uncounted outside the Gate ("At the Gate"). May the Store count key holders? Suggested: yes.
3. Capital plans, who may see a row: "Everyone the Store opens for" or "Admins only". Enough? Should a key-holding investor ever see a plan? Suggested: those two, and investors never.
4. Capital plans and the Stage board's document links are both lists of linked documents. Keep two (money plans at the Store, working documents on the Stage), or one? Suggested: two, with a door between them.
5. "This moon in and out" has no honest read today. Build one read-only route that adds up payments in and cash sent this moon, per currency, for admins and the cash pay holder? Suggested: yes. Until then the tile says "Not known yet".
6. The village economics page (drawn twice today): give it a door from Capital plans, or leave it where it is? Suggested: a door.
7. Who may add or change a capital plan: admins, or also the holder of role pay (the Treasurer)? Suggested: admins and the role pay holder.
8. The Settings tab (dues, land and money figures) stays among the Store's More rooms? Suggested: yes, until the Greenhouse audit says where it lives.
