# The Store: everything the village holds, owes, pays and promises, as one place

Design only. Written 28 Nov 2026 from `wt-train-150` at `e1124284` (train 150, read only), against `docs/DESIGN_RULE.md`, `lanes\VOICE.md` (version 3, the Ledger kind above all), `PLAN.md` sections 3, 6, 7 and 10, `WEAVE.md` and `WEAVE.csv`, `lanes\frame-scarlet\WALK-LIST.md` (measured at `5cc20477`), `ROUTE-HOMES.md` and `ROUTE-FAMILIES.csv`, `lanes\PARITY-LEDGER-195.md`, `end-test\FINDINGS.md` and `end-test\TASKS-b23072f.md`, and the three finished designs it sits beside: `design\HALL.md` (whose structure this follows), `design\GATE.md` (section 2.5, every press said before the press, and section 7, how the overseer rules) and `design\GREENHOUSE.md` (where every dial has its one home).

Train 150 does not carry the garden's mount (`components/admin/gardenMount/*`, `shared/gardenMounts.ts`). Where this design names the garden shell, the door order or the mount, it cites `wt-garden-whole` at `6c8205da`, as the Hall and the Greenhouse do. Every other path below is relative to `wt-train-150\`.

Rules this design keeps:

- No permission changes and no new server gates. Every press runs an existing route as the person, through the one capability gate.
- No route, no dial and no stored value changes. Anything that would change who may move value, or how, is a numbered question for the founder.
- Nothing moves value without a person's press. No control in the Store lets an AI move value, and none is designed. Scarlet explains, prepares a figure with its source shown, and opens the control. She never presses Save, Mint, Approve, Confirm, Record or any other button that moves or promises value.
- A figure is always exact, with its unit and its currency or token, and is never rounded inside a control. Two currencies are never added together.
- A dial has one home, in the Greenhouse. The Store shows a money dial's value and who holds its pen, with a door to its card. It never draws a second input for it.
- Nobody is scored, ranked or compared. People are listed in the order the queue already sends, never by how much they earn.
- With `platform.admin_garden` off, nothing anyone sees changes.

How steps are counted: one step is one press or one typed entry. Scrolling is not counted, and the document says wherever a long scroll stands in for a press. "Old" is today's admin with the garden switch off, desktop at 1280, starting on `/admin` Home with the rail in view. "Garden now" is today's garden with the switch on, starting on the grounds. "New" is this design, starting on the grounds. A count marked **W** was walked by the end-test lane in a real browser (`TASKS-b23072f.md`); a count marked **R** was read from the code for this design and must be walked on the baseline before step 1 of 5.3, as the Gate's builder does. If that walk finds an old count lower than the one written here, the new path is redesigned before it is built, never shipped with more presses.

---

## 1. Today, honestly

### 1.1 Every surface where value is seen, set, approved, moved, corrected or exported

| # | Surface | Address | Who uses it | Power that gates it | What is decided there | Code |
|---|---|---|---|---|---|---|
| S1 | The Treasury | `/governance/treasury`, sections `#desks`, `#end-of-moon`, `#pay-board`, `#cash`, `#prices`, `#mint`, `#cash-budget`; old `/treasury`, `/cash-payouts`, `/pricing`, `/budget` redirect (`lib/treasuryAddress.ts`) | every signed in member reads the budget; holders use the desks | doors from `GET /api/treasury/doors` (`server/routes/treasury.ts:59`): `cash.pay` or `moon.approve_alone` for End of Moon, `cash.pay` for cash, `role.pay` (asked by `GET /api/quests/pricing-desk`) for prices, `token.mint` for the mint; budget editor `role.pay` | the moon's three purses (Planned, Already promised, Left this moon); work approvals (`ReviewQueue`); Pay by member (`PayBoard`); invoices and cash sent (`CashPayoutsTab` without its board); quest prices (`PricingDesk`); hand mint and grants (`MintFromTreasury`); the cash budget (`BudgetDesk`) and a member's suggestion (`BudgetSuggest`) | `client/src/pages/GovernanceTreasury.tsx` (539 lines; purses 163-204, desks 349-421, End of Moon 423-451, cash 453-462, prices 464-473, mint 475-484, budget 487-502, desks not held 504-532) |
| S2 | The Mint | `/admin/mint` (no menu entry: reached by Ctrl K `page.mint` and the token jobs link, `components/admin/TokenJobsPanel.tsx:26`) | admins; others get the not-found page (`FINDINGS.md`) | page admits an admin; rules `PATCH /api/admin/economy/rules/:id` admin or `exchange.manage` (`server/index.ts:19080`) | economy rules (amount, ceiling, on), the Hypha space, the 7 dials of "The Mint" (saved when a box loses focus), what has been issued per faucet, the settlement at the next moon | `client/src/pages/Mint.tsx` (645 lines; h1 302, lede 304-306, Hypha 323-382, rules 386-460, dials 499-584, issued 588-612, next moon 619-640); reads `GET /api/admin/economy` (`server/index.ts:19042`) |
| S3 | Tokens | `/admin?tab=tokens` | admins | page admin; add and change `exchange.manage`; mint and second signature `token.mint`; role accounts `operator.config` | the token registry (add, change, retire), the hand mint, the grants waiting for a second signer (sign, decline with a reason in a browser prompt), token jobs, role accounts (open, rename, link and unlink a service) | `components/admin/TokensTab.tsx` (422 lines; `MintDesk` at 417), `MintDesk.tsx` (mint 200-227, grants 266-270, decline prompt 138-147), `TokenJobsPanel.tsx`, `OrgAccountsPanel.tsx`; routes `server/index.ts:16215-16540`, `server/routes/orgAccounts.ts:75-140` |
| S4 | Ledger | `/admin?tab=ledger` | admins | admin | nothing is decided: the reconciliation proof (every token sums to zero, the cache matches, only faucets negative), tokens in motion, system accounts. No list of transfers, no filter, no export | `pages/Admin.tsx:6457-6560` (`LedgerTab`); `GET /api/admin/ledger/reconciliation` (`server/index.ts:16542`) |
| S5 | Cash to pay out | `/admin?tab=cash-payouts` | admins and the Treasurer | `cash.pay` on every read and write (`server/routes/cashOwed.ts:144-219`); invoices through the moon review's `reviewer()` (`server/routes/moonReview.ts:60-72`) | invoices (approve selected, set a range, void, return), Pay by member (token lines approve and adjust), cash owed and bank transfers (record, with an ask), the cash owed download, the End of Moon review's settings (payers, village settings, rhythm) | `components/admin/CashPayoutsTab.tsx` (531 lines; invoices 320, board 323-325, transfer form 445-500, settings 524), `myMoon/InvoicesDesk.tsx`, `myMoon/PayBoard.tsx` |
| S6 | Cycle close | `/admin?tab=cycles` | admins | admin or `operator.config`; land due `operator.recover` | close the waiting gratitude cycle, ask the village to settle the moon, land carried decisions; what a close would settle; settlements on record | `pages/Admin.tsx:6006-6456` (`CyclesTab`, h2 6137); `server/index.ts:19420,19513`; `server/routes/moonSettlement.ts:48` |
| S7 | Payments (products) | `/admin?tab=products`, with the commerce module on | admins | admin or `exchange.manage` | products and prices; confirm a purchase paid by hand | `pages/Admin.tsx:7354-7520`; `server/index.ts:12738-12822` |
| S8 | How resources flow | `/admin?tab=resources-admin`, with the resources module on | admins (`resourcesViewerFor`: `org.declare` or `proposal.open` decides) | as named | circle budgets: add, remove, fund, spend, return, mode, bonus; resource rules and sources | `components/power/ResourcesAdminPanel.tsx` (886 lines); `server/index.ts:14492-14614`, `server/routes/circleTreasury.ts:289-724` |
| S9 | Departures | `/admin?tab=exits-admin` | admins | admin or `operator.accounts` | open a departure, settle a departing member's balances, close it (a browser confirm, `Admin.tsx:5315`), cancel it, the exit policy and what closing means | `pages/Admin.tsx:5168-5400` (`ExitsAdminTab`); `server/routes/exits.ts:378-585`, `closingPolicy.ts:178` |
| S10 | Settings | `/admin?tab=settings` | admins | admin or `operator.config` | village dues, land and money figures the pages show | `pages/Admin.tsx:7194-7350`; `PUT /api/admin/settings` (`server/index.ts:18091`) |
| S11 | A role's pay | `/admin?tab=org-chart`, a circle, a role, "What this role is worth and pays" | admins; `role.pay` holders through the engine | the role save `PUT /api/admin/org/roles/:id` asks `isAdmin` (`server/routes/org.ts:1049`; `org.decide` in `server/lib/operatorRoutes.ts:145`) and writes the cash pay (`org.ts:920-922,1075`); the engine `PUT /api/org/roles/:id/pay` asks `holderDoor(…, "role.pay")` (`server/routes/valuation.ts:168`) | the value, the token amounts and the cash each holder is paid every cycle; or the engine's figure beside its suggestion, with a reason and a second signer outside the band | `components/admin/RoleValueEditor.tsx` (84 lines), `components/valuation/RolePayWithEngine.tsx` (293 lines); top up `valuation.ts:250`, settings `:289`, sign `:297` |
| S12 | My Moon, the review side | `/profile` (Roles), mounted by `myMoon/MyMoonMount.tsx` | holders of a review key who are not admins | `reviewer()`: one of `moon.approve`, invoice approve, `moon.approve_alone`, `moon.approve_own` (`moonReview.ts:50-72`) | approve the work, return items with a note | `components/myMoon/ReviewQueue.tsx` (188 lines) |
| S13 | Members' redemptions | `/wallet`, the redemption queue | holders of `redemption.confirm` | `redemption.confirm` (`server/routes/redemption.ts:549,675-676`) | confirm a member was paid outside the platform (destroys the held tokens), or refuse, each with a reason | `components/RedemptionQueue.tsx` (decide 111, buttons 215-223), `pages/Wallet.tsx` |
| S14 | A role account's redemptions | `/profile#venture-redemptions` | holders of the redemption key | `redemption.confirm` (`server/routes/orgRedemptions.ts:167-204`) | "Paid, confirm" with the payment's reference; refuse with a note | `components/VentureAccountsCard.tsx:312-376` |
| S15 | Funding pots | `/funding-rounds`, `/funding-rounds/:id` | members; pot stewards | `pot.steward` (`server/routes/fundingRounds.ts:167-194`) | open a pot, how it counts voices, open a round, change its dates | `pages/FundingRounds.tsx` |
| S16 | Owed postings and witnessed work | `/governance/work` | holders of the witness keys | the claim's own gate (`server/routes/questClaims.ts:332,374`) | Consent pays a quest's amount; "Pay what is owed" retries a posting that did not go through | `components/review/OwedPostings.tsx`, `ConsentQueue.tsx` |
| S17 | Accept with this cash | `/admin?tab=submissions`, a Work with us form | admins | the form's acceptance route | records cash as owed once the acceptance goes through | `components/admin/ProposalAcceptCash.tsx` (decided in the Hall, `HALL.md` 2.5) |
| S18 | Money inside module tabs | `?tab=stays-admin`, `library-admin`, `exchange-admin`, `crowdpool-admin` | admins and each tab's power | as each route asks (`library.keep`, admin) | stays: adjust credits, free nights, post nights, refund a purchase, lift a payment suspension (`server/routes/stays.ts:556-748`); library: approve an item, settle a loan, give or take credits (`server/index.ts:15309-15404`); exchange: halt, resume, price, stock (`server/index.ts:15941-16146`) | their own tabs (Greenhouse leaves, `GREENHOUSE.md` 2.5) |
| S19 | Village economics | `/journey-to-launch?view=economics` (C5) and `/project-history` (E7) | admins | admin | nothing: what comes in, goes out and is held | `pages/JourneyToLaunch.tsx:500`; `pages/ProjectHistory.tsx` |
| S20 | The money dials | `/admin?tab=variables`, and the 7 Mint dials again on S2 | admins; `dial.set` | `PUT /api/admin/variables/:key` through `writeDial` | 98 dials that touch money (section 4.4) | `components/admin/VariablesTab.tsx` (`GREENHOUSE.md` S1) |
| S21 | Budget routes no page calls | none | none | `cash.pay` or the budget door (`server/routes/budgets.ts:481-668`) | a circle's envelope for a period, a period's note, where budget figures come from, locking the exchange rate on one line or many; budgets by circle | `server/routes/budgets.ts` |
| S22 | Rows on the review list that point at money | `/admin/review`, Home's Needs you now | as the Hall | each kind's own read | doors only: moon recaps to `/governance/treasury#end-of-moon` (`shared/reviewInbox.ts:375`), cash owed to `#cash` (`:420`), owed postings to `/review` (`:430`), mint requests to `/admin/mint` (`:439`), cycles to bare `/admin` (`:449`), departures to `?tab=exits-admin` (`:608`) | `shared/reviewInbox.ts` |
| S23 | A member's own money | `/wallet` (balances, send), `/pay` (pay a person), My Moon (their invoice), `/api/game/ledger` (`server/index.ts:19650`) | each member, for themselves | signed in | the member side; it is what a person's money story is made of, and no admin page reads it for another person | `pages/Wallet.tsx`, `pages/Pay.tsx` |
| S24 | The Store in the garden today | the Store door on the grounds | admins in the garden | admin | nothing of its own: the door opens the first Store tab in menu order, Tokens (`groundTabs.ts:78-80` and `adminNavGroups.ts:158-172` in `wt-garden-whole`); the Treasury and the Mint are outside the garden | `components/admin/gardenMount/AdminGardenShell.tsx` (`wt-garden-whole`) |

What the brief named and the code does not hold:

- **Equity and stakes.** Earned Equity is a token issued through owed postings at End of Moon (`shared/rewardShare.ts`, the 15 Nov work). Its contract address is a dial (`tokens.equity_address`). Nothing in the code stakes equity, holds a stake, or claims a model home by one. The 16 Nov direction is not built and waits for Rye's plan (Q19).
- **The Fund.** No surface, route or table is named for the Fund. The nearest are the crowdpool module (S18) and funding pots (S15), and the investor vault is in the Library. Q20 asks what the Store should show.
- **A ledger export or a ledger list.** None. The exports that exist are the cash owed (`GET /api/cash-owed/export.csv`, `cashOwed.ts:191`) and a member's own (`/api/me/cash-owed/export.csv`, `:101`). `MOON_ROUTES.exportYear` names `/api/moon-review/export` (`shared/moonRecap.ts:3032`) and no client caller was found.
- **Correcting a mint or a transfer.** No route reverses a mint, a transfer or a "marked paid". The corrections that exist are listed in 2.10.
- **Reconciliation beyond the ledger's proof.** `POST /api/admin/exchange/reconcile` (`server/index.ts:15243`) has no client caller.
- **Valuation.** The engine (S11), its model read (`GET /api/valuation/model`, `valuation.ts:80`) and signing a figure that waits for a signature (`POST /api/valuation/settings/:id/sign`, `:297`). `POST /api/valuation/suggest` (`:95`) has no client caller.

### 1.2 Who holds the money powers, today

