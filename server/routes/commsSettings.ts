/**
 * COMMS SETTINGS AND THE OVERVIEW, `/api/admin/comms/settings*` and
 * `/api/admin/comms/overview` (the comms build spec 5.2, 5.15, 5.16 and 6).
 *
 * Rye, 2026-10-02: everything a founder has to supply is added and edited in
 * the Comms admin, so every founder of every village can do it themselves.
 * These routes are the server half of that screen: the checklist, an editor
 * behind each item, the provider setup through Resend's own API, and the test
 * email that proves the whole chain.
 *
 *   GET  /settings                 the checklist and everything the editors show
 *   PUT  /settings                 a person's edit: postal address, tick-box words,
 *                                  recap questions, path contacts, rehearsal inbox,
 *                                  Pause all, investor words reviewed
 *   PUT  /settings/sender          the From line's name and address
 *   GET  /settings/domain          the domain's live status and DNS records
 *   POST /settings/domain          add (or adopt) the sending domain
 *   POST /settings/domain/verify   ask the provider to look again
 *   POST /settings/domain/confirm  a person vouches, when the key cannot ask
 *   POST /settings/key-rights      ask Resend whether the key may only send
 *   POST /settings/webhook         connect delivery reports with one press
 *   PUT  /settings/webhook         paste the signing secret by hand, or clear it
 *   POST /settings/test            send yourself a test email
 *   GET  /overview                 the Overview screen
 *
 * The provider key itself is saved through the existing secrets route,
 * `PUT /api/admin/integrations/resend_api_key`, and the dials through the
 * existing variables route. Neither has a second door here.
 *
 * ── WHERE THIS IS REGISTERED ───────────────────────────────────────────────
 *
 * From server/routes/comms.ts, so it inherits that module's placement: after
 * `express.json()`, the admin audit and the default-deny gate, and NOT behind
 * `requireModule("comms")`. A village sets up its sending before it turns
 * anything on (shared/modules.ts says the same for the `comms` module).
 *
 * Two doors (the lead, 23 Dec 2026). The provider's setup (the sender, the
 * domain and its checks, key rights, delivery reports and their secret) asks
 * `isAdmin`, with `operator.secrets` named for each route in ROUTE_POWERS
 * (server/lib/operatorRoutes.ts), as the integrations routes do. The rest
 * asks the one gate for `comms.manage`: every change through
 * `guardCapability`, every read through `mayStillSee`, because a GET carries
 * no break-glass. `GET /settings` answers a `comms.manage` holder who is not
 * an admin with `mailHolderView`.
 */
import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import { addressProblem } from "../../shared/comms/address";
import { DEFAULT_JOURNEYS } from "../../shared/comms/defaults/journeys";
import { addressOnDomain, domainProblem, keyRightsFingerprint, normalizeDomain, senderNameProblem, type CommsSettings } from "../../shared/comms/settings";
import { GAME_CONFIG } from "../../shared/gameConfig";
import type { AppDeps } from "../lib/appDeps";
import { escapeHtml, validEmailSender } from "../lib/comms/mailer";
import { post } from "../lib/comms/postOffice";
import {
  DELIVERY_REPORT_EVENTS,
  manualDomainSteps,
  manualWebhookSteps,
  resendAdmin,
  webhookUrl,
  type AdminAnswer,
  type ProviderDomain,
} from "../lib/comms/resendAdmin";
import { adminAddresses, readCommsSettings, recordCommsSettings, senderParts, writeCommsSettings } from "../lib/comms/settings";
import { PATH_INBOX, buildChecklist, gatherSetupFacts, readinessOf, testEmailDelivered } from "../lib/comms/setup";
import { effectiveLifecycle } from "../lib/modules";
import { NO_VILLAGE_SECRETS_KEY_SENTENCE, putSecret, secretStatus, secretValue, villageSecretsConfigured } from "../lib/secrets";
import { messageCountsByStatus } from "../repos/commsMessages";
import {
  TEST_EMAIL_ORIGIN,
  activeEnrollmentCounts,
  journeyStates,
  messageCountsByKind,
  recentFailures,
  scheduledLetters,
  upcomingEmails,
} from "../repos/commsOverview";
import { refusalWords, refuse } from "../lib/refuse";

