/**
 * EVERY LINE THE POWER GROUPS PAGE SAYS (the lead, 1 Dec 2026), in one place so its Spanish can be held to it
 * (powerGroups/spanish.test.ts). A power's own name and sentence come from the gate (`CAPABILITY_LABELS`,
 * `CAPABILITY_CONSEQUENCE`) and are not repeated here.
 */
import { useLingui } from "@lingui/react/macro";

export function usePowerGroupsWords() {
  const { t } = useLingui();
  return {
    eyebrow: t({ message: "Powers", context: "power groups, the page's eyebrow" }),
    heading: t({ message: "Power groups", context: "power groups, the page's heading" }),
    lede: t({ message: "Make a group, give it powers, and choose who holds it. A power always lives on a group, and each change asks first and goes on the record.", context: "power groups, the page's lede" }),
    loading: t({ message: "Reading the groups.", context: "power groups, while loading" }),
    failed: t({ message: "The groups didn't load. Reload to try again.", context: "power groups, a failed read" }),
    find: t({ message: "Find a group or a person", context: "power groups, the search's label" }),
    findHint: t({ message: "A group's name, a power, or somebody's name", context: "power groups, the search's placeholder" }),
    people: t({ message: "People", context: "power groups, the search's people heading" }),
    groups: t({ message: "Groups", context: "power groups, the list heading" }),
    none: t({ message: "No group or person matches that.", context: "power groups, an empty search" }),
    newGroup: t({ message: "New power group", context: "power groups, the act that makes a group" }),
    groupLine: (powers: number, people: number) =>
      t({ message: `${powers} powers · ${people} people`, context: "power groups, a group's line in the list" }),
    seatLine: t({ message: "The village's seat", context: "power groups, the Steward seat's line in the list" }),
    exampleLine: t({ message: "Example", context: "power groups, an example group's line" }),

    make: {
      heading: t({ message: "Make a power group", context: "power groups, the make form's heading" }),
      name: t({ message: "Name", context: "power groups, the group's name field" }),
      purpose: t({ message: "What it is for", context: "power groups, the group's purpose field" }),
      purposeHint: t({ message: "One or two sentences. It becomes the group's own description.", context: "power groups, the purpose field's hint" }),
      starts: t({ message: "It starts with no powers and nobody in it. You give it both next.", context: "power groups, what making a group does" }),
      yes: t({ message: "Make the group", context: "power groups, the make form's button" }),
      cancel: t({ message: "Cancel", context: "power groups, closes the make form" }),
      made: (name: string) => t({ message: `${name} is made. Give it powers and people below.`, context: "power groups, after making a group" }),
    },

    about: {
      edit: t({ message: "Rename or reword", context: "power groups, opens the group's words" }),
      save: t({ message: "Save the words", context: "power groups, saves the group's words" }),
      saved: t({ message: "Saved, and on the record.", context: "power groups, after saving the words" }),
      seatOnly: t({ message: "This is the village's Steward seat. Its words, its veto and who sits in it change by the village's vote.", context: "power groups, the Steward seat" }),
      floor: (stage: string) => t({ message: `Asks for the ${stage} stage`, context: "power groups, a group's stage floor" }),
      adminAccess: t({ message: "Admin access: whoever holds this group can open the admin panel while they hold it.", context: "power groups, the admin access switch" }),
    },

    powers: {
      heading: t({ message: "What this group can do", context: "power groups, the powers section" }),
      empty: t({ message: "No powers yet.", context: "power groups, a group with no powers" }),
      give: t({ message: "Give a power: search what it lets someone do", context: "power groups, the power search's label" }),
      giveHint: t({ message: "email, forms, pay, calendar", context: "power groups, the power search's placeholder" }),
      take: (label: string) => t({ message: `Take away: ${label}`, context: "power groups, the button that takes a power off a group" }),
      noMatch: t({ message: "No power answers that. Try another word.", context: "power groups, an empty power search" }),
      cantGo: t({ message: "Can't go on a group from here", context: "power groups, the heading over unavailable powers" }),
      seatOnly: t({ message: "Only the Steward seat holds this. The village gives it by seating a steward with a vote.", context: "power groups, why the veto can't go on a group" }),
      notYours: t({ message: "You don't hold this yourself, so you can't give it. Somebody who holds it can.", context: "power groups, why a power can't be given by this person" }),
      review: (n: number) => t({ message: `Review ${n} change(s)`, context: "power groups, opens the confirm for chosen powers" }),
      clear: t({ message: "Clear", context: "power groups, clears the chosen powers" }),
    },

    holders: {
      heading: t({ message: "Who holds it", context: "power groups, the people section" }),
      empty: t({ message: "Nobody holds this group yet.", context: "power groups, a group nobody holds" }),
      belowFloor: t({ message: "below the floor", context: "GameRolesTab, a holder below the group's stage floor" }),
    },

    can: {
      heading: t({ message: "What each person can do now", context: "power groups, what holders can do" }),
      through: (group: string) => t({ message: `through ${group}`, context: "power groups, the source of a person's power" }),
    },

    person: {
      eyebrow: t({ message: "A person", context: "power groups, the person view's eyebrow" }),
      can: t({ message: "What they can do now", context: "power groups, the person view's powers" }),
      nothing: t({ message: "Nothing beyond what every member can do.", context: "power groups, a person with no extra powers" }),
      groups: t({ message: "Their groups", context: "power groups, the person view's groups" }),
      noGroups: t({ message: "They hold no power group.", context: "power groups, a person with no group" }),
      source: (src: string) => t({ message: `from ${src}`, context: "power groups, where a power comes from" }),
      sourceAdmin: t({ message: "their admin title", context: "power groups, a power from being an admin" }),
      sourceBadge: t({ message: "a badge", context: "power groups, a power from a badge" }),
      sourceStage: t({ message: "their stage", context: "power groups, a power from the stage" }),
      sourceGroup: t({ message: "a group", context: "power groups, a power from a group" }),
      give: (first: string) => t({ message: `Give ${first} a power`, context: "power groups, the person view's act" }),
      onto: t({ message: "Powers live on a group. Put these on", context: "power groups, where a person's new power goes" }),
      newGroupFor: t({ message: "A new group", context: "power groups, put a person's power on a new group" }),
      newName: t({ message: "The new group's name", context: "power groups, the new group's name field" }),
      groupOf: (name: string, n: number) => t({ message: `${name} (${n} people)`, context: "power groups, a group to put the power on" }),
      failed: t({ message: "Their powers didn't load.", context: "power groups, a failed person read" }),
      openGroup: (name: string) => t({ message: `Open ${name}`, context: "power groups, opens a group from the person view" }),
    },

    ask: {
      give: (group: string, powers: string, held: string) =>
        t({ message: `Give ${group} the power to ${powers}? ${held}`, context: "power groups, the confirm before giving powers" }),
      take: (group: string, powers: string, held: string) =>
        t({ message: `Take from ${group} the power to ${powers}? ${held}`, context: "power groups, the confirm before taking powers" }),
      heldNone: t({ message: "Nobody holds it yet.", context: "power groups, who holds the group, none" }),
      heldOne: (name: string) => t({ message: `One person holds it: ${name}.`, context: "power groups, who holds the group, one" }),
      heldMany: (n: number, names: string) => t({ message: `${n} people hold it: ${names}.`, context: "power groups, who holds the group, many" }),
      first: (label: string) => t({ message: `No other group carries "${label}" yet, so this is its first home.`, context: "power groups, a power no group carries yet" }),
      made: (group: string, name: string) => t({ message: `${group} is made first, and ${name} is put in it.`, context: "power groups, the confirm when a new group is made for a person" }),
      record: t({ message: "It goes on the record.", context: "power groups, the confirm's last line" }),
      yes: t({ message: "Yes, do it", context: "power groups, the confirm's yes" }),
      no: t({ message: "Not yet", context: "power groups, the confirm's no" }),
      done: t({ message: "Done, and on the record.", context: "power groups, after a change" }),
      and: t({ message: "and", context: "power groups, joins two powers in a sentence" }),
      didNotSave: t({ message: "That didn't save, and the server did not say why.", context: "power groups, a refusal with no sentence" }),
    },
  };
}

export type PowerGroupsWords = ReturnType<typeof usePowerGroupsWords>;
