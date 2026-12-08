import { i18n } from "@lingui/core";
import { describe, expect, it } from "vitest";
import { freshnessOf, nextThing, springFacts, verdictOf, type Fact, type NowReads, type Read } from "./springFacts";

// connectionRows says its words through the Lingui runtime.
i18n.loadAndActivate({ locale: "en", messages: {} });

const AT = Date.parse("2026-11-28T20:00:00Z");
const ok = <T,>(body: T): Read<T> => ({ phase: "ready", body, at: AT });
const failed = (status: number): Read<never> => ({ phase: "failed", status, at: AT });

/** Every read answered and well: a fresh failures report, the four connections working, both keys sealed. */
function wellReads(): NowReads {
  return {
    health: ok({ status: "ok", build: "2026-11-28-ea5e1a1", database: { ok: true } }),
    failures: ok({ open: [], job: { everyMinutes: 60, schedulerEnabled: true, lastRunSecondsAgo: 600, lastResult: "ok: 12 areas" } }),
    integrations: ok({
      emailConfigured: true,
      stripeConfigured: true,
      cards: [
        { key: "resend_api_key", module: "email", health: [{ verdict: "working" }] },
        { key: "stripe_secret_key", module: "payments", health: [{ verdict: "working" }] },
        { module: "events", health: [{ verdict: "working" }] },
        { module: "saberra", health: [{ verdict: "quiet" }] },
      ],
      villageSecretsKey: { configured: true, problem: null },
    }),
    signing: ok({ atRest: "sealed", canSign: true, pending: null }),
    crashes: ok({ crashes: [], signatures: [] }),
    letters: ok({ letters: [] }),
    launch: ok({ items: [{ id: "village-timezone", state: "done" }, { id: "village-currency", state: "done" }] }),
    capacity: ok({ memory: { limitBytes: 1000, hostTotalBytes: 4000, rssBytes: 300 }, disk: { freeBytes: 700, totalBytes: 1000 } }),
    platform: ok({ version: "1.4.9", build: "2026-11-28-ea5e1a1" }),
    inbox: { phase: "ready", bySource: {} },
    agentsDoor: { kind: "tab", tab: "players" },
    lettersDoor: { kind: "tab", tab: "players" },
  };
}

const by = (facts: Fact[], key: Fact["key"]) => facts.find((f) => f.key === key)!;

