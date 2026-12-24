/**
 * THROWAWAY, never for main: puts each fault of the first pull request back, one at a time, and asks whether a test says
 * so by name. A control that stays green is a test that proves nothing.
 */
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const C = [
  ["RT-7 the page never reads again", "client/src/lib/useProfileRead.ts", "const off = onProfileRefresh(() => run(true));", "const off = () => undefined; void onProfileRefresh;", ["client/src/pages/Profile.takesRoot.test.tsx", "client/src/components/profileDash/MyRoleCards.test.tsx", "client/src/components/profile/OnboardingPath.reads.test.tsx", "client/src/components/profile/PathLadder.test.tsx"]],
  ["RT-7 the headline runs ahead of the page", "client/src/components/path/YourPathCard.tsx", "const rooted = roleHere && ", "const rooted = ", ["client/src/pages/Profile.takesRoot.test.tsx", "client/src/components/path/YourPathCard.test.tsx"]],
  ["RT-7 the align answers before the role has started", "server/lib/seasonSweep.ts", "  let timer: ReturnType<typeof setTimeout> | undefined;", "  void seasonSaved(); if (withinMs > 0) return;\n  let timer: ReturnType<typeof setTimeout> | undefined;", ["server/lib/seasonSweep.test.ts", "server/routes/roleStartAgreements.test.ts"]],
  ["RT-7 the terms never start the role", "server/routes/alignments.ts", 'if (status === "adopted" || status === "held-full") await startWaitingRoles();', "void status; void startWaitingRoles;", ["server/routes/alignments.test.ts"]],
  ["RT-7 My moon never hears a role start", "client/src/components/myMoon/MyMoon.tsx", "holdsNone ? onProfileRefresh(() => void load()) : undefined", "holdsNone && !onProfileRefresh ? undefined : undefined", ["client/src/components/myMoon/MyMoon.takesRoot.test.tsx"]],
  ["RT-7 a step done tells nobody", "client/src/components/profile/OnboardingPath.tsx", "      announceProfileChange();\n", "      void announceProfileChange;\n", ["client/src/components/profile/OnboardingPath.reads.test.tsx"]],
  ["RT-6 the time zone is a duty again", "shared/roleDuties.ts", '  "Time zone: ",\n', "", ["shared/roleDuties.test.ts", "client/src/components/governance/doorDuties.test.ts", "server/lib/moonRecap.test.ts"]],
  ["RT-6 the notes on the terms are duties again", "shared/roleDuties.ts", "  if (at < 0) return [...lines];", "  if (at < 0 || at >= 0) return [...lines];", ["shared/roleDuties.test.ts", "client/src/components/governance/doorDuties.test.ts"]],
  ["RT-6 old work falls out from under its duty", "server/lib/moonRecap.ts", "const shown = taggedAsRead(items);", "const shown = items;", ["server/lib/moonRecap.test.ts", "server/routes/moonRecaps.test.ts"]],
  ["RX-5 every box is drawn, written or not", "client/src/components/playerCard/RoleInFull.tsx", 'shows(slot) || (slot.kind !== "unread" && role.pending.includes(k));', 'shows(slot) || slot.kind !== "unread" || role.pending.includes(k);', ["client/src/components/playerCard/PlayerRoleCard.quiet.test.tsx"]],
  ["RX-6 tensions wait for every holder", "shared/playerCard.ts", ' && role.tensions.some((t) => t.status === "open") ? "waiting"', ' ? "waiting"', ["shared/playerCard.test.ts", "client/src/components/playerCard/PlayerRoleCard.tensions.test.tsx"]],
  ["RX-7 the slider ignores the agreement", "client/src/components/commitment/RolesCommitment.tsx", "const agreed = mine.pct === null ? agreedCommitment(seats) : null;", "const agreed = mine.pct === null && !seats ? agreedCommitment(seats) : null;", ["client/src/components/commitment/RolesCommitment.test.tsx"]],
  ["RX-7 the server says no agreed share", "server/routes/seasonPlans.ts", "through.get(s.heldThrough)?.settings?.clocks?.commitmentPct : null) ?? null", "through.get(s.heldThrough)?.settings?.clocks?.commitmentPct && null : null) ?? null", ["server/routes/seasonPlans.test.ts"]],
  ["X-CO-4 the stage below the reader's is claimed", "client/src/components/profile/MaturityLadder.tsx", "const here = stages[stageIndex];", "const here = stages[Math.max(0, stageIndex - 1)];", ["client/src/components/profile/CharacterSheet.test.tsx"]],
  ["RT-20 a role is dated by its moon", "client/src/components/profile/PathFacts.tsx", "if (!seat.startedOn) {", "if (seat) {", ["client/src/components/profile/PathFacts.test.tsx", "client/src/pages/Profile.takesRoot.test.tsx"]],
  ["RT-20 the server sends UTC's day", "server/routes/pathLadders.ts", "civilDateKey(date, timeZone || \"UTC\")", 'civilDateKey(date, timeZone && "UTC")', ["server/routes/pathLadders.test.ts"]],
  ["RT-20 a moon ends on the next one's first day", "shared/playerCardHero.ts", "c.day - 1)).toISOString()", "c.day)).toISOString()", ["shared/playerCard.test.ts", "shared/playerCardHero.test.ts"]],
];

const only = process.argv[2] ?? process.env.ONLY;
let quiet = 0;
for (const [name, file, from, to, tests] of C) {
  if (only && !name.includes(only)) continue;
  const raw = fs.readFileSync(file, "utf8");
  const src = raw.replace(/\r\n/g, "\n");
  if (src.split(from).length !== 2) {
    console.log(`BROKEN CONTROL  ${name}: the line it changes was found ${src.split(from).length - 1} times`);
    quiet++;
    continue;
  }
  fs.writeFileSync(file, src.replace(from, () => to));
  const out = "control/one.json";
  fs.rmSync(out, { force: true });
  spawnSync("npx", ["vitest", "run", ...tests, "--reporter=json", `--outputFile.json=${out}`], { encoding: "utf8", shell: process.platform === "win32", env: { ...process.env, ALLOW_STALE_DIST: "1" } });
  fs.writeFileSync(file, raw);
  let bad = [];
  try {
    const d = JSON.parse(fs.readFileSync(out, "utf8"));
    bad = d.testResults.flatMap((f) => [...f.assertionResults.filter((a) => a.status === "failed").map((a) => a.fullName), ...(f.assertionResults.length ? [] : [`(did not run) ${f.name.split("/").slice(-1)}`])]);
  } catch (e) {
    bad = [`(no result: ${e.message})`];
  }
  if (!bad.length) quiet++;
  console.log(`${bad.length ? "caught" : "SILENT"}  ${name}`);
  for (const b of bad) console.log(`          ${b}`);
}
console.log(quiet ? `${quiet} control(s) proved nothing` : "every control was caught by name");
process.exit(quiet ? 1 : 0);
