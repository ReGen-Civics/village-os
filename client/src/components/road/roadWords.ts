/**
 * THE ROAD'S WORDS, written to the voice sheet (version 3, 28 Nov 2026).
 *
 * Every line here is one of the sheet's kinds, and follows that kind's shape:
 *
 *   a stone's name and what it is for    a frame: clear, says what happens here
 *   a stone walked                       a finish: a few warm words, then what
 *                                        is now true, then what is left as a
 *                                        number
 *   the launch vote carried              the one great threshold: one line of
 *                                        ceremony, the same in every setting
 *   what holds the vote back, a state    the Ledger: plain and exact
 *   the road did not load                an alert: what failed, then what to do
 *
 * BRIEF AND QUIET. A person who asked for it gets the same facts in the fewest
 * words (`useGuideSpeaking`, the garden's speaking dial). Each line that has a
 * warm form is written as a pair, and `say` picks. The Ledger reads the same
 * in both, and so does the launch line.
 *
 * A FINISH NEVER PRAISES WORK NOBODY DID. A stone is walked when nothing on it
 * holds the vote back, and some stones ask nothing that blocks. Those say so
 * plainly. "Beautiful work." is kept for a stone that asked for something.
 *
 * Every string is inside the hook, through `t`, so the build compiles it and
 * Spanish follows from client/src/locales/es.d/road-stones.po.
 */
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useGuideSpeaking } from "@/components/admin/garden";
import type { RoadStoneId } from "@shared/roadStones";
import type { RoadItemState, RoadStone, RoadView } from "@shared/roadView";

export interface RoadWords {
  /** True when this person asked for brief and quiet. */
  quiet: boolean;
  /** A stone's name, as the plan gives it. */
  name(id: RoadStoneId): string;
  /** What the stone is for, in one sentence. */
  purpose(id: RoadStoneId): string;
  /** The line under a stone's name on the road: what holds the vote back there, as a number. */
  detail(stone: RoadStone, view: RoadView): string;
  /** The finish line of a walked stone, or the plain line of a stone that asked nothing. */
  finish(stone: RoadStone, view: RoadView, village: string): string;
  /** The one line of ceremony when the vote has carried. */
  begun(village: string): string;
  /** The founder's stance, said before the Game starts. */
  stance: string;
  /** The one thing to do now, for the guide's slot. */
  oneThing(view: RoadView): string;
  /** A state, in plain words. */
  state(state: RoadItemState): string;
  /** How many stones are left, as a sentence. */
  toGo(n: number): string;
}