describe("springFacts: Now's lines (design/SPRING.md 2.3)", () => {
  it("says the village is well only when every read answered and every line is well", () => {
    const facts = springFacts(wellReads(), AT);
    expect(verdictOf(facts)).toEqual({ kind: "well" });
    expect(nextThing(facts)).toBeNull();
    expect(facts.map((f) => f.key)).toEqual(["database", "failures", "connections", "sealing", "signing", "crashes", "agents", "letters", "answers", "capacity", "reports", "release"]);
  });

  it("each read failing alone gives its own unknown line, never a well one, and the verdict counts it", () => {
    const keys: (keyof Omit<NowReads, "inbox" | "agentsDoor" | "lettersDoor" | "platform" | "health">)[] = ["failures", "integrations", "signing", "crashes", "letters", "launch"];
    for (const k of keys) {
      const reads = { ...wellReads(), [k]: failed(500) } as NowReads;
      const facts = springFacts(reads, AT);
      const unknown = facts.filter((f) => f.standing === "unknown");
      expect(unknown.length, k).toBeGreaterThan(0);
      expect(unknown.every((f) => f.status === 500), k).toBe(true);
      expect(verdictOf(facts).kind, k).toBe("needs");
    }
    const noAnswer = springFacts({ ...wellReads(), health: failed(0) }, AT);
    expect(by(noAnswer, "database").standing).toBe("unknown");
    const noInbox = springFacts({ ...wellReads(), inbox: { phase: "failed" } }, AT);
    expect(by(noInbox, "reports").standing).toBe("unknown");
    expect(verdictOf(noInbox).kind).toBe("needs");
  });

  it("a read answered with a body that is not the expected shape is unknown, never well", () => {
    const facts = springFacts({ ...wellReads(), failures: ok({}), integrations: ok({}), signing: ok({}), letters: ok({}) }, AT);
    for (const k of ["failures", "connections", "sealing", "signing", "letters"] as const) expect(by(facts, k).standing, k).toBe("unknown");
  });

  it("a refused read names its power and keeps the verdict from saying the village is well", () => {
    const facts = springFacts({ ...wellReads(), capacity: failed(403) }, AT);
    const cap = by(facts, "capacity");
    expect(cap.standing).toBe("refused");
    expect(cap.power).toBe("operator.recover");
    expect(verdictOf(facts)).toEqual({ kind: "wellAsFarAsRead", refused: 1 });
  });

  it("the database down is the first line and the one thing to do next has a fix when one exists", () => {
    const facts = springFacts({ ...wellReads(), health: ok({ status: "degraded", database: { ok: false, reason: "timeout" } }), failures: ok({ open: [{ title: "Mail run", failingForSeconds: 7200 }, { title: "Sera sync", failingForSeconds: 90000 }], job: { everyMinutes: 60, schedulerEnabled: true, lastRunSecondsAgo: 60, lastResult: "ok" } }) }, AT);
    expect(by(facts, "database").standing).toBe("notWell");
    expect(verdictOf(facts)).toEqual({ kind: "needs", count: 2 });
    // The database has no press here, so the next thing is the first line with a fix: the oldest failure.
    const next = nextThing(facts)!;
    expect(next.key).toBe("failures");
    expect(next.detail).toEqual({ kind: "failing", count: 2, oldestTitle: "Sera sync", oldestSeconds: 90000 });
    expect(next.fix).toEqual({ kind: "tab", tab: "failures" });
  });

  it("an empty failures list that was never checked is not 'nothing is failing'", () => {
    const facts = springFacts({ ...wellReads(), failures: ok({ open: [], job: { everyMinutes: 60, schedulerEnabled: false, lastRunSecondsAgo: null, lastResult: null } }) }, AT);
    const f = by(facts, "failures");
    expect(f.standing).toBe("notWell");
    expect(f.detail).toEqual({ kind: "reportStale", why: { kind: "schedulerOffNever" } });
  });

  it("freshness keeps the failures tab's order: the worst true sentence first", () => {
    expect(freshnessOf({ schedulerEnabled: true, everyMinutes: 60, lastResult: "FAILED: boom", lastRunSecondsAgo: 5 })).toEqual({ kind: "lastRunFailed", said: "boom" });
    expect(freshnessOf({ schedulerEnabled: true, everyMinutes: 60, lastResult: "ok", lastRunSecondsAgo: 60 * 60 * 3 })).toEqual({ kind: "late", seconds: 10800, everyMinutes: 60 });
    expect(freshnessOf({ schedulerEnabled: true, everyMinutes: 60, lastResult: null, lastRunSecondsAgo: 10 })).toEqual({ kind: "firstRunning" });
  });

  it("a connection not working opens Integrations at its card, the calendar at its own room, failing first", () => {
    const reads = wellReads();
    if (reads.integrations.phase !== "ready") throw new Error("fixture");
    const body = reads.integrations.body;
    const facts = springFacts({ ...reads, integrations: ok({ ...body, cards: [{ key: "resend_api_key", module: "email", health: [{ verdict: "never-confirmed" }] }, { key: "stripe_secret_key", module: "payments", health: [{ verdict: "failing" }] }, { module: "events", health: [{ verdict: "working" }] }, { module: "saberra", health: [{ verdict: "working" }] }, { key: "brevo_api_key", title: "The email list", health: [{ verdict: "failing" }] }] }) }, AT);
    const c = by(facts, "connections");
    expect(c.standing).toBe("notWell");
    expect(c.detail?.kind === "connections" && c.detail.rows.map((r) => [r.id, r.state])).toEqual([
      ["payments", "broken"],
      ["brevo_api_key", "broken"],
      ["email", "needs"],
    ]);
    expect(c.fix).toEqual({ kind: "tab", tab: "integrations", card: "payments" });
    const cal = springFacts({ ...reads, integrations: ok({ ...body, cards: body.cards!.filter((x) => x.module !== "events") }) }, AT);
    expect(by(cal, "connections").fix).toEqual({ kind: "tab", tab: "events-admin", card: "calendar" });
  });

  it("crashes count only the last day, and open the Spring's own crash list", () => {
    const facts = springFacts({ ...wellReads(), crashes: ok({ signatures: [{ lastSeenAt: "2026-11-28T19:00:00Z", seenCount: 3, routes: ["/map"] }, { lastSeenAt: "2026-11-20T19:00:00Z", seenCount: 9, routes: ["/old"] }] }) }, AT);
    const c = by(facts, "crashes");
    expect(c.detail).toEqual({ kind: "crashes", count: 1, where: "/map", seen: 3 });
    expect(c.fix).toEqual({ kind: "view", view: "crashes" });
  });

  it("a village question opens its own field, and only a same-site address", () => {
    const facts = springFacts({ ...wellReads(), launch: ok({ items: [{ id: "village-timezone", state: "missing", title: "Say which timezone", detail: "Days run on UTC", fixAt: "/admin?tab=variables" }, { id: "village-currency", state: "missing", title: "x", detail: "y", fixAt: "//evil.example" }] }) }, AT);
    expect(by(facts, "answers").fix).toEqual({ kind: "address", address: "/admin?tab=variables" });
  });

  it("room on the server past 80% is not well; the release and the agents' door never count", () => {
    const facts = springFacts({ ...wellReads(), capacity: ok({ memory: { limitBytes: 100, rssBytes: 90 }, disk: { freeBytes: 500, totalBytes: 1000 } }) }, AT);
    expect(by(facts, "capacity").detail).toEqual({ kind: "capacity", memoryPct: 90, diskPct: 50 });
    expect(by(facts, "release").counts).toBe(false);
    expect(by(facts, "agents")).toMatchObject({ standing: "quiet", counts: false, fix: { kind: "tab", tab: "players" } });
  });

  it("while a read is still loading the verdict says so, never well", () => {
    expect(verdictOf(springFacts({ ...wellReads(), signing: { phase: "loading" } }, AT))).toEqual({ kind: "loading" });
  });
});
