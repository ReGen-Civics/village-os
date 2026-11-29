# The shared kit

The pieces every place of the Admin Garden is built from, and later every member page (PASS-2, Rye, 28 Nov 2026).

**The rule a builder can check: a place hands its View, Rail and Dock to the shell through `<place>/panel.tsx`; it
imports KitPage through its own `frame.tsx` only; the shell owns the panel.**

In code, for a place folder `components/admin/<place>/` (the folder named by the place key):

- `place.ts` exports `PLACE: PlaceMeta` (`views`, `first`, `subtitle`): small, no React, read at once by the shell
  (`gardenMount/placeKit.ts`).
- `panel.tsx` has the optional named exports `View` ({ view, token, onOpenTab, onOpenView }), `Rail`
  ({ tab, view, onOpenTab, onOpenView }) and `Dock` ({ tab, view }). The shell loads it only when the place opens,
  with a non-eager `import.meta.glob` and `React.lazy`, and passes Rail and Dock to KitPage as `rail` and `dock`.
- `KitPage` is imported in exactly one file of the place, `frame.tsx`, which passes an empty `panel`. When the shell
  mounts KitPage itself, `frame.tsx` becomes a pass-through and nothing else in the place changes.
  A place's `frame.tsx` may keep its KitPage: inside the shell's KitPage it is a pass-through. It draws only its
  children, draws its `rail`, `saveBar` and `dock` into the outer's slots through a portal (so they keep every
  context the place provides around its frame), and ignores its `panel`, `panelName`, `barLabel` and `folded`. The
  place's own slot wins over the shell's: the shell loads a place's Rail lazily and cannot tell whether it draws
  anything, so a rail the frame passes is always the one shown.
- No file of the place draws a panel, a chat, Find anything or Scarlet, and none draws a `<textarea>` of its own.
- **Import from the files, never the barrel**: `@/components/kit/KitPage`, `@/components/kit/KitSlip`,
  `@/components/kit/textBox` and so on. A barrel import once pulled the whole garden onto the members' side.

Every piece takes its words and facts as props and fetches nothing. Words go through lingui at the call site. The
look is `kit.css`, imported by each kit file, so it ships only with a page that uses the kit; kit files carry kit-*
classes only (a test holds this), because a new Tailwind utility in any source file lands in the stylesheet every
member page loads.

## A place's three files

```ts
// components/admin/store/place.ts: read at once. No React, no data.
import { msg } from "@lingui/core/macro";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [{ key: "prices", label: msg`Prices` }, { key: "stock", label: msg`Stock` }],
  first: "prices",
  subtitle: msg`Prices, stock and the shop's door`,
};
```

```tsx
// components/admin/store/panel.tsx: loaded when the Store opens, in its own chunk.
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { StoreFrame } from "./frame";

export function View({ view, token, onOpenTab, onOpenView }: PlaceViewProps) {
  return <StoreFrame tab={null} view={view} onOpenTab={onOpenTab} onOpenView={onOpenView}>{/* the view's page */}</StoreFrame>;
}
export function Rail({ tab, view, onOpenTab, onOpenView }: { tab: string | null; view: string | null; onOpenTab: (tab: string) => void; onOpenView: (view: string) => void }) {
  /* Find within the Store, ways in, filters */
}
export function Dock({ tab, view }: { tab: string | null; view: string | null }) {
  /* the Store's one main act on a phone */
}
```

```tsx
// components/admin/store/frame.tsx: the place's ONLY import of KitPage.
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitPage } from "@/components/kit/KitPage";
import { Dock, Rail } from "./panel";

type Where = { tab: string | null; view: string | null; onOpenTab: (tab: string) => void; onOpenView: (view: string) => void };

