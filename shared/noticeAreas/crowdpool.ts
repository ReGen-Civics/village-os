/**
 * CROWDPOOL NOTICES: each key (what shared/noticeKeys.ts calls NOTICE_KEYS) and the server's plain copy of its words
 * (the notice emails and the digest say them in the reader's language from here, shared/noticeKeyMessages.ts).
 *
 * Written by scripts/i18n-notice-codemod.mjs, one entry per notice a producer sends, word for word as the producer writes it, with
 * each `${value}` as a `{name}`. The bell's copy is client/src/lib/noticeAreas/crowdpool.ts. To change a word, change the producer,
 * this file and that one together: client/src/lib/noticeKeys.gate.test.ts fails, naming the key, when they differ.
 */
import type { NoticeKeyDef } from "../noticeKeyDefs";
import type { NoticeKeyMessages } from "../noticeKeyMessages";

export const CROWDPOOL_NOTICE_KEYS = {
  "crowdpool.deliveryBehind": { type: "crowdpool.behind", values: { title: "text", unit: "text", dueOn: "day" } },
  "crowdpool.deliveryBehindDeliveryDue": { type: "crowdpool.behind", values: { title: "text", dueOn: "day" } },
  "crowdpool.lotLeaseShort": { type: "crowdpool.lease_short", values: { reason: "text" } },
  "crowdpool.lotLeaseShortRecordBacked": { type: "crowdpool.lease_short", values: {} },
  "crowdpool.placeCameFree": { type: "crowdpool.place_free", values: { title: "text" } },
  "crowdpool.week": { type: "crowdpool.digest", values: { title: "text" } },
  // K46: the same notices for a campaign marked TEST, which say so first.
  "crowdpool.deliveryBehindTest": { type: "crowdpool.behind", values: { title: "text", unit: "text", dueOn: "day" } },
  "crowdpool.deliveryBehindDeliveryDueTest": { type: "crowdpool.behind", values: { title: "text", dueOn: "day" } },
  "crowdpool.placeCameFreeTest": { type: "crowdpool.place_free", values: { title: "text" } },
  "crowdpool.weekTest": { type: "crowdpool.digest", values: { title: "text" } },
  // An offer was sent: one notice per offer and steward, with the campaign's title and nothing of the person or the offer.
  "crowdpool.offerSent": { type: "crowdpool.offer_sent", values: { title: "text" } },
  "crowdpool.offerSentTest": { type: "crowdpool.offer_sent", values: { title: "text" } },
} as const satisfies Record<string, NoticeKeyDef>;

export const CROWDPOOL_NOTICE_MESSAGES = {
  "crowdpool.deliveryBehind": {
    title: { message: "A delivery in {title} is behind", context: "notice crowdpool, title" },
    body: { message: "The {unit} was due on {dueOn}. Talk it through with the person; nothing about their offer changes on its own.", context: "notice crowdpool, body" },
  },
  "crowdpool.deliveryBehindDeliveryDue": {
    title: { message: "A delivery in {title} is behind", context: "notice crowdpool, title" },
    body: { message: "A delivery was due on {dueOn}. Talk it through with the person; nothing about their offer changes on its own.", context: "notice crowdpool, body" },
  },
  "crowdpool.lotLeaseShort": {
    title: { message: "A lot's lease is short", context: "notice crowdpool, title" },
    body: { message: "{reason} The lease no longer counts as held until its units are met again.", context: "notice crowdpool, body" },
  },
  "crowdpool.lotLeaseShortRecordBacked": {
    title: { message: "A lot's lease is short", context: "notice crowdpool, title" },
    body: { message: "The record that backed this lease was reversed. The lease no longer counts as held until its units are met again.", context: "notice crowdpool, body" },
  },
  "crowdpool.placeCameFree": {
    title: { message: "A place came free in {title}", context: "notice crowdpool, title" },
    body: { message: "The person did not confirm in time. The next offer on the waitlist can be offered the place from the Crowdpool room.", context: "notice crowdpool, body" },
  },
  "crowdpool.week": {
    title: { message: "This week in {title}", context: "notice crowdpool, title" },
  },
  "crowdpool.deliveryBehindTest": {
    title: { message: "TEST: A delivery in {title} is behind", context: "notice crowdpool, title" },
    body: { message: "The {unit} was due on {dueOn}. Talk it through with the person; nothing about their offer changes on its own.", context: "notice crowdpool, body" },
  },
  "crowdpool.deliveryBehindDeliveryDueTest": {
    title: { message: "TEST: A delivery in {title} is behind", context: "notice crowdpool, title" },
    body: { message: "A delivery was due on {dueOn}. Talk it through with the person; nothing about their offer changes on its own.", context: "notice crowdpool, body" },
  },
  "crowdpool.placeCameFreeTest": {
    title: { message: "TEST: A place came free in {title}", context: "notice crowdpool, title" },
    body: { message: "The person did not confirm in time. The next offer on the waitlist can be offered the place from the Crowdpool room.", context: "notice crowdpool, body" },
  },
  "crowdpool.weekTest": {
    title: { message: "TEST: This week in {title}", context: "notice crowdpool, title" },
  },
  "crowdpool.offerSent": {
    title: { message: "An offer was sent in {title}", context: "notice crowdpool, title" },
    body: { message: "It waits for a steward's answer. Read it in the Crowdpool room, under Offers.", context: "notice crowdpool, body" },
  },
  "crowdpool.offerSentTest": {
    title: { message: "TEST: An offer was sent in {title}", context: "notice crowdpool, title" },
    body: { message: "It waits for a steward's answer. Read it in the Crowdpool room, under Offers.", context: "notice crowdpool, body" },
  },
} as const satisfies Readonly<Record<keyof typeof CROWDPOOL_NOTICE_KEYS, NoticeKeyMessages>>;
