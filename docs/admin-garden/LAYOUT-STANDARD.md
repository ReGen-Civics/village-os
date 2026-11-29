# The second pass: what changes after Rye's feedback (28 Nov 2026)

Rye saw the first before-and-after page. He likes the direction and asked for one more pass. His words are the first three items. The rest is the overseer's pass, built on the same three ideas: waste no space, keep the product's pictures, and keep the guide and Find within reach everywhere.

**Approved by Rye on 28 Nov, in full:** "Love what you would add, build it that way." Everything below is now the standard for every place and for the frame. A builder who cannot follow a line of it says so before building around it.

## His three rulings

1. **Module cards keep their pictures.** "I want the module cards from before to carry over with their images and summary text on the card."
2. **The grounds use the screen.** "not loving the grounds too much dead space on desktop, extend the grounds to be 2/3 the screen and have the Scarlet/agent and explore box be the other 1/3 so there is still the search and discuss with scarlet there for me to action on things across all admin or the village there to interact with."
3. **Dialogue boxes grow, and every text box takes voice.** "In all dialogue boxes with scarlet (or all of them in general) they need to expand with the text to a maximum of ~2/3 ... of the screen size (or section size if it's in a side section, etc) to grow and have easy scroll ... and all text boxes should also have the voice to text option across the whole site."

## The page skeleton, the same in every place (desktop, 1280 and wider)

- **Two thirds: the work.** The place's own page: a narrow rail on the left where the design has one (Find within the place, ways in, filters), then the reading column. No empty gutter beside it.
- **One third: the side panel, always there.** It holds two things, top to bottom:
  1. **Find anything**: one field that searches every admin page, setting, person and act, and the village itself. Results open in place. This is the "explore box".
  2. **Scarlet**: her greeting for this screen (what is true here, one or two lines), the conversation, and her composer pinned to the foot of the panel.
  The panel is the same width and in the same spot on the grounds and inside every place, so the eye never hunts for it. It can be folded to a thin strip with one press, and it remembers that per person.
- **On the grounds:** the map fills the two thirds, larger than today, with no band of empty green around it. Under the map, inside the same two thirds, one short "Needs you" strip: the first three things waiting, each a door that opens the exact item. The side panel takes the other third.
- **Phone:** one column. The side panel becomes a sheet that rises from a bar at the foot ("Ask Scarlet or find anything"); the place's main act sits in a thumb dock above it.

## The composer standard (every dialogue box, and every free-text box, site-wide)

- **It grows with the text.** One or two lines when empty. It grows line by line as the person types or speaks, up to about two thirds of the screen when it stands alone, and up to half of the panel or dialog when it sits inside one. Past that it scrolls inside itself, with the newest line kept in view. The conversation above it scrolls on its own and always keeps its half. (Corrected on 28 Nov to the figure Rye gave the coordinator directly; the first wording said two thirds of whatever holds it.)
- **One component, one owner.** The growing text box, its voice control, the guard that counts boxes that are not the shared one, and the site-wide sweep are built by the coordinator's lane on the branch `wt/text-box-standard`. The frame lane's kit and every place use that component and build none of their own.
- **Voice in every free-text box.** A small microphone at the field's corner. Press to talk, press again to stop. The words appear in the field as they are heard, and the person can edit them before anything is sent or saved. Speaking never sends, saves or submits by itself.
- **Where voice does not go:** passwords, codes, keys, card or bank fields, and number-only fields.
- **Large enough to read.** Text in a composer is never smaller than body text. The send control names what it does ("Ask Scarlet", "Send to 42 people now"), and is disabled while empty.
- **It keeps a draft.** What a person typed and did not send is still there when they come back to that place.

## Pictures and warmth carried in

- Where today's page shows a picture and a summary (module cards, role cards, people, quests, the Love Letter), the redesign keeps them on the card. A tile with a stand-in square is not acceptable.
- Each place's own painting sits small beside its name, so a working page still belongs to the map.
- People are shown with their face or initials wherever they are named in a list.

## Less to read, same honesty

- "What this does" and "Who is told" stay above every act that sends, moves value, lets someone in or cannot be undone, in full.
- For an everyday act that can be undone, the same facts are one line under the button, with "more" to open the full panel.
- The row of rooms is one line. The new views come first; the old tabs that have not been redrawn yet fold behind "More rooms" at the end of the row.

## One hand across nine places

- One shared set of pieces, built once by the frame lane and used by every place's builder: the page skeleton, the side panel, the composer, the "your move" card, the trail of stones, the slip, the consequence panel, the list row. A place's builder does not invent its own.
- The first five mock-ups each placed Scarlet somewhere different (right dock, left rail card, a narrow column). From this pass on she is always the right third.
