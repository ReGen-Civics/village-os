import { beforeEach, describe, expect, it, vi } from "vitest";

let due: { id: string; userId: string; title: string; dueOn: string }[] = [];
let asked: { id: string; userId: string; title: string; requestedBy: string }[] = [];
vi.mock("../repos/memberTasks", () => ({ dueSoonTasks: async () => due, askedForTasks: async () => asked }));
vi.mock("./variables", () => ({ numberVar: (k: string) => (k.endsWith("start_hour") ? 8 : 20) }));

import { dueWords, runListNudges } from "./memberTaskNudges";

const sent: any[] = [];
const base = { pool: {} as any, notify: async (n: any) => void sent.push(n), zone: "America/Costa_Rica", today: "2026-11-03" };
beforeEach(() => { sent.length = 0; due = []; asked = []; });

describe("Your list nudges", () => {
  it("names the day plainly", () => {
    expect(dueWords("2026-11-03", "2026-11-03")).toBe("today");
    expect(dueWords("2026-11-03", "2026-11-04")).toBe("tomorrow");
    expect(dueWords("2026-11-03", "2026-11-05")).toBe("on 2026-11-05");
  });
  it("sends one in-app note per task and date, with no body, inside the daytime window", async () => {
    due = [{ id: "t1", userId: "u1", title: "Fix the gate", dueOn: "2026-11-04" }];
    asked = [{ id: "t2", userId: "u1", title: "Bring chairs", requestedBy: "Ana" }];
    await runListNudges({ ...base, now: new Date("2026-11-03T16:00:00Z") });
    expect(sent).toEqual([
      { userId: "u1", type: "my_task_due", title: "Due tomorrow: Fix the gate", body: null, link: "/profile", dedupeKey: "my-task-due:t1:2026-11-04", words: { key: "task.dueTomorrow", params: { title: "Fix the gate" } } },
      { userId: "u1", type: "my_task_asked", title: "Asked by Ana: Bring chairs", body: null, link: "/profile", dedupeKey: "my-task-asked:t2", words: { key: "task.asked", params: { requestedBy: "Ana", title: "Bring chairs" } } },
    ]);
  });
  it("keys each way it says the day as its own whole sentence, beside the unchanged English", async () => {
    due = [
      { id: "t1", userId: "u1", title: "A", dueOn: "2026-11-03" },
      { id: "t2", userId: "u1", title: "B", dueOn: "2026-11-04" },
      { id: "t3", userId: "u1", title: "C", dueOn: "2026-11-05" },
    ];
    await runListNudges({ ...base, now: new Date("2026-11-03T16:00:00Z") });
    expect(sent.map((n) => [n.title, n.words])).toEqual([
      ["Due today: A", { key: "task.dueToday", params: { title: "A" } }],
      ["Due tomorrow: B", { key: "task.dueTomorrow", params: { title: "B" } }],
      ["Due on 2026-11-05: C", { key: "task.dueOn", params: { dueOn: "2026-11-05", title: "C" } }],
    ]);
  });
  it("stays quiet at night", async () => {
    due = [{ id: "t1", userId: "u1", title: "x", dueOn: "2026-11-04" }];
    expect(await runListNudges({ ...base, now: new Date("2026-11-03T05:00:00Z") })).toMatch(/outside/);
    expect(sent).toEqual([]);
  });
});
