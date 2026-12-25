/**
 * THE END-OF-MOON REVIEW, the member's doors (module moon-review, lane B).
 *
 *   GET   /api/me/moon?cycle=                 my moon: recap, items, coverage, the invoice draft
 *   POST  /api/me/moon/:cycle/gather          bring in my tasks: the board first, then the rooms
 *   POST  /api/me/moon/:cycle/ask-sera        the Sera draft, in-process; poll GET /api/me/moon
 *   POST  /api/me/moon/:cycle/send-invoice    the draft invoice, with the member's own invoice number
 *   POST  /api/me/moon/:cycle/import          a moon pack: preview, then confirm with its hash (A2)
 *   GET   /api/me/moon/:cycle/goals           the next moon's goals, carried ones first
 *   PUT   /api/me/moon/:cycle/goals           set them: three to five
 *   PATCH /api/me/moon/goals/:id              score one of last moon's goals
 *   POST  /api/me/moon/:cycle/items           add an item by hand
 *   PATCH /api/me/moon/items/:id              edit one of my items
 *   POST  /api/me/moon/:cycle/send-recap      send my recap; needs no pay route
 *   POST  /api/me/moon/:cycle/take-back       back to Draft, both approvals cleared
 *   GET   /api/me/pay-route                   my pay route and who can read it
 *   PUT   /api/me/pay-route                   set it; a change clears its confirmation
 *   GET   /api/members/:handle/moon?cycle=    another member's sent recap, as `memberView` reads it
 *
 * `:cycle` is a cycle id from the village clock, or `open` for the moon
 * running now. A moon that has not begun is no moon.
 *
 * EVERY PREFIX IS MOUNTED BEHIND `requireModule("moon-review")` FIRST, the way
 * server/routes/badges.ts does it: Express applies middleware in registration
 * order, so a `use` after the routes guards nothing. The module ships off, so
 * every door here is a 404 until a village turns it on. The members' door is
 * under `/api/members`, which belongs to nobody else's module, so it takes its
 * own `use` on its own path.
 *
 * NO CAPABILITY HERE. Every door is the member's own (or, for the members'
 * view, any signed-in member's). The approver doors are in
 * server/routes/moonReview.ts, registered from here behind the same gates.
 *
 * Every sentence a member reads comes from shared/moonRecap.ts. An error that
 * has no sentence there answers a machine code.
 */
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import { MOON_API_PREFIXES, MOON_REVIEW_MODULE, MOON_ROUTES, termsCarryMoney, type GatherResponse, type SendInvoiceResponse } from "../../shared/moonRecap";
import { civilDateKey } from "../../shared/lunar";
import { requireModule, effectiveLifecycle } from "../lib/modules";
import { providePathFacts } from "../lib/pathFacts";
import { preflight } from "../lib/saberraSync";
import { askSera } from "../lib/moonRecapSera";
import { importPack, nextGoals, putNextGoals, scoreOneGoal, sendInvoice, type KeyHolders } from "../lib/moonReview";
import { registerReviewDoors } from "./moonReview";
import { myRewards, replyToReward } from "../lib/moonRewardReview";
import { PAY_BOARD_ROUTES } from "../../shared/moonRewardReview";
import { activeClock } from "../lib/gratitude-cycles";
import { recordEvent } from "../lib/events";
import { accomplishmentsOf } from "../lib/sessionTasks";
import { userIdForHandle } from "../lib/profile";
import {
  addItem, editItem, gatherMoon, invoiceViewOf, loadFrame, memberMoon, myMoon, payRouteResponse, payersDoc, putPayRoute,
  resolveMoon, defaultCycleId, rhythmDoc, sendRecap, settingsDoc, takeBack, moonOf, type Moon,
} from "../lib/moonRecap";
import { numberVar } from "../lib/variables";
import { INVOICE_DUE_DIAL, MY_CYCLE_ROUTE, SEASON_REVIEW_DIAL, invoiceDueOn, moonDeepLink, seasonReviewWindow, type CycleMoon, type MyCycleResponse } from "../../shared/myCycle";
import { moonAsks } from "../../shared/yourPath";
import * as store from "../repos/moonRecaps";
import { exportMoonReviews, forgetMoonReviews } from "../repos/moonRecaps";
import { refuseWith } from "../lib/refuse";
import { PAY_REPLY_PRESS_WORDS, RECAP_PRESS_WORDS } from "../lib/agentPersonPresses";
import { personPressRefused } from "../lib/personPressDoors";