export type CommsSettingsDeps = Pick<
  AppDeps,
  | "authedUser"
  | "isAdmin"
  | "guardCapability"
  | "mayStillSee"
  | "adminActor"
  | "getPool"
  | "commsPostOffice"
  | "members"
  | "isPresent"
  | "projectName"
> & {
  /**
   * Who holds a power live, counted the way the gate counts (lapsed terms
   * out, a warning badge's deny beating a role): `liveHoldersOf` in
   * server/index.ts, the one spelling the redemption door and a raised hand use.
   */
  liveHoldersOf(capability: string): Promise<string[]>;
  /**
   * The `email-config` document through its boot cache. It holds the From
   * line and the path inboxes, and the mailer reads it from that cache, so a
   * sender saved anywhere else would not be used until a restart.
   */
  emailConfigRepo: { get(): any; put(doc: any): Promise<any> };
  /** The jobs "run now" runs (server/routes/comms.ts), for the Overview's buttons. */
  jobs: readonly string[];
};

/** The Overview's window for numbers and failures, and its window for what is scheduled. */
const NUMBERS_DAYS = 30;
const UPCOMING_DAYS = 7;

/** One person may send themselves this many tests in this window. */
const TESTS_PER_WINDOW = 6;
const TEST_WINDOW_MS = 10 * 60 * 1000;

const REFUSED = { status: 403, body: { ...refusalWords("comms.runningVillageSEmailAppointment", "Running the village's email is an appointment") } };

const nowIso = (): string => new Date().toISOString();

/** A provider refusal, in the words a founder can act on, and the status to answer it with. */
function providerRefusal(a: Extract<AdminAnswer<unknown>, { ok: false }>): { status: number; error: string } {
  switch (a.refusal) {
    case "no_key":
      return { status: 409, ...refusalWords("comms.pasteResendKeyFirstStep", "Paste the Resend key first. This step talks to Resend with it.") };
    case "bad_key":
      return { status: 409, error: `Resend did not accept the key. Paste it again from resend.com/api-keys. (${a.error})` };
    case "not_found":
      return { status: 404, ...refusalWords("comms.resendNoRecordDomainAny", "Resend has no record of that domain any more. Add it again.") };
    case "unavailable":
      return { status: 502, error: `Resend is busy or having trouble. Try again in a minute. (${a.error})` };
    case "unreachable":
      return { status: 502, error: `Resend could not be reached. Try again in a minute. (${a.error})` };
    default:
      return { status: 422, error: a.error };
  }
}

/** The stored settings a person who runs the mail reads: their own editors' fields, and the domain's name and state. */
export const MAIL_HOLDER_SETTINGS = [
  "senderName",
  "domain",
  "domainStatus",
  "domainCheckedAt",
  "postalAddress",
  "consentText",
  "recapQuestions",
  "pathContacts",
  "investorWordsReviewed",
  "rehearsalTo",
  "paused",
  "webhookConnectedAt",
] as const;

interface FullSettingsAnswer {
  lifecycle: unknown;
  ready: boolean;
  checklist: ReadonlyArray<{ detail: string }>;
  settings: object;
  key: { configured: boolean; last4: string | null };
  webhook: { configured: boolean; lastReportAt: unknown };
  sender: unknown;
  paths: unknown;
  members: unknown;
  holders: unknown;
  admins: unknown;
  testEmail: unknown;
  me: unknown;
}

