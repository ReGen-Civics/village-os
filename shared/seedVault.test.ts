import { describe, expect, it } from "vitest";
import {
  SEED_VAULT_KEEP,
  addSeedVaultNote,
  backupDrillFromNotes,
  drillPassedWithin,
  parseSeedVaultNote,
  seedVaultView,
  type SeedVaultDoc,
  type SeedVaultNote,
} from "./seedVault";
import { cycleBoundsFor } from "./lunar";

const NOW = new Date("2026-12-02T10:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const note = (over: Partial<SeedVaultNote> = {}): SeedVaultNote => ({ copy: "github", ok: true, drillPassed: true, at: hoursAgo(1), ...over });

describe("parseSeedVaultNote", () => {
  it("takes the contract's full shape", () => {
    const r = parseSeedVaultNote({
      copy: "offsite",
      ok: true,
      drillPassed: true,
      at: "2026-12-02T05:41:00Z",
      counts: { mysqlTables: 312, postgresTables: 4, uploadsFiles: 88, repos: 6 },
      runUrl: "https://github.com/example/backups/actions/runs/1",
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.note.counts?.repos).toBe(6);
  });

  it("refuses anything outside the contract", () => {
    const base = { copy: "github", ok: true, drillPassed: true, at: "2026-12-02T05:41:00Z" };
    for (const bad of [
      null,
      [],
      { ...base, copy: "dropbox" },
      { ...base, ok: "yes" },
      { ...base, drillPassed: undefined },
      { ...base, at: "yesterday" },
      { ...base, extra: 1 },
      { ...base, step: "dump" }, // a step only rides on a failure
      { ...base, ok: false, step: "x".repeat(81) },
      { ...base, counts: { rows: 3 } },
      { ...base, counts: { repos: -1 } },
      { ...base, counts: { repos: 1.5 } },
      { ...base, runUrl: "http://plain.example/run" },
      { ...base, runUrl: `https://e.example/${"a".repeat(300)}` },
    ]) {
      expect(parseSeedVaultNote(bad).ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it("takes a failure with its step", () => {
    const r = parseSeedVaultNote({ copy: "offsite", ok: false, drillPassed: false, at: "2026-12-02T05:41:00Z", step: "3/6 Uploads export" });
    expect(r.ok).toBe(true);
  });
});

describe("addSeedVaultNote", () => {
  it("keeps the newest first and caps each copy", () => {
    let doc: SeedVaultDoc = {};
    for (let i = 0; i < SEED_VAULT_KEEP + 5; i++) doc = addSeedVaultNote(doc, note({ at: hoursAgo(i * 24) }));
    doc = addSeedVaultNote(doc, note({ copy: "offsite" }));
    expect(doc.github).toHaveLength(SEED_VAULT_KEEP);
    expect(doc.github![0].at).toBe(hoursAgo(0));
    expect(doc.offsite).toHaveLength(1);
  });
});

describe("the backup drill row", () => {
  it("control: no notes leaves the row to its manual confirm", () => {
    expect(backupDrillFromNotes(null, NOW)).toBeNull();
    expect(backupDrillFromNotes({}, NOW)).toBeNull();
  });

  it("control: a drill older than 36 hours, a failed run or a drill that did not pass does not count", () => {
    expect(backupDrillFromNotes({ github: [note({ at: hoursAgo(37) })] }, NOW)).toBeNull();
    expect(backupDrillFromNotes({ github: [note({ ok: false, step: "dump" })] }, NOW)).toBeNull();
    expect(backupDrillFromNotes({ offsite: [note({ copy: "offsite", drillPassed: false })] }, NOW)).toBeNull();
    expect(backupDrillFromNotes({ github: [note({ at: hoursAgo(-2) })] }, NOW)).toBeNull(); // a note from the future proves nothing
  });

  it("a drill within 36 hours on either copy turns it green, naming the newest", () => {
    const doc: SeedVaultDoc = { github: [note({ at: hoursAgo(20) })], offsite: [note({ copy: "offsite", at: hoursAgo(4) })] };
    expect(drillPassedWithin(doc, NOW)?.copy).toBe("offsite");
    expect(backupDrillFromNotes(doc, NOW)).toContain("the offsite copy");
  });
});

describe("seedVaultView", () => {
  it("a silent copy reads silent and missed", () => {
    const v = seedVaultView({}, NOW);
    expect(v.jars.map((j) => [j.copy, j.silent, j.missed])).toEqual([
      ["github", true, true],
      ["offsite", true, true],
    ]);
  });

  it("names the failed step when the newest note failed, and counts kept nights this moon once each", () => {
    const start = cycleBoundsFor(NOW).startsAt.getTime();
    const sinceStart = Math.floor((NOW.getTime() - start) / 3_600_000);
    const doc: SeedVaultDoc = {
      offsite: [
        note({ copy: "offsite", ok: false, drillPassed: false, step: "6/6 Upload to Drive", at: hoursAgo(1) }),
        note({ copy: "offsite", at: hoursAgo(25) }),
        note({ copy: "offsite", at: hoursAgo(25.5) }), // a rerun the same night counts once
        note({ copy: "offsite", at: hoursAgo(sinceStart + 48) }), // last moon
      ],
    };
    const jar = seedVaultView(doc, NOW).jars.find((j) => j.copy === "offsite")!;
    expect(jar.failedStep).toBe("6/6 Upload to Drive");
    expect(jar.missed).toBe(false);
    expect(jar.keptThisMoon).toBe(sinceStart >= 26 ? 1 : 0);
  });

  it("a copy whose last kept night is over 30 hours old reads missed", () => {
    const jar = seedVaultView({ github: [note({ at: hoursAgo(31) })] }, NOW).jars[0];
    expect(jar.missed).toBe(true);
  });
});