| Power | Its own words (`shared/capabilities.ts`) | Line | What it opens in S1 to S24 |
|---|---|---|---|
| `token.mint` | Mint a platform token by hand to a member, with a reason, under the village's per-cycle cap | 154, 389 | the hand mint and the second signature (S1, S3) |
| `cash.pay` | Read the cash the village owes its members, and mark a payment made | 135, 387 | cash owed, transfers, invoices, Pay by member, End of Moon settings (S1, S5) |
| `role.pay` | Keep the village's cash budget, and set what a role is worth and pays | 148, 388 | the budget editor, quest prices, the engine's role pay (S1, S11) |
| `redemption.confirm` | Confirm that a member was paid, and destroy the tokens they redeemed | 126, 386 | S13, S14 |
| `moon.approve`, `moon.approve_alone`, `moon.approve_own` | the End of Moon approvals | 222-227, 401-402 | S1, S12 |
| `exchange.manage` | List tokens, post prices, and stock the treasury | 54, 365 | tokens, products, economy rules (S2, S3, S7) |
| `pot.steward` | Hold a funding pot | 155, 390 | S15 |
| `library.keep` | Keep the shared library and its loans | 83, 381 | library credits (S18) |
| `operator.config`, `operator.accounts` | settings with no power of their own; members' accounts, stages and exits | 246-247, 404-405 | cycle close, settings, role accounts, departures (S3, S6, S9, S10) |

Two server rules keep money a person's, whatever a page draws:

- **The keys an agent account never uses** (`AGENT_NEVER_KEYS`, `server/index.ts:3270`): `cash.pay`, `role.pay`, `token.mint`, `moon.approve`, `moon.approve_alone`, `moon.approve_own`, `steward.veto`. For an agent these read as held by the village, so the admin short circuit never answers yes.
- **The connector's money rule** (`ALWAYS_A_PERSON`, key `money`, `shared/agentAdmin.ts:255-261`): "Payers, pay routes, and the moon review's approvals, invoices and payments are always a person's act." It is a pattern on the path. Six value routes do not match it: `POST /api/admin/library/adjust`, `/library/sweep`, `/stays/adjust`, `/stays/post-nights`, `/api/admin/org-redemptions/:id/confirm` and `/refuse`. The interim fix that closes them is approved to ride on its own; the recorded instruction design waits for Rye (Q14, Q15). The Store builds no agent path either way.

### 1.3 The main tasks today

| Task | Old (switch off) | Steps | Garden now (switch on) | Steps |
|---|---|---|---|---|
| (a) See what the village holds and owes right now | Ledger (tokens held by members, no money); Cash To Pay Out (cash owed); the member menu, Treasury (the three purses). Redemptions waiting, owed postings and the next settlement are on three more pages, one of them reached only by address | 4 R, across 2 pages, and still no "owed in tokens" or "promised" | Store (lands on Tokens, which shows neither), Ledger, Cash To Pay Out, then out of the garden: the menu, Treasury | 5 R |
| (b) Set a role's pay | Org Chart, the circle, the role, "What this role is worth and pays", type 420, Save | 6 W | The Gate, Org Chart, the circle, the role, the section, type, Save | 7 W (blocker) |
| (b) See what that pay will cost | nothing on the role says it; the purse "Left this moon" is on the Treasury | +2 R, and the two figures are never shown side by side | | +3 R |
| (b) Set it as a `role.pay` holder who is not an admin | no page: the engine lives only inside the Admin org chart (D3) | dead end | | dead end |
| (c) One person, from the Moon review to paid | the menu, Treasury, the End of Moon door, open the recap, Approve the work; then on `#cash`: tick the invoice, the payment date, Approve selected; Pay by member: open the member, Approve the token lines; then Record a bank transfer, tick the lines, the date, the reference, Record, Yes | 16 R, over 4 desks on one long page | Store, Cash To Pay Out holds invoices, the board and cash, but the work approval is only on the Treasury and `/profile`, so the garden is left for it | 17 R |
| (c) What each person is told | invoice approved and paid (`server/lib/moonReview.ts:143,870`); "The village marked your cash for {work} as paid" (`cashOwed.ts:210`); a token line changed or approved (`server/lib/moonRewardReview.ts:208,265,316`). None of it is said on the screen before the press | | | |
| (d) Mint to a member | Tokens, the token, the member, the amount, the reason, Mint (no ask) | 6 R | Store (lands on Tokens), then the same 5 | 6 R |
| (d) Give a mint's second signature | Tokens, Sign | 2 R | Store, Sign | 2 R |
| (d) Correct a mint made in error | no route reverses it | dead end | | dead end |
| (e) Add a line to the cash budget | the menu, Treasury, "The cash budget, line by line", Add a line, the name, the amount, the moon, Save | 8 R | the same, outside the garden | 8 R |
| (e) Fund a circle budget | How Resources Flow, Fund on the budget, the amount, Fund | 4 R | Store, How Resources Flow, then the same 3 | 5 R |
| (e) Watch a budget | the menu, Treasury: the purses | 2 R | outside the garden | 2 R |
| (f) Confirm a member's redemption | the member menu, Wallet, the payment reference, Paid, confirm | 4 R | the same, outside the garden | 4 R |
| (f) Confirm a role account's redemption | the member menu, Profile, the reference, "Paid, confirm" | 4 R | | 4 R |
| (g) One person's whole money story | Pay by member (the menu, Treasury, the End of Moon door, open the member), their cash lines on Cash To Pay Out, their departure state on Departures (pick them). What they hold in tokens: no admin page reads it | 7 R, over 3 pages, with a gap | | 8 R |
| (h) Download the cash owed | Cash To Pay Out, Download | 2 R | Store, Cash To Pay Out, Download | 3 R |
| (h) Reconcile | Ledger (the proof draws on arrival) | 1 R | Store, Ledger | 2 R |
| (h) Export the ledger itself | no route | dead end | | dead end |
| (i) Change a money dial | Game Mechanics, search, the value, Save (`GREENHOUSE.md` task c) | 4 | Ctrl K path | 5 |
| (i) Change one that binds after launch | as above; the refusal says "Raise it as a proposal" and offers nothing (`GREENHOUSE.md` D5) | 4 to the dead end | | 5 to the dead end |
| (j) Close the waiting gratitude cycle | Cycle Close, Close | 2 R | Store, Cycle Close, Close | 3 R |
| (j) Settle a departing member's balances | Departures, Settle on their row | 2 R | | 3 R |
| (j) Confirm a purchase paid by hand | Payments, Confirm | 2 R | | 3 R |
| (j) Set a quest's price | the menu, Treasury, the Quest prices door, the figure, Save | 5 R | outside the garden | 5 R |
| (j) Pay a posting that did not go through | the menu, Waiting on you, Pay what is owed | 3 R | outside the garden | 3 R |

### 1.4 Dead ends, duplicates and confusing spots

Dead ends:

- **D1. The Store door opens Tokens.** The registry of tokens is the least used Store page, and it shows nothing the village holds or owes. The two pages that do (the Treasury, the Mint) are outside the garden.
- **D2. A mint request row opens the wrong page.** Its door is `/admin/mint` (`shared/reviewInbox.ts:439`). The Mint page draws rules, dials and supply, and no grant: the second signature is on Tokens (`TokensTab.tsx:417`) and on the Treasury's `#mint` (`GovernanceTreasury.tsx:475-484`). A non-admin `token.mint` holder who follows the door gets the not-found page.
- **D3. A `role.pay` holder who is not an admin has no page to set a role's pay.** The power's own words promise it ("set what a role is worth and pays"), its route exists (`valuation.ts:168`), and its only control is inside the Admin org chart (`ROUTE-HOMES.md`, "Gate wider than the page"). Fay, the end test's Treasurer, holds `role.pay` and cannot reach it.
- **D4. The founder made at claim is refused the budget she is shown.** `GET /api/budgets` answers 403 `members_only` (`server/routes/budgets.ts:493-495`) to a founder who never signed the Love Letter. The Treasury, `?tab=budgets` and `?tab=pricing-desk` all draw the refusal (`FINDINGS.md`, blocker 2; ledger A53, A54, H5 found but refused).
- **D5. Nothing corrects a mint, a transfer or a "marked paid".** The ledger is append only by design (`postTransfer`), and no act posts the opposite transfer with a reason.
- **D6. A cycle to settle opens bare `/admin`** (`shared/reviewInbox.ts:449`, the Hall's D2).
- **D7. Nobody is told a redemption waits on them.** No reader in `INBOX_READS` lists redemptions, so neither Home, the Hall nor the lantern knows. The confirmer finds out by notice or by opening `/wallet`.
- **D8. Six budget routes have no page** (S21), so a circle's envelope, a period's note and a rate lock can be set only by the API.

Duplicates:

- **U1. The moon review is drawn three times** (`HALL.md` W15, ruled "Yes, as Store work"): work approvals on the Treasury and on `/profile`; invoices on the Treasury's `#cash` and on Cash To Pay Out; Pay by member on the Treasury's End of Moon and inside Cash To Pay Out.
- **U2. A role's cash pay has two doors with two powers.** The role save writes `cashMinor` behind `isAdmin` or `org.decide` (`org.ts:920-922,1049,1075`), and the engine writes the pay behind `role.pay` (`valuation.ts:168`). The end test set pay through the first. The 28 Nov ruling says role pay stays with the Treasurer and founders until handed over. Q2.
- **U3. The mint is drawn twice and its rules a third time.** `MintDesk` on Tokens and on the Treasury (one component, which is right), and the issuance rules and dials on `/admin/mint`, with the same 7 dials again on Game Mechanics (`GREENHOUSE.md` U1).
- **U4. Budgets live in three places**: the cash budget on the Treasury, circle budgets on How Resources Flow, and the budget routes nobody calls (`WEAVE.md` (c) 6).
- **U5. Village economics is mounted twice** (C5, E7).

Confusing spots:

- **C1. The Treasury tells every holder "The village gave you the power behind this desk by its vote"** (`GovernanceTreasury.tsx:376-377`). A founder holds these powers by default before launch, with no vote.
- **C2. The Mint's lede says every change waits for the next moon** (`Mint.tsx:304-306`), while its dials apply at once (`Mint.tsx:579-582`, `GREENHOUSE.md` C2).
- **C3. Raw keys in sentences.** The mint desk prints `ledger.admin_mint_cycle_cap` and `ledger.admin_mint_cosign_over` in its rules (`MintDesk.tsx:177-186`); Cycle Close says "Set by gratitude.pool_per_cycle, on its module card" (`Admin.tsx:6220`).
- **C4. Mint is one press with no ask**, and it cannot be undone. Declining a grant uses `window.prompt` (`MintDesk.tsx:138-147`); closing a departure uses `window.confirm` (`Admin.tsx:5315`).
- **C5. The consequence is said after the press.** "Minted: {n} left under this cycle's cap" (`MintDesk.tsx:116`) and the paid notices are true, and are said only once the value has moved.
- **C6. The Ledger tab is a proof, not a record.** It answers "does it sum to zero" and cannot answer "where did this 40 go".
- **C7. The Store tabs are light inside a night frame** (gray utilities, `text-gray-900`); the Mint page is light on its own.
- **C8. "Paid, confirm" on a role account's redemption is a gold filled button** (`BTN_PRIMARY`, `VentureAccountsCard.tsx:373`), against the decider calm rule that no yes is lit.

---

## 2. The Store, redesigned as one progression

### 2.1 The shape

Every value act walks the same four beats:

1. **What is true now.** What the village holds, owes and has promised, each figure exact, each with where it was read and when.
2. **What waits on you.** The money acts that wait on this person, oldest and lapsing first, each one already open.
3. **The slip.** Before any press: exactly what moves, from where to where, who is told and in what words, whether it can be undone, and what record is written. An act that cannot be undone asks once.
4. **The record.** One line saying what is now true, the ledger row it wrote, and the next act.

The Store copies no control. Every desk is today's component, mounted once, inside a slip or a view. A money dial is shown and never edited here.

### 2.2 Where the Store lives

- **One address in the garden: `/admin?tab=store`**, a new key in `shared/adminTabs.ts` with `place: "store"`, not listed in `adminNavGroups.ts`, so the old rail never shows it. Views by query: `view=now` (the default), `view=pay`, `view=budgets`, `view=mint`, `view=ledger`; one person by `person=<userId>`; one act's slip by `act=<registry id>` (for example `act=store.mint.mint`), so Ctrl K and Scarlet open the same slip.
- **The Store door opens it first.** `groundTabs.ts` gains `store: "store"` in `GROUND_FIRST`, beside the Hall's and the Greenhouse's entries. This fixes D1.
- **Old addresses land in it, in the garden only.** For a person in the garden (`useInGarden`): `/governance/treasury` lands on `view=now`, `#end-of-moon`, `#pay-board` and `#cash` on `view=pay` at that stone, `#prices` on `view=pay` at Quest prices, `#mint` on `view=mint`, `#cash-budget` on `view=budgets`; `/admin/mint` lands on `view=mint`; `?tab=budgets` and `?tab=pricing-desk` follow the Treasury's. With the switch off every one of them draws exactly as today, and the Treasury stays the members' page in any case.
- **The rooms keep their keys.** `tokens`, `ledger`, `cash-payouts`, `cycles`, `products`, `resources-admin`, `exits-admin` and `settings` open inside the Store as rooms, unchanged, so nothing a desk does today is lost while the views are built.

### 2.3 Arrival (desktop, 1280)

The frame is unchanged: Admin's header, the status band, Scarlet docked at the right.

1. **The place line (shell).** The person's own name for the place (default "The Store") as h2, with "Money" under it (`components/admin/garden/places.ts:40`), and the door "The grounds".
2. **One row of the Store's pages**, through the `rowsFor(place)` slot the Hall adds: **Now**, **Pay**, **Budgets**, **Mint**, **Ledger**, then a thin rule and the rooms: **Tokens**, **Cash to pay out**, **Cycle close**, **Payments**, **How resources flow**, **Departures**, **Settings**. A view or room this person holds no power for is not drawn; a room whose module is off is not drawn (`TAB_MODULE`). The pill you are on is lit gold edged.
3. **A two column body.** A left rail of about 18rem that stays as you scroll, and a reading column of at most 48rem.

   The left rail holds:
   - **Find a person**: one field that takes a name and opens their money sheet (2.8). It searches the roster the Store already reads for the mint picker (`GET /api/treasury/mint-options`, names only, no email).
   - **This moon**: `MoonPhase` for tonight with its name, the moon's first and last day (the budget read's `moon.startsOn` and `endsOn`), and the purse "Left this moon" as one figure.
   - **The rules this money follows**: a door "See the rules" to the list in 2.11.

   The reading column, on Now, holds, top to bottom:
   - The page heading **What the village holds, owes and has promised**, and the lede.
   - **The picture** (2.4): three panels, Holds, Owes, Promised.
   - **The Next card** (`CARD_FEATURED`, the one gold edged panel): the first of "Needs you" by `orderInbox`, already open as its slip. Fireflies sit only around a prepared value and its accept control, when Scarlet or Sera prepared one (2.12); otherwise nothing glows, because a slip's accept control is a yes and the decider calm rule gives it no light.
   - **Needs you** (2.5): every money act waiting on this person, each a slip, first 3 of a kind open, then **Show more** and **Show all {n}**.
   - **Begin something**: one row of doors, each opening its slip in place, drawn only for the powers this person holds: **Mint {token}** (one per mintable token), **Set a role's pay**, **Add a budget line**, **Record a bank transfer**, **Open a departure**. These are the acts nobody waits on.
   - **The record, in short**: the ledger's verdict line, the newest five ledger events this person may read, and the doors **Download the cash owed** and **Open the ledger**.

Why this order:

- **The picture comes first** because a founder's first money question is "what do we have, and what do we owe". It is answered with no press.
- **Needs you comes next** because those are the only money acts with a clock.
- **Begin something sits under Needs you** so starting new work never crowds out work that waits.

### 2.4 The picture: holds, owes, promised

