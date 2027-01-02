/**
 * COMMS NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/comms.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as commsNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { COMMS_NOTICE_KEYS } from "@shared/noticeAreas/comms";

export const COMMS_NOTICE_WORDS = {
  "comms.hostRecap": {
    title: msg({ message: "{title} has ended. Write the recap while it is fresh.", context: "notice comms, title" }),
  },
  "comms.pathHandoff": {
    title: msg({ message: "{firstName} has been on the {pathName} path for three weeks. Write to them.", context: "notice comms, title" }),
  },
} as const satisfies Readonly<Record<keyof typeof COMMS_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
