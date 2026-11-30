/**
 * The small print an agent's email carries (shared/agentMailSmallPrint.ts), as a msg() descriptor so the catalog
 * carries it and the server can say it in Spanish (server/lib/comms/agentSent.ts). Nothing in the browser draws it.
 * client/src/lib/agentMailSmallPrintI18n.test.ts holds the English to the shared words.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it.
import { i18n as _i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";

void _i18n;

export const AGENT_MAIL_SMALL_PRINT_MSG = msg({
  message: "An agent sent this email automatically, on behalf of {name}.",
  context: "email small print: mail an agent sent through the connector, {name} is its holder's first name",
});
