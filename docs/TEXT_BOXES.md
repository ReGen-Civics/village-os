# Text boxes: the standard, and every box on the site

<!-- describes: client/src/components/form/ client/src/components/chat/ChatComposer.tsx client/src/components/MicButton.tsx client/src/components/voice/VoiceArea.tsx scripts/check-text-boxes.mjs -->

The lead, 28 Nov 2026: "In all dialogue boxes with scarlet (or all of them in general) they need to expand with the
text to a maximum of ~2/3 ... of the screen size to grow and have easy scroll ... and all text boxes should also have
the voice to text option across the whole site."

This file is the standard, the audit of every box measured against it, and the rules for the few boxes where voice is
left out. `node scripts/check-text-boxes.mjs` holds the site to it (see "The guard").

## The standard

**A long box** grows with its words, from the rows its page gives it (one line by default), to **two thirds of what is
visible**. Inside a **panel or a dialog** it takes at most **half of that panel** (0.4 on a phone, where a panel is
narrow and every line is taller). Past that it **scrolls inside itself**, and the newest line stays in sight.

- "What is visible" is the **visual viewport**: on a phone with the keyboard up, the keyboard is taken off, and so is
  the tab bar. The layout viewport is never used; it stays full height under the keyboard.
- While the box has focus its foot, and the Send or Save on its row, is kept above the keyboard and the tab bar. A Save
  the page draws in a row of its own under the box is kept there too when what holds both is marked `data-text-whole`. The box
  that scrolls it moves (a sheet, a panel's body); the page behind a pinned panel never does.
- A panel is found by itself (`role="dialog"`, `<dialog>`, or `data-text-panel` on the panel), or named with `within`.
- On a phone, once a box is long (three rows, or grown past about three lines), a button beside it opens it **full
  screen**: the box's name, Done, and the same words with the voice button, sized to the visual viewport and drawn in
  the box's own colours. It is drawn at the page's root, so no card's transform can pin it inside the card, and every
  keystroke and spoken phrase is written through to the page's box the way typing is. Escape or Done comes back, with
  the caret where it was left.
- Nothing animates: the box changes height in one step, so reduced motion has nothing to stop. The only motion is the
  recording ring and dot (below), and both are `motion-safe` only.

**Every box takes voice.** The voice button sits beside the words, inside the box's frame: at the foot of a long box,
at the end of a one-line field. The frame wears the field's look (its border, corners, fill, padding and focus ring)
and the field inside it is bare, so the page still draws one field with a trailing mic, and no part of a button ever
lies over the field's own box (the browser smoke on train 151 found a mic over the entrance's name field: a field
something covers). On a phone the full-screen button sits at the top of the same column.

- Each finished phrase goes in **at the caret**, whole, with a space either side where the words need one. A selection
  is **never replaced**: the words go in after it. A box nobody has put a caret in takes the words at its end.