/**
 * THE SETTINGS ANSWER FOR A PERSON WHO RUNS THE MAIL WITHOUT SETTING THE PROVIDER UP (`comms.manage`, not admin): the
 * checklist, the everyday settings, the From line, the paths and who answers them, who runs comms, the rehearsal
 * inbox's fallback, the last test, and whether a key and delivery reports are configured. Left out: the key's last
 * four, where it lives, when and by whom it was saved, the provider's ids for the domain and the webhook, what the key
 * may do, who connected or confirmed what, the delivery reports' address, and whether the deployment can seal
 * secrets. Every field is named, at the top and inside `settings`, so a field added later reaches an admin only until
 * somebody decides otherwise. Pure.
 */
export function mailHolderView<P extends FullSettingsAnswer>(p: P) {
  const settings = Object.fromEntries(
    Object.entries(p.settings).filter(([k]) => (MAIL_HOLDER_SETTINGS as readonly string[]).includes(k)),
  ) as Pick<CommsSettings, (typeof MAIL_HOLDER_SETTINGS)[number]>;
  const ending = p.key.last4 ? `, ending in ${p.key.last4}` : "";
  return {
    lifecycle: p.lifecycle as P["lifecycle"],
    ready: p.ready,
    checklist: p.checklist.map((i) => (ending && i.detail.includes(ending) ? { ...i, detail: i.detail.split(ending).join("") } : i)) as P["checklist"],
    settings,
    key: { configured: p.key.configured },
    webhook: { configured: p.webhook.configured, lastReportAt: p.webhook.lastReportAt as P["webhook"]["lastReportAt"] },
    sender: p.sender as P["sender"],
    paths: p.paths as P["paths"],
    members: p.members as P["members"],
    holders: p.holders as P["holders"],
    admins: p.admins as P["admins"],
    testEmail: p.testEmail as P["testEmail"],
    me: p.me as P["me"],
  };
}

