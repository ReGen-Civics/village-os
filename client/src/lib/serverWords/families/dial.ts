/**
 * The words of the "dial" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "dial.askedCircleBelowMinYes": msg({ message: "With no roles named, {asked} people hold roles in the village's circles, and nobody is asked about their own proposal, so a round one of them proposes could never reach the {value} yeses the village sets. Lower the fewest yeses to {sure} first, or name the roles that consent.", context: "server message: dial write" }),
  "dial.askedCircleBelowMinYesOne": msg({ message: "With no roles named, only 1 person holds a role in the village's circles, so a round could never reach the {value} yeses the village sets. Lower the fewest yeses to 1 first, or name the roles that consent.", context: "server message: dial write" }),
  "dial.askedRolesBelowMinYes": msg({ message: "These roles are held by {asked} people, and nobody is asked about their own proposal, so a round one of them proposes could never reach the {value} yeses the village sets. Lower the fewest yeses to {sure} first, or name more roles.", context: "server message: dial write" }),
  "dial.askedRolesBelowMinYesOne": msg({ message: "These roles are held by only 1 person, so a round could never reach the {value} yeses the village sets. Lower the fewest yeses to 1 first, or name more roles.", context: "server message: dial write" }),
  "dial.dialNotOneVillageGoverns": msg({ message: "This dial is not one the village governs. It belongs to whoever runs the deployment, and it stays with them.", context: "server message: dial write" }),
  "dial.hyphaSpaceSlugCannotLonger": msg({ message: "A Hypha space slug cannot be longer than 120 characters.", context: "server message: dial write" }),
  "dial.launchVoteNeedsLeastThree": msg({ message: "The launch vote needs at least three yeses, so this number cannot be below three.", context: "server message: dial write" }),
  "dial.minYesesAboveAskedRoles": msg({ message: "{asked} people hold the roles asked, and nobody is asked about their own proposal, so a round one of them proposes can never reach {value} yeses. Choose {sure} or fewer, or ask more roles.", context: "server message: dial write" }),
  "dial.minYesesAboveAskedRolesOne": msg({ message: "Only 1 person holds the roles asked, so a round can never reach {value} yeses. Choose 1 or fewer, or ask more roles.", context: "server message: dial write" }),
  "dial.minYesesAboveCircle": msg({ message: "{asked} people hold roles in the village's circles, and nobody is asked about their own proposal, so a round one of them proposes can never reach {value} yeses. Choose {sure} or fewer, or give roles to more people.", context: "server message: dial write" }),
  "dial.minYesesAboveCircleOne": msg({ message: "Only 1 person holds a role in the village's circles, so a round can never reach {value} yeses. Choose 1 or fewer, or give roles to more people.", context: "server message: dial write" }),
  "dial.quorumFallbackItsOwnDoor": msg({ message: "The quorum fallback has its own door. A steward or an admin switches it on through the failsafe, and switching it off is the village's to decide by proposing a change to the dial.", context: "server message: dial write" }),
  "dial.valueRequired": msg({ message: "A value is required", context: "server message: dial write" }),
  "dial.villageStartedItsGameHow": msg({ message: "The village started its Game, so how a vote is weighed is the village's to decide. Raise it as a proposal.", context: "server message: dial write" }),
};
