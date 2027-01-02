/**
 * THE MEMBER NOTICE'S PANEL (K49, K51): the two routes behind the Crowdpool room's one panel for an offer that names the
 * steward, with nobody else to answer it. It shows what members will read, word for word, and opens the notice on the
 * steward's own press. The stewards' routes (./crowdpoolAdmin.ts) register it and hand it their own readers, so whose
 * offer it is and which lot it may be given are judged in one place. The notice's rules are in ../lib/crowdpoolNotice.ts.
 */
import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import type { OfferPart } from "../../shared/crowdpool";
import { agreedValueCeiling, minorDigits, partValue } from "../../shared/crowdpool";
import { firstNameOf, noticeRuleSentence } from "../../shared/crowdpoolNotice";
import type { CrowdpoolAdminCode } from "../../shared/crowdpoolRoutes";
import { currentNotice, membersCanVote, noticeRoll, noticeWords, openOfferNotice, stopCovering, voteStillCounting, type NoticeWordsInput } from "../lib/crowdpoolNotice";
import type { CampaignRecord } from "../repos/crowdpool";
import { noticeView } from "../repos/crowdpoolNotices";
import { offersOfCampaign, type GoneRow, type OfferRecord } from "../repos/crowdpoolOffers";
import type { CrowdpoolAdminDeps } from "./crowdpoolAdmin";

const MANAGE = "crowdpool.manage" as const;

export interface NoticePanelParts {
  deps: CrowdpoolAdminDeps;
  no(res: Response, status: number, code: CrowdpoolAdminCode, extra?: Record<string, unknown>): unknown;
  gone(res: Response, what: GoneRow): unknown;
  /** The offer and its campaign, or the refusal is sent. `own`: it names the steward, and nobody else can answer it. */
  offerOf(req: Request, res: Response): Promise<{ rec: OfferRecord; campaign: CampaignRecord; actor: string | null; own: boolean } | null>;
  /** Why this offer may not be given this lot now, or null. */
  lotRefusal(campaign: CampaignRecord, rec: OfferRecord, offers: readonly OfferRecord[], lotId: string): CrowdpoolAdminCode | null;
}

/** K49: a figure in the campaign's currency, for the member notice's words. */
const figureOf = (v: number, c: CampaignRecord): string => {
  const currency = c.settings.currency;
  const digits = minorDigits(currency);
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v / 10 ** digits);
  } catch {
    return `${(v / 10 ** digits).toFixed(digits)} ${currency}`;
  }
};

