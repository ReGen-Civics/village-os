# The shared kit

The pieces every place of the Admin Garden is built from, and later every member page (PASS-2, Rye, 28 Nov 2026).
Import them from `@/components/kit`.

**The rule a builder can check: a place imports these and adds no skeleton, panel or composer of its own.**
In code: a place's page has `KitPage` as its outer layout, passes its side panel through `panel`, and draws no
`<textarea>` of its own (its text boxes come from `kit/textBox.tsx`).

Every piece takes its words and facts as props and fetches nothing. Words go through lingui at the call site.

## KitPage: the page skeleton and the side panel slot

From 1280 wide: the work takes two thirds (a rail on its left where the place has one, then the reading column),
the side panel one third, the same width in the same spot in every place. Narrower: one column, and the side panel
is a sheet that rises from a bar at the foot, with the place's main act in a thumb dock above the bar.

```tsx
import { KitPage } from "@/components/kit";

<KitPage
  panel={<SidePanel />}                       // the frame lane fills this: Find anything, then Scarlet
  panelName={t`Scarlet and Find anything`}    // read aloud, and on the fold and close controls
  barLabel={t`Ask Scarlet or find anything`}  // the bar at a phone's foot
  rail={<StoreRail />}                        // optional: Find within the place, ways in, filters
  dock={<button className={BTN_PRIMARY}>{t`Save the price`}</button>}  // optional: the main act on a phone
  folded={folded}                             // optional, with onFoldChange: one press folds the panel to a strip
  onFoldChange={setFolded}                    // the caller keeps it per person (gardenMemory's personalKey)
>
  <StoreWork />
</KitPage>
```

| prop | |
|---|---|
| `children` | the work: the place's own page |
| `panel` | the side panel's contents. Drawn once, so a conversation and its draft are the same beside the work and in the sheet |
| `panelName` | the panel's name |
| `barLabel` | the words on the phone's bar |
| `rail?` | a narrow rail on the work's left |
| `dock?` | the place's main act, above the bar on a phone |
| `folded?`, `onFoldChange?` | the fold, from 1280. Without `onFoldChange` the panel does not fold |
| `className?` | |

The panel needs nothing from the place: put a `flex flex-col` child in it and it fills the panel's height.
The sheet closes with its own control or Escape, and focus returns to the bar.

## The text box and the composer

The growing text box, its voice control and the guard against bare text boxes are built site-wide by the text box
standard lane (`wt/text-box-standard`). The kit consumes that component through ONE import, `kit/textBox.tsx`:

```tsx
import { KitTextBox, KitComposer } from "@/components/kit";

<KitTextBox id="why" value={why} onChange={(e) => setWhy(e.target.value)} />   // a plain free-text box, for now
<KitComposer id="ask" value={draft} onChange={setDraft} onSend={send} label={t`Ask Scarlet`} sendLabel={t`Ask Scarlet`} sendText={t`Ask Scarlet`} />
```

`KitComposer` is the app's one chat composer (`components/chat/ChatComposer.tsx`, #1885); keep the draft with
`useChatDraft` from `components/chat/chatDraft`. When the standard's component lands, `textBox.tsx` is the only file
that changes.
