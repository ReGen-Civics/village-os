/**
 * THE LADDERS' WORDS, as the extractor reads them. The server says these lines from shared/pathLadders.ts in the reader's
 * language (server/lib/pathLadderSpeech.ts), and its build runs no macro; here they are `msg()` calls, so they reach the
 * catalogs and their Spanish lives with every page's. No page imports this file: it costs the bundle nothing.
 * pathLadderMessages.test.ts holds the lines here to the ladders themselves.
 */
import { msg } from "@lingui/core/macro";

export const PATH_LADDER_MESSAGES = [
  msg({ message: "Seated", context: "path ladder: a rung" }),
  msg({ message: "You hold a role in this village's chart of who does what.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "Mandate current", context: "path ladder: a rung" }),
  msg({ message: "The season you were seated in is still running, and your term has not run out.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "Speaks for its circle", context: "path ladder: a rung" }),
  msg({ message: "One of your roles carries its circle's pen, so you may say how that circle decides.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "No role yet. A rung lights here when the village seats you on one of the roles it has named.", context: "path ladder: nothing on it yet, and what puts something there" }),
  msg({ message: "The roles this village names", context: "path ladder: the door beside an empty one" }),
  msg({ message: "Asked about a home", context: "path ladder: a rung" }),
  msg({ message: "You have a home request on file, and it is open.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "Contacted", context: "path ladder: a rung" }),
  msg({ message: "Someone from the village has been in touch about it.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "A home is held", context: "path ladder: a rung" }),
  msg({ message: "A home is set aside against your name.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "No home request yet. A rung lights here when you ask for a home, and the ones above it as the village moves your request along.", context: "path ladder: nothing on it yet, and what puts something there" }),
  msg({ message: "Ask for a home", context: "path ladder: the door beside an empty one" }),
  msg({ message: "Interest registered", context: "path ladder: a rung" }),
  msg({ message: "You told the village you want to hear more.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "Packet released", context: "path ladder: a rung" }),
  msg({ message: "The investor packet was released to you.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "Accreditation declared", context: "path ladder: a rung" }),
  msg({ message: "You stated that you qualify. The village records the statement and verifies nothing.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "Agreement signed", context: "path ladder: a rung" }),
  msg({ message: "A signed agreement exists on your file.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "Nothing recorded yet. The village records each step against your name as it happens: your interest, the packet, your own declaration, the signed agreement.", context: "path ladder: nothing on it yet, and what puts something there" }),
  msg({ message: "Opened", context: "path ladder: a rung" }),
  msg({ message: "You are running a venture.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "Listed to the village", context: "path ladder: a rung" }),
  msg({ message: "The village can see it, so members can find what you make.", context: "path ladder: what has to be true for a rung" }),
  msg({ message: "No venture on file yet. A venture is recorded when you open one, and the rung above it lights when it is published to the village.", context: "path ladder: nothing on it yet, and what puts something there" }),
];