export function registerNoticePanel(app: Express, { deps, no, gone, offerOf, lotRefusal }: NoticePanelParts): void {
  const pool = () => deps.getPool();
  const { guardCapability } = deps;

  /**
   * K49 point 1: the room's one panel for an offer that names the steward, with nobody else to answer it. It reads what
   * members will read, word for word, and its one button opens the notice: the steward's consent to show those figures.
   * The figures are the offer's as sent; the people are counted, never named; the steward is named by their first name.
   */
  const noticeWordsFor = async (campaign: CampaignRecord, rec: OfferRecord, by: string, lotId: string | null): Promise<{ input: NoticeWordsInput; rollSize: number | null; turnoutPct: number | null }> => {
    const u = deps.userById ? await deps.userById(by) : null;
    const byKind = new Map<string, number>();
    let total = 0;
    for (const p of rec.offer.parts) {
      if (p.addOn) continue;
      // K51 point 3: the most the steward may agree, the person's own figure (`agreedValueCeiling`), never an agreed one
      // below it. Cash counts at face. A part only another holder's second key can value shows what it holds now.
      const ceiling = p.kind === "cash" ? null : agreedValueCeiling(p, campaign.settings);
      const v = ceiling && !ceiling.needsSecondKey && ceiling.ceilingMinor !== null ? ceiling.ceilingMinor : partValue(p, campaign.settings, campaign.table).valueMinor;
      if (v === null) continue;
      total += v;
      byKind.set(p.kind, (byKind.get(p.kind) ?? 0) + v);
    }
    const lot = lotId ? campaign.settings.lots.find((l) => l.id === lotId) ?? null : null;
    const minimum = lot ? (lot.minimumMinor ?? campaign.settings.categories.find((c) => c.id === lot.categoryId)?.minimumMinor ?? null) : null;
    const vote = deps.noticeVote && membersCanVote(deps.noticeVote.governanceLifecycle()) ? await noticeRoll(pool(), deps.noticeVote, rec) : null;
    return {
      input: {
        campaignTitle: campaign.title,
        stewardFirst: firstNameOf(u && typeof u.name === "string" ? u.name : null),
        people: Math.max(1, rec.holders.length),
        totalWords: figureOf(total, campaign),
        kindWords: Array.from(byKind.entries()).map(([kind, v]) => `${kind} ${figureOf(v, campaign)}`),
        lot: lot ? { id: lot.id, label: lot.label, minimumWords: minimum !== null ? figureOf(minimum, campaign) : null } : null,
        ruleSentence: vote ? noticeRuleSentence(vote.countedSize, vote.turnoutPct) : "",
      },
      rollSize: vote ? vote.countedSize : null,
      turnoutPct: vote ? vote.turnoutPct : null,
    };
  };
  /**
   * The lots a notice may name: the offer's own choices that it may be given now (`lotRefusal`), its assigned one first.
   * K51 point 5: judged on the values the person stated, as the notice would let the steward agree them, so an offer of
   * goods, or of a role with a proposed figure, whose lot needs those values agreed can still open one.
   */
  const noticeLotsOf = async (campaign: CampaignRecord, rec: OfferRecord): Promise<string[]> => {
    if (rec.offer.place.kind !== "lot") return [];
    const offers = await offersOfCampaign(pool(), campaign.id, { withDrafts: false });
    const asked = [rec.offer.place.assignedLotId, ...rec.offer.place.preferredLotIds].filter((id): id is string => typeof id === "string");
    const stated: OfferRecord = { ...rec, offer: { ...rec.offer, parts: rec.offer.parts.map((p) => atStatedValue(p, campaign)) } };
    return Array.from(new Set(asked)).filter((id) => lotRefusal(campaign, stated, offers, id) === null);
  };
  /** A part valued at what its person stated, as a passed notice would let the steward agree it (a part it cannot value stays as it is). */
  const atStatedValue = (p: OfferPart, campaign: CampaignRecord): OfferPart => {
    if (p.kind === "cash" || p.addOn) return p;
    const ceiling = agreedValueCeiling(p, campaign.settings);
    return ceiling.needsSecondKey || ceiling.ceilingMinor === null ? p : { ...p, agreedValueMinor: ceiling.ceilingMinor };
  };
  /** K51 point 5: why the panel can open no notice, said in place of a dead button. */
  type NoticeBlock = "STOPPED" | "VOTE_STILL_COUNTS" | "NO_LOT_IN_REACH" | "NOBODY_CAN_VOTE";
  const wordsHashOf = (w: { title: string; doc: string }) => crypto.createHash("sha256").update(`${w.title}\n${w.doc}`, "utf8").digest("hex").slice(0, 32);

  app.get("/api/admin/crowdpool/offers/:id/notice", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const o = await offerOf(req, res);
    if (!o) return;
    if (!o.own) return res.json({ needed: false });
    // K51 point 5: as it stands now, so a notice past its 30 days reads as gone and the button works at once.
    const live = await currentNotice(pool(), o.rec.offer.id, deps.now());
    const lots = await noticeLotsOf(o.campaign, o.rec);
    const asked = typeof req.query?.lotId === "string" ? String(req.query.lotId) : null;
    const lotId = o.rec.offer.place.kind === "lot" ? (asked && lots.includes(asked) ? asked : lots[0] ?? null) : null;
    const w = await noticeWordsFor(o.campaign, o.rec, o.actor ?? "steward", lotId);
    const words = noticeWords(w.input);
    const by = o.actor ?? "steward";
    const blocked: NoticeBlock | null = live
      ? null
      : (await stopCovering(pool(), o.campaign.id, o.rec, by))
        ? "STOPPED"
        : (await voteStillCounting(pool(), o.campaign.id, o.rec.offer.id, by))
          ? "VOTE_STILL_COUNTS"
          : o.rec.offer.place.kind === "lot" && lotId === null
            ? "NO_LOT_IN_REACH"
            : o.campaign.test !== true && !(w.rollSize !== null && w.rollSize > 0)
              ? "NOBODY_CAN_VOTE"
              : null;
    res.json({
      needed: true,
      notice: live ? noticeView(live, deps.now()) : null,
      lots: lots.map((id) => ({ id, label: o.campaign.settings.lots.find((l) => l.id === id)?.label ?? id })),
      lotId,
      words,
      wordsHash: wordsHashOf(words),
      rule: { rollSize: w.rollSize, turnoutPct: w.turnoutPct },
      canOpen: !live && blocked === null,
      // K51 point 5: why no notice can open, said in place of a dead button.
      blocked,
    });
  });

  app.post("/api/admin/crowdpool/offers/:id/notice", async (req, res) => {
    if (!(await guardCapability(req, res, MANAGE))) return;
    const o = await offerOf(req, res);
    if (!o) return;
    if (!o.own) return no(res, 409, "NOTICE_NOT_NEEDED");
    if (!["submitted", "shortlisted", "waitlisted"].includes(o.rec.offer.state)) return no(res, 409, "NOT_A_MOVE", { code: "NOT_A_MOVE", from: o.rec.offer.state });
    let lotId: string | null = null;
    if (o.rec.offer.place.kind === "lot") {
      if (typeof req.body?.lotId !== "string") return no(res, 400, "BAD_BODY", { field: "lotId" });
      if (!(await noticeLotsOf(o.campaign, o.rec)).includes(req.body.lotId)) return no(res, 409, "LOT_OUT_OF_REACH", { field: "lotId" });
      lotId = req.body.lotId;
    } else if (req.body?.lotId !== undefined && req.body?.lotId !== null) return no(res, 400, "BAD_BODY", { field: "lotId" });
    const w = await noticeWordsFor(o.campaign, o.rec, o.actor ?? "steward", lotId);
    const words = noticeWords(w.input);
    // The steward consents to exactly the words they read: words that changed since are shown again, and nothing opens.
    if (req.body?.wordsHash !== wordsHashOf(words)) return no(res, 409, "NOTICE_WORDS_CHANGED", { words, wordsHash: wordsHashOf(words) });
    const opened = await openOfferNotice({ pool: pool(), now: deps.now, stopVote: deps.noticeVote }, { campaign: o.campaign, rec: o.rec, by: o.actor ?? "steward", lotId, words: w.input });
    if (!opened.ok) {
      if (opened.code === "GONE") return gone(res, opened.gone);
      if (opened.code === "NOTICE_RUNNING") return no(res, 409, "NOTICE_RUNNING", { notice: noticeView(opened.notice, deps.now()) });
      // K52 point 5: the notice ended while members were being told; nothing goes ahead on it, and its vote counts.
      if (opened.code === "NOTICE_ENDED") return no(res, 409, "NOTICE_ENDED", { notice: noticeView(opened.notice, deps.now()) });
      // K50 finding 4: the offer or its campaign changed between the words' read and the write; the words are read again.
      if (opened.code === "NOTICE_WORDS_CHANGED") return no(res, 409, "NOTICE_WORDS_CHANGED", { words: null, wordsHash: null });
      return opened.code === "NOTICE_STOPPED" ? no(res, 409, "NOTICE_STOPPED", { notice: noticeView(opened.notice, deps.now()) }) : no(res, 409, "NOTICE_UNAVAILABLE", { why: opened.why });
    }
    res.json({ opened: opened.opened, notice: noticeView(opened.notice, deps.now()) });
  });
}
