# The shared kit

The pieces every place of the Admin Garden is built from, and later every member page (PASS-2, Rye, 28 Nov 2026).

**The rule a builder can check: a place hands its Rail and Dock to the shell through `<place>/panel.tsx`; it imports
KitPage through its own `frame.tsx` only; the shell owns the panel.**

In code, for a place folder `components/admin/<place>/`:

- `KitPage` is imported in exactly one file of the place, `frame.tsx`, which passes an empty `panel`.
- `panel.tsx` has the optional named exports `Rail` and `Dock`. The shell reads it with a non-eager
  `import.meta.glob` and passes them to KitPage as `rail` and `dock`.
- No file of the place draws a panel, a chat, Find anything or Scarlet, and none draws a `<textarea>` of its own.
- **Import from the files, never the barrel**: `@/components/kit/KitPage`, `@/components/kit/KitSlip`,
  `@/components/kit/textBox` and so on. A barrel import once pulled the whole garden onto the members' side.

Every piece takes its words and facts as props and fetches nothing. Words go through lingui at the call site. The
look is `kit.css`, imported by each kit file, so it ships only with a page that uses the kit; kit files carry kit-*
classes only (a test holds this), because a new Tailwind utility in any source file lands in the stylesheet every
member page loads.

## A place's two files

```tsx
// components/admin/store/panel.tsx: what the shell reads by place key.
export function Rail() { /* Find within the Store, ways in, filters */ }
export function Dock() { /* the Store's one main act on a phone */ }
```

```tsx
// components/admin/store/frame.tsx: the place's ONLY import of KitPage. Every Store page uses it as its outer layout.
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitPage } from "@/components/kit/KitPage";
import { Dock, Rail } from "./panel";

export function StoreFrame({ children }: { children: ReactNode }) {
  const { t } = useLingui();
  // The panel stays empty: the shell mounts the one side panel. Once it does, this file becomes a pass-through.
  return (
    <KitPage panel={null} panelName={t`Scarlet and Find anything`} barLabel={t`Ask Scarlet or find anything`} rail={<Rail />} dock={<Dock />}>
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
| `panel` | the side panel's contents (the shell's). Drawn once, so a conversation and its draft are the same beside the work and in the sheet |
| `panelName` | the panel's name, read aloud and on its fold and close controls |
| `barLabel` | the words on the phone's bar |
| `rail?` | a narrow rail on the work's left |
| `dock?` | the place's main act, above the bar on a phone |
| `folded?`, `onFoldChange?` | the fold, from 1280. Without `onFoldChange` the panel does not fold; the caller keeps it per person |
| `className?` | |

The sheet closes with its own control or Escape, and focus returns to the bar. `useKitDock()` gives the thumb dock's
element to a piece whose press belongs there (the slip uses it).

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

`across` lays it over the top of a card. Each stone says its state aloud (done, you are here, ahead).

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

The growing text box, its voice control and the guard against bare text boxes are the text box standard's
(`wt/text-box-standard`). The kit hands them out through ONE file, `kit/textBox.tsx`, so a place never changes a line
when the standard lands:

```tsx
import { KitComposer, KitTextBox } from "@/components/kit/textBox";

<KitTextBox id="why" value={why} onChange={(e) => setWhy(e.target.value)} />
<KitComposer id="ask" value={draft} onChange={setDraft} onSend={send} label={t`Ask Scarlet`} sendLabel={t`Ask Scarlet`} sendText={t`Ask Scarlet`} />
```

`KitComposer` is the app's one chat composer (`components/chat/ChatComposer.tsx`, #1885); keep its draft with
`useChatDraft` from `components/chat/chatDraft`.
