/**
 * THE STAGE'S OWN WORDS, each in both forms (design STAGE.md, 2.15 and 2.18; lanes VOICE.md).
 *
 * Warm and plain is the default; brief and quiet is the person's own toggle (the garden's speaking dial). Each pair
 * sits side by side so a reader sees what the toggle changes. A hook, never a table of `msg` descriptors: the English
 * precompile skips a module that does not import the lingui runtime (the frame lane's trap of 27 Nov 2026).
 */
import { useLingui } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { useGuideSpeaking } from "@/components/admin/garden";
import type { BrochurePath } from "@shared/brochure";

/** A story page with a switch of its own: every story page but the board's (shared/brochure.ts SWITCHABLE_PAGES). */
type SwitchablePage = Exclude<BrochurePath, "/project-history">;

export function useStageWords() {
  const { t } = useLingui();
  const { quiet } = useGuideSpeaking();
  const say = (full: string, brief: string) => (quiet ? brief : full);

  return {
    quiet,
    face: {
      eyebrow: t({ message: "How we appear", context: "stage, the view's eyebrow" }),
      heading: say(t({ message: "How the village appears", context: "stage, how we appear, heading" }), t({ message: "How we appear", context: "stage, how we appear, heading, brief" })),
      numbers: t({ message: "What we show in numbers", context: "stage, the milestones visitors read" }),
      progressLine: say(
        t({ message: "What has been built and what is still ahead. Visitors read it on your home page while your story pages show.", context: "stage, build progress lede" }),
        t({ message: "On your home page.", context: "stage, build progress lede, brief" }),
      ),
      openProgress: t({ message: "Open Build progress", context: "stage, the door to the milestones room" }),
    },
    board: {
      eyebrow: t({ message: "The team's working page", context: "stage, the board's eyebrow" }),
      name: t({ message: "The Village board", context: "stage, the board's name" }),
      intro: t({ message: "Intro line", context: "stage, the plan's intro line while it is edited" }),
      count: (c: number, total: number, d: number) =>
        say(
          t({ message: `${c} of ${total} items confirmed. ${d} more delivered and waiting on a confirmation.`, context: "stage, the board's count in place of its meter" }),
          t({ message: `${c} of ${total} confirmed. ${d} waiting.`, context: "stage, the board's count, brief" }),
        ),
      road: t({ message: "What is left before launch: Journey to Launch", context: "stage, the board's door to the road" }),
      tilesLabel: t({ message: "Parts of the board", context: "stage, the board's tiles" }),
      tiles: {
        timeline: t({ message: "The plan", context: "stage, board tile" }),
        kanban: t({ message: "Kanban", context: "stage, board tile" }),
        decisions: t({ message: "Decisions", context: "stage, board tile" }),
        discussion: t({ message: "Discussion", context: "stage, board tile" }),
        documents: t({ message: "Working documents", context: "stage, board tile" }),
        economics: t({ message: "Village economics", context: "stage, board tile" }),
        links: t({ message: "Quick links", context: "stage, board tile" }),
        progress: t({ message: "Build progress", context: "stage, board tile" }),
      },
      sources: {
        plan: say(t({ message: "From the plan the team keeps here. Saved for every admin.", context: "stage, board tile source" }), t({ message: "The plan. Every admin.", context: "stage, board tile source, brief" })),
        kanban: say(t({ message: "Cards the team has picked up. Saved for every admin.", context: "stage, board tile source" }), t({ message: "Cards. Every admin.", context: "stage, board tile source, brief" })),
        decisions: say(t({ message: "Decisions the team records here. The village's own votes are on the Decisions page.", context: "stage, board tile source" }), t({ message: "The team's decisions.", context: "stage, board tile source, brief" })),
        discussion: say(t({ message: "Kept in this browser only. Nobody else on the team sees these.", context: "stage, board tile source" }), t({ message: "This browser only.", context: "stage, board tile source, brief" })),
        documents: say(t({ message: "Links the team works from, shown only to admins.", context: "stage, board tile source" }), t({ message: "Admins only.", context: "stage, board tile source, brief" })),
        economics: say(t({ message: "What comes in, goes out and is held. Kept here until the Store holds it.", context: "stage, board tile source" }), t({ message: "Money in and out.", context: "stage, board tile source, brief" })),
        links: say(t({ message: "Doors to the public pages, each in a new tab.", context: "stage, board tile source" }), t({ message: "Public pages.", context: "stage, board tile source, brief" })),
        progress: say(t({ message: "What visitors read on your home page while the story pages show.", context: "stage, board tile source" }), t({ message: "On your home page.", context: "stage, board tile source, brief" })),
      },
      open: (n: number) => t({ message: plural(n, { one: "# open", other: "# open" }), context: "stage, a tile's open count" }),
      links: (n: number) => t({ message: plural(n, { one: "# link", other: "# links" }), context: "stage, the documents tile's count" }),
      villageDecisions: t({ message: "The village's decisions", context: "stage, door to the village's own votes" }),
      documents: {
        note: (name: string) => t({ message: `Sheets, docs and boards this team works from. They are stored with the rest of the board and shown only to whoever is signed in as ${name}.`, context: "stage, working documents note" }),
        none: t({ message: "No documents yet. Add the first one.", context: "stage, working documents empty" }),
        edit: t({ message: "Edit links", context: "stage, working documents" }),
        add: t({ message: "Add the documents this team works from", context: "stage, working documents" }),
        what: t({ message: "What it is", context: "stage, working documents, a link's name" }),
        addressHint: t({ message: "https://", context: "stage, working documents, a link's address" }),
        nameFor: (i: number) => t({ message: `Name for link ${i}`, context: "stage, working documents" }),
        addressFor: (i: number) => t({ message: `Web address for link ${i}`, context: "stage, working documents" }),
        remove: t({ message: "Remove", context: "stage, working documents" }),
        addRow: t({ message: "Add a link", context: "stage, working documents" }),
        save: t({ message: "Save links", context: "stage, working documents" }),
        cancel: t({ message: "Cancel", context: "stage, working documents" }),
      },
    },
    story: {
      reading: say(t({ message: "Reading how the village appears.", context: "stage, loading" }), t({ message: "Reading.", context: "stage, loading, brief" })),
      failed: say(
        t({ message: "Where your story pages stand didn't load. Reload to try again.", context: "stage, the switches did not load" }),
        t({ message: "Story switches didn't load. Retry.", context: "stage, the switches did not load, brief" }),
      ),
      off: say(
        t({ message: "Your story pages are off. Visitors see the welcome page at your front door, and no story page answers.", context: "stage, the story line while the story pages are off" }),
        t({ message: "Story pages off.", context: "stage, the story line, brief" }),
      ),
      offOwn: (names: string) =>
        say(
          t({ message: `Your story pages are off as a whole. Visitors see the welcome page at your front door. Open to them on their own: ${names}.`, context: "stage, the story line while the story pages are off and a page is shown on its own" }),
          t({ message: `Story pages off. Open on their own: ${names}.`, context: "stage, the story line while a page is shown on its own, brief" }),
        ),
      on: (n: number) =>
        say(
          t({ message: `Your story pages are showing. Visitors see your home page and the ${n} pages listed here.`, context: "stage, the story line while the story pages show" }),
          t({ message: `Story pages showing: ${n}.`, context: "stage, the story line, brief" }),
        ),
      library: t({ message: "Change it in the Library", context: "stage, the door to the Pages tab" }),
      show: t({ message: "Show the story pages", context: "stage, the master switch" }),
      hide: t({ message: "Hide the story pages", context: "stage, the master switch" }),
      hideLine: say(
        t({ message: "Hiding them sends visitors to the welcome page. Every story page answers not found, and its links leave the menu and footer. Your words are kept.", context: "stage, what hiding the story pages does" }),
        t({ message: "Visitors get the welcome page. Words kept.", context: "stage, what hiding the story pages does, brief" }),
      ),
      hideLineOwn: (names: string) =>
        say(
          t({ message: `Hiding them sends visitors to the welcome page. Every other story page answers not found, and its links leave the menu and footer. Open to visitors on their own: ${names}. Your words are kept.`, context: "stage, what hiding the story pages does while a page is shown on its own" }),
          t({ message: `Visitors get the welcome page. ${names} stays open on its own. Words kept.`, context: "stage, what hiding the story pages does while a page is shown on its own, brief" }),
        ),
      hideOneLineOwn: (names: string) => t({ message: `Visitors get the welcome page, and every other story page answers not found. Open to visitors on their own: ${names}. Your words are kept.`, context: "stage, hiding the story pages while a page is shown on its own, in one line" }),
      hideOneLine: t({ message: "Visitors get the welcome page, and every story page answers not found. Your words are kept.", context: "stage, hiding the story pages, in one line" }),
      hideTold: t({ message: "Nobody is sent a message. Visitors meet the change on their next visit.", context: "stage, who is told when the story pages hide" }),
      shown: (n: number) =>
        say(
          t({ message: `Thanks. Your story pages are showing. Visitors now open your home page and ${n} more.`, context: "stage, after showing the story pages" }),
          t({ message: `Showing. Home and ${n} more.`, context: "stage, after showing the story pages, brief" }),
        ),
      hidden: say(
        t({ message: "Thanks. Your story pages are hidden. Visitors see the welcome page.", context: "stage, after hiding the story pages" }),
        t({ message: "Hidden. Welcome page.", context: "stage, after hiding the story pages, brief" }),
      ),
      refused: (text: string) =>
        say(
          t({ message: `That switch didn't save: ${text} It is back where it was.`, context: "stage, a switch the server refused" }),
          t({ message: "Didn't save. Back as it was.", context: "stage, a switch the server refused, brief" }),
        ),
      fallback: t({ message: "The server did not say why.", context: "stage, a refusal with no sentence" }),
      ask: {
        title: t({ message: "Show the story pages to everyone?", context: "stage, the ask before showing the story pages" }),
        lead: t({ message: "Anyone on the internet can then open:", context: "stage, the ask before showing the story pages" }),
        home: t({ message: "Your home page, in place of the welcome page, with Build progress on it", context: "stage, the ask: the front door" }),
        board: t({ message: "The Village board's own address. A visitor who opens it meets only its sign-in door; your team reaches the board there and in the menu", context: "stage, the ask: the board's address" }),
        menus: t({ message: "Each gets its place in the menu and the footer, a line in the list search engines read, and a share card. Find anything offers them again.", context: "stage, the ask: what comes with each page" }),
        gate: t({ message: "The investor page shows only its welcome and form until you let someone in.", context: "stage, the ask: the investor gate is on" }),
        stayHidden: (n: number, names: string) => t({ message: plural(n, { one: `# page stays hidden by its own switch: ${names}.`, other: `# pages stay hidden by their own switch: ${names}.` }), context: "stage, the ask: pages off on their own" }),
        told: [
          t({ message: "Nobody is sent a message.", context: "stage, the ask: who is told" }),
          t({ message: "Anyone who opens these addresses, and the search engines that read your list of pages.", context: "stage, the ask: who is told" }),
        ],
        yes: t({ message: "Yes, show them to everyone", context: "stage, the ask's yes" }),
        no: t({ message: "Not yet", context: "stage, the ask's no" }),
      },
    },
    list: {
      eyebrow: t({ message: "What shows, and to whom", context: "stage, the list of public pages" }),
      heading: t({ message: "What a visitor can open", context: "stage, the list of public pages" }),
      frontDoor: t({ message: "The front door", context: "stage, the first row of the list" }),
      arriveHome: t({ message: "Visitors arrive at your home page.", context: "stage, the front door row" }),
      arriveWelcome: t({ message: "Visitors arrive at the welcome page.", context: "stage, the front door row" }),
      library: t({ message: "Change the words in the Library", context: "stage, door to the Pages tab" }),
      showing: t({ message: "Showing", context: "stage, a page's state" }),
      hidden: t({ message: "Hidden", context: "stage, a page's state" }),
      offRest: t({ message: "Off with the rest", context: "stage, a page's state" }),
      meaningOff: say(
        t({ message: "Your story pages are off as a whole, so visitors see none of the pages below while they stay off. Each page's own switch sets whether it shows when they come on. A page you show to visitors on its own opens to them at once.", context: "stage, what the list means while the story pages are off" }),
        t({ message: "All off now, except a page you show on its own. Each switch sets what shows when they come on.", context: "stage, what the list means while the story pages are off, brief" }),
      ),
      meaningOffOwn: say(
        t({ message: "Your story pages are off as a whole, so visitors see none of the pages below except the ones marked Showing to visitors, which you opened to them on their own. Each page's own switch sets whether it shows when they come on.", context: "stage, what the list means while the story pages are off and a page is shown on its own" }),
        t({ message: "All off now, except pages marked Showing to visitors. Each switch sets what shows when they come on.", context: "stage, what the list means while a page is shown on its own, brief" }),
      ),
      meaningOn: say(
        t({ message: "Anyone can open a page marked Showing. Hiding one takes it out of the menu and footer, buttons to it on your other pages go, and its address answers not found. Your words are kept. Showing one asks first.", context: "stage, what the list means while the story pages show" }),
        t({ message: "Showing: open to all. Hiding takes a page out; words kept.", context: "stage, what the list means while the story pages show, brief" }),
      ),
      showingVisitors: t({ message: "Showing to visitors", context: "stage, the Love Letter opened while the rest are off" }),
      includeLater: t({ message: "Show it when they come on", context: "stage, one page's switch while the story pages are off" }),
      leaveOutLater: t({ message: "Leave it out when they come on", context: "stage, one page's switch while the story pages are off" }),
      nowLater: (name: string) => t({ message: `Thanks. ${name} will show when your story pages come on.`, context: "stage, after one page's switch while the story pages are off" }),
      showPage: t({ message: "Show this page", context: "stage, one page's switch" }),
      hidePage: t({ message: "Hide this page", context: "stage, one page's switch" }),
      letterQuestion: t({ message: "Members always read it. Show it to visitors too while your other story pages are off?", context: "stage, the Love Letter's visitor switch" }),
      letterShow: t({ message: "Show it to visitors", context: "stage, the Love Letter's visitor switch" }),
      letterClose: t({ message: "Members only again", context: "stage, the Love Letter's visitor switch" }),
      nowShowing: (name: string) => t({ message: `Thanks. ${name} is showing.`, context: "stage, after one page's switch" }),
      nowHidden: (name: string) => t({ message: `Thanks. ${name} is hidden.`, context: "stage, after one page's switch" }),
      ask: {
        page: (name: string) => t({ message: `Show ${name} to everyone?`, context: "stage, the ask before showing one page" }),
        pageLine: t({ message: "Anyone can open it, and it returns to the menu and the footer.", context: "stage, the ask before showing one page" }),
        letter: (name: string) => t({ message: `Show ${name} to visitors too?`, context: "stage, the ask before opening the Love Letter to visitors" }),
        letterLine: t({ message: "Anyone can then read the letter your members sign.", context: "stage, the ask before opening the Love Letter to visitors" }),
        letterTold: [
          t({ message: "Nobody is sent a message.", context: "stage, the ask: who is told" }),
          t({ message: "Anyone who opens the letter's address.", context: "stage, the Love Letter ask: who is told" }),
        ],
        yes: t({ message: "Yes, show it", context: "stage, the ask's yes" }),
        no: t({ message: "Not yet", context: "stage, the ask's no" }),
      },
    },
    milestones: {
      saves: t({ message: "Each change saves at once, as in Build progress, and shows on your home page while your story pages show.", context: "stage, the milestones under how we appear" }),
      saved: (title: string) => t({ message: `Thanks. ${title} is saved.`, context: "stage, after a milestone's status changed" }),
      failed: t({ message: "The milestones didn't load. Reload to try again.", context: "stage, the milestones did not load" }),
      none: t({ message: "No milestones yet. Add the first one in Build progress.", context: "stage, no milestones" }),
      status: {
        complete: t({ message: "Complete", context: "stage, where a milestone stands" }),
        "in-progress": t({ message: "In progress", context: "stage, where a milestone stands" }),
        upcoming: t({ message: "Planned", context: "stage, where a milestone stands" }),
        future: t({ message: "Future", context: "stage, where a milestone stands" }),
      },
    },
    visitor: {
      eyebrow: t({ message: "As a visitor", context: "stage, the visitor view's eyebrow" }),
      heading: t({ message: "What a visitor gets at each address", context: "stage, the visitor view" }),
      lede: say(
        t({ message: "What someone who is not signed in gets at each address now, by the same rule the server serves with.", context: "stage, the visitor view's lede" }),
        t({ message: "What a signed-out visitor gets, address by address.", context: "stage, the visitor view's lede, brief" }),
      ),
      notAFrame: t({ message: "Each link opens the page as you, signed in, so you may see more there than a visitor does. A drawing of the page signed out is not offered yet.", context: "stage, why the visitor view is a list" }),
      frontDoor: t({ message: "The front door", context: "stage, the visitor view's first row" }),
      home: t({ message: "your home page", context: "stage, the visitor view: what the front door shows" }),
      welcome: t({ message: "the welcome page", context: "stage, the visitor view: what the front door shows" }),
      opens: t({ message: "opens", context: "stage, the visitor view: a page a visitor can open" }),
      notFound: t({ message: "not found", context: "stage, the visitor view: a page a visitor cannot open" }),
      investorGated: t({ message: "a welcome and the interest form, until you let them in", context: "stage, the visitor view: the investor page with its gate on" }),
      boardDoor: t({ message: "its sign-in door only", context: "stage, the visitor view: the board's address" }),
      openAsYou: t({ message: "Open it as you", context: "stage, the visitor view's link" }),
      openNamed: (name: string) => t({ message: `Open ${name} as you, in a new tab`, context: "stage, the visitor view's link, read aloud" }),
    },
    investors: {
      eyebrow: t({ message: "The investor door", context: "stage, the investors view's eyebrow" }),
      heading: t({ message: "Who asked to read the investor page", context: "stage, the investors view" }),
      lede: say(
        t({ message: "Everyone who asked to read the investor page, in the order they asked. Nobody here is scored, ranked or counted.", context: "stage, the investors view's lede" }),
        t({ message: "In the order they asked.", context: "stage, the investors view's lede, brief" }),
      ),
      gateOn: t({ message: "The investor page is kept for the people you let in. Others see a welcome and the interest form. Its dial is set in the Greenhouse.", context: "stage, the investor gate on" }),
      gateOff: t({ message: "The investor page is open to everyone who can reach it. Its gate is off. Its dial is set in the Greenhouse.", context: "stage, the investor gate off" }),
      unreachable: t({ message: "Nobody can open the investor page right now, the people you let in included, because it is hidden with your story pages.", context: "stage, the investor page hidden" }),
      quiet: t({ message: "The Stage is quiet. No investor is asking to come in.", context: "stage, nobody asking" }),
      noKeys: t({ message: "Nobody holds a key to the investor page yet.", context: "stage, nobody let in" }),
      readFromAnswers: t({ message: "Read from the answers you accepted.", context: "stage, where the key holders are read from" }),
      readFromKeys: t({ message: "Read from the keys themselves.", context: "stage, where the key holders are read from" }),
      keyClosedNote: t({ message: "Their answer still says yes, and their key is closed. To let them in again, move the answer to no on the desk, then let them in here.", context: "stage, an accepted investor whose key was closed" }),
      keysAloneNote: t({ message: "These keys have no accepted answer behind them, for example because the answer was deleted.", context: "stage, keys with no answer" }),
      keyAloneName: (who: string, day: string) => t({ message: `${who}, let in on ${day}`, context: "stage, a key with no answer: who holds it and since when" }),
      keyAloneAccount: t({ message: "A member account", context: "stage, a key with no answer whose member has no name" }),
      refused: t({ message: "The investor answers open to admins. Ask an admin to let someone in.", context: "stage, the investor list refused" }),
      failed: t({ message: "The investor answers didn't load. Reload to try again.", context: "stage, the investor list failed" }),
      didNotSave: t({ message: "The server did not say why.", context: "stage, a refused decision with no sentence" }),
      groups: {
        asking: t({ message: "Asking to come in", context: "stage, an investors group" }),
        holding: t({ message: "Holding a key", context: "stage, an investors group" }),
        acceptedNobody: t({ message: "Accepted, with nobody to let in", context: "stage, an investors group" }),
        declined: t({ message: "Answered no", context: "stage, an investors group" }),
        keyClosed: t({ message: "Accepted, with the key since closed", context: "stage, an investors group" }),
        keysAlone: t({ message: "Holding a key with no answer behind it", context: "stage, an investors group" }),
      },
      byAccount: t({ message: "by their account,", context: "stage, how an investor reached the village" }),
      byProven: t({ message: "from an address the entrance proved,", context: "stage, how an investor reached the village" }),
      byUnproven: t({ message: "from an address nobody proved,", context: "stage, how an investor reached the village" }),
      asked: (day: string) => t({ message: `asked on ${day}`, context: "stage, when an investor asked" }),
      readAnswers: t({ message: "Read their answers", context: "stage, opens an investor's answers" }),
      letInAct: t({ message: "Let them in", context: "stage, the act that opens the investor page to one person" }),
      unproven: t({ message: "This form came from an address nobody has proved, so letting it in would open the page to nobody. Ask them to confirm their email with the code, and send the form again.", context: "stage, an unproven investor answer" }),
      closeAct: (first: string) => t({ message: `Close the door for ${first}`, context: "stage, the act that takes a key back" }),
      closeDoes: t({ message: "They can no longer read the investor page. Letting them in again asks first.", context: "stage, what closing the door does" }),
      closeTold: t({ message: "Nobody is sent a message. They find the page closed on their next visit.", context: "stage, who is told when a door closes" }),
      letIn: (name: string) => t({ message: `Thanks. ${name} can read the investor page now.`, context: "stage, after letting someone in" }),
      closed: (name: string) => t({ message: `Thanks. The door is closed for ${name}.`, context: "stage, after closing the door" }),
      ask: {
        title: (name: string) => t({ message: `Let ${name} read the whole investor page?`, context: "stage, the ask before letting someone in" }),
        sees: t({ message: "They see its summary, terms and questions, and can ask for the packet.", context: "stage, the let in ask" }),
        how: (by: string) => t({ message: `They read it ${by}.`, context: "stage, the let in ask: how they are known" }),
        byAccount: t({ message: "signed in with their account", context: "stage, the let in ask" }),
        byProven: t({ message: "from the address the entrance proved", context: "stage, the let in ask" }),
        nothingElse: t({ message: "Nothing else opens: no account, no invitation, no email.", context: "stage, the let in ask" }),
        told: (first: string) => t({ message: `Nobody is sent a message. ${first} finds the whole page open on their next visit.`, context: "stage, the let in ask: who is told" }),
        yes: t({ message: "Yes, let them in", context: "stage, the let in ask's yes" }),
        no: t({ message: "Not yet", context: "stage, the ask's no" }),
      },
    },
    pageName: (path: string): string => {
      const names: Record<SwitchablePage, string> = {
        "/investor": t({ message: "Investor journey", context: "stage, a story page" }),
        "/steward": t({ message: "Steward journey", context: "stage, a story page" }),
        "/resident": t({ message: "Resident journey", context: "stage, a story page" }),
        "/prosperity": t({ message: "Prosperity journey", context: "stage, a story page" }),
        "/love-letter": t({ message: "Love Letter", context: "stage, a story page" }),
        "/visit": t({ message: "Visit", context: "stage, a story page" }),
        "/work-with-us": t({ message: "Work with us", context: "stage, a story page" }),
        "/opportunities": t({ message: "Business opportunities", context: "stage, a story page" }),
        "/housing": t({ message: "Housing", context: "stage, a story page" }),
        "/master-plan": t({ message: "Master plan", context: "stage, a story page" }),
        "/team": t({ message: "Team", context: "stage, a story page" }),
        "/how-we-create": t({ message: "How we create", context: "stage, a story page" }),
        "/good-neighbor": t({ message: "Good Neighbor", context: "stage, a story page" }),
        "/co-creators-guide": t({ message: "Co-creators guide", context: "stage, a story page" }),
        "/resident-rights": t({ message: "Resident rights", context: "stage, a story page" }),
        "/steward-rights": t({ message: "Steward rights", context: "stage, a story page" }),
      };
      return (names as Record<string, string>)[path] ?? path;
    },
  };
}

export type StageWords = ReturnType<typeof useStageWords>;