export function StoreFrame({ children, ...where }: Where & { children: ReactNode }) {
  const { t } = useLingui();
  // The panel stays empty: the shell mounts the one side panel. Once the shell mounts KitPage, this is a pass-through.
  return (
    <KitPage panel={null} panelName={t`Scarlet and Find anything`} barLabel={t`Ask Scarlet or find anything`} rail={<Rail {...where} />} dock={<Dock tab={where.tab} view={where.view} />}>
      {children}
    </KitPage>
  );
}
```

## KitPage (`@/components/kit/KitPage`): the page skeleton and the side panel slot

From 1280 wide: the work takes two thirds (the rail on its left where the place has one, then the reading column),
the side panel one third, the same width in the same spot in every place. Narrower: one column, and the side panel
is a sheet that rises from a bar at the foot, with the place's main act in a thumb dock above the bar.

| prop | |
|---|---|
| `children` | the work: the place's own page |
| `panel` | the side panel's contents (the shell's). Drawn once, so a conversation and its draft are the same beside the work and in the sheet. `null` draws no panel and no bar, and the work takes the whole width |
| `panelName` | the panel's name, read aloud and on its fold and close controls |
| `barLabel` | the words on the phone's bar |
| `rail?` | a narrow rail on the work's left |
| `dock?` | the place's main act, above the bar on a phone |
| `saveBar?` | the place's save or decide bar. On a phone the stack is, bottom to top: the bar, the thumb dock, then the save bar. From 1280 it keeps to the foot of the work. A place that pins its own bar instead sets `bottom: calc(var(--tabbar-h, 0px) + var(--kit-foot-h))` |
| `folded?`, `onFoldChange?` | the fold, from 1280. Without `onFoldChange` the panel does not fold; the caller keeps it per person |
| `className?` | |

The sheet closes with its own control or Escape, and focus returns to the bar. From 1280 the panel is as tall as the
screen below where it starts: the shell sets `--kit-panel-top` on an ancestor to the height above the page (its header),
so the panel's foot and Scarlet's composer are in view on arrival, and sets `--kit-sticky-top` to the height of its
sticky header and band, so the panel sticks under them at every scroll position (its z-index is 1, below theirs).
KitPage caps no width: it takes all the width the shell gives a view. `useKitDock()` gives the thumb dock's
element to a piece whose press belongs there (the slip uses it).

## SidePanel (`@/components/kit/SidePanel`): the side panel's contents

The shell's, mounted once as KitPage's `panel`: Find anything above Scarlet, Scarlet filling the rest. Its root carries
`data-text-panel`, so Scarlet's composer takes the half rule wherever the panel is drawn.

```tsx
<KitPage panel={<SidePanel findLabel={t`Find anything`} guideLabel={t`Scarlet`} find={<FindAnything />} guide={<ScarletChat />} />} ...>
```

Props: `find`, `guide` (the shell's own parts), `findLabel`, `guideLabel` (each part's name, read aloud), `className?`.
A place never draws it.

## KitAct (`@/components/kit/KitAct`): an act and what it does

The KIND of act decides the form, never the caller:

- `sends`, `lets-in`, `cannot-undo`: "What this does" and "Who is told" in full above the button. No one-line form:
  the type has no `line` for them.
- `moves-value`: "What this does", then its slip, which carries who is told, whether it can be undone and the press.
  The type requires `slip` and takes no button; without a slip nothing of the act is drawn.
- `everyday`: the button, one line under it, and "more" to open the full panel.

```tsx
<KitAct kind="sends" does={t`Sends the moon's letter to every member now.`} told={[t`42 members, by email`]}>
  <button className={BTN_PRIMARY}>{t`Send to 42 people now`}</button>
</KitAct>

<KitAct kind="moves-value" does={t`Moves CHF 1,240.00 from the village treasury to Ada.`} slip={slip} />

<KitAct kind="everyday" does={t`Saves the shop's hours. You can change them any time.`} told={t`Nobody is told.`} line={t`Saves the hours. Nobody is told.`}>
  <button className={BTN_SECONDARY}>{t`Save the hours`}</button>