export function useRoadWords(): RoadWords {
  const { t } = useLingui();
  const { quiet } = useGuideSpeaking();
  const say = (full: string, brief: string) => (quiet ? brief : full);

  const name = (id: RoadStoneId): string => {
    switch (id) {
      case "host":
        return t({ message: "Host", context: "road to launch, stone name" });
      case "claim":
        return t({ message: "Claim", context: "road to launch, stone name" });
      case "name":
        return t({ message: "Name it", context: "road to launch, stone name" });
      case "purpose":
        return t({ message: "Say what it is for", context: "road to launch, stone name" });
      case "modules":
        return t({ message: "Choose what runs", context: "road to launch, stone name" });
      case "agreements":
        return t({ message: "Agree how you decide and part", context: "road to launch, stone name" });
      case "people":
        return t({ message: "Bring your first people", context: "road to launch, stone name" });
      case "seating":
        return t({ message: "Seat the people", context: "road to launch, stone name" }); // voice-ok: the stone's name as the plan gives it, a verb
      case "connect":
        return t({ message: "Connect", context: "road to launch, stone name" });
      case "money":
        return t({ message: "Set the money", context: "road to launch, stone name" });
      case "honour":
        return t({ message: "Honour what came before", context: "road to launch, stone name" });
      case "rehearse":
        return t({ message: "Rehearse", context: "road to launch, stone name" });
      case "handover":
        return t({ message: "Hand over", context: "road to launch, stone name" });
      case "vote":
        return t({ message: "The vote", context: "road to launch, stone name" });
    }
  };

  const purpose = (id: RoadStoneId): string => {
    switch (id) {
      case "host":
        return t({ message: "Everything the hosting service holds for this village. Set it in one sitting, then restart once.", context: "road to launch, what a stone is for" });
      case "claim":
        return t({ message: "The first founder account. Claiming the village makes it, and the shared setup password is spent.", context: "road to launch, what a stone is for" });
      case "name":
        return t({ message: "The village's name, its token's name, its timezone, its currency and its look.", context: "road to launch, what a stone is for" });
      case "purpose":
        return t({ message: "What the village is for, the needs it means to meet, and the welcome a newcomer walks through.", context: "road to launch, what a stone is for" });
      case "modules":
        return t({ message: "The modules this village runs, its first season and its starter Quests.", context: "road to launch, what a stone is for" });
      case "agreements":
        return t({ message: "How the village decides, how someone leaves, what closing means, and where a conflict goes.", context: "road to launch, what a stone is for" });
      case "people":
        return t({ message: "The people the launch vote counts. Invite them, and see who is on the roll.", context: "road to launch, what a stone is for" });
      case "seating":
        return t({ message: "Who holds which role, and the terms for roles that pay.", context: "road to launch, what a stone is for" });
      case "connect":
        return t({ message: "The outside services the village talks to: email, the guide, sign-in and payments.", context: "road to launch, what a stone is for" });
      case "money":
        return t({ message: "The village's tokens, where the pool's token can go, and the cap on what one moon can issue.", context: "road to launch, what a stone is for" });
      case "honour":
        return t({ message: "What members gave before the Game began, recorded so the launch can honour it.", context: "road to launch, what a stone is for" });
      case "rehearse":
        return t({ message: "A practice run, a backup taken and restored once, and the village's own domain.", context: "road to launch, what a stone is for" });
      case "handover":
        return t({ message: "What the launch hands to the village, and who is put forward to hold it.", context: "road to launch, what a stone is for" });
      case "vote":
        return t({ message: "The vote that starts the Game. See every condition and what changes, then ask the founders.", context: "road to launch, what a stone is for" });
    }
  };

  /** What is now true of a walked stone that asked for something. Null for a stone that asked nothing that blocks. */
  const truth = (id: RoadStoneId, village: string): string | null => {
    switch (id) {
      case "host":
        return t({ message: `${village}'s host holds what the vote needs.`, context: "road to launch, what is true once the Host stone is walked" });
      case "claim":
        return t({ message: `${village} has a founder.`, context: "road to launch, what is true once the Claim stone is walked" });
      case "name":
        return t({ message: `${village} has its name and its timezone.`, context: "road to launch, what is true once the Name it stone is walked" });
      case "purpose":
        return t({ message: `${village} now says what it's for.`, context: "road to launch, what is true once the purpose stone is walked" });
      case "modules":
        return t({ message: `${village} has chosen what it runs, and its members can vote.`, context: "road to launch, what is true once the Choose what runs stone is walked" });
      case "agreements":
        return t({ message: `${village} has said how someone leaves and what closing means.`, context: "road to launch, what is true once the agreements stone is walked" });
      case "people":
        return t({ message: `${village} has the people its launch vote needs.`, context: "road to launch, what is true once the first people stone is walked" });
      case "connect":
        return t({ message: "Every connection the vote needs is made.", context: "road to launch, what is true once the Connect stone is walked" });
      case "money":
        return t({ message: `${village}'s token has somewhere to go, and its cap is decided.`, context: "road to launch, what is true once the money stone is walked" });
      case "rehearse":
        return t({ message: `${village} has taken a backup and restored it once.`, context: "road to launch, what is true once the Rehearse stone is walked" });
      case "seating":
      case "honour":
      case "handover":
      case "vote":
        return null;
    }
  };

  const toGo = (n: number): string =>
    t({
      message: plural(n, {
        0: "No stones to go.",
        1: "One stone to go.",
        2: "Two stones to go.",
        3: "Three stones to go.",
        4: "Four stones to go.",
        5: "Five stones to go.",
        6: "Six stones to go.",
        7: "Seven stones to go.",
        8: "Eight stones to go.",
        9: "Nine stones to go.",
        10: "Ten stones to go.",
        11: "Eleven stones to go.",
        12: "Twelve stones to go.",
        13: "Thirteen stones to go.",
        other: "# stones to go.",
      }),
      context: "road to launch, how many stones are left",
    });

  const begun = (village: string): string => t({ message: `The Game has begun. Happy birthday, ${village}.`, context: "road to launch, the launch vote has carried" });

  /** A stone asked for something when a blocking launch row or a blocking fact sits on it. */
  const asked = (stone: RoadStone): boolean => stone.items.some((it) => it.source === "launch" && it.weight === "blocking") || stone.conditions.some((c) => c.blocks);

  const finish = (stone: RoadStone, view: RoadView, village: string): string => {
    if (stone.id === "vote") return begun(village);
    const left = toGo(view.total - view.walked);
    const now = asked(stone) ? truth(stone.id, village) : null;
    if (now === null) return t({ message: "Nothing on this stone holds the vote back.", context: "road to launch, a stone that asks nothing that blocks" });
    return say(`${t({ message: "Beautiful work.", context: "road to launch, the warm words of a finish" })} ${now} ${left}`, `${now} ${left}`);
  };

  const detail = (stone: RoadStone, view: RoadView): string => {
    if (stone.id === "vote") {
      if (view.vote.carried) return t({ message: "Carried.", context: "road to launch, the vote stone once the vote carried" });
      if (view.vote.open) return t({ message: "The vote is open.", context: "road to launch, the vote stone while the vote is open" });
      if (view.vote.canOpen) return t({ message: "Every condition is met. A founder can open it.", context: "road to launch, the vote stone when it can be opened" });
      return t({ message: "Opens when nothing on the road holds it back.", context: "road to launch, the vote stone before it can be opened" });
    }
    const n = stone.blocking;
    if (n > 0) return t({ message: plural(n, { one: "# thing here holds the vote back.", other: "# things here hold the vote back." }), context: "road to launch, under a stone's name" });
    const r = stone.recommended;
    if (r > 0) return t({ message: plural(r, { one: "Walked. # recommended thing is still open.", other: "Walked. # recommended things are still open." }), context: "road to launch, under a walked stone's name" });
    return "";
  };

  const stance = say(
    t({ message: "Tonight this is yours to set. Once the Game starts it belongs to the village, and only a village vote can change it.", context: "road to launch, the founder's stance before the Game starts" }),
    t({ message: "Yours to set until the Game starts. After that, only a village vote changes it.", context: "road to launch, the founder's stance before the Game starts, brief" }),
  );

  const oneThing = (view: RoadView): string => {
    if (view.vote.carried) return t({ message: "Every stone is walked. The road is now the record of how the Game began.", context: "road to launch, the guide's one thing once the vote carried" });
    const stone = view.stones.find((s) => s.id === view.current);
    if (!stone) return "";
    const stoneName = name(stone.id);
    if (stone.id === "vote") {
      if (view.vote.open) return say(t({ message: "The launch vote is open. The founders are answering it now.", context: "road to launch, the guide's one thing while the vote is open" }), t({ message: "The launch vote is open.", context: "road to launch, the guide's one thing while the vote is open, brief" }));
      return say(
        t({ message: "Every stone before the vote is walked. Read what changes when it carries, then open it when the founders are ready.", context: "road to launch, the guide's one thing when the vote can be opened" }),
        t({ message: "The vote can be opened.", context: "road to launch, the guide's one thing when the vote can be opened, brief" }),
      );
    }
    const n = stone.blocking;
    // A stone may wait for an answer that never holds the vote back: what people gave before, or a founder's own signature.
    if (n === 0) return t({ message: `Next is ${stoneName}. Something there is still open, and it does not hold the vote back.`, context: "road to launch, the guide's one thing: a stone that is open and holds nothing back" });
    return say(
      t({ message: plural(n, { one: `Next is ${stoneName}. # thing there holds the vote back.`, other: `Next is ${stoneName}. # things there hold the vote back.` }), context: "road to launch, the guide's one thing: the stone to stand on" }),
      t({ message: plural(n, { one: `${stoneName}: # open.`, other: `${stoneName}: # open.` }), context: "road to launch, the guide's one thing: the stone to stand on, brief" }),
    );
  };

  const state = (s: RoadItemState): string => {
    switch (s) {
      case "done":
        return t({ message: "Done", context: "road to launch, an item's state" });
      case "declined":
        return t({ message: "Declined, on the record", context: "road to launch, an item's state" });
      case "carried":
        return t({ message: "The vote carries it", context: "road to launch, an item's state" });
      case "partly":
        return t({ message: "Partly done", context: "road to launch, an item's state" });
      case "planted":
        return t({ message: "Planted, not proven", context: "road to launch, an item's state" });
      case "open":
        return t({ message: "Open", context: "road to launch, an item's state" });
      case "unknown":
        return t({ message: "Not knowable here", context: "road to launch, an item's state" });
      case "door":
        return t({ message: "Opens here", context: "road to launch, an item's state" });
    }
  };

  return { quiet, name, purpose, detail, finish, begun, stance, oneThing, state, toGo };
}
