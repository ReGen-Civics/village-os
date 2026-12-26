/**
 * AN OFFER'S SAVES FROM ONE PAGE, and which of them never heard an answer.
 *
 * A save sends the mark its copy started from, so an older window never writes over newer words. On a weak signal a save
 * can land and its answer be lost: the page still holds the old mark, and its next save was refused as "changed in
 * another window", about words this page had sent itself. So the words of every save not answered yet are kept here, and
 * a refusal is looked into first: when what the village holds is one of those, it is this page's own, and the save goes
 * again on its mark. Anything else is somebody else's change, and the refusal stands.
 *
 * The first save the same: it makes the offer, so before it is made again the person's own offers are asked for one
 * holding those words. A second draft would sit beside the first, and another device could open the emptier one.
 */
import { canEditCore } from "@shared/crowdpool";
import { answered, crowdpoolApi, offerBody, type OfferDraft } from "./api";

/** What the server adds to a part, or a steward decides: never the person's words (`offerBodyMark` leaves out the same). */
const NOT_THEIRS: ReadonlySet<string> = new Set(["agreedValueMinor", "agreedBy", "agreedSecondKeyBy", "deliveredMinor", "band", "commitmentMin", "addOn"]);

/** Words as the village keeps them: one space where there were several, none at the ends, nothing for blank. */
const tidy = (v: unknown): unknown => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() || null : Array.isArray(v) ? v.map((x) => (x && typeof x === "object" ? Object.entries(x).sort(([a], [z]) => (a < z ? -1 : 1)) : x)) : v);

/** The person's own words on an offer as one text, the same for the draft a page sends and the offer the village holds. */
export function writtenWords(d: OfferDraft): string {
  const b = offerBody(d);
  const place = b.place.kind === "lot" ? [b.place.kind, b.place.categoryId, b.place.preferredLotIds] : [b.place.kind];
  const parts = b.parts.map((p) =>
    Object.entries(p)
      .map(([k, v]): [string, unknown] => [k, tidy(v)])
      // A role's own figure of 0 is none (R55), and is not kept.
      .filter(([k, v]) => !NOT_THEIRS.has(k) && v !== null && v !== undefined && !(p.kind === "role" && k === "statedValueMinor" && v === 0))
      .sort(([a], [z]) => (a < z ? -1 : 1)),
  );
  return JSON.stringify([b.seatKind, b.holders.map((h) => [h.ref, tidy(h.name), ("email" in h && h.email?.toLowerCase()) || null]), place, parts]);
}

type Answer = Awaited<ReturnType<typeof crowdpoolApi.saveOffer>>;

export function heldSaves() {
  let last = 0;
  const unanswered = new Map<number, string>();
  return {
    /** Saves the draft: made when it has no id yet. `latest` is false once a newer save of this page has gone since. */
    async save(slug: string, id: string | null, draft: OfferDraft, mark: string | null): Promise<{ r: Answer; latest: boolean }> {
      const no = ++last;
      const before = new Set(unanswered.values());
      let at = id;
      let on = mark;
      if (at === null && before.size > 0) {
        // No answer here either throws, so nothing is made while it is not known whether the first one was.
        const made = (await crowdpoolApi.mine(slug)).find((m) => m.ok && canEditCore(m.data.state) && before.has(writtenWords(m.data)));
        if (made?.ok) {
          at = made.data.id;
          on = made.data.bodyMark;
        }
      }
      // Noted before it goes: a save with no answer, or still on its way when the next one starts, stays noted.
      unanswered.set(no, writtenWords(draft));
      let r = at === null ? await crowdpoolApi.createOffer(slug, draft) : await crowdpoolApi.saveOffer(at, draft, on);
      if (!r.ok && at !== null && before.size > 0 && r.refusal?.error === "OFFER_CHANGED") {
        const held = await crowdpoolApi.offer(at);
        if (held.ok) {
          const { seatKind, holders, place, parts } = held.data.offer;
          if (before.has(writtenWords({ seatKind, holders, place, parts, ...held.data.draft }))) r = await crowdpoolApi.saveOffer(at, draft, held.data.bodyMark);
        }
      }
      const latest = no === last;
      if (r.ok && latest) unanswered.clear();
      else if (answered(r)) unanswered.delete(no);
      return { r, latest };
    },
  };
}