export function register(app: Express, deps: CommsSettingsDeps): void {
  const { authedUser, isAdmin, guardCapability, mayStillSee, adminActor, getPool, commsPostOffice } = deps;
  const { members, isPresent, projectName, liveHoldersOf, emailConfigRepo, jobs } = deps;

  const admin = () => resendAdmin({ apiKey: () => secretValue("resend_api_key") });
  const pathIds = (): string[] => GAME_CONFIG.paths.map((p) => p.id);
  const displayName = (m: any): string => String(m?.name ?? "").trim() || String(m?.handle ?? "").trim() || "A member";

  /** Who is acting, by name, for the record. A shared admin password is "an admin". */
  async function actorOf(req: Request): Promise<{ id: string; name: string } | null> {
    const user = await authedUser(req);
    if (user) return { id: String(user.id), name: displayName(user) };
    const a = adminActor(req);
    return a ? { id: String(a.id), name: String(a.name ?? "").trim() || "an admin" } : null;
  }

  /** The look every read and every change answers with, so the screen redraws from one source. */
  async function settingsPayload(req: Request) {
    const facts = await gatherSetupFacts({ getPool });
    const all = await members.all();
    const present = all.filter((m) => isPresent(m));
    const names: Record<string, string> = Object.fromEntries(present.map((m) => [String(m.id), displayName(m)]));
    const holderIds = await liveHoldersOf("comms.manage");
    facts.holders = holderIds.map((id) => names[id]).filter((n): n is string => !!n);
    facts.memberNames = names;
    facts.adminEmails = adminAddresses(all, isPresent);
    const checklist = buildChecklist(facts);
    const { ready } = readinessOf(checklist);
    const key = secretStatus("resend_api_key");
    const hook = secretStatus("resend_webhook_secret");
    const parts = senderParts(facts.sender.line);
    const user = await authedUser(req);
    const s = facts.settings;
    const payload = {
      lifecycle: effectiveLifecycle("comms"),
      ready,
      checklist,
      settings: s,
      key: { configured: key.configured, source: key.source, last4: key.last4, setAt: key.setAt, setBy: key.setBy ? names[key.setBy] ?? null : null },
      webhook: {
        configured: hook.configured,
        source: hook.source,
        url: webhookUrl(commsPostOffice.origin()),
        events: DELIVERY_REPORT_EVENTS,
        connectedAt: s.webhookConnectedAt,
        connectedBy: s.webhookConnectedBy,
        byHand: hook.configured && hook.source === "admin" && !s.webhookId,
        lastReportAt: facts.lastReportAt,
      },
      sender: { line: facts.sender.line, source: facts.sender.source, name: parts.name || s.senderName, address: parts.address },
      paths: facts.paths.map((p) => ({ ...p, inbox: PATH_INBOX[p.id] ?? null })),
      members: present.map((m) => ({ id: String(m.id), name: displayName(m) })).sort((a, b) => a.name.localeCompare(b.name)),
      holders: holderIds.map((id) => ({ id, name: names[id] ?? "A member who has left" })),
      admins: facts.adminEmails,
      testEmail: facts.testEmail
        ? {
            status: facts.testEmail.status,
            toEmail: facts.testEmail.toEmail,
            createdAt: facts.testEmail.createdAt,
            delivered: testEmailDelivered(facts.testEmail),
          }
        : null,
      me: { email: user?.email ? String(user.email) : null },
      secretsKeySet: villageSecretsConfigured(),
    };
    // Whoever may set the provider up reads all of it; a person who runs the mail reads what their pages use.
    return (await isAdmin(req)) ? payload : mailHolderView(payload);
  }

  /** A read's two refusals, the status route's own: no member session, then no power to look. */
  async function mayLook(req: Request, res: Response): Promise<boolean> {
    if (!(await authedUser(req))) {
      refuse(res, 401, "comms.signSeeVillageSEmail", "Sign in to see the village's email");
      return false;
    }
    if (!(await mayStillSee(req, "comms.manage"))) {
      res.status(403).json(REFUSED.body);
      return false;
    }
    return true;
  }


  /**
   * THE MAIL PROVIDER'S SETUP (the sending domain, what the key may do, the From line, delivery reports and their
   * signing secret) is asked the way the village's other provider keys are (the lead, 23 Dec 2026): `isAdmin`, which
   * also lets through a holder of the power `ROUTE_POWERS` names for the route, `operator.secrets`
   * (server/lib/operatorRoutes.ts), as `PUT /api/admin/integrations/:key` and `PUT /api/admin/email-config` do. The
   * village's everyday mail (letters, journeys, words, the queue, Pause all, the rehearsal inbox, a test to yourself)
   * stays with `comms.manage`.
   */
  async function maySetUp(req: Request, res: Response): Promise<boolean> {
    if (await isAdmin(req)) return true;
    res.status(401).json({ error: "auth_required" });
    return false;
  }

  app.get("/api/admin/comms/settings", async (req, res) => {
    if (!(await mayLook(req, res))) return;
    res.json(await settingsPayload(req));
  });

  app.put("/api/admin/comms/settings", async (req, res) => {
    if (!(await guardCapability(req, res, "comms.manage", REFUSED))) return;
    const body = req.body ?? {};
    // A path's contact must be somebody who can actually write back.
    if (body.pathContacts && typeof body.pathContacts === "object") {
      for (const id of Object.values(body.pathContacts as Record<string, unknown>)) {
        if (typeof id !== "string" || !id.trim()) continue;
        const m = await members.byId(id.trim());
        if (!m || !isPresent(m)) {
          return refuse(res, 400, "comms.personNotMemberWhoWrite", "That person is not a member who can write back. Choose somebody from the list.");
        }
      }
    }
    const actor = await actorOf(req);
    const r = await writeCommsSettings(getPool(), body, { pathIds: pathIds(), reviewer: actor?.name ?? null });
    if (!r.ok) return res.status(400).json({ error: r.error });
    res.json({ changed: r.changed, ...(await settingsPayload(req)) });
  });

  app.put("/api/admin/comms/settings/sender", async (req, res) => {
    if (!(await maySetUp(req, res))) return;
    const name = String(req.body?.name ?? "").trim();
    const address = String(req.body?.address ?? "").trim();
    const pool = getPool();
    if (!name && !address) {
      // Clearing the sender stops every email, which is a real choice and
      // says so on the checklist.
      await emailConfigRepo.put({ ...(emailConfigRepo.get() ?? {}), sender: "" });
      await recordCommsSettings(pool, { senderName: null });
      return res.json(await settingsPayload(req));
    }
    const nameProblem = senderNameProblem(name);
    if (nameProblem) return res.status(400).json({ error: nameProblem });
    if (addressProblem(address) !== null) return refuse(res, 400, "comms.senderAddressDoesNotLook", "The sender address does not look like an email address.");
    const settings = await readCommsSettings(pool);
    if (settings.domain && !addressOnDomain(address, settings.domain)) {
      return refuse(res, 400, "comms.addressEndDomainVillageSends", "The address has to end in @{domain}, the domain this village sends from.", { domain: settings.domain });
    }
    const line = `${name} <${address}>`;
    if (!validEmailSender(line)) return refuse(res, 400, "comms.nameAddressCannotMakeEmail", "That name and address cannot make an email's From line.");
    await emailConfigRepo.put({ ...(emailConfigRepo.get() ?? {}), sender: line });
    await recordCommsSettings(pool, { senderName: name });
    res.json(await settingsPayload(req));
  });

  /** The domain panel: what the provider says now, recorded so the checklist agrees. */
  async function domainPanel(pool: ReturnType<typeof getPool>) {
    const s = await readCommsSettings(pool);
    if (!s.domain) return { domain: null, status: "none", records: [], byHand: false, steps: [] as string[] };
    if (!s.domainId) {
      return { domain: s.domain, status: s.domainStatus, records: [], byHand: true, steps: manualDomainSteps(s.domain) };
    }
    const got = await admin().getDomain(s.domainId);
    if (!got.ok) {
      if (got.refusal === "no_rights") {
        return { domain: s.domain, status: s.domainStatus, records: [], byHand: true, steps: manualDomainSteps(s.domain) };
      }
      return { domain: s.domain, status: s.domainStatus, records: [], byHand: false, steps: [], error: providerRefusal(got).error };
    }
    if (got.value.status !== s.domainStatus) {
      await recordCommsSettings(pool, { domainStatus: got.value.status, domainCheckedAt: nowIso() });
    }
    return { domain: s.domain, status: got.value.status, records: got.value.records, byHand: false, steps: [] };
  }

  app.get("/api/admin/comms/settings/domain", async (req, res) => {
    if (!(await maySetUp(req, res))) return;
    res.json(await domainPanel(getPool()));
  });

  app.post("/api/admin/comms/settings/domain", async (req, res) => {
    if (!(await maySetUp(req, res))) return;
    const name = normalizeDomain(String(req.body?.name ?? ""));
    const problem = domainProblem(name);
    if (problem) return res.status(400).json({ error: problem });
    const pool = getPool();
    const api = admin();
    // Adopt a domain already added in Resend before making a second one.
    const listed = await api.listDomains();
    let made: AdminAnswer<ProviderDomain>;
    if (listed.ok) {
      const existing = listed.value.find((d) => d.name === name);
      made = existing ? await api.getDomain(existing.id) : await api.createDomain(name);
    } else {
      made = listed;
    }
    if (!made.ok) {
      if (made.refusal !== "no_rights") {
        const r = providerRefusal(made);
        return res.status(r.status).json({ error: r.error });
      }
      // A key that can only send: keep the name, and hand the founder the steps.
      await recordCommsSettings(pool, { domain: name, domainId: null, domainStatus: "unknown", domainCheckedAt: null, domainConfirmedBy: null });
    } else {
      await recordCommsSettings(pool, {
        domain: name,
        domainId: made.value.id,
        domainStatus: made.value.status,
        domainCheckedAt: nowIso(),
        domainConfirmedBy: null,
      });
    }
    res.json({ ...(await settingsPayload(req)), domainPanel: await domainPanel(pool) });
  });

  app.post("/api/admin/comms/settings/domain/verify", async (req, res) => {
    if (!(await maySetUp(req, res))) return;
    const pool = getPool();
    const s = await readCommsSettings(pool);
    if (!s.domain) return refuse(res, 409, "comms.addSendingDomainFirst", "Add the sending domain first.");
    if (!s.domainId) {
      return refuse(res, 409, "comms.keyCannotAskResendAbout", "This key cannot ask Resend about the domain. Verify it in Resend's dashboard, then confirm it here.");
    }
    const api = admin();
    const asked = await api.verifyDomain(s.domainId);
    const got = asked.ok ? await api.getDomain(s.domainId) : asked;
    if (!got.ok) {
      const r = providerRefusal(got);
      return res.status(r.status).json({ error: r.error });
    }
    await recordCommsSettings(pool, { domainStatus: got.value.status, domainCheckedAt: nowIso() });
    res.json({ ...(await settingsPayload(req)), domainPanel: await domainPanel(pool) });
  });

  app.post("/api/admin/comms/settings/domain/confirm", async (req, res) => {
    if (!(await maySetUp(req, res))) return;
    const pool = getPool();
    const s = await readCommsSettings(pool);
    if (!s.domain) return refuse(res, 409, "comms.addSendingDomainFirst", "Add the sending domain first.");
    if (s.domainId) {
      return refuse(res, 409, "comms.keyAskResendAboutDomain", "This key can ask Resend about the domain itself, so press Check verification.");
    }
    if (typeof req.body?.verified !== "boolean") return refuse(res, 400, "comms.sayWhetherResendShowsDomain", "Say whether Resend shows the domain as verified, yes or no.");
    const actor = await actorOf(req);
    if (req.body.verified) {
      if (!actor) return refuse(res, 401, "comms.confirmingDomainHandNeedsNamed", "Confirming the domain by hand needs a named person.");
      await recordCommsSettings(pool, { domainStatus: "verified", domainConfirmedBy: actor.name, domainCheckedAt: nowIso() });
    } else {
      await recordCommsSettings(pool, { domainStatus: "unknown", domainConfirmedBy: null, domainCheckedAt: null });
    }
    res.json({ ...(await settingsPayload(req)), domainPanel: await domainPanel(pool) });
  });

  /*
   * WHAT THE KEY MAY DO, asked of Resend once and recorded against this key.
   *
   * The setup game's last spring planting trades the full-access key for one
   * that can only send. Nothing else tells the two apart, so this asks Resend
   * the one question a send-only key is refused (listing the domains) and
   * keeps the answer beside the key's fingerprint, never the key. A key saved
   * later, through any door, reads as not yet asked.
   */
  app.post("/api/admin/comms/settings/key-rights", async (req, res) => {
    if (!(await maySetUp(req, res))) return;
    const key = secretStatus("resend_api_key");
    if (!key.configured) return refuse(res, 409, "comms.pasteResendKeyFirstStep", "Paste the Resend key first. This step talks to Resend with it.");
    const asked = await admin().listDomains();
    if (!asked.ok && asked.refusal !== "no_rights") {
      const r = providerRefusal(asked);
      return res.status(r.status).json({ error: r.error });
    }
    await recordCommsSettings(getPool(), { keyRights: asked.ok ? "full" : "sending", keyRightsFor: keyRightsFingerprint(key) });
    res.json(await settingsPayload(req));
  });

  app.post("/api/admin/comms/settings/webhook", async (req, res) => {
    if (!(await maySetUp(req, res))) return;
    // Checked before anything is made at the provider: a webhook whose secret
    // this village cannot keep would only send reports nobody can verify.
    if (!villageSecretsConfigured()) return refuse(res, 503, "common.deploymentNoVillageSecretsKey", NO_VILLAGE_SECRETS_KEY_SENTENCE);
    const url = webhookUrl(commsPostOffice.origin());
    if (!url) {
      return refuse(res,
        409,
        "comms.serverDoesNotKnowIts", "This server does not know its own public address yet, so Resend would have nowhere to send reports. Set FRONTEND_URL in the host's settings.");
    }
    const actor = await actorOf(req);
    if (!actor) return refuse(res, 401, "comms.connectingDeliveryReportsNeedsNamed", "Connecting delivery reports needs a named person.");
    const made = await admin().createWebhook(url, DELIVERY_REPORT_EVENTS);
    if (!made.ok) {
      if (made.refusal === "no_rights") {
        return res.json({
          byHand: true,
          steps: manualWebhookSteps(url),
          ...(await settingsPayload(req)),
        });
      }
      const r = providerRefusal(made);
      return res.status(r.status).json({ error: r.error });
    }
    const pool = getPool();
    await putSecret(pool, "resend_webhook_secret", made.value.signingSecret, actor.id);
    await recordCommsSettings(pool, { webhookConnectedAt: nowIso(), webhookConnectedBy: actor.name, webhookId: made.value.id || null });
    res.json(await settingsPayload(req));
  });

  app.put("/api/admin/comms/settings/webhook", async (req, res) => {
    if (!(await maySetUp(req, res))) return;
    const secret = String(req.body?.secret ?? "").trim();
    const actor = await actorOf(req);
    if (!actor) return refuse(res, 401, "comms.changingDeliveryReportSecretNeeds", "Changing the delivery-report secret needs a named person.");
    const pool = getPool();
    if (!secret) {
      // Clearing needs no sealing key, the way the secrets store allows it.
      await putSecret(pool, "resend_webhook_secret", "", actor.id);
      await recordCommsSettings(pool, { webhookConnectedAt: null, webhookConnectedBy: null, webhookId: null });
      return res.json(await settingsPayload(req));
    }
    if (!/^whsec_[A-Za-z0-9+/=]{16,}$/.test(secret)) {
      return refuse(res,
        400,
        "comms.doesNotLookLikeResend", "That does not look like a Resend signing secret. It starts with whsec_, and Resend shows it on the webhook's page.");
    }
    if (!villageSecretsConfigured()) return refuse(res, 503, "common.deploymentNoVillageSecretsKey", NO_VILLAGE_SECRETS_KEY_SENTENCE);
    await putSecret(pool, "resend_webhook_secret", secret, actor.id);
    await recordCommsSettings(pool, { webhookConnectedAt: nowIso(), webhookConnectedBy: actor.name, webhookId: null });
    res.json(await settingsPayload(req));
  });

  /** Tests per person, in memory. Bounded, and a restart forgets it, which costs nothing. */
  const tests = new Map<string, { n: number; resetAt: number }>();

  app.post("/api/admin/comms/settings/test", async (req, res) => {
    if (!(await guardCapability(req, res, "comms.manage", REFUSED))) return;
    const user = await authedUser(req);
    const address = String(user?.email ?? "").trim();
    if (!user || addressProblem(address) !== null) {
      return refuse(res,
        409,
        "comms.signOwnAccountSendYourself", "Sign in with your own account to send yourself a test. A shared admin password has no inbox to send it to.");
    }
    const now = Date.now();
    const slot = tests.get(String(user.id));
    if (!slot || slot.resetAt < now) {
      if (tests.size > 1000) tests.clear();
      tests.set(String(user.id), { n: 1, resetAt: now + TEST_WINDOW_MS });
    } else if (++slot.n > TESTS_PER_WINDOW) {
      return refuse(res, 429, "comms.lotTestsFewMinutesWait", "That is a lot of tests in a few minutes. Wait a little and try again.");
    }

    /*
     * THE ONE EMAIL THIS SCREEN WRITES, built simply on purpose. The village's
     * letter layout is being written in the words lane at the same time
     * (shared/comms/letterHtml.ts), and a test of the sending chain must not
     * wait on it or depend on it: plain HTML and a plain-text part.
     */
    const village = projectName();
    const first = displayName(user).split(/\s+/)[0] || "there";
    const from = commsPostOffice.sender();
    const lines = [
      `Hello ${first},`,
      "This is the test email you asked for from Comms Settings.",
      `If you are reading it, ${village} can send email. Comms Settings marks this test as delivered once the delivery report arrives.`,
      `Sent to ${address}${from ? ` from ${from}` : ""}.`,
    ];
    const html =
      '<!doctype html><html><body style="font-family:system-ui,-apple-system,sans-serif;color:#1f2937;padding:24px;line-height:1.5">' +
      lines.map((l, i) => `<p${i === lines.length - 1 ? ' style="color:#6b7280;font-size:13px"' : ""}>${escapeHtml(l)}</p>`).join("") +
      "</body></html>";
    const result = await post(commsPostOffice, {
      // Every press is its own test.
      idempotencyKey: `${TEST_EMAIL_ORIGIN}:${user.id}:${crypto.randomUUID()}`,
      kind: "essential",
      origin: TEST_EMAIL_ORIGIN,
      to: { email: address, name: user.name ? String(user.name) : null, userId: String(user.id) },
      subject: `A test email from ${village}`,
      html,
      text: lines.join("\n\n"),
      urgent: true,
    });
    res.json({ result, ...(await settingsPayload(req)) });
  });

  app.get("/api/admin/comms/overview", async (req, res) => {
    if (!(await mayLook(req, res))) return;
    const pool = getPool();
    const facts = await gatherSetupFacts({ getPool });
    const checklist = buildChecklist(facts);
    const { ready, open } = readinessOf(checklist);
    const required = checklist.filter((i) => i.required);
    const [byStatus, byKind, upcoming, letters, rows, active, failures] = await Promise.all([
      messageCountsByStatus(pool, NUMBERS_DAYS),
      messageCountsByKind(pool, NUMBERS_DAYS),
      upcomingEmails(pool, UPCOMING_DAYS, 25),
      scheduledLetters(pool, UPCOMING_DAYS),
      journeyStates(pool),
      activeEnrollmentCounts(pool),
      recentFailures(pool, NUMBERS_DAYS, 20),
    ]);
    const held = new Map(rows.map((r) => [r.journeyKey, r]));
    const journeys = [
      ...DEFAULT_JOURNEYS.map((j) => j.key),
      ...rows.map((r) => r.journeyKey).filter((k) => !DEFAULT_JOURNEYS.some((j) => j.key === k)),
    ].map((key) => {
      const def = DEFAULT_JOURNEYS.find((j) => j.key === key);
      const row = held.get(key);
      return {
        key,
        kind: def?.kind ?? null,
        steps: def?.steps.length ?? null,
        state: row?.state ?? "off",
        edited: row?.edited ?? false,
        active: active[key] ?? 0,
      };
    });
    res.json({
      lifecycle: effectiveLifecycle("comms"),
      paused: facts.settings.paused,
      setup: {
        ready,
        done: required.filter((i) => i.done).length,
        total: required.length,
        open: open.map((i) => ({ key: i.key, label: i.label, fix: i.fix })),
      },
      numbers: { days: NUMBERS_DAYS, byStatus, byKind },
      upcoming: { days: UPCOMING_DAYS, total: upcoming.total, next: upcoming.next, letters },
      journeys,
      failures,
      jobs,
    });
  });
}