</KitAct>
```

`KitTells({ does, told? })` is the panel alone. `showsInFull(kind)` and `needsSlip(kind)` answer the rule in code.

## KitSlip (`@/components/kit/KitSlip`): the slip for an act that moves value

Imports nothing under `components/admin/`, so a member page may use it.

```tsx
<KitSlip
  title={t`Paying Ada for the kitchen moon`}
  moves={{ lines: [{ from: { kind: "account", name: t`The village treasury` }, to: { kind: "person", name: "Ada", src: ada.avatarUrl }, amount: 124000, unit: { kind: "money", currency: "CHF" } }] }}
  told={{ people: [{ name: "Ada", src: ada.avatarUrl }], notice: { title, body }, count: t`Ada gets one notice for this transfer, not one per line.` }}
  undo={{ kind: "no", confirm: t`Record this transfer. It cannot be undone.` }}
  power={{ power: t`As holder of role.pay`, second: t`A second Treasurer or a steward signs, or the village decides.` }}
  fields={[{ kind: "plain", key: "ref", label: t`Bank reference`, required: true }]}
  actLabel={t`Record CHF 1,240.00 paid to Ada`}
  onAct={(values) => post(values)}          // resolves { ok: true } or { ok: false, said: theServersWords }
  readBack={() => readTheLedgerRows()}       // resolves { rows: [{ id, label, amount }], note?, askedFor? }
/>
```

| need | how |
|---|---|
| 1. what moves | `moves.lines`: amounts in MINOR units with a unit (`{ kind: "money", currency }` is written by `formatMoneyMinor`; `{ kind: "token", name, decimals }` by `formatTokenGrouped`). A total per currency or token, never one sum. `moves: { none }` for an act that only promises or sets |
| 2. from where to where | `from` and `to` per line: `{ kind: "person", name, src? }` (face or initials), `{ kind: "account", name }` ("Minted new" is an account name), `{ kind: "outside", name }` (shown "..., outside the app") |
| 3. who is told | `told: { people, notice: { title, body }, count }` with the route's exact words, or `{ nobody: true }` |
| 4. can it be undone | `undo: { kind: "yes", how? }`, `{ kind: "no", confirm }` (the press opens a second confirmation named by `confirm`; Escape or Back cancels), `{ kind: "new-line" }` |
| 5. the power used | `power: { power, second?, waiting? }` |
| 6. inputs | `fields`: `{ kind: "reason", key, label, required? }` goes through the kit's text box (with voice, once the standard lands), ONLY where the route keeps a reason; `{ kind: "plain", key, label, type?, inputMode?, required? }` is a plain field with no voice (a reference, a date, a figure, a key). The press waits for the required ones. `actLabel` names the act with its figure, or is a function of the inputs |
| 7. the record | after the press the slip calls `readBack()` and shows what was written. A refusal (`{ ok: false, said }`) shows the server's words and keeps the inputs. A failed read-back says "Sent. Its record could not be read back yet." with Read again. Never "done" from the press alone |
| 8. who asked | `askedFor: { source, date }` on the props or on the read-back record; drawn only when present |
| 9. phone | inside a KitPage below 1280, the press sits in the thumb dock above the panel's bar |

`slipFigure(amount, unit)` and `slipTotals(lines)` are exported for a caller that writes the act's label.

## KitYourMove (`@/components/kit/KitPieces`): the "your move" card

The one featured card on a page.

```tsx
<KitYourMove title={t`Tomas for Community Steward`} facts={t`Our review · Arrived 14 Nov`} body={t`Shortlist this application, or say it is not shortlisted.`}
  act={<a className={BTN_PRIMARY} href={url}>{t`Open Tomas's application`}</a>} />