- **Speaking never sends, saves or submits anything.** The words land in the box, and the person reads, edits and sends.
- While it listens the button is edged in the notice colour, shows a **recording dot and a clock** above it (below it
  when the room above is off-screen or under the page's pinned header), and is
  `aria-pressed`. A screen reader hears "Listening. Press stop or Escape when you are done." It works by keyboard:
  Tab to it, Enter or Space starts and stops, **Escape stops**.
- The **first recording** in a browser says, once, where the sound goes (see "Privacy"). The line stands over the
  box's corner for nine seconds and then steps aside, so the words can be seen landing.
- The dictation language is the language the person chose to read the site in, or the phone's own when that is the
  source language (`client/src/lib/speechLang.ts`).

**Two more, for the places being built.** `draftKey` keeps a box's words per place, in this tab only, for a signed-in
member, and drops them when the box is emptied or the member signs out (`client/src/components/chat/chatDraft.ts`). A browser can refuse to keep
them (its storage full or closed). The older copy goes first, so a shorter one never comes back as if it were the whole. `prepared={{ value,
source }}` marks a box that holds a value somebody prepared for review: its frame carries `data-prepared` (`as-prepared`
until the person edits it, then `edited`) and `data-prepared-source`, so the frame's PreparedForReview mark can wrap it.

### A box that takes a whole conversation

A note on an application's conversation and a comment on a Gate card each hold 200,000 characters, about three hours of
talk (the lead, 23 Dec 2026; `shared/wholeCall.ts`). Both are drawn by `WholeCallWriter` and `WholeCallView` in
`client/src/components/openProposal/WholeCall.tsx`, and hold to these rules:

- **No `maxLength`.** A browser cuts a paste at it and says nothing, so half a call was saved as a whole one. Past the
  limit every word stays in the box, the line under it says how far over it is and what to do, and the save is off.
- **A long text says its length in words**, under the box and when it is read back. A short one shows no count.
- **The words leave the box, and the tab's copy (`useKept`), only when the server said yes.** After a reload the box opens
  on them. Folded away it stays drawn, with its words. When the browser keeps no copy, the page says so.
- **Read back, a long text is its opening** until a press fetches the rest from a door that asks who the reader is again.
  Then every word is in the page, for a search and for a copy, and it folds again from its head or its foot.
- Past 20,000 characters `GrowingTextField` takes its cap without measuring the text, so a key never lays it all out twice.

### Which component

| You need | Use | Where |
|---|---|---|
| A long box | `GrowingTextField`, a drop-in `<textarea>`: the same props, the same `onChange`, the same `ref` | `client/src/components/form/GrowingTextField.tsx` |
| A one-line field that takes words | `MicInput`, a drop-in `<input>` with the voice button trailing | `client/src/components/form/MicInput.tsx` |
| A box with Send, in a conversation (Scarlet, the companions, the guides) | `ChatComposer` | `client/src/components/chat/ChatComposer.tsx` |
| An answer on the application, with a limit or a voice clip | `GrowingField` (draws through `GrowingTextField`) | `client/src/components/form/GrowingField.tsx` |
| Half-written words on a page that moves from one person to the next: a form, a choice, or a box that opens on saved words | `useKept` in place of `useState`, one place for each person | `client/src/components/form/useKept.ts` |
| An existing `<textarea>` you cannot replace, or "Talk it out" | wrap it in `VoiceArea`: it grows the box and adds the mic | `client/src/components/voice/VoiceArea.tsx` |
| The journal's look | `GrowingTextarea` (draws through `GrowingTextField`) | `client/src/components/journal/GrowingTextarea.tsx` |
| The meeting room | the room's own `GrowingText`, capped by `TEXTBOX_MAX` and speaking the room's keys | `client/src/components/sessions/GrowingText.tsx` |

`client/src/components/form/textBox.ts` exports all of them from one place, for the frame's kit to point at. The sizes
live in `client/src/components/form/growRoom.ts`; ChatComposer and GrowingTextField read the same numbers.

**The mic costs no first view.** Nothing imports `MicButton` statically: `LazyMic` stands in and fetches MicButton's own
chunk after the page has drawn, and keeps it, so every later box draws its mic at once. The voice button's marks are
the icons the shell already loads, and the full-screen mark is drawn inline, so the shared icon file gains nothing.
The standard's own pieces (GrowingTextField, growRoom, spoken, fieldName and LazyMic) ship as one chunk, `text-box`
(`TEXT_BOX_STANDARD` in `vite.config.ts`), because every page that draws a box loads all five; MicInput, which carries
the voice rule (`voiceBelongs`), joins the key-set group of the pages that draw one-line fields. Left as rollup cut them
they were six small files, each paying a whole 4 KB block of the dist.

## Privacy: where the sound goes

Measured from the code on 28 Nov 2026.

- **The voice button** (`client/src/components/MicButton.tsx`) uses the **browser's own Web Speech API**
  (`SpeechRecognition`, final results only). This village's server never receives the sound, only the words the person
  keeps in the box and sends. The **browser's speech service** hears it, and in most browsers that service runs in the
  cloud: Google's in Chrome and on Android, Apple's in Safari (on the device for some languages), Microsoft's in Edge.
  Firefox has no engine, so no button is drawn there and typing works as it always did. Where the page's
  Permissions-Policy or the person refuses the microphone, the button says so in words.
- **The first-use line** says this truthfully without naming a company, because the code cannot tell which service a
  browser uses: "Your browser's speech service turns what you say into words, and it may send the sound to the company
  that runs it. This village's server never receives the sound, only the words you keep. Speaking never sends or saves
  anything." It shows on the first recording in a browser, once (`voice-first-use-told` in local storage).
- **Recordings are a different path** and the standard does not use it: the application's voice takes and clips
  (`client/src/components/voice/`) are kept on the device and reach the village only with the applicant's tick, and
  `server/lib/voiceTranscription.ts` writes those down with the service an admin chose (Groq, OpenAI, or the server's
  own Whisper). Outside the application, nothing in this standard sends audio to the server.
- **The server first** (30 Nov 2026, `client/src/components/form/dictation.ts`). Wherever the village writes
  recordings down (Admin, Integrations, any transcription choice but off), the voice button records and the server
  writes the words down: inside the application through `POST /api/open-proposals/voice-transcribe` as a clip (its link,
  its caps, and the applicant's "Write down my words automatically" switch), and for a signed-in person anywhere through
  `POST /api/voice/dictate` (a person, never an agent's account, the connector or an agent token; counts of its own,
  the village's dials `org.voice_dictation_per_hour`, `org.voice_dictation_per_person_day` and
  `org.voice_dictation_per_day`, 20, 40 and 200 by default, where 0 turns members' server dictation off). Firefox, which
  has no speech engine, gets the mic wherever the server writes words down. No browser speech engine runs
  during such a recording, so nothing competes for the microphone. The first such recording on a page says so: "This
  box records you. When you press stop, the village's server has an AI service write your words down, and the sound is
  not kept. Your words wait in the box until you send them." The browser's engine is asked only where the server
  cannot: it does not transcribe, the applicant turned the switch off, or a visitor is outside the application.
- **A silent engine is said.** Opera, and Chromium builds without Google's speech service, ship the API with nothing
  behind it: the engine ends at once with no error. The button notices (an end it did not ask for, with no start and no
  word, or a `network`, `service-not-allowed` or `language-not-supported` refusal while the device is online),
  remembers it for the page, and says "Your browser's speech service didn't answer, so spoken words can't be written
  down in this box. Type here, or try another browser."
- **A recording with no sound is said, never written down.** Whisper writes "you" for silence (measured with the
  image's own whisper.cpp and model, 30 Nov 2026). Before any service is asked the server reads the recording's loudest
  moment (`SILENT_MAX_DB` in `server/lib/voiceTranscription.ts`), and a silent one answers "We heard no sound in this
  recording. Check that your microphone is on and is the one your browser uses, then record again."

## Where voice is left out, and why

The lead asked for "all text boxes", so the exceptions are few, mechanical, and the same in the guard and in
`MicInput` (`voiceBelongs` in `client/src/components/form/MicInput.tsx`, also exported as `voiceRule.ts`):

| Left out | Why |
|---|---|
| Passwords, one-time codes, keys and tokens (`type="password"`, `autoComplete="current-password"`, `one-time-code`, a name or id saying key, token, secret, pin, code) | A secret must never go to a speech service, and a code is never spoken |
| Card and bank fields (`autoComplete="cc-*"`, a name or id saying card, iban, bank, account, routing) | The same, for money |
| Email addresses, web addresses, phone numbers (`type` or `inputMode` email, url, tel) | A speech service writes "at" and "dot" as words; the phone's keyboard for each type is faster |
| Numbers and dates (`type` number, date, time and the rest; `inputMode` numeric or decimal) | The phone's number pad is faster and never mishears |
| A field of four characters or fewer (`maxLength={3}`: a currency, a type, initials) | A code, never a sentence |
| A honeypot (`tabIndex={-1}` with `autoComplete="off"`) | No person types in it; only a bot fills it |
| Read-only fields, and every non-text control (checkbox, radio, file, range, colour) | Nothing to type into |

**Search boxes take voice**, as the same small trailing button: saying "kitchen" into a phone is faster than typing it.

Anything else that genuinely takes no voice carries `textbox-ok: <reason>` on its line. There are nine on the members'
side today: a hex colour beside its picker, a web-address slug, a time zone name from the list, an email-or-phone line,
the one word that confirms a deletion, a model id, two boxes that already carry a voice button of their own (the power
search and the companion's name), and the language filter in the banner. The banner rides every first view, and the
home route's first view (225.9 of 226 KB) has no room for even the standard's small frame; a mic there waits for a
banner that loads its picker lazily.

## The guard

`node scripts/check-text-boxes.mjs` (in the `verify` job, beside the palette ratchet; its self-test,
`scripts/check-text-boxes.test.mjs`, runs with the others) counts, per file:

- every raw `<textarea>` outside the standard's own files that is not wrapped in `VoiceArea`;
- every raw `<input>` that takes words: type text or search, no type, or a type it cannot read.

The exemptions above are read from the attributes, so a password field never needs a waiver. **The members' side and
the admin side are counted apart**, decided from the imports: a file only an admin page reaches is on the admin side,
which the garden builders sweep as each place is built. The baseline (`scripts/text-box-baseline.json`) only falls, per
file and per side; a fall in one file never pays for a rise in another, and a new file is born at zero.

```
node scripts/check-text-boxes.mjs                    # the gate
node scripts/check-text-boxes.mjs --audit            # every box, with what it does (JSON)
node scripts/check-text-boxes.mjs --update-baseline  # only ever downward
```

| | Members' side, textareas | Members' side, word inputs | Admin side, textareas | Admin side, word inputs |
|---|---|---|---|---|
| Recorded at `b2b14cf0`, before the sweep | 131 | 234 | 76 | 232 |
| After the members' sweep | 0 | 0 | 76 | 226 |

(The admin side's inputs fell by six with no file touched there: honeypots and four-character codes are exempt by rule.)

## The audit

Every box in `client/src`, tests left out, grouped by surface. Read by `--audit`, the TypeScript compiler's view of
each `<textarea>`, `<input>` and standard component. "In a panel or dialog" means a `Dialog`, `Sheet`, `Drawer`,
`Modal`, `Popover`, `Panel` or `role="dialog"` above it, or a file named for one; "Voice" for a raw box means its file
draws a voice button of its own. Both are measured, and both are approximate in the way those rules say.

**Before** (main `b2b14cf0`, release 1.4.9). Raw boxes did not grow; `GrowingField` and the journal's box grew with no
cap, so a long answer pushed the page instead of scrolling; `VoiceArea` gave voice and no growth; only `ChatComposer`
met the standard.

| Surface | Long boxes | Grow | Stop at a share, then scroll inside | Voice | In a panel or dialog | Meet the standard | One-line word fields (with voice) | Search boxes (with voice) |
|---|---|---|---|---|---|---|---|---|
| Scarlet and the companions | 14 | 8 | 7 | 11 | 15 | 7 | 14 (2) | 0 (0) |
| Applicant forms | 53 | 13 | 0 | 20 | 6 | 0 | 55 (0) | 0 (0) |
| Forum and comments | 16 | 0 | 0 | 10 | 8 | 0 | 19 (0) | 1 (0) |
| Proposals and governance | 72 | 7 | 0 | 19 | 27 | 0 | 77 (1) | 2 (0) |
| The rest of the members' side | 60 | 17 | 0 | 22 | 24 | 0 | 75 (1) | 7 (0) |
| Admin settings | 73 | 0 | 0 | 0 | 70 | 0 | 212 (0) | 5 (0) |
| **All** | 288 | 45 | 7 | 82 | 150 | 7 | 452 (4) | 15 (0) |

Fields left out of the count by their kind: control 265, number 82, date 40, inputMode decimal 31, email 28, password 20, inputMode numeric 18, inputMode url 12, datetime-local 11, url 9, read-only 7, time 6, tel 5, inputMode email 2, month 1, autoComplete tel 1.

**After** (this branch, the members' side swept). Every long box on the members' side grows to its share and scrolls inside; the one without its own voice button in the table is the companion welcome's, which carries the welcome's mic beside it. One-line word fields without voice are the exceptions above, and admin-side files whose paths look like a members' surface. A search box that became a `MicInput` is counted with the word fields.

| Surface | Long boxes | Grow | Stop at a share, then scroll inside | Voice | In a panel or dialog | Meet the standard | One-line word fields (with voice) | Search boxes (with voice) |
|---|---|---|---|---|---|---|---|---|
| Scarlet and the companions | 14 | 14 | 14 | 13 | 12 | 13 | 10 (9) | 0 (0) |
| Applicant forms | 53 | 50 | 50 | 50 | 6 | 50 | 45 (40) | 0 (0) |
| Forum and comments | 16 | 16 | 16 | 16 | 8 | 16 | 18 (18) | 0 (0) |
| Proposals and governance | 71 | 71 | 71 | 71 | 26 | 71 | 74 (62) | 0 (0) |
| The rest of the members' side | 62 | 62 | 62 | 62 | 23 | 62 | 76 (73) | 0 (0) |
| Admin settings | 73 | 0 | 0 | 0 | 70 | 0 | 206 (0) | 5 (0) |
| **All** | 289 | 213 | 213 | 212 | 145 | 212 | 429 (202) | 5 (0) |

Fields left out of the count by their kind: control 265, number 82, date 40, inputMode decimal 32, email 28, password 20, inputMode numeric 19, inputMode url 17, code 13, trap 12, datetime-local 11, url 9, read-only 7, time 6, tel 5, inputMode email 3, month 1, autoComplete tel 1.

## What is left: the admin side

The garden builders bring these up to the standard as each place is built: `GrowingTextField` for each `<textarea>`, `MicInput` for each word `<input>`, both drop-in. Lower the baseline in the same commit. Live list: `node scripts/check-text-boxes.mjs --json`.

| File | Raw textareas | Raw word inputs |
|---|---|---|
| `client/src/pages/Admin.tsx` | 15 | 59 |
| `client/src/components/admin/QuestsTab.tsx` | 4 | 11 |
| `client/src/components/power/ResourcesAdminPanel.tsx` | 0 | 11 |
| `client/src/components/admin/moonReview/PayersEditor.tsx` | 1 | 8 |
| `client/src/components/admin/OnboardingPathEditor.tsx` | 1 | 7 |
| `client/src/components/EventsAdminPanel.tsx` | 1 | 6 |
| `client/src/components/admin/HiddenMapConfigPanel.tsx` | 2 | 5 |
| `client/src/components/admin/OrgChartTab.tsx` | 4 | 3 |
| `client/src/components/admin/moonReview/VillageSettingsEditor.tsx` | 1 | 6 |
| `client/src/components/admin/ContentEditorTab.tsx` | 4 | 2 |
| `client/src/components/admin/ProtocolsEditor.tsx` | 3 | 3 |
| `client/src/components/admin/WorkWithUsTab.tsx` | 3 | 3 |
| `client/src/components/LookPanel.tsx` | 0 | 6 |
| `client/src/components/admin/ModuleConfigPanels.tsx` | 0 | 6 |
| `client/src/components/admin/comms/CommsSetupWords.tsx` | 2 | 2 |
| `client/src/components/admin/MapChipsPanel.tsx` | 0 | 4 |
| `client/src/components/IdentityPackPanel.tsx` | 3 | 0 |
| `client/src/components/admin/NoticeWordsPanel.tsx` | 1 | 2 |
| `client/src/components/admin/VariablesTab.tsx` | 1 | 2 |
| `client/src/components/admin/comms/CommsPeople.tsx` | 1 | 2 |
| `client/src/components/admin/comms/LetterComposer.tsx` | 1 | 2 |
| `client/src/components/admin/comms/WordsEditor.tsx` | 1 | 2 |
| `client/src/components/commandCentre/PlanEditor.tsx` | 1 | 2 |
| `client/src/components/yourList/LibraryImportPanel.tsx` | 1 | 2 |
| `client/src/components/TypographyPanel.tsx` | 0 | 3 |
| `client/src/components/admin/AgentPathTree.tsx` | 0 | 3 |
| `client/src/components/admin/ConflictDoorFields.tsx` | 0 | 3 |
| `client/src/components/admin/LandTab.tsx` | 0 | 3 |
| `client/src/components/admin/MenuPanel.tsx` | 0 | 3 |
| `client/src/components/admin/TokensTab.tsx` | 0 | 3 |
| `client/src/components/admin/comms/JourneyWalk.tsx` | 0 | 3 |
| `client/src/components/HousingTiersPanel.tsx` | 1 | 1 |
| `client/src/components/admin/ArchetypesPanel.tsx` | 1 | 1 |
| `client/src/components/admin/LetterDraftsPanel.tsx` | 1 | 1 |
| `client/src/components/admin/MapVocabularyPanel.tsx` | 1 | 1 |
| `client/src/components/admin/ModuleSettingsSection.tsx` | 1 | 1 |
| `client/src/components/admin/PathsStagesEditor.tsx` | 1 | 1 |
| `client/src/components/admin/RoleCcosEditor.tsx` | 1 | 1 |
| `client/src/components/admin/SubmissionDesk.tsx` | 1 | 1 |
| `client/src/components/admin/pages/PagesEditor.tsx` | 1 | 1 |
| `client/src/components/admin/pages/VisitProgramEditor.tsx` | 1 | 1 |
| `client/src/components/HousingAdminPanel.tsx` | 0 | 2 |
| `client/src/components/admin/HyphaModulePanel.tsx` | 0 | 2 |
| `client/src/components/admin/NeedsPanel.tsx` | 0 | 2 |
| `client/src/components/admin/OrgAccountsPanel.tsx` | 0 | 2 |
| `client/src/components/admin/SeraLinkPanel.tsx` | 0 | 2 |
| `client/src/components/admin/VillagePresetsEditor.tsx` | 0 | 2 |
| `client/src/components/admin/VocabularyPanel.tsx` | 0 | 2 |
| `client/src/components/admin/VotingWeightsPanel.tsx` | 0 | 2 |
| `client/src/components/admin/AgentsPanel.tsx` | 1 | 0 |
| `client/src/components/admin/ClosingPolicyEditor.tsx` | 1 | 0 |
| `client/src/components/admin/GlossaryPanel.tsx` | 1 | 0 |
| `client/src/components/admin/InvoluntaryExitDialog.tsx` | 1 | 0 |
| `client/src/components/admin/ProfileImport.tsx` | 1 | 0 |
| `client/src/components/admin/PurposeStatementPanel.tsx` | 1 | 0 |
| `client/src/components/admin/QuestSafetyEditor.tsx` | 1 | 0 |
| `client/src/components/admin/RitesConfigPanel.tsx` | 1 | 0 |
| `client/src/components/admin/RoleHandoverEditor.tsx` | 1 | 0 |
| `client/src/components/admin/SubmissionHandling.tsx` | 1 | 0 |
| `client/src/components/admin/TermsWordsEditor.tsx` | 1 | 0 |
| `client/src/components/admin/TokenMeaningField.tsx` | 1 | 0 |
| `client/src/components/admin/exitPolicyEditing.tsx` | 1 | 0 |
| `client/src/components/myMoon/InvoicesDesk.tsx` | 1 | 0 |
| `client/src/components/ui/textarea.tsx` | 1 | 0 |
| `client/src/components/admin/AgreementDocumentUpload.tsx` | 0 | 1 |
| `client/src/components/admin/AiAgentsApprovalPanel.tsx` | 0 | 1 |
| `client/src/components/admin/BrandTextField.tsx` | 0 | 1 |
| `client/src/components/admin/CashPayoutsTab.tsx` | 0 | 1 |
| `client/src/components/admin/InvitationRequests.tsx` | 0 | 1 |
| `client/src/components/admin/MintDesk.tsx` | 0 | 1 |
| `client/src/components/admin/ModuleMenuFields.tsx` | 0 | 1 |
| `client/src/components/admin/OpenProposalsPanel.tsx` | 0 | 1 |
| `client/src/components/admin/PathArtFocusField.tsx` | 0 | 1 |
| `client/src/components/admin/PlayerCard.tsx` | 0 | 1 |
| `client/src/components/admin/RelationsEditor.tsx` | 0 | 1 |
| `client/src/components/admin/SeasonTimezoneField.tsx` | 0 | 1 |
| `client/src/components/admin/SigningKeyCard.tsx` | 0 | 1 |
| `client/src/components/admin/VillageTokensWordField.tsx` | 0 | 1 |
| `client/src/components/admin/comms/CommsSentMail.tsx` | 0 | 1 |
| `client/src/components/admin/comms/CommsSetupEditors.tsx` | 0 | 1 |
| `client/src/components/admin/garden/placeNames.tsx` | 0 | 1 |
| `client/src/components/admin/moonReview/RhythmEditor.tsx` | 0 | 1 |
| `client/src/components/admin/search/AdminSearch.tsx` | 0 | 1 |
| `client/src/components/power/SeatSomebody.tsx` | 0 | 1 |
| `client/src/components/ui/input.tsx` | 0 | 1 |
| `client/src/components/yourList/PersonalListsPanel.tsx` | 0 | 1 |
| `client/src/pages/AdminReview.tsx` | 0 | 1 |
