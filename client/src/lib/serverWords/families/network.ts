/**
 * The words of the "network" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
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
  "network.addressDoesNotAnswerHandshake": msg({ message: "that address does not answer the handshake right now", context: "server message: network" }),
  "network.anotherVillageAlreadyRegisteredAddress": msg({ message: "another village is already registered at that address", context: "server message: network" }),
  "network.noSuchItem": msg({ message: "no such item", context: "server message: network" }),
  "network.noSuchPeer": msg({ message: "no such peer", context: "server message: network" }),
  "network.nothingAddressAnsweredVillageHandshake": msg({ message: "nothing at that address answered a village handshake (no /.well-known/village.json, and no platform info)", context: "server message: network" }),
  "network.refused": msg({ message: "refused: {refused}", context: "server message: network" }),
  "network.statusMustOpenClosed": msg({ message: "status must be open or closed", context: "server message: network" }),
  "network.titleEnoughDetailAct": msg({ message: "A title and enough detail to act on", context: "server message: network" }),
  "network.typeMustOne": msg({ message: "type must be one of: {SHARED_ITEM_TYPES}", context: "server message: network" }),
  "network.villageVillageCannotPeerItself": msg({ message: "that is this village; a village cannot peer with itself", context: "server message: network" }),
};