/** The member's data export and the erasure sweep read these through this module. */
export { exportMoonReviews, forgetMoonReviews };

export type Deps = Pick<AppDeps, "authedUser" | "getPool" | "overLimit" | "seasonState" | "lapseContext" | "members" | "notify" | "mayAct"> & {
  /** Who holds `cash.pay` through a role or a badge, admins left out (`liveHoldersOf`, server/index.ts). */
  cashKeyHolders: () => Promise<string[]>;
  /** Who holds any key through a live seat, admins left out (`liveHoldersOf`, server/index.ts). */
  keyHolders: KeyHolders;
  /** After a send committed: the invoice rails email it to the village's Sera inbox (server/lib/invoiceMail.ts). Never fails the send. */
  afterInvoiceSent?: (userId: string, invoice: SendInvoiceResponse["invoice"]) => Promise<unknown>;
};

/** The members' door, which no prefix in MOON_API_PREFIXES covers. */
export const MEMBER_MOON_PATH = MOON_ROUTES.memberMoon;

export function register(app: Express, deps: Deps): void {
  for (const prefix of MOON_API_PREFIXES) app.use(prefix, requireModule(MOON_REVIEW_MODULE));
  app.use(MEMBER_MOON_PATH, requireModule(MOON_REVIEW_MODULE));

  const { authedUser, getPool, overLimit, members } = deps;
  const timeZone = () => deps.seasonState().timezone || "UTC";
  const frameDeps = () => ({ timeZone: timeZone(), seasons: deps.seasonState().seasons ?? [] });

  const member = async (req: Request, res: Response): Promise<string | null> => {
    const user = await authedUser(req);
    if (!user?.id) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    return String(user.id);
  };

  /** A write: signed in, and bounded per member. */
  const writer = async (req: Request, res: Response): Promise<string | null> => {
    const uid = await member(req, res);
    if (!uid) return null;
    if (await overLimit(`moon-review:${uid}`, 240, 60 * 60 * 1000)) {
      res.status(429).json({ error: "rate_limited" });
      return null;
    }
    return uid;
  };

  const moonFor = async (raw: unknown, res: Response): Promise<Moon | null> => {
    const id = typeof raw === "string" && raw && raw !== "open" ? raw.slice(0, 32) : null;
    const rhythm = getPool() ? await rhythmDoc(getPool()).catch(() => undefined) : undefined;
    const moon = resolveMoon(activeClock(), id, timeZone(), new Date(), rhythm);
    if (!moon) res.status(404).json({ error: "unknown_moon" });
    return moon;
  };
  const nextCycleId = (moon: Moon) => activeClock().boundsFor(new Date(moon.bounds.endsAt.getTime() + 1000)).id;
  const nameOf = async (id: string) => String((await members.byId(String(id)).catch(() => null))?.name ?? "A member");

  const cashPayHolderNames = async (): Promise<string[]> => {
    const ids = await deps.cashKeyHolders().catch(() => [] as string[]);
    const names: string[] = [];
    for (const id of ids) {
      const m = await members.byId(String(id)).catch(() => null);
      if (m?.name) names.push(String(m.name));
    }
    return names;
  };

  const today = () => civilDateKey(new Date(), timeZone());

  const fail = (res: Response, out: { status: number; error: string }) => res.status(out.status).json({ error: out.error });

  // The path's moon: the open moon's walkthrough and send-by days and where the holder's recap stands (server/lib/pathFacts.ts).
  // An older moon still in Draft or Returned speaks first, the way the member's own page opens on it.
  providePathFacts("moon", async (uid, _now, held) => {
    if (effectiveLifecycle(MOON_REVIEW_MODULE) === "off") return { moon: null };
    const pool = getPool();
    const rhythm = await rhythmDoc(pool).catch(() => undefined);
    const moon = resolveMoon(activeClock(), defaultCycleId(activeClock(), await store.recapsOf(pool, uid), new Date(), timeZone()), timeZone(), new Date(), rhythm);
    if (!moon) return { moon: null };
    const recap = await store.recapFor(pool, uid, moon.ref.cycleId);
    const asks = { today: today(), walkthroughDay: moon.ref.endOfMoonFriday, sendBy: moon.ref.sendBy, recap: recap?.status ?? ("none" as const), returnedNote: recap?.status === "returned" };
    // Read only for somebody who came once the walkthrough had come, since this runs on every page: it asks everybody else already.
    const paid = held.some((s) => !s.lapsed) && !moonAsks({ moon: asks, seatings: held }) && termsCarryMoney((await loadFrame(pool, uid, moon, frameDeps())).terms);
    return { moon: { ...asks, ...(paid ? { paid } : {}) } };
  });

  /*
   * THE MOON AND THE SEASON FOR ONE MEMBER (GET /api/me/cycle): the moon popover's one read (shared/myCycle.ts). Own
   * data only, signed in. Not behind the moon review module's gate, because the season half stands without it: with
   * the module off, `moon` and `past` are empty and the season is still drawn.
   */
  app.get(MY_CYCLE_ROUTE, async (req, res) => {
    const uid = await member(req, res);
    if (!uid) return;
    const tz = timeZone();
    const now = new Date();
    const day = today();
    const out: MyCycleResponse = { today: day, moon: null, past: [], season: null };

    if (effectiveLifecycle(MOON_REVIEW_MODULE) !== "off") {
      const pool = getPool();
      const rhythm = await rhythmDoc(pool).catch(() => undefined);
      const open = resolveMoon(activeClock(), null, tz, now, rhythm);
      if (open) {
        const mine = await myMoon(pool, uid, open, { ...frameDeps(), clock: activeClock(), cashPayHolderNames });
        const next = moonOf(activeClock().boundsFor(new Date(open.bounds.endsAt.getTime() + 1000)), tz, rhythm);
        const ref = (m: Moon): CycleMoon => ({
          cycleId: m.ref.cycleId,
          firstDay: m.ref.firstDay,
          lastDay: m.ref.lastDay,
          periodWords: m.ref.periodWords,
          endOfMoonFriday: m.ref.endOfMoonFriday,
          sendBy: m.ref.sendBy,
          halfwayDay: m.ref.halfwayDay,
          href: moonDeepLink(m.ref.cycleId),
        });
        const here = mine.moons.find((x) => x.cycleId === open.ref.cycleId);
        out.moon = {
          ...ref(open),
          // Where My moon names a later moon's walkthrough as their first, the review below is not theirs to send.
          asks: !mine.firstRecapOn || mine.firstRecapOn === open.ref.endOfMoonFriday,
          review: { status: mine.recap?.status ?? null, statusWords: here?.statusWords ?? "" },
          invoice: mine.invoiceNeeded
            ? { dueOn: invoiceDueOn(open.ref.sendBy, numberVar(INVOICE_DUE_DIAL)), status: mine.invoice?.status ?? null, statusLine: mine.invoice?.statusLine ?? null }
            : null,
          next: ref(next),
        };
        out.past = mine.moons
          .filter((x) => x.cycleId !== open.ref.cycleId && x.status !== null)
          .sort((a, b) => b.cycleId.localeCompare(a.cycleId))
          .map((x) => ({ cycleId: x.cycleId, periodWords: x.periodWords, status: x.status, statusWords: x.statusWords, href: moonDeepLink(x.cycleId) }));
      }
    }

    const state = deps.seasonState();
    const current = state.current;
    if (current?.startsOn) {
      const dated = (state.seasons ?? []).filter((x: { startsOn?: string }) => !!x.startsOn);
      const upcoming = [...dated].sort((a, b) => String(a.startsOn).localeCompare(String(b.startsOn))).find((x) => String(x.startsOn) > day) ?? null;
      out.season = {
        name: String(current.name ?? ""),
        startsOn: String(current.startsOn),
        endsOn: current.endsOn ? String(current.endsOn) : null,
        review: current.endsOn ? seasonReviewWindow(String(current.endsOn), numberVar(SEASON_REVIEW_DIAL)) : null,
        upcoming: upcoming ? { name: String(upcoming.name ?? ""), startsOn: String(upcoming.startsOn), endsOn: upcoming.endsOn ? String(upcoming.endsOn) : null } : null,
      };
    }
    res.json(out);
  });

  app.get(MOON_ROUTES.myMoon, async (req, res) => {
    const uid = await member(req, res);
    if (!uid) return;
    const pool = getPool();
    const asked = (req.query as Record<string, unknown>)?.cycle;
    const cycle = typeof asked === "string" && asked ? asked : defaultCycleId(activeClock(), await store.recapsOf(pool, uid), new Date(), timeZone());
    const moon = await moonFor(cycle, res);
    if (!moon) return;
    res.json(await myMoon(pool, uid, moon, { ...frameDeps(), clock: activeClock(), cashPayHolderNames }));
  });

  app.post(MOON_ROUTES.gather, async (req, res) => {
    const uid = await writer(req, res);
    if (!uid) return;
    const moon = await moonFor(req.params.cycle, res);
    if (!moon) return;
    const pool = getPool();
    const frame = await loadFrame(pool, uid, moon, frameDeps());
    const { recap, added } = await gatherMoon(pool, uid, moon, frame, {
      ...frameDeps(),
      accomplishments: (ownerId) => accomplishmentsOf(pool, ownerId, { lapseContext: deps.lapseContext }),
    });
    const body: GatherResponse = { added, items: await store.itemsOf(pool, recap.id) };
    res.json(body);
  });

  // On (Rye, 3 November): one ask_sera call, its progress polled through GET /api/me/moon.
  app.post(MOON_ROUTES.askSera, async (req, res) => {
    const uid = await writer(req, res);
    if (!uid) return;
    const moon = await moonFor(req.params.cycle, res);
    if (!moon) return;
    const pool = getPool();
    const out = await askSera(pool, uid, moon, await loadFrame(pool, uid, moon, frameDeps()), {
      client: () => {
        const pre = preflight();
        return pre.ok ? pre.client : null;
      },
      nameOf,
    });
    if (!out.ok) return fail(res, out);
    res.json(out.value);
  });

  app.post(MOON_ROUTES.sendInvoice, async (req, res) => {
    const uid = await writer(req, res);
    if (!uid) return;
    const moon = await moonFor(req.params.cycle, res);
    if (!moon) return;
    const pool = getPool();
    const out = await sendInvoice(pool, uid, moon, await loadFrame(pool, uid, moon, frameDeps()), req.body, { notify: deps.notify, keyHolders: deps.keyHolders });
    if (!out.ok) return fail(res, out);
    if (deps.afterInvoiceSent) await deps.afterInvoiceSent(uid, out.value.invoice).catch(() => undefined);
    res.json(out.value);
  });

  app.get(MOON_ROUTES.nextGoals, async (req, res) => {
    const uid = await member(req, res);
    if (!uid) return;
    const moon = await moonFor(req.params.cycle, res);
    if (!moon) return;
    res.json(await nextGoals(getPool(), uid, nextCycleId(moon)));
  });

  app.put(MOON_ROUTES.nextGoals, async (req, res) => {
    const uid = await writer(req, res);
    if (!uid) return;
    const moon = await moonFor(req.params.cycle, res);
    if (!moon) return;
    const out = await putNextGoals(getPool(), uid, nextCycleId(moon), req.body);
    if (!out.ok) return fail(res, out);
    res.json(out.value);
  });

  app.patch(MOON_ROUTES.scoreGoal, async (req, res) => {
    const uid = await writer(req, res);
    if (!uid) return;
    const out = await scoreOneGoal(getPool(), uid, String(req.params.id ?? ""), req.body);
    if (!out.ok) return fail(res, out);
    res.json(out.value);
  });

  app.post(MOON_ROUTES.importPack, async (req, res) => {
    const uid = await writer(req, res);
    if (!uid) return;
    const moon = await moonFor(req.params.cycle, res);
    if (!moon) return;
    const pool = getPool();
    const out = await importPack(pool, uid, moon, await loadFrame(pool, uid, moon, frameDeps()), req.body, {
      nextCycleId: nextCycleId(moon),
      members: async () => (await members.all()).map((m: any) => ({ userId: String(m.id), name: String(m.name ?? "") })),
    });
    if (!out.ok) return fail(res, out);
    res.json(out.value);
  });

  app.post(MOON_ROUTES.addItem, async (req, res) => {
    const uid = await writer(req, res);
    if (!uid) return;
    const moon = await moonFor(req.params.cycle, res);
    if (!moon) return;
    const pool = getPool();
    const out = await addItem(pool, uid, moon, await loadFrame(pool, uid, moon, frameDeps()), req.body);
    if (!out.ok) return fail(res, out);
    res.status(201).json(out.value);
  });

  app.patch(MOON_ROUTES.editItem, async (req, res) => {
    const uid = await writer(req, res);
    if (!uid) return;
    const pool = getPool();
    const heldRoleIdsOf = async (cycleId: string) => {
      const moon = resolveMoon(activeClock(), cycleId, timeZone());
      return moon ? (await loadFrame(pool, uid, moon, frameDeps())).roles.map((r) => r.roleId) : [];
    };
    const out = await editItem(pool, uid, String(req.params.id ?? ""), req.body, heldRoleIdsOf);
    if (!out.ok) return fail(res, out);
    res.json(out.value);
  });

  const audit = (e: Parameters<typeof recordEvent>[1]) => recordEvent(getPool(), e);

  // Sending a recap and taking one back are a person's presses (server/lib/agentPersonPresses.ts). A request that
  // came through an agent is answered at the first line of each door, before the door asks who it is.
  app.post(MOON_ROUTES.sendRecap, async (req, res) => {
    if (personPressRefused(req, res, RECAP_PRESS_WORDS)) return;
    const uid = await writer(req, res);
    if (!uid) return;
    const moon = await moonFor(req.params.cycle, res);
    if (!moon) return;
    const pool = getPool();
    const out = await sendRecap(pool, uid, moon, await loadFrame(pool, uid, moon, frameDeps()), req.body, {
      recordEvent: audit,
      notify: deps.notify,
      nameOf,
      tensionDeps: { notify: deps.notify, timeZone, sessionsOn: () => effectiveLifecycle("sessions") !== "off" },
    });
    if (!out.ok) return fail(res, out);
    res.json(out.value);
  });

  app.post(MOON_ROUTES.takeBack, async (req, res) => {
    if (personPressRefused(req, res, RECAP_PRESS_WORDS)) return;
    const uid = await writer(req, res);
    if (!uid) return;
    const moon = await moonFor(req.params.cycle, res);
    if (!moon) return;
    const pool = getPool();
    const frame = await loadFrame(pool, uid, moon, frameDeps());
    const route = await store.payRouteOf(pool, uid);
    const payers = await payersDoc(pool);
    const settings = await settingsDoc(pool);
    const out = await takeBack(pool, uid, moon, { recordEvent: audit }, (stored) => invoiceViewOf({ stored, terms: frame.terms, moon, route, payers, settings, today: today() }));
    if (!out.ok) return fail(res, out);
    res.json(out.value);
  });

  app.get(MOON_ROUTES.payRoute, async (req, res) => {
    const uid = await member(req, res);
    if (!uid) return;
    res.json(await payRouteResponse(getPool(), uid, await cashPayHolderNames()));
  });

  app.put(MOON_ROUTES.payRoute, async (req, res) => {
    const uid = await writer(req, res);
    if (!uid) return;
    const out = await putPayRoute(getPool(), uid, req.body);
    if (!out.ok) return fail(res, out);
    res.json(await payRouteResponse(getPool(), uid, await cashPayHolderNames()));
  });

  app.get(MOON_ROUTES.memberMoon, async (req, res) => {
    const reader = await member(req, res);
    if (!reader) return;
    const pool = getPool();
    const handle = String(req.params.handle ?? "").replace(/^@/, "").slice(0, 64);
    const ownerId = handle ? await userIdForHandle(pool, handle) : null;
    if (!ownerId) return res.status(404).json({ error: "not_found" });
    const moon = await moonFor((req.query as Record<string, unknown>)?.cycle ?? null, res);
    if (!moon) return;
    res.json(await memberMoon(pool, ownerId, moon, {
      ...frameDeps(),
      // `accomplishmentsOf` read AS the reader: only the room tasks `canSeeTask` lets them see.
      visibleRoomEntries: async () => {
        const moons = await accomplishmentsOf(pool, ownerId, { lapseContext: deps.lapseContext }, { viewer: { userId: reader, admin: false } });
        return new Set(moons.flatMap((m) => m.items.map((a) => a.entryId)));
      },
    }));
  });

  // A member's own token pay from End of Moon, with any change a Treasurer or founder made and why (shared/moonRewardReview.ts).
  app.get(PAY_BOARD_ROUTES.mine, async (req, res) => {
    const uid = await member(req, res);
    if (!uid) return;
    res.json(await myRewards(getPool(), uid, { nameOf, keyHolders: deps.keyHolders }));
  });
  // The member's own answer is a person's press as well, held the same way.
  app.post(PAY_BOARD_ROUTES.reply, async (req, res) => {
    if (personPressRefused(req, res, PAY_REPLY_PRESS_WORDS)) return;
    const uid = await writer(req, res);
    if (!uid) return;
    const out = await replyToReward(getPool(), uid, req.body, { notify: deps.notify });
    if (!out.ok) return refuseWith(res, out.status, out);
    res.json(out.value);
  });

  registerReviewDoors(app, { ...deps, moonFor, nextCycleId, nameOf, frameDeps });
}
