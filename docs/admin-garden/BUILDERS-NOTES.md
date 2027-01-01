# Release 1 for place builders: build on the shared kit (28 Nov)

The frame lane's first slice of the shared kit is pushed. You may now build your place's pages. Read this whole file, then your design's last section ("Settled since the first round"), then `showing\PASS-2.md`.

## What to build on

Merge both into your branch, in this order:

1. `origin/wt/garden-mount` (592c12b4 or newer): the garden on `/admin`, on train 150's tree, with the dock, the closed look and the quick row.
2. `origin/wt/frame-shared-kit` (cdcc462e or newer): the kit. Its usage notes are `client/src/components/kit/README.md`.

Import: `import { KitPage, KitTextBox, KitComposer } from "@/components/kit"`.

## What exists in the kit today, and what does not

| Piece | State |
|---|---|
| `KitPage`: the page skeleton. Work in two thirds, the side panel in one third from 1280 wide; one column with a sheet and a thumb dock when narrower | Ready |
| `KitTextBox`: every free-text field | Ready as a plain box behind one import. The growing box with voice replaces it without you changing a line. |
| `KitComposer`: a dialogue box | Ready (the app's one chat composer) |
| The consequence panel ("what this does / who is told", full and one line) and the slip | Second push, next |
| The "your move" card, the trail of stones, the list row, the rooms row with "More rooms", the place's small painting | Second push, after those |
| The side panel's contents (Find anything above Scarlet) | The frame lane's, not yet pushed |

## The contract between a place and the shell

The side panel must be the SAME panel on the grounds and in every place, so it is mounted once, by the shell, not by each place. So a place does not own `KitPage` in the end. To let you build now without waiting for the shell:

- Put ONE file in your place's folder, `frame.tsx`, that exports a component taking `{ rail?, dock?, children }` and renders `KitPage` with an empty `panel` and the names from the README. Every page of your place uses that component as its outer layout and nothing else from the skeleton.
- Export from your folder, by these names where you have them: the page itself, its `Rail` (find within the place, ways in, filters) and its `Dock` (the one main act on a phone).
- When the shell mounts `KitPage` itself, your `frame.tsx` becomes a pass-through and nothing else in your place changes. Do not put a panel, a chat, Find anything or Scarlet in your place.
- **The hand-over the garden lane has proposed** (waiting on the frame lane's agreement to the names): a place also has `<place>/panel.tsx` with the named exports `Rail` and `Dock`, which the shell reads lazily by place key, the way it reads `door.ts`. Write your Rail and Dock as components in that file now, and have your `frame.tsx` import them from it, so the hand-over is a deletion.

## Rules that hold for every place

1. **No skeleton, panel, composer or text box of your own.** No bare `<textarea>`. Free text goes through `KitTextBox`, a dialogue through `KitComposer`.
2. **Until the second push lands**, where your design needs a consequence panel, a slip, a "your move" card or stones, leave ONE clearly named placeholder component in your folder (for example `pending/Slip.tsx`) with the props you need written down, and tell the frame lane and the overseer what props you need. Do not style your own version and do not ship a page whose only consequence line is a placeholder.
3. **Night first.** The work area is the garden's night surface, not the light sheet. If the shell still draws your page on the light sheet, say so in your report; do not restyle the shell.
4. **Pictures and faces are kept** wherever today's page shows them.
5. **Size.** Nothing of yours may add a byte to the members' side or to any first view: no change to `client/src/App.tsx` beyond a lazy route, no change to a file every member downloads, no lucide icon that member pages do not already use. **And no new Tailwind class** (added 28 Nov, measured by the frame lane): Tailwind compiles every utility class it finds in ANY source file into the one stylesheet every member page loads, whether or not a member page imports that file. So in admin code use only utilities the app already uses, and put any new look in your place's own `.css` file, imported by your own files, as plain classes named for your place. Arbitrary values are the costly kind (`grid-cols-[...]`, `[color:var(--x)]`, `w-[37rem]`): never write a new one. The kit's own look lives in `kit/kit.css` for this reason. Report three figures with every head, from `node scripts/check-dist-budget.mjs` on your tree: admin-only, members' side, and the first view of "/ (story pages off)". Your stack states its measured admin-only cost; the ceiling moves by exactly that number.
6. **With the garden's dial off, today's pages are unchanged.** No permission change, no new gate. Anything your design's last section marks as waiting for Rye is not built; anything he answered yes to that changes who may do or see something is its own pull request.
7. **Local servers:** your own port range and schema prefix only. Record the PID when you start a server and stop only that PID. Never stop a process by name. The local database only.
8. **Never push to main, never merge.** Push your own branch. The coordinator lands.

## What to report, after each step

The head; what works; the presses for your design's tasks, today against the garden, walked in a browser; before and after pictures at 1440 and 390; the three size figures; what you could not verify; what you need from the frame or the shell.

---

## Release 2 (28 Nov, later): a place owns its own pages

The garden lane pushed the piece every place was stopped on. Merge `origin/wt/garden-mount` at **284b01f7 or newer** (it carries train 150's newer tip and the dock). Then:

1. **`client/src/components/admin/<place>/place.ts`** (read at once; no React, no data):
   `export const PLACE: PlaceMeta = { views: [{ key: "now", label: msg\`Now\` }], first: "now", subtitle: msg\`Money: what is owed and paid\` };`
   `PlaceMeta` is imported as a type from `@/components/admin/gardenMount/placeKit`. A view key is lowercase letters, digits and hyphens.
2. **`client/src/components/admin/<place>/panel.tsx`** (loaded only when the place opens, in its own chunk): `export function View({ view, token, onOpenTab, onOpenView })` draws one of the place's views. Your optional `Rail` and `Dock` are named exports of this same file.
3. **The address** is `/admin?place=<place>&view=<view>`. It can be bookmarked and shared. With the garden off, or for a person on the old admin, it lands on the place's first old tab.
4. **Nothing goes in `adminNavGroups` or `shared/adminTabs.ts`.** No new tab key, no row handed through `Admin.tsx`. If you did either to reach your page, take it out now. `door.ts` is still read for an old-tab door; `place.ts`'s `first` wins when the place has views.
5. **What the shell now does for a place's own view:** it draws on the garden's night surface with none of Admin's page under it (no "connections need you" chip, no tour, no village questions box, no light sheet), and the header reads "The Store: Now" with your subtitle. An old tab behind "More rooms" keeps the sheet and the leftovers until it is redrawn.
6. **Not yet:** the place's lantern. It will be declared in `place.ts` as data (which waiting kinds light it), counted by the shell. Until then draw no lantern of your own.

So your `frame.tsx` wraps `KitPage` around what `View` returns, your Rail and Dock come from `panel.tsx`, and your place needs no line in `Admin.tsx` at all.

## Release 3 (28 Nov, later still): view parameters, and old tabs that open a view

Merge `origin/wt/garden-mount` at **d742b676 or newer**.

- **A view can take parameters in its address**, beside `place` and `view`: `/admin?place=gate&view=application&id=42`. In `panel.tsx`, `View` receives `params: Record<string, string>`, and `onOpenView(view, params)` passes them on. Use this for one application, one module, one dial, one letter: anything a person should be able to link to.
- **An old tab can open the view that now serves it.** In `place.ts` add `serves: { modules: "shelf", variables: "dials" }` (old tab key to your view key). In the garden, `?tab=modules&module=x` then opens your "shelf" view with `{ module: "x" }` as its params. Outside the garden the old tab opens as always. No place has used `serves` yet and the shell's test stubs the registry, so **the first builder to use it adds a test** that an old address with its parameters lands on the right view.
- This covers old TABS only. An address outside Admin (such as `/admin/review` or a member page) is a route of its own: there the member page's small helper, from outside the admin folder, sends a person in the garden to your view's address.

## Release 4 (28 Nov, night): the lantern

Merge `origin/wt/garden-mount` at **4417290c or newer**.

- **What lights your place** is declared as data in `place.ts`: `lights: ["intake", "application", ...]`, the kinds of waiting thing that belong to your place. Leave it out to use the platform's table (`shared/gardenLanternOf.ts`).
- **One result for everything that says "something needs you":** `gardenNeeds(read)` from `@/components/admin/gardenMount/needs`. The plaques read it. A list of waiting things inside your place, and any line that says how many wait, reads the SAME export with the same read (`useLanterns`), so a plaque and a list can never disagree. Do not count waiting things your own way.
- A reason that is not a waiting decision (the Tower's broken connection or failed letters) needs a server count beside it: tell the garden lane what your place's count is, and it adds it.
- A lit plaque will say "Needs you", never a number. Draw no lantern of your own.

- **A trap in `place.ts`, found by the first builder to write one:** `place.ts` must re-export the lingui runtime the way `client/src/components/admin/garden/places.ts` does, or the view names reach the bundle uncompiled and the build fails. Copy that line from `places.ts` until the shell's notes say it is no longer needed.

## Release 5 (28 Nov, night): the kit's second push

Merge `origin/wt/frame-shared-kit` at **719941f6 or newer** (draft #1938). It carries the real text box (the coordinator's #1935, merged clean) and train 150's tip. The kit itself costs the members' side nothing (measured: the same tree with the kit set aside reads the same on every side).

- **`KitTextBox` is now the real growing text box with voice**: it grows to two thirds of the screen alone and half inside a panel, keeps the newest line in view, and takes dictation at the cursor without ever sending. Pass `draftKey` so a draft is kept per place, and `prepared={{ value, source }}` for a value someone prepared for review. You change nothing else.
- **`KitPage`** is full width with no cap; `panel={null}` draws nothing; the panel sticks under the shell's header and band. On a phone the bars stack, bottom to top: the kit's bar, the thumb dock, then a save bar, through the new **`saveBar` slot**: put any save or decide bar there, never fixed to the screen yourself.
- **Stones** have four states: done, current, to come, and "Waits on {who}".
- **The consequence panel and the slip** are in, each tied to the kind of act: an act that sends, moves value, lets someone in or cannot be undone cannot take the one-line form, and an act that moves value cannot be drawn without a slip.
- **`SidePanel`** (Find anything above Scarlet) exists and the shell's owner has its props. You still pass no panel of your own.

## Release 6 (28 Nov, night): the header, the subtitle, `whenOff`

Merge `origin/wt/garden-mount` at **a587acc3 or newer**.

- **FIRST LINE OF EVERY `place.ts` THAT USES `msg`:** it must also say `export { i18n as <place>PlaceRuntime } from "@lingui/core";`, as `garden/places.ts` does. The build compiles messages only in a file that imports `@lingui/core` as a value; without that line the view names reach the bundle uncompiled and the build fails. Plain-string labels need nothing.
- A click on a place's building now opens it (the quick row sits under the plaque).
- Inside a view the header reads the place and the view, no longer "The grounds".
- `place.ts`'s `subtitle` reaches the plaque. If yours does not show, your branch is older than this head or your `place.ts` was dropped from the build by the trap above.
- `place.ts` may name `whenOff` (for example `"/admin/road/{view}"`): where a view goes when the garden is off, for a place that has no old tab.
- **The eleventh place is ruled: the Macaw Nest** (key `nest`), the Agents section, with only its own views. Its place key lands with the frame lane's and the garden lane's next round.

## Release 7 (29 Nov, early): hidden views, and old addresses rewritten

Merge `origin/wt/garden-mount` at **6da9ee23 or newer**.

- **A view opened only by its address:** mark it `hidden: true` in `place.ts`: `views: [{ key: "application", label: msg\`One application\`, hidden: true }]`. It has no button in the row or the quick row and is never the door. Use it for one application, one module's page, one letter. Address: `/admin?place=gate&view=application&id=42`.
- **`serves` now rewrites the address bar** to the view's own address (replace, not push), so a copied link is the new one. The shell has no test of this because no place on its branch uses `serves`: the first builder who does adds one line asserting the address after landing.
- **`Rail`'s `onOpenView` takes params:** `onOpenView(view, params)`.


## Release 8 (29 Nov): train 150 is on main; the layout; pages beside Admin; the size ruling

**Bases.** Train 150 is on main (c1f33430). A new place starts from `origin/wt/garden-layout` (ea5e1a1a or newer: the mount, the kit, and the two-thirds layout with ONE side panel mounted by the shell). An older place merges it when its builder is next resumed. Each place's pull request opens only after train 151 has put the mount, the text box (#1935) and the kit (#1938) on main, so its diff shows the place alone.

**The layout (garden lane, `wt/garden-layout`).** The shell mounts `KitPage` once: the work in two thirds, one `SidePanel` (Find anything above Scarlet) in the last third at the same tree position on the grounds and in every place. A place's `Rail` and `Dock` exported from `panel.tsx` are handed to the kit's rail and dock, so on a phone the kit orders them (the rail goes below the work). A place's `frame.tsx` must not draw a side panel or a search of its own. An open slip is part of the address (a view parameter), so Back and Escape close it and never leave the place.

**Pages beside Admin that belong to your place** (outside-pages lane, `origin/wt/garden-outside-pages` 06b26365 or newer). Two lines:

```ts
// place.ts
views: [..., { key: "page", label: msg`A page`, hidden: true }]
// panel.tsx
import { OutsidePageView } from "@/components/admin/gardenOutside/OutsidePageView";
// in View:
if (view === "page") return <OutsidePageView params={params} />;
```

After that the place's old outside addresses land on `/admin?place=<place>&view=page&page=<address>`. It yields: if a page's entry in `shared/gardenOutsidePages.ts` names one of your own views (`view: "<key>"`) and your place declares it, the address lands on that view instead (the Village board lands on the Stage's `board`). Where an address lands is one tested function, `landingOf` in `gardenOutside/outsideAddress.ts`.

**The grounds (frame lane, `wt/frame-grounds2`).** Eleven places: the Macaw Nest's key is `nest`. Each place declares a SHORT plaque word (sixteen characters or fewer) beside its subtitle; nothing on a plaque is cut with dots. The founder's ruling on the map: a preference or decoration control gets the smallest control that works ("Scenery" is one small button with a menu); the map's room is for the places and what needs the reader.

**Say it once.** From the pictures of five places: a sentence true of every row is said once above the list, never repeated in each row; a consequence panel is drawn at the moment of the press, not standing open under every button; a block that is the same on every view of a place is one line with a door.

**Honest figures.** Every figure names the read it came from and when; a read that fails says so and never shows zero; a refused read names the power it needs and who holds it. If a server figure is clamped (a "left" that stops at zero), say what it hides.

**Size (the founder's ruling, 28 Nov late).** The members' side ceiling goes to 7,777 KB on train 151. The admin allowance still moves by each stack's measured cost, so state your admin-only cost from `check-dist-budget` after each round. The first-view guards do NOT move: still no new lucide icon and no new Tailwind utility class in admin code. Admin code still does not belong on the members' side, but do not keep a private copy of member code to save one 4 KB block.

**A merge can take the older side.** One lane's merge silently restored an older version of a shared file (a dial's minimum went back from 3 to 1). After any merge with a conflict, check that every file you did not mean to change equals the base, and resolve by keeping both sides unless you know why not. Known one-line conflicts when merging the kit onto the mount: an import in `server/routes/proposedChanges.ts` (keep both); `client/src/pages/GovernanceTreasury.tsx` (keep `HeldLine`, the place's exported body, and the `...InGarden` default export).

## Release 9 (22 Dec): part of an old tab, and links that say what they mean

- **A place can serve PART of an old tab another place serves.** `serves: { setup: { view: "look", settings: LOOK_SETTINGS } }` in the Library's `place.ts` takes only the addresses that name one of those settings (`?tab=setup&setting=look.menu`), and hands the view the params that setting stands for. Every other `?tab=setup` address goes on to the Ceiba's road.
- **Never link to `/admin?tab=setup` bare.** It opens the road to launch, wherever that person has got to. Say what is meant: `&setting=look.<part>` for a panel of Look and names (`library/place.ts`), `&setting=step.<step>` for a setup step on its stone (`shared/roadStones.ts`). `library/lookPlace.test.tsx` fails on a bare link.
- **An act can name its panel.** `setting: "look.menu"` on an act (`shared/adminActs/`) puts it in the act's address, so search, the guide and the connector land on the panel.
- **The switch is never guessed.** `useGardenDial.ts` keeps only an answer. While a device has never been told the switch, Admin draws `AdminWait.tsx` (opening, slow, failed, refused), never the old frame.