```

Props: `title`, `facts?`, `body?`, `act`, `mark?` (words other than "Your move"), `level?` (2, 3 or 4).

## KitStones (`@/components/kit/KitPieces`): the trail of stones

```tsx
<KitStones label={t`The road to launch`} stones={[{ label: t`Purpose`, state: "walked" }, { label: t`Roles`, state: "current", note: t`2 of 5 posted` }, { label: t`Launch vote`, state: "ahead" }]} />
```

Four states: `walked` (done), `current` (you are here), `ahead` (to come), and `waiting` with `waitsOn` naming who or
what it waits on ("a second Treasurer", "Rosa's first sign-in", "the founders' vote"): it shows "Waits on ...".
`across` lays it over the top of a card. Each stone says its state aloud.

## KitList, KitRow, KitFace (`@/components/kit/KitPieces`): a list row, with a face where a person is named

```tsx
<KitList label={t`Asking to come in`}>
  <KitRow person={{ name: "Pia Rossi", src: pia.avatarUrl }} title={t`Pia asked to be invited`} line={t`25 Nov`} end={<button className={BTN_SECONDARY}>{t`Let Pia in as a member`}</button>} />
</KitList>
```

`KitRow`: `title`, `line?`, `person?` ({ name, src? }: the face, or initials), `current?`, `end?`. `KitFace({ name, src?, size? })` alone.

## KitRooms (`@/components/kit/KitRooms`): the rooms row

One line. Rooms with `redrawn: true` come first; the rest fold behind "More rooms" at the end, and More rooms is marked
when the room you are in is one of them.

```tsx
<KitRooms label={t`Rooms in the Store`} current="prices" onOpen={(room) => navigate(room.href)}
  rooms={[{ key: "prices", label: t`Prices`, href: "/admin/store/prices", redrawn: true }, { key: "tokens", label: t`Tokens`, href: "/admin?tab=tokens", redrawn: false }]} />
```

## KitPlaceName (`@/components/kit/KitRooms`): a place's small painting beside its name

The garden's own sprite (`shared/gardenArt.ts`, `gardenSpriteUrl`).

```tsx
<KitPlaceName place="store" name={t`The Store`} line={t`Prices, stock and the shop's door`} />
```

Props: `place` (a GardenPlaceKey), `name`, `line?`, `scaffolding?`, `size?` (56), `level?` (1 or 2).

## The text box and the composer (`@/components/kit/textBox`)

Both are the text box standard's (`components/form/textBox.ts`, #1935): `KitTextBox` is its `GrowingTextField` (a
drop-in `<textarea>` with voice, growing to about two thirds of the screen alone and half of a panel or dialog), and
`KitComposer` is the app's one chat composer (`components/chat/ChatComposer.tsx`, #1885). Builders import them from
the kit's file only, so the kit stays the one place that knows where they live. The side panel's slot carries
`data-text-panel`, so a box inside it takes the half rule by itself.

```tsx
import { KitComposer, KitTextBox } from "@/components/kit/textBox";

<KitTextBox id="why" value={why} onChange={(e) => setWhy(e.target.value)} draftKey="admin:store:price-note" />
<KitComposer id="ask" value={draft} onChange={setDraft} onSend={send} label={t`Ask Scarlet`} sendLabel={t`Ask Scarlet`} sendText={t`Ask Scarlet`} sendClassName="kit-press" />
```

A Send with words takes `sendClassName="kit-press"` (the kit's gold press, kept on one line).

The props a place may pass to `KitTextBox` beyond a textarea's own:

- `draftKey`: ONE per place and field ("admin:<place>:<field>"), so what a person typed and did not save is there when
  they come back. It is kept in this tab only, for a signed-in member.
- `prepared={{ value, source }}`: the box holds a value somebody prepared for review. Wrap the box with
  PreparedForReview (#1924), which reads the mark this sets.

Leave the rest (`mic`, `within`, `share`, `fullScreen`) to the standard. A field that takes no voice (a reference, a
date, a figure, a key) is a plain `<input>`, as the slip's plain fields are.
