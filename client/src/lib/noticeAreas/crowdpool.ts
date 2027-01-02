/**
 * CROWDPOOL NOTICES, THE BELL'S COPY: the `msg` of every title and body the area's keys have, word for word what
 * the producers write (shared/noticeAreas/crowdpool.ts holds the keys and the server's copy). Written by
 * scripts/i18n-notice-codemod.mjs; the Spanish is in client/src/locales/es.d/. client/src/lib/noticeKeys.gate.test.ts fails,
 * naming the key, when this copy and the producer's English differ.
 */
// The build compiles the English of a file that imports @lingui/core as a VALUE and fails on one that only uses msg (see client/src/components/admin/gate/place.ts).
export { i18n as crowdpoolNoticeRuntime } from "@lingui/core";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { CROWDPOOL_NOTICE_KEYS } from "@shared/noticeAreas/crowdpool";

export const CROWDPOOL_NOTICE_WORDS = {
  "crowdpool.deliveryBehind": {
    title: msg({ message: "A delivery in {title} is behind", context: "notice crowdpool, title" }),
    body: msg({ message: "The {unit} was due on {dueOn}. Talk it through with the person; nothing about their offer changes on its own.", context: "notice crowdpool, body" }),
  },
  "crowdpool.deliveryBehindDeliveryDue": {
    title: msg({ message: "A delivery in {title} is behind", context: "notice crowdpool, title" }),
    body: msg({ message: "A delivery was due on {dueOn}. Talk it through with the person; nothing about their offer changes on its own.", context: "notice crowdpool, body" }),
  },
  "crowdpool.lotLeaseShort": {
    title: msg({ message: "A lot's lease is short", context: "notice crowdpool, title" }),
    body: msg({ message: "{reason} The lease no longer counts as held until its units are met again.", context: "notice crowdpool, body" }),
  },
  "crowdpool.lotLeaseShortRecordBacked": {
    title: msg({ message: "A lot's lease is short", context: "notice crowdpool, title" }),
    body: msg({ message: "The record that backed this lease was reversed. The lease no longer counts as held until its units are met again.", context: "notice crowdpool, body" }),
  },
  "crowdpool.placeCameFree": {
    title: msg({ message: "A place came free in {title}", context: "notice crowdpool, title" }),
    body: msg({ message: "The person did not confirm in time. The next offer on the waitlist can be offered the place from the Crowdpool room.", context: "notice crowdpool, body" }),
  },
  "crowdpool.week": {
    title: msg({ message: "This week in {title}", context: "notice crowdpool, title" }),
  },
  "crowdpool.deliveryBehindTest": {
    title: msg({ message: "TEST: A delivery in {title} is behind", context: "notice crowdpool, title" }),
    body: msg({ message: "The {unit} was due on {dueOn}. Talk it through with the person; nothing about their offer changes on its own.", context: "notice crowdpool, body" }),
  },
  "crowdpool.deliveryBehindDeliveryDueTest": {
    title: msg({ message: "TEST: A delivery in {title} is behind", context: "notice crowdpool, title" }),
    body: msg({ message: "A delivery was due on {dueOn}. Talk it through with the person; nothing about their offer changes on its own.", context: "notice crowdpool, body" }),
  },
  "crowdpool.placeCameFreeTest": {
    title: msg({ message: "TEST: A place came free in {title}", context: "notice crowdpool, title" }),
    body: msg({ message: "The person did not confirm in time. The next offer on the waitlist can be offered the place from the Crowdpool room.", context: "notice crowdpool, body" }),
  },
  "crowdpool.weekTest": {
    title: msg({ message: "TEST: This week in {title}", context: "notice crowdpool, title" }),
  },
  "crowdpool.offerSent": {
    title: msg({ message: "An offer was sent in {title}", context: "notice crowdpool, title" }),
    body: msg({ message: "It waits for a steward's answer. Read it in the Crowdpool room, under Offers.", context: "notice crowdpool, body" }),
  },
  "crowdpool.offerSentTest": {
    title: msg({ message: "TEST: An offer was sent in {title}", context: "notice crowdpool, title" }),
    body: msg({ message: "It waits for a steward's answer. Read it in the Crowdpool room, under Offers.", context: "notice crowdpool, body" }),
  },
} as const satisfies Readonly<Record<keyof typeof CROWDPOOL_NOTICE_KEYS, { title: MessageDescriptor; body?: MessageDescriptor }>>;
