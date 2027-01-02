/**
 * AUTOMATIC DELIVERY TO HYPHA (0484). The rules are in server/lib/hypha/operator.ts;
 * this file says who may open which door.
 *
 *   GET  /api/admin/hypha/auto-mint                            the key's address, each contract, every check, what was made
 *   POST /api/admin/hypha/auto-mint/key                        make the village a key nobody has seen
 *   POST /api/admin/hypha/auto-mint/contracts                  put a deployed contract here for one token
 *   POST /api/admin/hypha/auto-mint/contracts/:slug/arm        switch one token on, with the typed words
 *   POST /api/admin/hypha/auto-mint/contracts/:slug/disarm     switch it off
 *   POST /api/admin/hypha/auto-mint/run                        deliver now
 *   job  hypha-operator                                       does the same every five minutes
 *
 * ARMING A TOKEN SWITCHES NOTHING ON BY ITSELF. The village's setting
 * `hypha.delivery` does, through the same door and the same power as any other
 * setting, and server/lib/dialWrite.ts refuses it until a token here is armed.
 *
 * NO AGENT HAS ANY OF THESE. The path says mint, so the connector's money rule
 * (shared/agentAdmin.ts) keeps every one of them for a person, under every setting.
 *
 * Writing needs `token.mint`, the power that guards every way a token is made.
 * Making the key needs an admin as well, like every key the village holds, and
 * after launch it waits for a second person like every keystone.
 */
import type { Express, Request, Response } from "express";
import type { AppDeps } from "../lib/appDeps";
import { recordEvent } from "../lib/events";
import { hyphaAddresses } from "../lib/hypha/addresses";
import { createBridgeChain } from "../lib/hypha/bridgeChain";
import type { BridgeChain } from "../lib/hypha/bridgePort";
import type { Outcome } from "../lib/hypha/bridge";
import { addContract, adminDelivery, armToken, disarmToken, keyChangeRefusal, newOperatorKey, runDelivery, type DeliveryReport, type OperatorCtx } from "../lib/hypha/operator";
import { createOperatorChain } from "../lib/hypha/operatorChain";
import type { OperatorChain } from "../lib/hypha/operatorPort";
import { tokenDef } from "../lib/ledger";
import { effectiveLifecycle } from "../lib/modules";
import { refuse, refuseWith } from "../lib/refuse";
import { registerJob } from "../lib/scheduler";
import { NO_VILLAGE_SECRETS_KEY_SENTENCE, putSecret, secretValue, villageSecretsConfigured, villageSecretsRefusal } from "../lib/secrets";
import { plantingDoor } from "./plantingRequests";

