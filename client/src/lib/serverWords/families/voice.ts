/**
 * The words of the "voice" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
 * One message per code; the server's `refuse(...)` call names the code and carries the same English, and
 * serverWords.test.ts fails when the two differ. Appended by scripts/i18n-refuse-codemod.mjs; the English is edited
 * together with the server call, never alone.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it, and skips one that
// only has the type (words.ts says the same). "compiledBy" is what keeps the import a value; nothing reads it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const compiledBy = i18n;

export const words: Readonly<Record<string, MessageDescriptor>> = {
  "voice.alreadyClaimWaitingHypha": msg({ message: "You already have a claim waiting on Hypha.", context: "server message: voice claim" }),
  "voice.claimSettledSomethingElseMoment": msg({ message: "that claim was settled by something else a moment ago", context: "server message: voice claim" }),
  "voice.claimWhichNoClaimLane": msg({ message: "that claim is for \"{token_slug}\", which no claim lane in this build carries", context: "server message: voice claim" }),
  "voice.claimNeedsItsOwnVote": msg({ message: "This token cannot go to Hypha yet. The bridge carries credit tokens only, and this one needs its own vote there, which nothing here can open yet.", context: "server message: voice claim" }),
  "voice.folderNeedsRecordingsWebmOgg": msg({ message: "The folder needs {COMPARE_TAKES} recordings (WebM, Ogg or MP4 audio); it has {length}.", context: "server message: voice compare" }),
  "voice.jfkNeedsRecordingJfkLine": msg({ message: "--jfk needs the recording of the JFK line (WebM, Ogg or MP4 audio).", context: "server message: voice compare" }),
  "voice.nameFolderRecordingsTakesFolder": msg({ message: "Name the folder of recordings with --takes <folder>.", context: "server message: voice compare" }),
  "voice.noClaimLaneCarries": msg({ message: "no claim lane carries \"{token_slug}\"", context: "server message: voice claim" }),
  "voice.noSuchClaim": msg({ message: "no such claim", context: "server message: voice claim" }),
  "voice.sayTestVillageToolSends": msg({ message: "Say --test-village: this tool sends recordings to each service a village has a key for, and runs only on a test village.", context: "server message: voice compare" }),
  "voice.takesNeedsFolderHoldsFive": msg({ message: "--takes needs the folder that holds the five recordings.", context: "server message: voice compare" }),
  "voice.thereLessHereThanClaim": msg({ message: "There is less {laneName} here than the claim needs.", context: "server message: voice claim" }),
  "voice.toolTakesOnlyTestVillage": msg({ message: "This tool takes only --test-village, --takes <folder> and --jfk <file>. Keys are read from the test village's own Integrations settings, never from the command line.", context: "server message: voice compare" }),
  "voice.villageNotNamedItsHypha": msg({ message: "The village has not named its Hypha space yet.", context: "server message: voice claim" }),
};