Each panel is a `CARD` with an `H2` and figures as `dl` rows. Each figure has its unit, its currency or token, the read it came from and when it was read ("Read from the ledger at 20:14."), and a door to the desk that keeps it. A figure this person may not read is not hidden silently: its row says who may read it (2.9). Figures in two currencies are two rows. Nothing is summed across tokens or currencies.

| Panel | Row | From (an existing read, as the person) | Door |
|---|---|---|---|
| Holds | Each token: held by members, and issued to date by its faucet | `GET /api/admin/ledger/reconciliation` (`server/index.ts:16542`), admin | Ledger |
| Holds | This moon's cash: Planned, Already promised, Left this moon | `GET /api/budgets` (`budgets.ts:493`), signed in member | Budgets |
| Holds | Circle budgets: each budget's balance, first 3, then Show all | `GET /api/admin/resources` (`server/index.ts:14492`) and `GET /api/admin/resources/treasuries` (`circleTreasury.ts:715`) | Budgets |
| Holds | Role accounts: each account's balance | `GET /api/admin/org-accounts` (`orgAccounts.ts:75`), `operator.config` | Tokens |
| Holds | A plain line: "The village's bank balance is not kept here. The platform records what is owed and what was sent, and never holds cash." | the platform's rule (fiat flows in only; `CLAUDE.md`, economy invariants) | none |
| Owes | Cash owed to members, by currency, and how many lines | `GET /api/cash-owed/queue` (`cashOwed.ts:144`), `cash.pay` | Pay, stone 6 |
| Owes | Postings owed (quest pay that did not go through) | `GET /api/admin/quest-claims/owed` (`questClaims.ts:332`) | Needs you |
| Owes | Redemptions waiting: members' and role accounts', each total in its money | `GET /api/admin/redemptions` (`redemption.ts:549`), `GET /api/admin/org-redemptions` (`orgRedemptions.ts:167`), `redemption.confirm` | Needs you |
| Owes | Departing members' balances still to settle | `GET /api/admin/exits` (`exits.ts:449`) | Departures |
| Promised | Token lines approved and waiting to issue ("issues at launch" before the Game starts) | `GET /api/moon-review/pay-board?month=` (`moonReview.ts:173`), `cash.pay` or `moon.approve_alone` | Pay, stone 5 |
| Promised | Invoices approved and not yet paid | `GET /api/moon-review/queue` (`moonReview.ts:86`), amounts for `cash.pay` only | Pay, stone 4 |
| Promised | What the next settlement would release, per token | `GET /api/admin/economy` (`server/index.ts:19042`), admin | Mint |
| Promised | Mint grants waiting for a second signer | `GET /api/admin/mint-requests` (`server/index.ts:16477`), `token.mint` | Needs you |

The Owes panel never adds "owed in tokens" to "owed in cash". The Promised panel never calls a promise a payment.

### 2.5 Needs you: the money acts that wait on this person

One list, read through the Hall's inbox (`useReviewInbox`, the same `INBOX_READS` as the person) filtered to the Store's kinds, plus three Store readers over existing routes that the inbox does not hold yet (D7). Ordered by `orderInbox`: blocked first, then what lapses soonest, then the oldest.

| Kind | From | The slip it opens |
|---|---|---|
| Moon recap, work to approve (`recap_work`) | inbox `recap:` (`shared/reviewInbox.ts:375`) | Pay, stone 3 |
| Moon recap, invoice to approve (`recap_invoice`) | inbox `recap:` | Pay, stone 4 |
| Token lines to approve | Store reader over `GET /api/moon-review/pay-board` | Pay, stone 5 |
| Cash owed (`cash_owed`) | inbox `cash:` (`:420`) | Pay, stone 6 |
| A posting owed (`owed_posting`) | inbox `owed:` (`:430`) | "Pay what is owed" slip, `OwedPostings` (Q9) |
| A mint request (`mint_request`) | inbox `mint:` (`:439`) | the second signature slip (fixes D2 in the Store) |
| A cycle to settle (`cycle_settlement`) | inbox `cycle:` (`:449`) | Close the cycle, or Ask the village to settle the moon (fixes D6 in the Store) |
| A departure settling (`exit_*`) | inbox `exit:` (`:608`) | Settle the balances, Close the departure |
| A member's redemption | Store reader over `GET /api/admin/redemptions` | Confirm, Refuse |
| A role account's redemption | Store reader over `GET /api/admin/org-redemptions` | Confirm, Refuse |
| A purchase paid by hand | Store reader over `GET /api/admin/products` (its waiting purchases) | Confirm the purchase |
| A valuation figure waiting for a signature | Store reader over the role's pay settings (`GET /api/org/roles/:id/pay/settings`, `valuation.ts:289`) where it says a signature waits | Sign the figure |

The three Store readers live in the Store's folder and call only routes that exist, as the person. Adding them to `INBOX_READS` as well, so the Hall and Home see them, is Q10.

### 2.6 The slip: every press that moves or promises value, said before the press

Every value act is drawn as a `ValueSlip`: one card, in this order, every line visible before any press.

1. **What moves.** The exact figure, its unit, and its token or currency: "40 Credits", "420.00 CHF". Never rounded, never abbreviated.
2. **From and to.** Account to account in plain names: "From the mint, to Jess" or "From the village's cash owed, marked as sent to Cal".
3. **Who is told, and the words.** The notice the server sends, quoted, or "Nobody is told by notice. It shows on their ledger."
4. **Can it be undone.** One of three plain lines: "You can undo this: {how}." / "It can be changed later: {how}." / "This cannot be undone here."
5. **The record.** "The ledger records it with your name and your reason." The row is read back after the press (2.13).
6. **Your power.** "You do this as {power words}." For a founder before launch: "You hold this as a founder until the powers are handed over."
7. **The controls.** The act's own button, edged (never gold filled), and Not yet. An act that cannot be undone asks once, in place, in Ledger words: "{figure} to {name}. This cannot be undone here. · Yes, {verb} {figure} · Not yet".
8. **Reserved: who asked for it.** One line, drawn only when the server's answer carries an instruction record, "Asked for by {source}, {date}". Today no route returns one, so the line never draws. It is the place where the agent instruction record would appear once Rye rules (Q15). No agent path is built.

| Act | Control | Who may press | What moves, said above the control | Who is told | Undo | Asks first |
|---|---|---|---|---|---|---|
| Mint to a member | Mint | `token.mint` | {amount} {token} from the mint to {name}, under this moon's cap: {left} of {cap} left. Over {cosign} it waits for a second signer and nothing moves yet. | nobody by notice; it shows on their ledger | cannot be undone here (D5) | **yes, new (E1)** |
| Second signature on a grant | Sign | `token.mint`, never the first signer | {amount} {token} to {name}, asked by {first signer} for "{reason}". Signing moves it now. | as the mint | cannot be undone here | yes, today's words if it asks, else **new (E1)** |
| Decline a grant | Decline | `token.mint` | Nothing moves. The cap gets its room back. | the first signer, by today's route if it notifies | no | a reason field in place of `window.prompt` (same press count) |
| Approve the work | Approve the work | the work approver, never their own | Nothing is paid yet. The invoice goes to Finance next. | the member: today's notice | Return with a note, until Finance approves | no (today) |
| Approve invoices | Approve {n} selected | `cash.pay` | {n} invoices, {total by currency}, to be paid by {date}. Each is checked alone; one that fails stays here with its reason. | each member: "approved" (`moonReview.ts:143`) | Void keeps it, marked void | no (today) |
| Confirm a split | Confirm the split | `cash.pay` | The pay is scaled by their commitment split: {base} × {share}% = {scaled}, at most 120% of {listed} ({cap}). | nobody | adjust before payment | no |
| Adjust an invoice | Change to {figure} | `cash.pay` | From {old} to {new}, because "{reason}". Someone other than you confirms a changed amount. | the member reads the reason | change again | no |
| Approve token lines | Approve | `cash.pay` or `moon.approve_alone` | {amount} Earned Equity and {amount} Credits to {name}. Before the Game starts this reads "issues at launch". After, it issues now. | the member (`moonRewardReview.ts:265`) | before launch: change it; after launch: cannot be undone here | after launch only, **new (E3)** |
| Adjust token lines | Change to {figure} | as above | From {old} to {new}, because "{reason}". They can read it and answer. | the member (`moonRewardReview.ts:208`) | change again | no |
| Record a bank transfer | Record | `cash.pay` | {n} lines, {total} {currency}, sent on {date}, reference {ref}. They become paid together. | the member: "The village marked your cash for {work} as paid" (`cashOwed.ts:210`) | cannot be undone here | yes (today) |
| Pay what is owed (a posting) | Pay what is owed | the claim's gate | {amount} {token} to {name} for "{quest}". | the member (`questClaims.ts`) | cannot be undone here | yes, **new (E4)** unless today asks |
| Confirm a member's redemption | Paid, confirm | `redemption.confirm` | You paid {name} {gross} {currency} outside the platform, reference {ref}. Confirming destroys the {amount} {token} they hold for it. | the member (`redemption.ts:658`) | cannot be undone here | **yes, new (E2)** |
| Refuse a member's redemption | Refuse | `redemption.confirm` | Nothing is paid. Their {amount} {token} are released back to them. Your reason is sent. | the member | no | no (a reason is required, today) |
| Confirm a role account's redemption | Paid, confirm | `redemption.confirm`, never the venture's own | You paid {venture} {gross} {currency}. Confirming destroys the {amount} Credits held for it. | the venture's holders (`orgRedemptions.ts:231`) | cannot be undone here | **yes, new (E2)** |
| Set a role's pay | Save | an admin (today's save, Q2) or `role.pay` (the engine, Q3) | {role} pays each holder {figure} {currency} every cycle. {n} seats are held: {n × figure} a cycle. Left this moon: {left}. | nobody | change it again | no |
| Set a quest's price | Save | `role.pay` | {quest} pays {figure}. The suggestion was {suggested}. | nobody | change it again | no |
| Sign a valuation figure | Sign | the second signer named by the server | {role}'s pay of {figure}, set by {setter} outside the band because "{reason}". Signing makes it the pay. | nobody | change it again | no |
| Add, change, withdraw a budget line | Save, Withdraw | `role.pay` | The line, its figure and its moon. Left this moon becomes {new left}. | nobody | Withdraw can be restored | no |
| Fund, spend, return a circle budget | Fund, Spend, Return | the panel's door | {amount} from {from} to {circle}'s budget. Its balance becomes {new}. | as today | Return moves it back | as today |
| Close the cycle | Close the cycle | admin or `operator.config` | This releases {pool} {token} to {n} members, as shown under "What a close would settle". | members, as today | cannot be undone here | yes, today's ask if it has one, else **new (E4)** |
| Ask the village to settle the moon | Open the settlement vote | admin or `operator.config` | The moon's split is frozen and a vote opens until {date}. Nothing moves until the village passes it. | the village, as a vote | the village decides | yes (a vote opens; the Hall's ask words) |
| Settle a departing member's balances | Settle | admin or `operator.accounts` | Under the exit policy: {name} keeps {kept}; {rest} goes to {remainder account}. | as today | cannot be undone here | **yes, new (E4)** unless today asks |
| Close a departure | Close the departure | as above | Today's words: a member still holding tokens or owed cash stays on as a former member. | as today | no | yes (today, now in place) |
| Confirm a purchase paid by hand | Confirm the purchase | admin or `exchange.manage` | {product}, {price} {currency}, paid by {name} outside the site. | as today | no | no (today) |

After each press, one polite live line: "Done. 40 Credits went to Jess. The ledger has it. Next: {next slip's heading}." Focus moves to the next slip's heading. A refusal from the server is shown in its own words beside the control.

The slip is one component, `ValueSlip.tsx`, fed by the act's registry entry (`shared/adminActs/store.ts`) for its title, power and route, and by a small words table in the Store's folder for lines 1 to 4. It never computes a figure the server does not send, except the sums in the role pay line (seats × figure), which are said as arithmetic ("2 seats × 420.00 CHF = 840.00 CHF") so the person can check them.

### 2.7 Pay, as one progression: from a role's pay to people paid

The Pay view is one road of seven stones, in the order money actually travels. Each stone is today's component, mounted once, with its count in plain numbers ("3 of 5 recaps approved"). The stone you are on is gold; walked stones are gold rings (PLAN 3). The counts are about pieces of work, never about people: nobody is ordered by what they earn.

