/**
 * THE LIBRARY'S OWN WORDS, each in both forms (design LIBRARY.md 2.15 and 2.16; lanes VOICE.md).
 *
 * Warm and plain is the default; brief and quiet is the person's own toggle (the garden's speaking dial, read through
 * `useGuideSpeaking`). Each pair is written side by side, and each form is its own message with its own translation.
 * The guide is named by what it is ("the guide"): a village names its own guide, and these lines are every village's.
 *
 * A hook, never a table of `msg` descriptors: the English precompile skips a module that does not import the lingui
 * runtime, and the build then stops.
 */
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { useGuideSpeaking } from "@/components/admin/garden";
import type { LookPart } from "./place";

export function useLibraryWords() {
  const { t } = useLingui();
  const { quiet } = useGuideSpeaking();
  const say = (full: string, brief: string) => (quiet ? brief : full);

  return {
    quiet,
    find: {
      label: t({ message: "Find words", context: "library, the find field's label" }),
      placeholder: say(
        t({ message: "Type what you see on the page", context: "library, the find field's placeholder" }),
        t({ message: "What you see", context: "library, the find field's placeholder, brief" }),
      ),
      shelves: t({ message: "Shelves", context: "library rail, the jump links to each shelf" }),
      changesHeading: t({ message: "What changes when you save", context: "library rail, heading" }),
      changesLine: t({ message: "Every change here goes live on its page at once, and says so before you save.", context: "library rail, what a save does" }),
      results: (n: number, words: string) =>
        say(
          t({ message: plural(n, { one: `# place says "${words}".`, other: `# places say "${words}".` }), context: "library find, how many results" }),
          t({ message: plural(n, { one: "# match.", other: "# matches." }), context: "library find, how many results, brief" }),
        ),
      nothing: (words: string) =>
        say(
          t({ message: `Nothing the village can change says "${words}". It may be the platform's own wording, which changes with a platform update. Ask the guide where it comes from.`, context: "library find, nothing found" }),
          t({ message: "Not the village's words.", context: "library find, nothing found, brief" }),
        ),
      scope: say(
        t({ message: "Find searches every word of the village's pages today. The nouns, the menu, the notices and the documents join it next.", context: "library find, what it searches so far" }),
        t({ message: "Searches page words for now.", context: "library find, what it searches so far, brief" }),
      ),
      notSearched: (names: string) =>
        say(
          t({ message: `Some of the village's words didn't load: ${names}. Find did not search them. Try again.`, context: "library find, some reads failed" }),
          t({ message: `${names} didn't load. Retry.`, context: "library find, some reads failed, brief" }),
        ),
      investorPage: t({ message: "the investor page", context: "library find, the page whose spec the server keeps" }),
      open: t({ message: "Open", context: "library find, opens one result's card" }),
      close: t({ message: "Close", context: "library find, closes one result's card" }),
    },
    page: {
      heading: say(t({ message: "The village's words", context: "library, the page heading" }), t({ message: "Words", context: "library, the page heading, brief" })),
      lede: say(
        t({ message: "Every word the village says about itself, in one place. Find any line by typing what you see, change it in place, and put it back with one press.", context: "library, the page lede" }),
        t({ message: "Find, change, put back.", context: "library, the page lede, brief" }),
      ),
      loading: say(t({ message: "Reading the village's words.", context: "library, loading" }), t({ message: "Reading.", context: "library, loading, brief" })),
      failed: say(
        t({ message: "The village's words didn't load. Reload to try again.", context: "library, every read failed" }),
        t({ message: "Words didn't load. Retry.", context: "library, every read failed, brief" }),
      ),
      retry: say(t({ message: "Try again", context: "library, retry button" }), t({ message: "Retry", context: "library, retry button, brief" })),
      refused: say(
        t({ message: "Opens to people who hold the village's story. Ask whoever looks after its words to pass it on to you.", context: "library, the words read was refused" }),
        t({ message: "Opens to story holders.", context: "library, the words read was refused, brief" }),
      ),
    },
    card: {
      chip: t({ message: "Page words", context: "library word card, the kind chip" }),
      shows: (page: string, where: string) => t({ message: `Shows on the ${page} page: ${where}`, context: "library word card, where members see it" }),
      seeIt: say(t({ message: "See it on the page", context: "library word card, opens the page" }), t({ message: "See it", context: "library word card, opens the page, brief" })),
      platform: say(t({ message: "The platform's words", context: "library word card, heading" }), t({ message: "Platform's", context: "library word card, heading, brief" })),
      village: say(t({ message: "The village's words", context: "library word card, the box's label" }), t({ message: "Yours", context: "library word card, the box's label, brief" })),
      noPlatform: t({ message: "The platform has no words of its own for this row.", context: "library word card, a list row the platform has no default for" }),
      count: (n: number, max: number) => t({ message: `${n} of ${max}`, context: "library word card, the length against its limit" }),
      draftBack: t({ message: "Your unsaved words are back in the box. Nothing is saved until you save them.", context: "library word card, a kept draft came back" }),
      own: t({ message: "The village has its own words here.", context: "library word card, standing" }),
      platformsNow: t({ message: "These are still the platform's words.", context: "library word card, standing" }),
      notRecorded: say(
        t({ message: "Who changed these words is not recorded yet.", context: "library word card, who changed it" }),
        t({ message: "Not recorded yet.", context: "library word card, who changed it, brief" }),
      ),
      hidden: t({ message: "This section is switched off on its page, so nobody reads these words now.", context: "library word card, the section is hidden" }),
      inList: (list: string, row: string) => t({ message: `In ${list}, ${row}`, context: "library word card, a list cell's place" }),
      does: (page: string) => t({ message: `Saving puts these words on the ${page} page at once. The platform's words can be put back with one press.`, context: "library word card, what Save does" }),
      told: (page: string) => t({ message: `Nobody is told. Everyone who opens the ${page} page reads the new words.`, context: "library word card, who is told on Save" }),
      line: (page: string) =>
        say(
          t({ message: `Live on the ${page} page at once. Nobody is told.`, context: "library word card, Save's one line" }),
          t({ message: `Live on ${page} at once.`, context: "library word card, Save's one line, brief" }),
        ),
      save: t({ message: "Save these words", context: "library word card, the save button" }),
      saving: t({ message: "Saving.", context: "library word card, while saving" }),
      putBack: say(t({ message: "Put back the platform's words", context: "library word card, the put back button" }), t({ message: "Put back", context: "library word card, the put back button, brief" })),
      putBackList: (list: string) => t({ message: `Put back the platform's ${list}`, context: "library word card, put back a whole list" }),
      putBackListLine: (list: string) => t({ message: `A list goes back whole: every row of ${list} takes the platform's words again.`, context: "library word card, what putting back a list does" }),
      cancel: t({ message: "Cancel", context: "library word card, drops what was typed" }),
      saved: (page: string) =>
        say(t({ message: `Thanks. The ${page} page says it now.`, context: "library word card, after save" }), t({ message: `Saved. Live on ${page}.`, context: "library word card, after save, brief" })),
      putBackDone: (page: string) =>
        say(
          t({ message: `Thanks. The ${page} page has the platform's words again.`, context: "library word card, after put back" }),
          t({ message: "Put back.", context: "library word card, after put back, brief" }),
        ),
      undo: t({ message: "Undo", context: "library word card, undoes the put back" }),
      moved: say(
        t({ message: "These words changed since you opened them. Reload to see them, then make your change again.", context: "library word card, a save refused because the words moved" }),
        t({ message: "Changed meanwhile. Reload.", context: "library word card, a save refused because the words moved, brief" }),
      ),
      reload: t({ message: "Reload the words", context: "library word card, reload after a refused save" }),
      failed: t({ message: "The save didn't go through, so nothing changed.", context: "library word card, a save failed with no words from the server" }),
    },
    look: {
      heading: t({ message: "Look and names", context: "library, look and names: the page heading" }),
      lede: say(
        t({ message: "How the village looks, and what it calls things. Open one, change it, and save it there. A change shows to everyone as soon as it is saved.", context: "library, look and names: the page lede" }),
        t({ message: "Open one to change it.", context: "library, look and names: the page lede, brief" }),
      ),
      all: t({ message: "All of look and names", context: "library, look and names: back to the list of parts" }),
      groups: {
        names: t({ message: "What things are called", context: "library, look and names: a group of parts" }),
        look: t({ message: "How it looks and sounds", context: "library, look and names: a group of parts" }),
      },
      opening: t({ message: "Opening.", context: "library, look and names: a part is on its way" }),
      failed: (name: string) => t({ message: `${name} didn't load. Nothing was changed.`, context: "library, look and names: a part did not load" }),
      parts: {
        name: { name: t({ message: "Name and contact", context: "library, look and names: a part" }), line: t({ message: "The village's name, tagline, website, contact email and currency", context: "library, look and names: what a part changes" }) },
        words: { name: t({ message: "Words for things", context: "library, look and names: a part" }), line: t({ message: "What you call a member, a circle, a role and the rest", context: "library, look and names: what a part changes" }) },
        menu: { name: t({ message: "Menu", context: "library, look and names: a part" }), line: t({ message: "Menu names, folders, what shows, and the phone's four tabs", context: "library, look and names: what a part changes" }) },
        notices: { name: t({ message: "Notices", context: "library, look and names: a part" }), line: t({ message: "The title and words of each notice a member gets", context: "library, look and names: what a part changes" }) },
        pictures: { name: t({ message: "Pictures and logo", context: "library, look and names: a part" }), line: t({ message: "The logo, the tab icon and the large picture on each page", context: "library, look and names: what a part changes" }) },
        colours: { name: t({ message: "Colours and style", context: "library, look and names: a part" }), line: t({ message: "The village's colour, its character and its shapes", context: "library, look and names: what a part changes" }) },
        fonts: { name: t({ message: "Fonts", context: "library, look and names: a part" }), line: t({ message: "The lettering of headings and text, or a font of your own", context: "library, look and names: what a part changes" }) },
        sounds: { name: t({ message: "Sounds", context: "library, look and names: a part" }), line: t({ message: "A short sound for each moment, and how loud", context: "library, look and names: what a part changes" }) },
        characters: { name: t({ message: "Characters", context: "library, look and names: a part" }), line: t({ message: "The characters a member picks from, their words and faces", context: "library, look and names: what a part changes" }) },
        pack: { name: t({ message: "Identity pack", context: "library, look and names: a part" }), line: t({ message: "How the village should be drawn, for whoever makes its art", context: "library, look and names: what a part changes" }) },
        guides: { name: t({ message: "How-to guides", context: "library, look and names: a part" }), line: t({ message: "The two PDFs members can download", context: "library, look and names: what a part changes" }) },
      } satisfies Record<LookPart, { name: string; line: string }>,
    },
    shelves: {
      words: {
        name: t({ message: "Words", context: "library shelf name" }),
        line: say(
          t({ message: "Everything a member reads that the village can change. Open one to see where it shows.", context: "library shelf, words" }),
          t({ message: "What members read.", context: "library shelf, words, brief" }),
        ),
        fact: (n: number) => t({ message: plural(n, { one: "# page word is the village's own.", other: "# page words are the village's own." }), context: "library shelf, words, how many are the village's" }),
      },
      languages: {
        name: t({ message: "Languages", context: "library shelf name" }),
        line: say(
          t({ message: "The languages the village offers. The switches live with the other dials, in the Greenhouse.", context: "library shelf, languages" }),
          t({ message: "Languages.", context: "library shelf, languages, brief" }),
        ),
        offer: t({ message: "Offer Español or not", context: "library shelf, door to the Spanish dial" }),
        defaultLanguage: t({ message: "The default language", context: "library shelf, door to the default language dial" }),
        adding: say(
          t({ message: "A new language is a platform update: its words are written once for every village. Once it is added, it arrives here with its own switch.", context: "library shelf, adding a language" }),
          t({ message: "New languages come with updates.", context: "library shelf, adding a language, brief" }),
        ),
        usted: say(t({ message: "Español here is written with usted, for every reader.", context: "library shelf, the Spanish house rule" }), t({ message: "Usted, for everyone.", context: "library shelf, the Spanish house rule, brief" })),
      },
      documents: {
        name: t({ message: "Documents", context: "library shelf name" }),
        line: say(
          t({ message: "What members sign and read as the village's own. Each one opens in the room that saves it today.", context: "library shelf, documents" }),
          t({ message: "Documents.", context: "library shelf, documents, brief" }),
        ),
        aligned: say(t({ message: "See who has aligned, in the register", context: "library shelf, door to the aligned register" }), t({ message: "Who has aligned", context: "library shelf, door to the aligned register, brief" })),
        conflict: t({ message: "The conflict agreement, on the governance page", context: "library shelf, door to the governance page" }),
      },
      pictures: {
        name: t({ message: "Pictures and look", context: "library shelf name" }),
        line: say(
          t({ message: "Every picture the village shows, its colours, fonts and sounds, and the characters members pick from.", context: "library shelf, pictures" }),
          t({ message: "Pictures.", context: "library shelf, pictures, brief" }),
        ),
      },
      brief: {
        name: t({ message: "What the guide is told", context: "library shelf name" }),
        line: say(
          t({ message: "What the guide reads about the village before it answers anyone. Read it, then correct it.", context: "library shelf, what the guide is told" }),
          t({ message: "What the guide reads.", context: "library shelf, what the guide is told, brief" }),
        ),
      },
      files: {
        name: t({ message: "Files", context: "library shelf name" }),
        line: say(
          t({ message: "Files kept for investors, and files nothing uses any more.", context: "library shelf, files" }),
          t({ message: "Files.", context: "library shelf, files, brief" }),
        ),
      },
    },
    rooms: {
      pages: t({ message: "Pages", context: "library room" }),
      "paths-stages": t({ message: "Paths and stages", context: "library room" }),
      team: t({ message: "Team page", context: "library room" }),
      faqs: t({ message: "FAQs", context: "library room" }),
      "work-with-us": t({ message: "Work with us", context: "library room" }),
      "investor-summary": t({ message: "Investor summary", context: "library room" }),
      "menu-use": t({ message: "How the menu is used", context: "library room" }),
      covenant: t({ message: "The Love Letter's own words", context: "library room, the covenant tab" }),
      confidentiality: t({ message: "Confidentiality agreement", context: "library room" }),
      legal: t({ message: "Legal notices", context: "library room" }),
      money: t({ message: "Money claims", context: "library room" }),
      "training-modules": t({ message: "Training modules", context: "library room" }),
      brain: t({ message: "Village brain", context: "library room" }),
      "investor-vault": t({ message: "Investor vault", context: "library room" }),
      "uploaded-files": t({ message: "Files nothing uses", context: "library room, the uploaded files tab" }),
    } as Record<string, string>,
  };
}

export type LibraryWords = ReturnType<typeof useLibraryWords>;