/** The Integrations card. The Hypha module makes the key; this is where it is seen to be there, replaced by hand, or cleared. */
export const HYPHA_OPERATOR_KEY_CARD = {
  key: "hypha_operator_key" as const,
  title: "Hypha automatic delivery, signing key",
  unlocks:
    "Signs each member's move to Hypha while automatic delivery is on. It makes tokens only through the village's own contract, up to the cap the stewards set there for each period. Clear it and no new move is made by itself.",
  getAt: "Open the Hypha module, Automatic delivery, and press Make a key. Nobody has to see it or type it",
  placeholder: "0x and 64 letters and numbers, only if you must bring your own",
};

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "guardCapability" | "isAdmin" | "mayStillSee" | "notifyAdmins"> & {
  /** A test hands in chains of its own. The server dials Base. */
  chain?: BridgeChain;
  operatorChain?: OperatorChain;
};

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, guardCapability, isAdmin, mayStillSee, notifyAdmins } = deps;
  const chain = deps.chain ?? createBridgeChain(hyphaAddresses);
  const operator = deps.operatorChain ?? createOperatorChain();
  const ctx = (): OperatorCtx => ({ pool: getPool(), chain, operator, moduleOn: effectiveLifecycle("hypha") !== "off", key: () => secretValue("hypha_operator_key") });
  const slugOf = (raw: unknown) => String(raw ?? "").trim().toLowerCase();

  const note = (by: string | null, what: string, ref: string) =>
    recordEvent(getPool(), { kind: "audit", text: `hypha-operator:${what}`, actorUserId: by, entityType: "token", entityRef: ref, audience: "admin" });

  app.get("/api/admin/hypha/auto-mint", async (req, res) => {
    if (!(await isAdmin(req)) && !(await mayStillSee(req, "token.mint"))) return res.status(401).json({ error: "auth_required" });
    res.json(await adminDelivery(ctx()));
  });

  async function steward(req: Request, res: Response): Promise<string | null> {
    if (!(await guardCapability(req, res, "token.mint"))) return null;
    const user = await authedUser(req);
    if (!user) res.status(401).json({ error: "auth_required" });
    return user ? String(user.id) : null;
  }

  async function answer<T extends object>(res: Response, out: Outcome<T>, trail: () => Promise<unknown>): Promise<void> {
    if (!out.ok) return void refuseWith(res, out.status, out);
    await trail();
    res.json({ success: true });
  }

  app.post("/api/admin/hypha/auto-mint/key", async (req, res) => {
    if (!(await isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    const by = await steward(req, res);
    if (!by) return;
    if (req.body?.make !== true) return refuse(res, 400, "hypha.sayMakeKey", "Press Make a key to make one");
    const refused = await keyChangeRefusal(ctx(), req.body?.replace === true);
    if (refused) return refuseWith(res, 409, refused);
    if (!villageSecretsConfigured()) return res.status(503).json({ error: NO_VILLAGE_SECRETS_KEY_SENTENCE, message: villageSecretsRefusal() });
    const made = await newOperatorKey();
    const asked = await plantingDoor("hypha_operator_key", made.key, by);
    if (!asked) await putSecret(getPool(), "hypha_operator_key", made.key, by);
    await note(by, `${asked ? "key-asked" : "key-made"}:${made.address}`, "hypha_operator_key");
    res.status(asked ? 202 : 200).json({ success: true, address: made.address, waiting: asked?.message ?? null });
  });

  app.post("/api/admin/hypha/auto-mint/contracts", async (req, res) => {
    const by = await steward(req, res);
    if (!by) return;
    const slug = slugOf(req.body?.slug);
    const out = await addContract(ctx(), { slug, contract: req.body?.contract, deployTx: req.body?.deployTx, by });
    await answer(res, out, () => note(by, `contract:${out.ok ? out.contract : ""}`, slug));
  });

  app.post("/api/admin/hypha/auto-mint/contracts/:slug/arm", async (req, res) => {
    const by = await steward(req, res);
    if (!by) return;
    const slug = slugOf(req.params.slug);
    const out = await armToken(ctx(), { slug, words: req.body?.words, by });
    if (out.switchedOff) await tell({ made: 0, trouble: [{ slug, why: "older" }] });
    await answer(res, out, () => note(by, "armed:said it has had no outside review", slug));
  });

  app.post("/api/admin/hypha/auto-mint/contracts/:slug/disarm", async (req, res) => {
    const by = await steward(req, res);
    if (!by) return;
    const slug = slugOf(req.params.slug);
    await answer(res, await disarmToken(ctx(), { slug, by }), () => note(by, "disarmed", slug));
  });

  app.post("/api/admin/hypha/auto-mint/run", async (req, res) => {
    if (!(await steward(req, res))) return;
    const report = await runDelivery(ctx());
    await tell(report);
    res.json({ success: true, ...report });
  });

  /** What a person has to look at is told once a day for each token, however often the job meets it. */
  async function tell(report: DeliveryReport): Promise<void> {
    const day = new Date().toISOString().slice(0, 10);
    for (const t of report.trouble) {
      const name = tokenDef(t.slug)?.name ?? t.slug;
      const once = `hypha-operator:${t.slug}:${t.why}:${day}`;
      if (t.why === "older") {
        await note(null, "switched-off:the chain knows more than the books", t.slug);
        await notifyAdmins("payments_alert", "Automatic delivery to Hypha switched itself off. The village's key has sent more on Base than is written here, so nothing is signed until someone has looked", once, "/modules/hypha", undefined, { words: { key: "alert.hyphaBooksOlder", params: {} } });
      } else if (t.need) {
        const need = t.need;
        await notifyAdmins("payments_alert", `${name} is waiting to be made on Hypha. The village's key needs at least ${need} ether on Base`, once, "/modules/hypha", undefined, { words: { key: "alert.hyphaDeliveryGas", params: { name, need } } });
      } else {
        await notifyAdmins("payments_alert", `${name} is waiting to be made on Hypha, and automatic delivery could not do it. Someone needs to look`, once, "/modules/hypha", undefined, { words: { key: "alert.hyphaDeliveryStuck", params: { name } } });
      }
    }
  }

  /*
   * It delivers what members asked for, under a cap the stewards hold on the chain, and it decides nothing.
   * With the setting on `people` it only follows what was signed before, to its end.
   */
  registerJob("hypha-operator", 5 * 60 * 1000, async () => {
    const report = await runDelivery(ctx());
    await tell(report);
    if (!report.made && !report.trouble.length) return undefined;
    return `${report.made} move(s) sent, ${report.trouble.map((t) => `${t.slug} ${t.why}`).join(", ") || "nothing in the way"}`;
  });
}
