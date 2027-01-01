# The build-size split: members' side and admin-only

`node scripts/check-dist-budget.mjs` measures the built client three ways: main JS, the first page's
scripts, and the whole of `dist/public` in 4 KB blocks. This file is about the fourth thing it prints.

**The same script splits the total into the members' side and admin-only** (the founder's ruling,
28 Nov 2026: admin-only pages get a counted allowance of their own, and the build decides which
pages those are from the routes, never from a kept list). A file is ADMIN-ONLY when only an admin
route can load it, and ADMIN-ONLY IS DECIDED BY WHAT A MEMBER CAN REALLY REACH: an admin route is
an address at or under `/admin`, read from `client/src/App.tsx`, unless the router or the page's
own code says a person who is not an admin opens it (`/admin/review`, `/admin/proposals` and
`/admin/role-progress` today; `ADMIN_PATH_RULINGS` in `scripts/lib/distSplit.mjs` quotes the line
that proves each, and a test holds each quote to its file). The road to launch's pages are member
routes until they are folded behind the admin's own door. Then comes a walk of the build's own
chunk graph (`dist/chunk-graph.json`, written by `vite.config.ts`) from what `index.html` loads. Anything a member's page can import, statically
or lazily, is a member file, so importing an admin module from a member page MOVES its chunk to
the members' side; the report lists the admin-only files and says whether any member chunk holds
the Admin Garden's code. `MAX_MEMBER_DIST_KB` and `MAX_ADMIN_DIST_KB` gate the two sides once both
are set beside the other three in `ci.yml`; unset, the single total gates alone as before. The
rule is `scripts/lib/distSplit.mjs`, held by `scripts/check-dist-budget.test.mjs`;
`node scripts/plant-admin-import.mjs` proves it on a real build (two client builds, minutes).
`node scripts/measure-dist-split.mjs` builds, measures and writes the split's tables as Markdown
(the two sides, the admin-only files, admin code found on the members' side, three checks of the
chunk graph, and the arithmetic for the two numbers): run it on the tree a number is set from.
The allowance steps DOWN when the old admin shell is retired: `scripts/admin-shell-step-down.json`
records that page and its weight, its header says what to do on the day, and
`scripts/admin-shell-step-down.test.mjs` fails until the allowance has fallen by that much.

## The numbers set (28 Nov 2026)

Rye approved the formula in the coordinator's session: the members' ceiling is the members' side of main plus the
gate's 12 KB margin, and the admin allowance is the admin-only side as measured plus about 60 KB for the garden and
up to 140 KB for the road to launch. The total is the two added, which is also his approved interim raise of the
single ceiling.

Measured on `b2b14cf0` (1.4.9 with its regenerated docs), merged into this branch, after `pnpm build` and
`node scripts/check-dist-budget.mjs`: members' side 7,064 KB block-charged across 211 files, admin-only 832 KB in
6 files, total 7,896 KB; the old admin shell's chunk 732 KB.

| | Formula | Set |
|---|---|---|
| `MAX_MEMBER_DIST_KB` | 7,064 + 12, then the lead's 7,777 (28 Nov) | 7,777 |
| `MAX_ADMIN_DIST_KB` | 832 + 60 + 140, then +136 for the road to launch (measured, train 152), then +380 for nine garden places (measured, train 153), then +48 for the Hall, the outside pages, the dial-ON polish and the welcoming role (measured, train 154: 1,532 to 1,580), then +32 for the Sun Watchtower, the twelfth place (measured on wt/sun-watchtower against its base 9fcc7448: 1,592 to 1,624) | 1,628 |
| `MAX_TOTAL_DIST_KB` | 7,777 + 1,628 | 9,405 |

On 28 Nov 2026 the lead raised the members' ceiling: "Also we can raise our limits to 7777 so we can fit in all the new beauty we're making." The admin allowance still moves only by a stack's measured admin-only cost, in its own commit, and the total stays the two added together. The first-view guards are unchanged by that sentence.
The admin allowance steps down by the old shell's measured weight when the old admin is retired (review set for
12 Dec 2026; `scripts/admin-shell-step-down.json`).