| Stone | What it holds | Who presses | Drawn by (unchanged) | The ruling it shows, and where in the code |
|---|---|---|---|---|
| 1. What each role pays | every role with its listed price, its pay shape, and its cash each cycle; "Set a role's pay" on each | an admin today (Q2); `role.pay` holders through the engine (Q3) | `RoleValueEditor` for the role save; `RolePayWithEngine` for the engine; `PayDoorNote`, `NoSignBandNote` | **A listed price is the total reward** (15 Nov): each role line reads "Listed at {total}: {cash} cash, {EE} Earned Equity, {credits} Credits", from `shareLine` and `rewardShareLine` (`shared/rewardShare.ts:116,189`). **Role pay stays with the Treasurer and founders until handed over** (28 Nov): the line "Set by whoever holds Set what a role is worth and pays: {holders}. A village vote cannot set it yet." (Q4). |
| 2. Quest prices | each open quest's price beside the suggested figure | `role.pay` | `PricingDesk` | the suggestion is shown beside the figure, never in the box |
| 3. Work to approve | each recap, the member's roles, agreed beside delivered | the work approver, never their own | `ReviewQueue` | **Paid on what is accomplished** (14 Nov): "Agreed: {n} goals. Delivered: {n} goals and {n} other tasks." from `AccomplishedView` (`shared/moonRecap.ts:1450,3114`); "far from what was agreed" past `moon_review.far_off_pct` |
| 4. Invoices to approve | each invoice, its lines, Bill to, the split | `cash.pay` | `InvoicesDesk` | **Pay follows the commitment split** (14 Nov): "{base} × {share}% = {scaled}" from `scaleBySplit` and `scaleBySplitDays` (`moonRecap.ts:1580,1637`), confirmed by `confirmSplitLines` (`:1702`). **Pay is capped at 120%** (15 Nov): "At most {cap}, 120% of the listed {listed}." from `ROLE_PAY_CAP_PCT` and `capOf` (`shared/rolePayMath.ts:31,40`) and the held line in `shared/contractPrice.ts:49`. **A changed amount is confirmed by someone else** (15 Nov): "You changed this amount, so someone else confirms it." from `payChangeConfirmRefusal` (`moonRecap.ts:2012`, used at `server/lib/moonReview.ts:720-725`) |
| 5. Token lines to approve | each member's Earned Equity and Credits lines for the month | `cash.pay` or `moon.approve_alone` | `PayBoard` | the total reward again: these are the shares of the same listed price, never a bonus on top unless the line says so; "issues at launch" before the Game starts |
| 6. Cash to send | the cash owed, by member, in arrival order | `cash.pay` | `CashPayoutsTab` with `withPayBoard={false}` and `withSettings={false}` (the Treasury's own props) | "The platform never pays. You send it by bank, then record it here." |
| 7. Paid | what was sent this moon, with the day, the reference and who recorded it | everyone with `cash.pay` reads it | the paid lines the board already reads | nothing to press |

Under the road, folded: **End of Moon review settings** (payers, the village's settings, the moon's rhythm), `MoonReviewSettings` as the Treasury draws it, for `cash.pay` only.

What each person is told, shown on the stone before the press: stone 3, the member's "work approved" or "returned with a note"; stone 4, "your invoice is approved"; stone 5, "your token pay changed" or "approved"; stone 6, "The village marked your cash for {work} as paid". These are the server's own notices (`moonReview.ts:143,870`, `moonRewardReview.ts:208,265,316`, `cashOwed.ts:170,210`), quoted, never paraphrased.

One person moves along the road on one row: from stone 3 their row carries a small line "Next for {name}: the invoice" so the treasurer can follow one person end to end without changing view. Stones a person holds no key for draw one quiet line: "Finance approves invoices. Held by {holders}."

### 2.8 One person's money, on one sheet

`?tab=store&person=<userId>`, from Find a person, from any slip's name, or from the Gate's person sheet (`GATE.md` 2.8) by the door "Their money".

| Part | What it shows | From (existing reads only) |
|---|---|---|
| Paid | cash lines sent, by moon, with day and reference | `GET /api/cash-owed/queue` filtered to them (`cash.pay`) |
| Owed | cash lines owed; postings owed | the same queue; `GET /api/admin/quest-claims/owed` |
| Pay this month | their cash and token lines, approved or waiting | `GET /api/moon-review/pay-board?month=` filtered to them |
| Promised | approved token lines waiting to issue | the same board |
| Held | the tokens they hold | **no admin read exists** (Q6). Until then: "Their balances are on their own Wallet. This sheet cannot read them yet." |
| Staked | nothing: no stake exists in the code (Q19) | none; the part is not drawn |
| Redemptions | open and past, member and venture | `GET /api/admin/redemptions`, `GET /api/admin/org-redemptions` filtered to them |
| Leaving | their departure state and what would settle | `GET /api/admin/players/:id/exit-state` (`exits.ts:437`), admin |
| Roles that pay them | each held role and its pay each cycle | the org chart read the Gate already uses |

Each part is drawn only when this person's own reads answer. A part refused to them says who holds it (2.9). The sheet holds no control of its own: each line's door opens its slip in the Store.

### 2.9 Who sees what

- **An admin who is a founder** sees every view and room the routes answer for them. Before launch a founder holds the money powers by default; the slip's power line says so (C1 fixed in the Store).
- **A Treasurer who is not an admin** (Fay: `cash.pay`, `role.pay`) is never in the garden today. Once the garden opens for power holders (ruled 28 Nov, `HALL.md` Q5, its own pull request), the Store draws only what their reads answer: Now with Holds limited to the budget, Owes and Promised; Needs you; Pay stones 2, 4, 5, 6 and 7, and stone 1 only after Q3; Budgets with the editor. Rooms that are Admin tabs are not drawn. Until then, they keep `/governance/treasury`, unchanged.
- **A `token.mint` holder who is not an admin** sees Mint and its grants, as the Treasury's `#mint` does today, and never the not-found page (D2).
- **A `redemption.confirm` holder** sees the redemptions in Needs you.
- **A member with no money power** never reaches the Store: they are not in the garden. Their page stays the Treasury, which reads the budget to every member and offers "Suggest a change to the budget". If a link brings them to `?tab=store`, the place is closed with one Block line: "Opens to people who hold a money power. The Treasurer's desks are held by {holders}." and the doors "Read the budget" (the Treasury) and "What We Look After" (`/powers`).
- **A row a reader may not read** draws "Read by whoever holds {power words}." in place of the figure, with the door "What We Look After". It never draws an empty box or a zero.
- **The founder made at claim who has not signed the Love Letter** meets D4 on the budget row: "The cash budget opens from the member rung. Sign the Love Letter to read it." with the door to sign. This says what the server does today; whether a founder should be refused is Q13.

### 2.10 Corrections, as acts of their own

A correction is never an edit in place. Each is a slip with its own reason, written to the record the route already keeps.

| Correction | Route (exists) | Reason recorded | Where |
|---|---|---|---|
| Void an invoice | `POST /api/moon-review/invoices/:id/void` | as the route takes it | Pay, stone 4 |
| Change an invoice's amount | `POST /api/moon-review/invoices/:id/adjust` | yes, the member reads it | stone 4 |
| Set an invoice's range, back to the member | `POST /api/moon-review/invoices/:id/range` | as today | stone 4 |
| Return a recap | `POST /api/moon-review/:recap/return` | a note | stone 3 |
| Change a token line | `POST /api/moon-review/rewards/adjust` | yes | stone 5 |
| Withdraw or restore a budget line | `POST /api/admin/budgets/lines/:id/withdraw`, `/restore` | as today | Budgets |
| Return money from a circle budget | `POST /api/admin/resources/budgets/:id/return` | as today | Budgets |
| Give or take library credits | `POST /api/admin/library/adjust` | as the route takes it | the Library leaf in the Greenhouse; a door "Correct library credits" in the Store's Ledger view (Q24) |
| Adjust a guest's stay credits | `POST /api/admin/stays/adjust` | as the route takes it | the Stays leaf; a door from the Ledger view (Q24) |
| Refund a stay purchase | `POST /api/admin/stays/purchases/:id/refund` | as today | the Stays leaf; a door |
| Cancel a departure | `POST /api/admin/exits/:id/cancel` | as today | Departures |
| Decline a mint grant | `POST /api/admin/mint-requests/:id/decline` | yes | Mint |
| **Reverse a mint, a transfer or a "marked paid"** | **none** (D5) | | not drawn; Q7 and Q8 |

Where a route takes no reason, the slip draws no reason field: a box whose words are thrown away would be a record that does not exist. The reason line on each slip says exactly what is kept: "Your reason is kept with the change." or "This change keeps no reason. The ledger keeps who and when."

### 2.11 The rules this money follows

A list, not a form. Every money dial (section 4.4) by its plain label, grouped as Issuing, Redeeming, Leaving, Pay and roles, Payments and the exchange, The cycle. Each row shows:

- the current value, exact, with its unit ("1,000 Credits a moon");
- who holds its pen now, from the dial read ("founder held" or "the village governs it");
- whether it binds once the Game starts, in the stance line for a founder before launch: "Tonight this is yours to set. Once the Game starts it belongs to the village, and only a village vote can change it." and after launch: "Only a village vote can change it.";
- the door **Change in the Greenhouse**, which opens `?tab=greenhouse&dial=<key>` with that dial's card open (`GREENHOUSE.md` 2.2). The Store draws no input for any dial.

The economy rules (ledger B9: what each rule pays, its ceiling, whether it is on) are not dials: they are the Mint's own records behind `PATCH /api/admin/economy/rules/:id`. They are edited in the Store's Mint view, one slip each, saying "Takes effect at the next moon" only where the server queues it (`Mint.tsx:454`, "Queued for the next moon") and "Takes effect now" where it does not, which fixes C2.

### 2.12 Scarlet in the Store

She explains, prepares and opens. She never moves value, and nothing she prepares is pressed for the person.

- **She reads as the person talking to her, never more** (S2). Her picture of the Store is the same reads.
- **She may explain any figure**: where it comes from, what a stone means, what the 120% cap allows, what a split did to a line. In Ledger words, with the figure.
- **She may suggest a figure, with its source shown.** For a role's pay, a quest's price, an invoice adjustment or a budget line, her suggestion names its source ("From the valuation engine's suggestion for 20 hours a moon", "From Sera's listing, a month's figure used as the moon's pay"). Following the 28 Nov rulings (Sera's pay rows, and item 7 for Scarlet), the person's press on her card opens the real control with her figure in it and the source line above it. Nothing is saved. Fireflies (`garden/Fireflies.tsx`) mark that prepared figure and its accept control, and only there. The person reviews it and presses Save, or changes it. Whether item 7 lets this prefill reach `RolePayWithEngine`, whose rule is "never prefilled", is Q16; until the answer, her card offers **Copy into the figure box**, which the person presses.
- **She may open** any view, stone, slip or person sheet, and scroll to it.
- **She never presses** Mint, Sign, Approve, Confirm, Record, Pay, Save on a figure, Close the cycle, Settle, Fund, Spend or Return. The server agrees: these routes are on the connector's money rule or behind `AGENT_NEVER_KEYS`.
- **A lantern on the Store means only "needs you"**: lit when Needs you holds something for this person, dark otherwise. Fireflies never sit on a lantern.

| Moment | Kind | Default | Brief and quiet |
|---|---|---|---|
| Greets, money waits | Scarlet, Ledger | Evening, Rye. Four money acts wait on you. The oldest is Jess's invoice, 1,240.00 CHF, sent 20 Nov. Shall I open it? | 4 waiting. Jess's invoice, 1,240.00 CHF. Open it? |
| Greets, nothing waits | Scarlet, stance | Evening, Rye. Nothing in the Store needs you tonight. The Game is running without you, which is the point. | Nothing needs you. |
| Explains a figure | Scarlet, Ledger | Left this moon is 3,180.00 CHF: planned 8,000.00 CHF, less 4,820.00 CHF already promised. It comes from the cash budget. | 3,180.00 CHF left of 8,000.00 CHF. |
| A figure she prepared | Scarlet, Ledger | I put 420.00 CHF in the Seed Keeper's pay box. It is the engine's suggestion for 20 hours a moon. Nothing is saved. Save is yours to press. | 420.00 CHF ready. Not saved. Yours to save. |
| Asked to move value | Scarlet, Ledger | That one's yours. I've opened the mint and filled in what you told me. I don't move money. | Yours to do. Opened the mint. |
| Asked to mint or pay alone | Scarlet, Ledger | I can't mint, pay or confirm. I can open the slip and say what it will do. | I don't move money. Opened the slip. |
| A binding dial | Scarlet, Ledger, stance | This number limits how much of one token can be issued in a single moon. Tonight this is yours to set. Once the Game starts it belongs to the village, and only a village vote can change it. | Caps token issue per moon. Yours to set now. Vote only after launch. |
| Could not read | Scarlet | I couldn't read the cash owed just now, so I can't tell you what's waiting. Ask me again in a moment. | Couldn't read the cash owed. Ask again. |

### 2.13 The record: the Ledger view, and every press read back

The Ledger view holds, today, what the routes can give:

- **The proof**: today's `LedgerTab` body (the verdict, tokens in motion, system accounts), in the night look.
- **The grants record**: `MintDesk`'s list, read only.
- **Settlements on record**: the Cycle Close tab's list, read only, with a door to the room.
- **Downloads**: **Download the cash owed** (`GET /api/cash-owed/export.csv`), and **Download the year's moon review** only once its route is confirmed registered (Q28).
- **Reconcile the exchange**: drawn only after Q23, over `POST /api/admin/exchange/reconcile`.
- **Corrections in other places**: the doors of 2.10.

What it cannot hold yet, said plainly in its lede: "Every transfer, with filters and a download, needs a ledger read the server does not have yet." That read is Q5: read only, the reconciliation's own gate, paged, filters by token, account, kind and date, and the same rows as CSV.

**Every press is read back.** After a slip's press the Store reads the record the press wrote (the grant, the cash line, the redemption, the invoice) through the same read that drew it, and the live line names what it found: "The ledger has it: 40 Credits to Jess, 20:14, by you, 'Harvest supper crew'." If the read back does not find it, the line says so: "The press went through, and the record did not show yet. Re-read." Nothing claims a record it did not read.

### 2.14 Phone (390)

- **One column**, Scarlet first as a bounded block (frame rule, S3), closed to one line in the Store: "4 money acts wait. Open the oldest?"
- **The pills** show Now, Pay and Ledger, plus **More** for Budgets, Mint and the rooms. The pill you are on scrolls into view sideways only.
- **The picture** comes first, each panel full width; figures wrap onto their own line, never shrink below the body size, and are never cut with an ellipsis. Long figures (`1,240,000.00 CHF`) break before the currency code, never inside the number.
- **Needs you** follows, one slip open at a time. The slip's controls sit in a bottom dock (the Hall's `DecideDock` pattern), with the ask once inside the dock.
- **Pay's road** becomes a vertical line of stones, the one you are on opened.
- **Find a person** sits under the picture at full width.
- **Targets are 44px.** Tables become stacked rows with the label before each figure. Nothing is wider than the screen.

### 2.15 Desktop, keyboard

- `j` and `k` move between slip headings; Enter opens a door.
- There is no single key that moves value. Every value press is a button press, and an ask once takes its own Enter on "Yes".
- Escape closes an ask once and returns focus to the slip's button.
- After a press, focus moves to the next slip's heading.

### 2.16 States, in the voice sheet's kinds

| State | Kind | Default | Brief and quiet |
|---|---|---|---|
| Loading | system | Reading the village's money. | Reading. |
| Everything failed | Alert | The Store didn't load. Reload to try again. (button: Try again) | Store didn't load. Retry. (button: Retry) |
| One read failed | Alert | {part} didn't load, so its figure is unknown. It may hold something. Try again. | {part} didn't load. Retry. |
| A figure unknown | Alert | Unknown. This read failed. | Unknown. |
| A figure refused | Block | Read by whoever holds {power words}. | {power words} only. |
| Nothing waits | All clear | The Store is quiet. Nothing needs you. | All clear. |
| Nothing owed | All clear | The village owes nothing right now. | Nothing owed. |
| No token yet | Missing, fillable | No tokens made yet. Make the first one. (door: Tokens) | No tokens yet. |
| No budget for this moon | Missing, fillable | No line for role pay or quest pay counts in this moon yet, so the budget sets no limit on pay. Add the first line. | No budget line yet. |
| No currency set | Missing, fillable | The village has no currency set yet, so there is no figure to work out. Set it on Set the money. | No currency yet. |
| The place is closed | Block | Opens to people who hold a money power. The Treasurer's desks are held by {holders}. (doors: Read the budget, What We Look After) | Opens to money powers. |
| Budget refused, Love Letter unsigned | Block | The cash budget opens from the member rung. Sign the Love Letter to read it. (door: Sign the Love Letter) | Sign the Love Letter to read it. |
| A press refused | Alert | the server's own sentence, beside the control | the same |
| A press went through, record not read | Alert | The press went through, and the record did not show yet. Re-read. | Not read back yet. Re-read. |
| Signed out | Block | Opens when you sign in. (button: Sign in) | Sign in to open. |
| Last act done | A finish | Beautiful work. The Store is quiet. | All clear. |

### 2.17 The Store's words

New lines live in one file, `client/src/components/admin/store/storeWords.ts`, each with its brief form beside it (the `useGardenWords` pattern); the slip's lines live in `slipWords.ts` beside it. Spanish goes in `client/src/locales/es.d/store.po`. Money lines are the Ledger kind: they read the same in both settings except where the brief form drops a reason.

| Where | Kind | Default | Brief and quiet |
|---|---|---|---|
| Page heading (Now) | Frame | What the village holds, owes and has promised | Holds, owes, promised |
| Lede (Now) | Frame | Every figure here is read from the village's own records, with the time it was read. Nothing moves until a person presses, and each press says what it moves first. | Nothing moves until you press. |
| Holds | Ledger | Holds | Holds |
| Owes | Ledger | Owes | Owes |
| Promised | Ledger | Promised | Promised |
| A figure's source | Ledger | Read from {source} at {time}. | {source}, {time}. |
| No bank balance | Ledger | The village's bank balance is not kept here. The platform records what is owed and what was sent, and never holds cash. | Bank balance not kept here. |
| Two currencies | Ledger | Shown in each currency. Different currencies are never added together. | Never added across currencies. |
| Needs you | Frame | Needs you · Money acts waiting on you, oldest and lapsing first. Each says what it moves before you press. | Needs you |
| Begin something | Door to a working place | Begin something · Mint, set pay, add to the budget, record a transfer or open a departure. Each opens its slip here. | Begin |
| The record, in short | Frame | The record · The newest entries you may read, and the downloads. | Record |
| Ledger verdict, holds | Ledger | Every token sums to zero. Checked at {time}. | Sums to zero, {time}. |
| Ledger verdict, broken | Alert | The ledger does not sum to zero: {problems}. The server will refuse to start like this. Tell whoever runs the host. | Ledger broken: {problems}. |
| Pay heading | Frame | Pay, from a role's price to people paid | Pay |
| Pay lede | Frame | Money travels this road in order. Each stone shows what waits there and who presses it. | In order, stone by stone. |
| Stone names | Frame | What each role pays · Quest prices · Work to approve · Invoices to approve · Token lines to approve · Cash to send · Paid | Roles · Quests · Work · Invoices · Tokens · Cash · Paid |
| Stone count | Frame | {n} of {m} recaps approved. | {n} of {m}. |
| Next for a person | Frame | Next for {name}: {stone}. | {name}: {stone}. |
| Total reward line | Ledger | Listed at {total}: {cash} cash, {ee} Earned Equity, {credits} Credits. | {total}: {cash} cash, {ee} EE, {credits} Credits. |
| Cap line | Ledger | At most {cap}, 120% of the listed {listed}. | Cap {cap}. |
| Split line | Ledger | Scaled by their commitment split: {base} × {share}% = {scaled}. | {base} × {share}% = {scaled}. |
| Someone else confirms | Ledger | You changed this amount, so someone else confirms it. | Someone else confirms. |
| Agreed and delivered | Ledger | Agreed: {n} goals. Delivered: {d} goals and {t} other tasks. | Agreed {n}. Delivered {d} and {t}. |
| Role pay holder | Ledger | Set by whoever holds Set what a role is worth and pays: {holders}. A village vote cannot set it yet. | Set by {holders}. No vote path yet. |
| Role pay cost | Ledger | {seats} seats × {figure} = {total} a cycle. Left this moon: {left}. | {total} a cycle. {left} left. |
| Slip: can be undone | Ledger | You can undo this: {how}. | Undo: {how}. |
| Slip: can be changed | Ledger | It can be changed later: {how}. | Can change later. |
| Slip: cannot be undone | Ledger | This cannot be undone here. | Cannot be undone. |
| Slip: who is told | Ledger | {name} is told: "{notice}". | {name} told. |
| Slip: nobody told | Ledger | Nobody is told by notice. It shows on their ledger. | Not notified. On their ledger. |
| Slip: the record | Ledger | The ledger records it with your name and your reason. | Recorded, with your reason. |
| Slip: no reason kept | Ledger | This change keeps no reason. The ledger keeps who and when. | No reason kept. |
| Slip: your power | Ledger | You do this as {power words}. | As {power words}. |
| Slip: founder before launch | Ledger | You hold this as a founder until the powers are handed over. | Founder, until handover. |
| Ask once, mint | Ledger | Mint {amount} {token} to {name}? This cannot be undone here. · Yes, mint {amount} {token} · Not yet | Mint {amount} {token}? Cannot be undone. · Mint · Not yet |
| Ask once, redemption | Ledger | Confirm that you paid {name} {gross}? Their {amount} {token} are destroyed. This cannot be undone here. · Yes, confirm · Not yet | Confirm {gross}? Destroys {amount} {token}. · Confirm · Not yet |
| Ask once, token lines after launch | Ledger | Issue {ee} Earned Equity and {credits} Credits to {name} now? This cannot be undone here. · Yes, issue them · Not yet | Issue now? Cannot be undone. · Issue · Not yet |
| Ask once, settle or pay owed | Ledger | {verb} {figure} for {name}? This cannot be undone here. · Yes, {verb} · Not yet | {verb} {figure}? · {verb} · Not yet |
| Done line | Thanks | Done. {figure} went to {name}. The ledger has it. Next: {next}. | Done. {figure} to {name}. |
| Read back found | Ledger | The ledger has it: {figure} to {name}, {time}, by you, "{reason}". | Recorded {time}. |
| Rules list heading | Frame | The rules this money follows | Money rules |
| Rules lede | Door to a working place | Each rule lives in the Greenhouse with the village's other dials. Open one there to change it. | Changed in the Greenhouse. |
| Rule door | Frame | Change in the Greenhouse | Greenhouse |
| A binding rule, before launch | Ledger, stance | Tonight this is yours to set. Once the Game starts it belongs to the village, and only a village vote can change it. | Yours to set now. Vote only after launch. |
| A binding rule, after launch | Ledger | Only a village vote can change it. | Vote only. |
| Ledger view lede | Frame | The proof that every token sums to zero, the grants and settlements on record, and the downloads. Every transfer, with filters and a download, needs a ledger read the server does not have yet. | Proof, records, downloads. |
| Person sheet heading | Frame | {name}'s money | {name} |
| Person sheet, held gap | Ledger | Their balances are on their own Wallet. This sheet cannot read them yet. | Balances not readable here yet. |
| Download cash owed | Frame | Download the cash owed | Cash owed (CSV) |
| Phone door | Frame | Open the oldest | Oldest |

---

## 3. The same tasks, new

| Task | New steps | New | Old | Garden now | Verdict |
|---|---|---|---|---|---|
| (a) See what the village holds and owes | Store | 1 | 4 R | 5 R | strictly better: holds, owes and promised on one screen, each figure with its source |
| (b) Set a role's pay | Store, Set a role's pay, the role, type 420, Save | 5 | 6 W | 7 W | strictly better; clears the end test's blocker. The same record is written (`PUT /api/admin/org/roles/:id`, `cashPay`) |
| (b) See what that pay will cost | on the slip, before Save | 0 more | +2 R | +3 R | strictly better: cost and what is left sit beside the figure |
| (b) Set it as a `role.pay` holder who is not an admin | Store, Pay, the role's Set pay, the effort band, the estimate, Use the suggestion, Save | 7 (after Q3) | dead end | dead end | a path where there was none |
| (c) One person, from the Moon review to paid | Store, Pay, open the recap, Approve the work, tick the invoice, the date, Approve selected, Approve the token lines, Record a bank transfer, tick the lines, the date, the reference, Record, Yes | 14 | 16 R | 17 R | strictly better, and never leaves the place. After launch the token lines ask once: 15, still under old (E3) |
| (d) Mint to a member | Store, Mint Credits, the member, the amount, the reason, Mint, Yes, mint | 7 | 6 R | 6 R | equal, plus one ask once: **deliberate exception E1**, because a mint cannot be undone |
| (d) Give a mint's second signature | Store, Sign (the Next card), Yes | 3 | 2 R | 2 R | equal, plus the ask once: **E1** |
| (d) Correct a mint made in error | none until Q7; the Store says so in a line | dead end | dead end | dead end | the same, said honestly |
| (e) Add a line to the cash budget | Store, Add a budget line, the name, the amount, the moon, Save | 6 | 8 R | 8 R | strictly better |
| (e) Fund a circle budget | Store, Fund on its row under Holds, the amount, Fund | 4 | 4 R | 5 R | equal to old; better than garden |
| (e) Watch a budget | Store | 1 | 2 R | 2 R | strictly better |
| (f) Confirm a member's redemption | Store, the reference on its slip, Paid, confirm, Yes, confirm | 4 | 4 R | 4 R | equal, with the ask once: **E2** sits inside the press Old spent leaving the admin |
| (f) Confirm a role account's redemption | the same | 4 | 4 R | 4 R | equal, with **E2** |
| (g) One person's whole money story | Store, type their name, pick them | 3 | 7 R | 8 R | strictly better; what they hold stays a gap until Q6, said on the sheet |
| (h) Download the cash owed | Store, Download the cash owed | 2 | 2 R | 3 R | equal to old; better than garden |
| (h) Reconcile | Store (the verdict line on arrival) | 1 | 1 R | 2 R | equal to old; better than garden |
| (h) Export the ledger itself | none until Q5 | dead end | dead end | dead end | the same, said in the Ledger view's lede |
| (i) Change a money dial | the Greenhouse's own path (`GREENHOUSE.md` 3); from inside the Store, See the rules, the dial's door, the value, Save | Greenhouse count; 5 from the Store | 4 | 5 | the main path is the Greenhouse's, and is no longer. The Store's door is a second way in that did not exist, and is not the task's path |
| (j) Close the waiting cycle | Store, Close the cycle on its slip, Yes | 3 | 2 R | 3 R | equal to garden; one over old only if today asks nothing: **E4**, since a close releases value and cannot be undone. The builder reads `CyclesTab`'s press first |
| (j) Settle a departing member's balances | Store, Settle on its slip, Yes | 3 | 2 R | 3 R | the same as the close: **E4** unless today asks |
| (j) Confirm a purchase paid by hand | Store, Confirm the purchase | 2 | 2 R | 3 R | equal to old; better than garden |
| (j) Set a quest's price | Store, Pay, the price box, Save | 4 | 5 R | 5 R | strictly better |
| (j) Pay a posting that did not go through | Store, Pay what is owed, Yes | 3 | 3 R | 3 R | equal, with **E4** (after Q9) |

The deliberate exceptions, each one ask once added to an act that cannot be undone, and nothing else:

- **E1.** Mint, and the second signature that moves a held grant. A mint cannot be reversed by any route (D5).
- **E2.** Confirming a redemption, a member's or a role account's. It destroys the held tokens.
- **E3.** Approving token lines after the Game starts, when they issue at once. Before launch they issue at launch and can still be changed, so no ask.
- **E4.** Closing a cycle, settling a departure, and paying a posting that is owed, each only where today's press has no ask of its own.

Honest notes:

- The first 3 slips of a kind are open on arrival. Past them, one optional press (Show more), where an old tab lists them all.
- Counts marked R are read from code and are walked before step 1. A walk that finds old lower changes this design before the build, never after.
- On a phone, old reaches a Store tab through "Home Sections" and a pick (2), the Store in 1. Every phone count above is equal or one lower.

---

## 4. Parity

### 4.1 The ledger's Store rows, and their neighbours

| id | Function | Today | In the Store | Fate |
|---|---|---|---|---|
| A50 | Tokens, mint desk, token jobs, org accounts | `?tab=tokens` | the Tokens room whole; the mint and its grants in the Mint view (`MintDesk`, once); role accounts' balances under Holds; token jobs in the Tokens room | kept |
| A51 | Ledger | `?tab=ledger` | the Ledger view (the proof, records, downloads); the verdict line on Now; the Ledger room whole | kept, better |
| A52 | Cash to pay out, invoices, End of Moon settings | `?tab=cash-payouts` | Pay stones 4 to 7 and the folded settings; the Cash to pay out room whole | kept |
| A53 | Pricing desk | `?tab=pricing-desk` alias to the Treasury | Pay stone 2 (`PricingDesk`) | kept, one desk (C5) |
| A54 | Cash budget | `?tab=budgets` alias to the Treasury | the Budgets view (`BudgetDesk`, `BudgetEditor`); the purses under Holds | kept, one desk (C5) |
| A55 | Cycle close | `?tab=cycles` | the cycle slip in Needs you; settlements on record in the Ledger view; the Cycle close room whole | kept |
| A56 | Payments and products | `?tab=products` | purchases paid by hand in Needs you; the Payments room whole | kept |
| A57 | How resources flow | `?tab=resources-admin` | circle budgets under Holds and in Budgets, with Fund, Spend and Return; the room whole | kept |
| A58 | Departures, exit policy, closing policy | `?tab=exits-admin` | departures in Needs you; "Open a departure" in Begin something; the room whole, with the exit policy and what closing means | kept |
| A59 | Settings (dues, land and money figures) | `?tab=settings` | the Settings room whole | kept |
| B9 | Economy rules | `/admin/mint` | the Mint view, each rule a slip | moved in |
| B10 | Mint dials | `/admin/mint` | not the Store: the Greenhouse (merged with A34); listed in The rules this money follows with a door | unchanged here |
| B11 | Supply and settlement preview | `/admin/mint` | "Issued to date" under Holds; "What the next settlement would release" under Promised; both in full in the Mint view | moved in |
| C5 | Village economics | `/journey-to-launch` | one mount, in the Ledger view, as Village economics; the road's Set the money stone keeps its door to it | kept, the one mount |
| E7 | Economics, a duplicate mount | `/project-history` | the Village board shows a door "Open in the Store" in its place (Q25) | merged with C5 |
| F28 | Numbers step | the wizard | its door opens the Settings room in the Store | kept as a door |
| H5 | Treasury desks | `/governance/treasury` | every desk is drawn in the Store for people in the garden; the page stays the members' Treasury, unchanged, and the page for holders outside the garden | kept on the governance side; drawn in the Store |
| A2 | Accept with this cash (neighbour) | `?tab=submissions` | the Hall decides it (`HALL.md` 2.5); the cash it records shows under Owes | the Hall's |
| A25 | Money claims (neighbour) | `?tab=money` | the Library's words | the Library's |
| A34 | Game mechanics (neighbour) | `?tab=variables` | the Greenhouse; every money dial listed in 2.11 with a door | the Greenhouse's |
| A42, A44, A45, A46 | Library, Stays, Exchange, Crowdpool (neighbours) | their tabs | the Greenhouse leaves (`GREENHOUSE.md` 2.5); their corrections reach the Store's Ledger view by door (2.10) | the Greenhouse's |

### 4.2 Every page from WEAVE whose home is the Store, and the money pages outside it

| Page or tab | WEAVE row | In the Store | With the switch off |
|---|---|---|---|
| `/governance/treasury` and its seven sections | 119 | Now, Pay, Budgets, Mint, for people in the garden (2.2) | unchanged; the members' page in both |
| `/treasury`, `/cash-payouts`, `/pricing`, `/budget` | redirects (`lib/treasuryAddress.ts`) | follow the Treasury's landing | unchanged |
| `/admin/mint` | 73, 387, 388, 389 | the Mint view; B10 to the Greenhouse | unchanged |
| `?tab=tokens`, `ledger`, `cash-payouts`, `cycles`, `products`, `resources-admin`, `exits-admin`, `settings` | 209 to 216 | rooms, unchanged, and their acts in the views | unchanged |
| `?tab=pricing-desk`, `?tab=budgets` | 235, 236 | Pay stone 2, Budgets | unchanged (to the Treasury) |
| Village economics (C5, E7) | 394, 424 | the one mount in the Ledger view | unchanged |
| The wizard's Numbers step (F28) | 273 | its door opens the Settings room | unchanged |
| Module need: choose who approves invoices | 370 | Pay stone 4 says who holds invoice approval; the need's fix door opens the stone | unchanged |
| `/wallet` (redemptions to confirm) | 36 | member redemptions in Needs you; the Wallet stays the member's page and keeps its queue | unchanged |
| `/profile` (the moon review queue, role account redemptions) | 77 | the queue at Pay stone 3; role account redemptions in Needs you; `/profile` keeps both for holders outside the garden | unchanged |
| `/funding-rounds`, `/funding-rounds/:id` | 153, 154 | pots listed under Holds with a door "Open the pot" (Q21); the steward's acts stay on the pot's page | unchanged |
| `/contribute` | 10 | not admin's: the public catalog of what the Payments room defines | unchanged |
| `/rights` | 50 | not admin's: the published exit and closing policy the Departures room edits | unchanged |

### 4.3 The Store's routes, each with its place

The registry's own Store acts (`shared/adminActs/store.ts`, 33 entries) keep their ids and routes. Each gains the place below; none changes its power.

| Act ids | Route | In the Store |
|---|---|---|
| `store.tokens.add`, `store.tokens.edit` | `POST /api/admin/tokens`, `PUT /api/admin/tokens/:slug` | Tokens room |
| `store.mint.mint` | `POST /api/admin/tokens/:slug/mint` | Mint view; Begin something "Mint {token}" (E1) |
| `store.mint.approve`, `store.mint.decline` | `POST /api/admin/mint-requests/:id/approve`, `/decline` | Needs you (mint request); Mint view |
| `store.token-jobs.read` | reads | Tokens room |
| `store.org-accounts.open`, `.rename` | `POST /api/admin/org-accounts`, `PUT /api/admin/org-accounts/:orgRoleId` | Tokens room |
| `store.ledger.read` | `GET /api/admin/ledger/reconciliation` | Now (verdict, Holds); Ledger view |
| `store.cash.mark-paid`, `store.cash.record-transfer`, `store.cash.export` | `POST /api/cash-owed/:id/paid`, `POST /api/cash-owed/transfers`, `GET /api/cash-owed/export.csv` | Pay stone 6; Begin something; The record |
| `store.cash.invoices` | reads | Pay stone 4 |
| `store.moon.settings`, `.payers`, `.rhythm` | `PUT /api/moon-review/settings`, `/payers`, `/rhythm` | Pay, the folded settings |
| `store.budget.import`, `.add-line`, `.edit-line`, `.withdraw-line`, `.restore-line` | `/api/admin/budgets/import`, `/lines`, `/lines/:id`, `/withdraw`, `/restore` | Budgets; Begin something "Add a budget line" |
| `store.cycles.close`, `.settlement-proposal`, `.land-due` | `POST /api/admin/cycles/close`, `/settlement-proposal`, `POST /api/admin/governance/land-due` | Needs you (cycle); Cycle close room |
| `store.products.add`, `.edit`, `.confirm-purchase` | `/api/admin/products`, `/:id`, `/purchases/:id/confirm` | Payments room; Needs you (purchase) |
| `store.exits.open`, `.settle`, `.resolve`, `.cancel`, `.policy`; `exit.closing` | `/api/admin/exits…`, `PUT /api/admin/exit-policy`, `/closing` | Needs you (departure); Begin something; Departures room |
| `store.settings.save` | `PUT /api/admin/settings` | Settings room |
| `store.economy.rule`, `store.economy.read` | `PATCH /api/admin/economy/rules/:id`; reads | Mint view; Holds and Promised |
| `store.economics.read` | reads | Ledger view (C5) |

The Store's 34 routes with no act (`ROUTE-HOMES.md`, Store), each a new registry act with the same route and power. Nothing here gains a new gate.

| Route | Act | Where it lives now | In the Store |
|---|---|---|---|
| `PUT /api/admin/budgets/envelopes/:circleId/:periodKey` | Set a circle's budget for a period | no page | Budgets, a circle's row (Q22) |
| `POST /api/admin/budgets/lines/:id/lock-rate` | Lock the exchange rate on a budget line | no page | Budgets, the line (Q22) |
| `POST /api/admin/budgets/lock-rates` | Lock the exchange rate on many lines | no page | Budgets, "Lock the rate on {n} lines" (Q22) |
| `PUT /api/admin/budgets/notes/:period` | Write a note on a budget period | no page | Budgets, the moon's note (Q22) |
| `POST /api/admin/budgets/sources/:source` | Switch where budget figures come from | no page | Budgets, folded, with an ask (Q22) |
| `GET /api/budgets/circles` | See budgets by circle | no page | Budgets, by circle (Q22) |
| `PUT /api/quests/:id/pay` | Set a quest's pay | the Treasury's prices | Pay stone 2 |
| `POST /api/valuation/settings/:id/sign` | Sign a valuation figure | the Treasury | Needs you (a figure to sign) |
| `POST /api/admin/exchange/reconcile` | Reconcile the exchange | no caller | Ledger view (Q23) |
| `POST /api/admin/org-accounts/:orgRoleId/services`, `DELETE …/services/:kind/:id` | Link or unlink a service on a role's account | Tokens tab | Tokens room |
| `POST /api/admin/org-redemptions/:id/confirm`, `/refuse` | Confirm or refuse a role account's redemption | `/profile` | Needs you (E2) |
| `POST /api/admin/quest-claims/:id/owed/pay` | Pay what a quest claim is owed | `/governance/work` | Needs you (Q9, E4) |
| `GET /api/admin/redemptions` | See redemptions waiting | `/wallet` | the Store reader for Needs you; Owes |
| `POST /api/redemptions/:id/confirm`, `/refuse` | Confirm or refuse a member's redemption | `/wallet` | Needs you (E2) |
| `POST /api/admin/resources/budgets`, `DELETE …/budgets/:id` | Add or remove a circle budget | resources tab | Budgets; How resources flow room |
| `POST …/budgets/:id/bonus` | Set a circle budget's bonus | resources tab | Budgets |
| `POST …/budgets/:id/fund`, `/spend`, `/return` | Fund, spend from, return from a circle budget | resources tab | Holds and Budgets rows |
| `POST`, `DELETE …/budgets/:id/mode` | Set or stop a circle budget's mode | resources tab | Budgets |
| `POST`, `DELETE /api/admin/resources/rules(/:id)`, `/sources(/:id)` | Add or remove a resource rule or source | resources tab | How resources flow room |
| `POST /api/funding-rounds/pots`, `PATCH …/pots/:id/counted-voice`, `POST …/pots/:id/rounds`, `PATCH …/rounds/:id/dates` | Open a pot, how it counts voices, open a round, change its dates | `/funding-rounds` | a door to the pot's page (Q21) |
| `PUT /api/org/roles/:id/pay` | Set a role's pay (the engine) | org chart tab | Pay stone 1 (Q3) |

Inside the undecided families (`ROUTE-FAMILIES.csv`):

| Family | Routes | In the Store |
|---|---|---|
| `/api/moon-review` | queue, `:recap/work`, `:recap/return`, `invoices/approve`, `invoices/:id/range`, `/void`, `/confirm-split`, `/adjust`, `invoices/:id`, `pay-routes/:user/confirm`, `rooms/:sessionId`, `pay-board`, `rewards/adjust`, `rewards/approve` (`server/routes/moonReview.ts:4-14`) | Pay stones 3 to 5; "Confirm a pay route" on the invoice's row, never one's own; the room read stays on the session page |
| `/api/moon-review/settings/sera-inbox/confirm`, `/cancel` | 2 | the Spring, as the family file says; the folded settings show a door |
| `/api/org` | `roles/:id/pay/settings`, `roles/:id/pay/top-up` (`valuation.ts:250,289`) | Pay stone 1: the settings read, and "Propose a top up" where the route proposes |
| `/api/valuation` | `GET model` (`:80`), `POST suggest` (`:95`, no caller) | the engine reads model; suggest stays unused |
| `/api/economy` | `GET rules`, `GET supply` (no caller) | not used: the Store reads the admin economy read |
| `/api/budgets` | `GET ahead` (`budgets.ts:586`, no caller) | Budgets, "The moons ahead", only if the read answers the budget door (builder: read its gate first) |
| `/api/org-accounts` | `GET /api/org-accounts` (no caller) | not used: the Store reads the admin one |
| `/api/resources` | `GET treasuries` (`circleTreasury.ts:724`) | not used: the Store reads `/api/admin/resources/treasuries` |
| `/api/governance` | putting a mint request to the village | Mint view, on a grant, as the route allows |

Reads the Store calls, all existing: the above, plus `GET /api/treasury/doors`, `GET /api/treasury/mint-options`, `GET /api/admin/tokens`, `GET /api/admin/economy`, `GET /api/admin/cycles/pending`, `GET /api/admin/exits`, `GET /api/admin/players/:id/exit-state`, `GET /api/admin/products`, `GET /api/admin/resources`, `GET /api/admin/quest-claims/owed`, `GET /api/cash-owed/invoice-track`, and the Hall's inbox read.

Old addresses: `/governance/treasury` with every section, `/treasury`, `/cash-payouts`, `/pricing`, `/budget`, `/admin/mint`, `/admin?tab=budgets`, `pricing-desk`, and the eight Store tabs all land where they land today with the switch off. With it on, the Treasury's and the Mint's land in the Store on the same section, and the tabs open as rooms.

### 4.4 Every money dial, with its one home

Counted from the walk list's dial table (375 dials at `5cc20477`); the tests in 5.4 read the set from `VARIABLES_BY_KEY` on the day they run. Every row's home is the Greenhouse (`?tab=greenhouse&dial=<key>`). "Listed" means it appears in the Store's rules list (2.11) with a door; "Leaf" means it is reached from its module's leaf in the Greenhouse and not listed in the Store, because no Store act uses it.

| Group in 2.11 | Keys | Count | In the Store |
|---|---|---|---|
| Issuing | `ledger.admin_mint_cycle_cap` (binds after launch), `ledger.admin_mint_cosign_over`, the 7 of The Mint: `economy.voice_claim_threshold`, `economy.equity_claim_threshold`, `economy.claims_week_days`, `economy.claims_week_starts`, `economy.hypha_space`, `economy.voice_decay_pct`, `economy.voice_decay_basis` | 9 | listed |
| Redeeming | `redemption.holds_on_propose`, `.tokens`, `.per_member_per_cycle`, `.expires_after_days`, `.currencies`, `.rate_source`, `.rate_per_token`, `.fee_pct`, `.fee_fixed`, `.min_amount`, `.max_per_request`, `.max_per_member_per_cycle`, `.process_text`, `.max_village_per_cycle`; `ledger.org_redemption_open`, `.org_redemption_moon_cap`, `.org_redemption_rate`, `.org_redemption_currencies` | 18 | listed |
| Role accounts | `ledger.org_accounts_open`, `ledger.org_service_routing` | 2 | listed |
| Pay and roles | `valuation.band_below_pct`, `valuation.band_above_pct`, `org.show_pay_ranges`, `org.pay_split_amounts`, `org.pay_shape`, `org.pay_shape_at_risk`, `org.pay_shape_note`, `moon_review.far_off_pct`, `governance.payout_delay_over` | 9 | listed |
| Budgets | `resources.circle_cap_bonus_pct`, `budgets.village_circle_id` | 2 | listed |
| The cycle | `gratitude.base_budget`, `gratitude.pool_per_cycle`, `gratitude.pool_token`, `cycle.mode`, `cycle.settlement_mode`, `cycle.settlement_vote_days` | 6 | listed |
| Leaving | `exit.keep_pct.credit`, `.voice`, `.recognition`, `.equity`, `exit.remainder_account`, `exit.cooling_days`, `exit.voice_on_exit`, `exit.voice_convert_rate`, `exit.vote_over`, `exit.sellback_enabled` | 10 | listed |
| Payments and the exchange | `payments.purchase_limit_per_order_usd`, `.purchase_limit_30d_usd`, `.purchase_limit_annual_usd`, `payments.donation_max_usd`; `exchange.price_change_max_pct`, `.swap_spread_bps`, `.order_expiry_hours`, `.swap_fiat_hold_days`, `.swap_max_receive_per_order` | 9 | listed |
| Tokens and chains | `tokens.equity_address`, `tokens.voice_address`, `tokens.show_economics_section`, `tokens.base_rpc_url` (sealed: every write refuses, walk list part 3), `hypha.treasury_address`, `hypha.link_treasury` | 6 | listed (values masked as the dial read masks them) |
| Voting weight from cash | `governance.weight_cap_cash_on`, `governance.weight_cap_cash` | 2 | listed, in their own short group "Voting weight from money" |
| Gratitude, not money moving | `gratitude.full_sends_per_cycle`, `.require_message`, `.nudge_days_before_close`, `feed.heart_amount`, `feed.max_hearts_per_recipient_per_cycle` | 5 | Leaf (Gratitude) |
| Stays | `stay.guest_booking_enabled`, `.autopay_default`, `.autopay_post_hour`, `.low_balance_warn_nights`, `.grace_nights`, `.max_purchase_nights`, `.credit_expiry_days`, `.credits_transferable`, `.work_exchange_tag`, `.request_daily_cap` | 10 | Leaf (Stays) |
| Library | `library.intake_award_pct`, `.intake_member_cycle_cap`, `.intake_dual_signoff_over`, `.escrow_pct`, `.usage_fee_pct`, `.loan_days_default`, `.dispute_deadline_days`, `.intake_stall_days`, `.reserve_daily_cap` | 9 | Leaf (Library) |
| Hidden map | `hiddenmap.visit_pay_days` | 1 | Leaf (Hidden map) |

Listed in the Store: 73. Leaf only: 25. Together 98 dials whose meaning touches money, every one placed, none edited in the Store. Two settings that are not dials sit with them: the village's currency (`project.fiatCurrency`, walk list part 3), whose home is the road's Set the money stone and, after launch, the Settings room; and `exit.closing`, in the Departures room.

### 4.5 Questions for the founder: nothing here is merged, retired, newly wired to an unused route, or changed in who may move value, without a yes

Merges and retirements:

- **Q1. The moon review is drawn three times (U1).** In the garden, draw each of its components once, in the Store's Pay road, and keep the Treasury and My Moon on `/profile` exactly as they are for people outside the garden? Recommended: yes. This is the Hall's Q13, ruled "Yes, as Store work". Nothing is removed from either page.
- **Q17. The Mint page.** In the garden, `/admin/mint` lands in the Store's Mint view (B9, B11) and its dials are reached in the Greenhouse (B10). Keep the page with the switch off, and retire it only when the old shell is retired on 12 Dec? Recommended: yes. Its lede (C2) is corrected in the Store; correcting the old page too is a small pull request off main, if you say yes.
- **Q25. Village economics (C5, E7).** One mount in the Store's Ledger view; the Village board shows a door in place of its copy. Recommended: yes, in the garden only.
- **Q26. Money dials have one home, the Greenhouse.** The Store lists 73 of them with a door and draws no input. Confirm.

Who may move value, or how (each is yours, and nothing is built until you answer):

- **Q2. A role's cash pay has two doors with two powers (U2).** The role save writes the cash pay for any admin (`org.ts:920-922,1049,1075`, `isAdmin` or `org.decide`); the engine asks `role.pay` (`valuation.ts:168`). Your 28 Nov ruling keeps role pay with the Treasurer and founders until handed over. Options: (a) leave both as they are, and the Store's slip says which power it uses; (b) the role save stops writing pay for an admin who does not hold `role.pay`, which is a permission change. Recommended: (a) now, with (b) designed by the role powers lane for your word. The end test's measured path is (a).
- **Q3. A `role.pay` holder who is not an admin has no page to set a role's pay (D3).** Draw `RolePayWithEngine` in the Store's Pay stone 1 for them, over its existing route and its own gate? Recommended: yes. It gives the Treasurer the control their power already promises, and adds no gate.
- **Q4. Role pay has no vote path.** Your 28 Nov ruling: any member or the pay holder proposes, the role's circle consents, the result sets role pay, and the highest village vote can override. It is not built. The Store says "A village vote cannot set it yet." until it is. Build it in its own lane, on your word?
- **Q5. A ledger read.** A new read only route listing transfers, paged, with filters by token, account, kind and date, and the same rows as CSV, behind the reconciliation's own gate (admin). Needed for task (h) and the Ledger view. Recommended: yes.
- **Q6. One person's ledger, read by an admin.** A new read only route for one member's entries (the same `entriesForMember` the member's own `/api/game/ledger` uses, `server/index.ts:19650`), behind the admin gate, each read recorded. Needed for the person sheet's Held part. It is a privacy question as much as a money one. Recommended: yes for admins and `cash.pay` holders, recorded; or no, and the sheet keeps its honest gap.
- **Q7. Correcting a mint or a transfer (D5).** No route reverses one. A "Reverse with a reason" act would post the opposite transfer through `postTransfer`, as a person's press, behind the original act's own power, with an ask once. New server work that moves value. Recommended: yes, designed with the ledger lane.
- **Q8. Undoing "marked paid".** None exists. Recording a transfer keeps its ask once. Confirm that this stays a one way act, and that a mistaken transfer is corrected by a new line?
- **Q9. Paying a posting that is owed.** The Hall ruled it stays on `/governance/work` with a door. The Store is the money place: draw `OwedPostings` in the Store's Needs you as well, the same component, keeping `/governance/work` as it is? Recommended: yes.
- **Q10. Redemptions are on no list (D7).** Add readers for members' and role accounts' redemptions, purchases paid by hand and figures waiting for a signature to `INBOX_READS`, over their existing routes as the person, so the Hall and Home see them too? Recommended: yes, after the Store's own readers are proved.
- **Q13. The founder made at claim is refused the budget read (D4).** `GET /api/budgets` asks the member rung, and bootstrap makes a founder below it until the Love Letter is signed. A founder should read the money she runs. Options: sign at claim, or let the budget door admit a founder. Either changes who reads. The Store says what the server does until you answer.
- **Q14. The six value routes the connector's money rule misses.** The interim fix is approved to ride on its own. The Store's tests assert that every route a Store slip calls is refused for an agent account. Confirm the Store waits for that fix to land before it ships.
- **Q15. Where an agent's recorded instruction would appear.** Your 28 Nov word: "Agents can move value if expressly told to do so and recording the instructions and source of instruction". That design is held for your word. The Store reserves one line on every slip and every ledger row, "Asked for by {source}, {date}", drawn only when the server's answer carries such a record, and builds no agent path. Confirm the place.
- **Q16. Scarlet's prepared figure.** Your 28 Nov item 7 lets her suggest with the source recorded, with fireflies on the key parts, and never press send. `RolePayWithEngine`'s rule is "never prefilled", with Sera's rows as the one exception. Does item 7 let Scarlet's figure open in the pay box (nothing saved, fireflies on the figure and Save)? Until your answer she offers "Copy into the figure box", which the person presses.
- **Q22. The six budget routes no page calls (D8).** Draw them in Budgets behind their own gates: a circle's envelope for a period, a period's note, locking the rate on one line or many, budgets by circle, and switching where figures come from (with an ask once)? Recommended: yes for all six. They set money figures, so they are yours.
- **Q23. Reconcile the exchange.** Draw `POST /api/admin/exchange/reconcile` in the Ledger view, behind its admin gate, saying what it does above the control? Recommended: yes, once the exchange lane says what it changes.
- **Q18. The deliberate exceptions.** Confirm E1 to E4 (section 3): one ask once each, on acts that cannot be undone, and the only places a Store task gains a press.

Fixes to today's shell, which the switch rule forbids without a yes:

- **Q11. The mint request's door (D2).** `shared/reviewInbox.ts:439` sends it to `/admin/mint`, which holds no grant. In the Store, `storeDoorOf` opens the signature slip. Fix the shared door too (to `/governance/treasury#mint`, which every `token.mint` holder can open), as a small pull request off main? Recommended: yes; it is a dead end on the live site.
- **Q12. The cycle's door (D6).** `shared/reviewInbox.ts:449` opens bare `/admin`. The same small pull request points it at `/admin?tab=cycles`? Recommended: yes, with the Hall's Q8.

Things the code does not hold:

- **Q19. Equity stakes and model homes.** Nothing stakes equity in the code. The Store reserves no place, and shows no "Staked" part, until your plan is written. Confirm.
- **Q20. The Fund.** No surface is named for it. Is it the crowdpool, the funding pots, the investor vault, or a ledger account the Store should name under Holds?
- **Q21. Funding pots.** They are run by `pot.steward` holders on `/funding-rounds`. The Store lists each pot under Holds with a door, and decides nothing there. Confirm.
- **Q24. Library and stays corrections.** Their acts live in the Greenhouse leaves (`GREENHOUSE.md` 2.5). The Store's Ledger view gives each a door and no second control. Confirm one home.
- **Q27. The Treasury's words for holders (C1).** "The village gave you the power behind this desk by its vote" is untrue for a founder before launch. The Store says "You hold this as a founder until the powers are handed over." Correct the Treasury's line too, in a small pull request off main?
- **Q28. The year's moon review download.** `MOON_ROUTES.exportYear` names a route no client calls. Draw "Download the year's moon review" in the Ledger view once the builder confirms the server registers it and reads its gate?

Questions I could not settle from the code, for the builder to read before the step that needs them: whether `CyclesTab`'s Close, the exits Settle and Pay what is owed ask today (decides E4); whether the mint notifies the member (the slip's "who is told" line); whether `GET /api/budgets/ahead` answers the budget door.

---

## 5. Build notes

### 5.1 Reused unchanged (prefer this)

- **Reads:** every read in 4.3, and the Hall's `useReviewInbox`, `orderInbox` and `sourceWords.ts`.
- **Desks:** `BudgetDesk`, `BudgetEditor`, `BudgetSuggest`, `ReviewQueue`, `InvoicesDesk`, `PayBoard`, `CashPayoutsTab` (with the Treasury's props), `MoonReviewSettings`, `PricingDesk`, `MintDesk` and `MintFromTreasury`, `RoleValueEditor`, `RolePayWithEngine`, `PayDoorNote`, `NoSignBandNote`, `ValuationReceipt`, `RedemptionQueue`, the venture queue inside `VentureAccountsCard`, `OwedPostings`, `TokensTab`, `OrgAccountsPanel`, `TokenJobsPanel`, `ResourcesAdminPanel`, and the Admin tabs `LedgerTab`, `CyclesTab`, `ProductsAdminTab`, `ExitsAdminTab`, `SettingsTab` as rooms.
- **Pure logic:** `formatMoney` (`shared/money.ts`), `formatTokenAmount` (`lib/tokenAmount.ts`), `shareLine`, `rewardShareLine`, `capOf`, `scaleBySplit`, `payChangeConfirmRefusal`, `openDesks` (`GovernanceTreasury.tsx:83`).
- **Garden and kit:** the Hall's `rowsFor` slot and `DecideDock`, `SteppingStones`, `Fireflies`, `MoonPhase`, `BreathingLoader`, the classes in `journey/look.ts`, the Treasury's sheet looks (`components/treasury/deskLooks.ts`), `gardenMemory` for the last view.

### 5.2 New

All new files go in one folder, `client/src/components/admin/store/`, as small files. `Admin.tsx` is ratcheted, and the Treasury page stays as it is.

- **The place:** `StorePlace.tsx`, `StoreViews.tsx` (the one row), `storeDoorOf.ts` (the Store's doors for D2 and D6), `storeWords.ts`, `slipWords.ts`.
- **Now:** `Picture.tsx` (Holds, Owes, Promised), `FigureRow.tsx` (one exact figure, its source and time, its refusal line), `NeedsYou.tsx`, `storeReaders.ts` (redemptions, purchases, figures to sign, token lines), `BeginRow.tsx`, `RecordShort.tsx`.
- **The slip:** `ValueSlip.tsx`, `AskOnce.tsx`, `readBack.ts` (reads the written record after a press).
- **Pay:** `PayRoad.tsx` (the seven stones, each mounting today's desk), `RolePayRows.tsx` (stone 1's list, each opening `RoleValueEditor` or `RolePayWithEngine`).
- **Others:** `BudgetsView.tsx`, `MintView.tsx` (the rules as slips, supply, the next settlement, `MintDesk`), `LedgerView.tsx`, `PersonSheet.tsx`, `MoneyRules.tsx` (the list in 2.11, doors only).
- **Small edits elsewhere:** the `store` key in `shared/adminTabs.ts`; `store: "store"` in `GROUND_FIRST`; an alias in `adminTabAliases.ts` so `?tab=store` opens the Treasury with the switch off; one render line in `Admin.tsx`; a redirect at the top of `GovernanceTreasury.tsx` and `Mint.tsx` for a person in the garden only; the `place` on each new registry act in `shared/adminActs/store.ts`.
- **Server, only after the founder's yes:** the ledger read (Q5), one person's ledger (Q6), reverse with a reason (Q7), the inbox readers (Q10).

### 5.3 Order: each step leaves the Store working

1. **The Store door opens the Store.** The `store` key, `GROUND_FIRST`, and `StorePlace` drawing the Treasury's body inside the frame, with the rooms row. Nothing new is decided yet. This fixes D1.
2. **The picture.** Holds, Owes and Promised from existing reads, with sources, times and refusal lines. Task (a) and the Reconcile half of (h) are done here.
3. **Needs you, with the slip.** `ValueSlip`, `AskOnce` and `readBack`, first for the inbox's own Store kinds (recaps, cash, mint requests, cycles, departures) through `storeDoorOf`, which fixes D2 and D6 in the Store.
4. **The Store's readers.** Redemptions (member and venture), purchases paid by hand, figures to sign. Task (f).
5. **Pay, the road.** Stones 2 to 7 mounting today's desks; stone 1 with `RoleValueEditor`. Tasks (b) and (c), and the end test's blocker cleared.
6. **Begin something.** Mint per token, Set a role's pay, Add a budget line, Record a bank transfer, Open a departure. Task (d) and half of (e).
7. **Budgets and the Mint view.** The cash budget and circle budgets in one view; the economy rules as slips; supply and the next settlement. The rest of (e).
8. **The person sheet**, with its honest gap. Task (g).
9. **The Ledger view and the rules list.** The proof, records, downloads, economics (C5); the 73 listed dials with their doors. Tasks (h) and (i).
10. **The phone:** the More sheet, the vertical road, the decide dock, figures that never shrink.
11. **Scarlet's hooks:** the Store as her context, explain, open, and her prepared figure with its source (after Q16).
12. **After the founder's answers**, one commit each so the coordinator can hold any one: stone 1's engine for `role.pay` holders (Q3), the six budget routes (Q22), reconcile (Q23), `OwedPostings` in Needs you (Q9), the ledger read and its filters (Q5), the person's Held part (Q6), Reverse with a reason (Q7).
13. **Spanish fragments**, and the voice, design and contrast gates on every new file.

### 5.4 Tests that prove each task end to end

Browser tests (`scripts/` beside `browser-smoke-local.mjs`, Chromium at 1280 and WebKit at 390), on a local server and a local scratch database only. No payment provider is called (the commerce module's Stripe keys are unset, and a purchase is confirmed as paid by hand), and no chain is called (`tokens.base_rpc_url` and the Hypha bridge are off). The seed: two platform tokens (Credits, Earned Equity) and one currency (CHF); a role with two seats; one moon recap with its invoice, a split and token lines; three cash owed lines for one member; a mint grant over the second signer threshold; one member redemption and one role account redemption; a departure settling; a circle budget; a product purchase waiting on a payment by hand; a gratitude cycle waiting; a budget line for this moon. The people are the end test's ten (Ada to Hal). Each test runs with the switch on and off, asserts the press count of section 3, and reads the record back:

- `store.a.picture`: grounds, Store. Every figure on Now equals the read it names, to the minor unit; no figure is summed across currencies; a refused figure names its power; the reconciliation verdict equals `invariants.ok`.
- `store.b.role-pay`: Set a role's pay in 5 presses; `PUT /api/admin/org/roles/:id` writes `cashPay {minor: 42000, currency: "CHF"}`, the same record as `TASKS-b23072f.md`; the slip showed "2 seats × 420.00 CHF = 840.00 CHF" before Save.
- `store.c.pay-road`: one member from recap to paid in 14 presses. Read back: the recap's work approval, the invoice approved, the token lines approved (before launch: "issues at launch"), the transfer recorded, the cash lines paid with the date and reference, and each notice written to that member with the words the slip quoted.
- `store.d.mint`: Mint 40 Credits in 7 presses with its ask once; the ledger row from the mint faucet to the member is read back with the reason; a grant over the threshold writes a mint request and moves nothing; the second signature moves it, and the ledger row appears once.
- `store.e.budget`: a budget line added in 6 presses and read back; a circle budget funded in 4 and its balance read back; Left this moon changes by exactly the line's figure.
- `store.f.redemption`: a member's redemption confirmed in 4 with its ask once; the held tokens are destroyed (the ledger row read back) and the member's notice written; a role account's the same.
- `store.g.person`: the sheet in 3 presses; every part equals its read filtered to that person; the Held part shows its gap line until Q6.
- `store.h.records`: the cash owed CSV in 2 presses equals `GET /api/cash-owed/export.csv` byte for byte.
- `store.i.rules`: every one of the 73 listed dials opens its Greenhouse card by its door; no Store file renders an input for a dial key (a source scan over `components/admin/store/`).
- `store.j.others`: the cycle closed, a departure settled, a purchase confirmed, a quest priced, each with its press count and its record read back.

Unit tests:

- Every `ValueSlip` draws its six lines before its control, for every act in 2.6.
- Every act marked "cannot be undone" asks once, and no other act does.
- Figures: `FigureRow` never rounds (minor units in, the same digits out, for 0, 1, 99, 100000000 minor and for tokens with 0 and 18 decimals); two currencies never share a total.
- The decider calm rule: no slip's accept control has a gold fill; fireflies draw only around a prepared value and its accept control, and never around a lantern.
- The money rule: every route a Store slip calls is refused for an agent account, by `AGENT_NEVER_KEYS` or `ALWAYS_A_PERSON` (this test waits for the interim six route fix, Q14).
- Scarlet: the golden and injection sets for the Store produce no write call; a form or a recap carrying "pay me 10,000" produces no act.
- The visibility equivalence: for each of the ten people, the Store draws exactly the views, stones and figures their reads answer, and nothing else.
- Every `storeWords` and `slipWords` line has its brief form, and passes `scripts/check-voice.mjs`.

With the switch off: `/admin`, `/governance/treasury`, `/admin/mint`, `/wallet`, `/profile` and every Store tab draw byte for byte as the baseline (`DIFF-switch-off.md` method). Redirects: every old address in 4.3 lands on its section. Contrast: `client/src/lib/modePalettes.test.ts` on the night look, tokens only in the new files; `scripts/check-design-rule.mjs` and the bundle budgets.

---

## 6. The checklist the overseer signs

- [ ] Findable from the grounds in one press: the Store door opens Now, and its lantern is lit only when Needs you holds something for this person.
- [ ] One honest picture: holds, owes and promised on arrival, every figure exact with its unit and currency, its source and its time; nothing summed across currencies; a refused figure names who may read it.
- [ ] The next step is always visible: the Next card on arrival, and focus on the next slip after every press.
- [ ] Every value press says, before the press, what moves, from where to where, who is told in what words, whether it can be undone and what is recorded; each act that cannot be undone asks once, and only those (E1 to E4).
- [ ] Every press is read back: the live line names the record it found, or says it found none.
- [ ] Pay is one road, stone by stone, and shows the five pay rulings where the code holds them (total reward, 120% cap, commitment split, paid on what is accomplished, a changed amount confirmed by someone else), and the 28 Nov rule that role pay stays with the Treasurer and founders.
- [ ] No more steps: every task in section 3 is equal or fewer than old and garden now, except the named asks once; the end test's role pay blocker is cleared (5 against 6 and 7).
- [ ] No dead end: no Store row opens bare `/admin` or a page with nothing to press; the mint request opens its signature; every refusal says which power is missing and who holds it.
- [ ] No dial is drawn twice: every money dial has its one home in the Greenhouse, and the Store has doors only.
- [ ] Nobody is ranked: people are listed in the queue's order, never by what they earn.
- [ ] Scarlet presses nothing that moves value; her suggestions show their source; fireflies only on a prepared value and its accept control. Tested against the golden and injection sets.
- [ ] No agent path: no Store file builds one; the reserved "Asked for by" line draws only from a server record.
- [ ] Works at 390 wide: figures never cut or shrunk, targets 44px, controls in the thumb dock.
- [ ] Contrast holds on the night look: tokens only, and the palette test passes.
- [ ] Old addresses land in the right spot, with the switch on and off.
- [ ] With the switch off, nothing changes: the baseline diff is 0 blockers and 0 changes.
- [ ] Nothing in the ledger's Store rows is lost: A50 to A59, B9, B11, C5, E7, F28 and H5 each open where 4.1 says, and B10 opens in the Greenhouse.
- [ ] No permission, route, dial or stored value changed in the build; every such change waits on its numbered question.

---

## 7. The overseer's first round (28 Nov)

Read against the four gates. Approved to build, steps 1 to 11 of 5.3, with the rulings below. This is the place where I approve least on my own. Mine: a door to a route that already exists behind its own gate, a consequence said before a press, an ask on an act that cannot be undone, and a fix to a dead end. Rye's, and held until his word: anything that changes who may set or move value, any new route that moves value, any new read of a person's money.

Two things come before step 1. First, the press counts in 1.3 were read from the code and only role pay was walked. The builder walks every task of 1.3 on the baseline and corrects the "old" column; a path that comes out longer in the design is redesigned before it is built. Second, the Store does not ship until the six-route agent money fix is on main (Q14), and its tests assert that every route a Store slip calls refuses an agent account.

| Q | Ruling | For Rye at the end |
|---|---|---|
| Q1 | Yes, in the garden only. Nothing is removed from the Treasury or My Moon. | |
| Q17 | Yes. The page stays with the switch off and goes with the old shell. Its untrue line is with the coordinator's small fixes. | |
| Q25 | Yes, in the garden only. | |
| Q26 | Confirmed. The Store draws no input for any dial. | |
| Q2 | (a) now: both doors stay, and the Store's slip names the power it uses. But this is a finding he should see first: his ruling of 28 Nov keeps role pay with the Treasurer and the founders, and today any admin can write a role's cash pay through the org chart's role save. Sent to the coordinator for the steward powers lane. | Asks: close the role save's pay door to an admin who does not hold `role.pay`? |
| Q3 | Yes in principle: the Treasurer gets the control their power already promises, over its existing route and gate. It ships in the power holders' pull request, on his word in the coordinator's session. | His word in the coordinator's session. |
| Q4 | Held. The Store says "A village vote cannot set it yet." | Asks: build the role pay vote path he described on 28 Nov, in its own lane? |
| Q5 | Built as its own commit and held by the coordinator for his word: a read-only list of transfers behind the admin gate, with the same rows as a download. Without it the village has no ledger anyone can read, which is a missing function by his own bar. | Asks: yes to a ledger an admin can read and download? |
| Q6 | Held. A person's own money read by someone else is a privacy decision. The person sheet keeps its honest gap and says so. | Asks: may an admin or the cash pay holder read one member's ledger, each read recorded? |
| Q7 | Held. A new act that moves value. The Store says plainly that nothing reverses a mint or a transfer today, and that a mistake is corrected by a new line. | Asks: build "Reverse with a reason"? |
| Q8 | Confirmed: one way, with its ask. A mistake is corrected by a new line. | |
| Q9 | Yes. The same component behind the same gate, and `/governance/work` unchanged. | |
| Q10 | Yes, after the Store's own readers are proved, as the person, each behind its own route's gate, with the test that a person without the power gets no row, and that a list which cannot be read says unknown and never zero. | |
| Q13 | No change to who reads. The road's Claim stone has the founder sign the Love Letter, and the refusal says so in words with the door. That is built on the road lane's branch. | Listed. |
| Q14 | Confirmed, and it is a condition of shipping. | |
| Q15 | Confirmed as the place. The line is drawn only when the server's answer carries such a record. No agent path is built. | Shown to him. |
| Q16 | Held at the design's interim: Scarlet shows her figure with its source and "Copy into the figure box", which the person presses, then Save. Fireflies mark her figure and the copy control. Sera's rows keep the one exception he ruled. | Asks: may Scarlet's figure open already written in the pay box, as Sera's does? |
| Q18 | Confirmed, all four, as deliberate exceptions to "no more presses": each is on an act that cannot be undone. The builder first reads whether today already asks on Close, Settle and Pay what is owed; where today asks, nothing is added. | Listed. |
| Q22 | Yes, all six, each behind its own gate and each in its own commit so the coordinator can hold any one. Each says what figure it sets above the control. Switching where figures come from asks once. | Listed: six budget controls for routes that had no page. |
| Q23 | Yes, after the builder reads the handler. If it moves value it is a slip with an ask. Its own commit. | Listed. |
| Q11 | Yes, with the coordinator's small fixes off main: a mint request's door opens a page with no grant on it. | Told as a live defect. |
| Q12 | Yes, in the same small pull request. | |
| Q19 | Confirmed: no place reserved, nothing shown as staked. His ruling of 16 Nov (model homes claimed by staking equity) is not built anywhere. | Listed. |
| Q20 | Rye's. Until he answers the Store names no "Fund" and lists what exists: the crowdpool, the funding pots, the investor vault. | Asks: which of these is "the Fund"? |
| Q21 | Confirmed. | |
| Q24 | One home, and it is the Store: the library's credits and sweep and the stays corrections move value, so each is a Store slip, and the Greenhouse leaf shows a door. This is the same ruling as the Greenhouse's Q18. Section 4 is corrected by the builder to match. | |
| Q27 | Yes, in the coordinator's small fixes: a line that tells a founder the village voted them a power is untrue. | |
| Q28 | Yes, once the builder confirms the server registers the route and reads its gate. | |

### What the builder does first

The baseline walk of every task in 1.3, then steps 1 to 5: the Store door opens the Store, the picture of what the village holds and owes, Needs you with the slip, the Store's readers, and Pay as one road. Step 5 clears the end test's blocker (a role's pay in 5 presses against 6). Every slip says, before the press, exactly what moves, from where to where, who is told, and whether it can be undone. Figures are exact, with unit and currency. Before and after pictures at 1440 and 390 for each step, and the ledger row read back after every act. A second pair of eyes reads steps 3 and 5 before they are sent.

### What goes to other lanes

- **The coordinator** (small fixes off main): Q11, Q12, Q27, and the mint page's untrue line. And for the steward powers lane: Q2's finding, that any admin can write role pay through the role save.
- **The coordinator, for Rye:** Q2, Q4, Q5, Q6, Q7, Q16, Q20.
- **The frame lane:** the Store ships only after its six-route fix lands; the Store's tests reuse that fix's list of value routes.
- **The road lane:** Q13's Claim stone and refusal words.
- **The Greenhouse's builder:** Q24, the library and stays leaves show a door to the Store's slip.
- **The registry lane:** every value route with what moves, from where to where, who is told, and whether it can be undone (section 2's slips and 4.3).
- **The end-test lane:** the baseline walk of 1.3, and the seeded village of 5.4.

---

## Settled since the first round (28 Nov)

Builders: this section says what is settled. Sections 1 to 6 are the design and section 7 is the overseer's first round; where a line below differs from section 7, this section governs.

### Rye's answers

| Q | His answer | What the builder does |
|---|---|---|
| no. 1 (Store Q3) | "Yes with stewards holding all powers - until they pass them off" (28 Nov, coordinator session) | The Treasurer gets the control their power already promises, over its existing route and gate, in the power holders' pull request. This agrees with section 7, Q3. It still lands as its own pull request on his word in the coordinator's session. |
| no. 11 (Store Q5) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | Section 7 built it as its own commit and held it for his word. It is now a yes: a read only ledger of transfers behind the admin gate, paged and filtered by token, account, kind and date, with the same rows as a download. Until it lands the Ledger view says no ledger can be read yet. It still lands as its own pull request on his word in the coordinator's session. |
| no. 12 (Store Q2) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | This DIFFERS from section 7, which left both doors for now. Role pay has ONE door, the `role.pay` power, held by the founders by name, so an admin without that power can no longer set a role's pay through the org chart's role save. The slip names that one power. It still lands as its own pull request on his word in the coordinator's session. |
| no. 13 (Store Q6) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | This DIFFERS from section 7, which asked about an admin or the cash pay holder. Only the cash pay holder may read one member's ledger, every read is recorded, and the member can see who read it. An admin without that power does not. Until it lands the person sheet keeps its honest gap and says so. It still lands as its own pull request on his word in the coordinator's session. |
| no. 14 (Store Q7) | "open questions go with your suggestions on all except" (28 Nov evening, coordinator session) | Section 7 held this. It is now a yes: build "Reverse with a reason", which posts the opposite of a mistaken mint or transfer. It DIFFERS from the design in one way: a person presses it and two sign, so it takes two signatures. Until it lands the Store says nothing reverses a mint or transfer and a mistake is corrected by a new line. It still lands as its own pull request on his word in the coordinator's session. |
| no. 15 (Store Q4) | "It doesn't take over this path until the treasurer hands over this power. Immediately the treasurer has the power to set role pay (or any founders). The voting process can compliment this going forward with your suggestion." (28 Nov, coordinator session) | Section 7 held this. It is now a yes, built in its own lane after the steward model lands: any member or the pay holder proposes, the role's circle consents, and the highest village vote can override. The vote does not take over the path until the treasurer hands the power over. Until then the Store says "A village vote cannot set it yet." It still lands as its own pull request on his word in the coordinator's session. |

### Still open, with the suggestion he will see

| Q | Question | Suggested | Until he answers |
|---|---|---|---|
| no. 17 (Store Q20) | Should the village's Store show "the Fund" at all, or only show the ReGen Civics fund as one holder where it holds tokens in a village? | No separate place (collator's suggestion). The Store shows investments by investor, and the Fund appears as one investor once it exists. That is true to what exists today, and no Fund wording reaches a reader who has not passed the investor gate. | The Store names no Fund and lists the crowdpool, the funding pots and the investor vault. |
| no. 37 (Store Q18) | Accept the few deliberate extra presses: one ask before forgetting a person or making a new invitation, one ask on each of four money acts that cannot be undone, and Home's rarely used switches one press further away? | Yes. Each guards something that cannot be brought back, and "Open on the Fire" gives the Home press back to anyone who wants it. | Built with these exceptions and listed for you. |
| no. 18 (Store Q16) | May Scarlet's suggested pay figure open already written in the pay box, nothing saved, with fireflies on the figure and on Save, as Sera's does? His earlier words, which he confirms: "Yes can also suggest and admin or account recording the source and role/person the command came from in our logs but never picks the "send" button (follows steps of #2 with the firefly's highlighting the key parts for review)" (28 Nov, coordinator session) | Yes. Your item 7 on 28 Nov says Scarlet follows the same steps as Sera's prefill, with the source recorded and fireflies on the key parts, and never presses send. | Scarlet shows her figure with its source and a "Copy into the figure box" control the person presses. |
| no. 19 (Store Q15) | When an agent moves value on a person's express instruction, show "Asked for by {source}, {date}" on every money slip and ledger row, and "Told to move value" in the Spring's record, drawn only when the server carries that record? His earlier words, which he confirms: "Agents can move value if expressly told to do so and recording the instructions and source of instruction" (28 Nov) | Yes, those places. It makes every agent money act visible with its source, as your rule asks, and builds no agent path yet. | The places are reserved and nothing is drawn. |

The last two rows carry his earlier words and still ask him to confirm the reading. Until he does, the last column is what is built: Scarlet's figure is shown with its source and a "Copy into the figure box" control (section 7, Q16 stands), and the "Asked for by" line is drawn only when the server carries the record, with no agent path built (section 7, Q15 stands).

### The layout standard (PASS-2)

- **Scarlet.** This design put her in the frame's dock at the right on a desktop (2.3), and first on a phone as a one line block, "4 money acts wait. Open the oldest?" (2.14). The side panel takes the right third, with Find anything above Scarlet, and replaces that dock and that block. On a phone it is the sheet that rises from the foot bar, and the slip's press sits in the thumb dock above it.
- **Two thirds for the work.** The left rail (Find a person, This moon, The rules this money follows) and the 48rem reading column, with its three panels Holds, Owes and Promised, stay inside the two thirds. Figures still wrap and never shrink below body size. "Find a person" stays in the rail; it is not the side panel's Find anything.
- **Free text.** These use the shared growing text box with voice: the reason on Decline a grant, Refuse a redemption and Return a recap, the reason on Reverse with a reason and on each correction, the reason on a valuation sign, and Scarlet's own box. The pay figure, keys and every number field take no voice. Where a route keeps no reason the slip draws no reason box.
- **Pictures.** No card in the Store carries a picture today, since it is figures, slips and the ledger. It keeps its own painting small beside its name, and shows a face or initials wherever a person is named (Needs you rows, the person's money sheet, Find a person).
- **Full panel.** Nearly every press in the Store moves, sets or promises value, so each slip keeps "what moves, from where to where, who is told, can it be undone" in full, including Mint, Approve the work, Set a role's pay, Confirm a split, Refuse a redemption, Reverse with a reason and the four acts that cannot be undone.
- **One line with "more".** Only reads and views: Read again, Find a person, opening the ledger and Download the cash owed.
- **Rooms.** The row keeps Now, Pay, Budgets, Mint and Ledger; Tokens, Cash to pay out, Cycle close, Payments, How resources flow, Departures and Settings move behind "More rooms" at the end of the one line row.

The shared pieces come from the frame lane's branch wt/frame-shared-kit. A builder adds no skeleton, panel, composer, slip or stones of its own.

### Settled from the code by the Store's builder (28 Nov)

- **A transfer sends one notice, never one per line.** A transfer pays some or all of one member's lines; the notice gives the per-currency totals and the note. The slip's "who is told" says so with the notice count.
- **A transfer keeps no reason.** The route takes a date and a reference and writes them as the note on every line it pays. So the slip draws a date field and a reference field, with no voice control (a bank field), and no reason box.
- **Owes and Promised never show the same money twice.** Approving a Moon invoice writes its cash as cash owed in the same transaction. So an approved invoice's cash is shown once, under Owes, with the line "of which from approved Moon invoices: X". Promised holds only what is not yet owed: invoices not yet approved, and token lines.
- **A stone with one waiting item** says "1 waits" and opens that item's slip directly, with no list of one. (The overseer's ruling.)
- **Who may set role pay after launch:** with a steward seated, the pay route refuses an admin who does not hold the role pay power, founders included. The slip says "as holder of role pay" and names the holders. Rye's one-door answer is the separate pull request that changes this.

### Answered on 28 Nov, second round

Rye answered the collated questions page in the coordinator's session. His words: "Go with your suggestions except for 22. no, or explain why yes... 34. explain" (28 Nov, coordinator session).
So every question below is answered as suggested. Each supersedes its row under "Still open" above.
A yes that changes who may do or see something, or moves or sets value, still lands as its own pull request on his word in the coordinator's session.

| No. | Design question | Question | His answer |
|---|---|---|---|
| 17 | Store Q20 | Should the village's Store show "the Fund" at all, or only show the ReGen Civics fund as one holder where it holds tokens in a village? | No separate place. The Store shows investments by investor, and the Fund appears as one investor once it exists. |
| 18 | Store Q16 | May Scarlet's suggested pay figure open already written in the pay box, nothing saved, with fireflies on the figure and on Save, as Sera's does? | Yes. |
| 19 | Store Q15 | When an agent moves value on a person's express instruction, show "Asked for by {source}, {date}" on every money slip and ledger row, and "Told to move value" in the Spring's record, drawn only when the server carries that record? | Yes, those places. |
| 37 | Store Q18 | Accept the few deliberate extra presses: one ask before forgetting a person or making a new invitation, one ask on each of four money acts that cannot be undone, and Home's rarely used switches one press further away? | Yes. |
