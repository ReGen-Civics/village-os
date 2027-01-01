import { describe, expect, it } from "vitest";
import { calendarFile, daysTogether, googleLink } from "./campCalendar";

describe("the days as a calendar file", () => {
  const made = new Date("2027-01-02T03:04:05.678Z");
  const base = { title: "Fireside Camp", url: "https://village.example/camp" };
  const lines = (days: string[], more = {}) => calendarFile({ ...base, days, ...more }, made).split("\r\n");

  it("holds one entry for each run of days, and ends each the day after its last", () => {
    const file = lines(["2027-01-26", "2027-01-27", "2027-01-31", "2027-02-01"]);
    expect(file.filter((l) => l.startsWith("DT"))).toEqual([
      "DTSTAMP:20270102T030405Z", "DTSTART;VALUE=DATE:20270126", "DTEND;VALUE=DATE:20270128",
      "DTSTAMP:20270102T030405Z", "DTSTART;VALUE=DATE:20270131", "DTEND;VALUE=DATE:20270202",
    ]);
    expect(file.filter((l) => l.startsWith("UID"))).toEqual(["UID:camp-2027-01-26@village.example", "UID:camp-2027-01-31@village.example"]);
    expect([file[0], file[file.length - 2], file[file.length - 1]]).toEqual(["BEGIN:VCALENDAR", "END:VCALENDAR", ""]);
  });
  it("keeps the hosts' words inside their own line, whatever they typed", () => {
    const file = lines(["2027-01-26"], { title: "Fire, song; and\nEND:VEVENT" });
    expect(file).toContain("SUMMARY:Fire\\, song\\; and END:VEVENT");
    expect(file.filter((l) => l === "END:VEVENT")).toHaveLength(1);
  });
  it("holds every line to 75 bytes, and a reader puts a long one back together", () => {
    const title = "Año nuevo en la montaña ".repeat(6).trim();
    for (const words of [title, "🌱".repeat(40)]) {
      const file = calendarFile({ ...base, title: words, days: ["2027-01-26"] }, made);
      expect(Math.max(...file.split("\r\n").map((l) => new TextEncoder().encode(l).length))).toBeLessThanOrEqual(75);
      expect(file.replace(/\r\n /g, "")).toContain(`SUMMARY:${words}`);
    }
  });
});

describe("the days in Google Calendar", () => {
  it("never says where the camp is, in the link or in the file: a calendar is shared, and a place may hold a door code", () => {
    const camp = { title: "Camp", url: "https://village.example/camp", place: "Gate code 4711" };
    expect(googleLink(camp, ["2027-01-25"])).not.toMatch(/location|4711/i);
    expect(calendarFile({ ...camp, days: ["2027-01-25"] })).not.toMatch(/LOCATION|4711/);
  });
  it("fills in whole days, ending the day after the last, with the hosts' words kept whole", () => {
    const runs = daysTogether(["2027-01-25", "2027-01-26", "2027-01-31"]);
    expect(runs).toEqual([["2027-01-25", "2027-01-26"], ["2027-01-31"]]);
    const [first, second] = runs.map((r) => new URL(googleLink({ title: "Fire & song #1", url: "https://village.example/camp" }, r)));
    expect([first.origin, first.pathname]).toEqual(["https://calendar.google.com", "/calendar/render"]);
    expect(Object.fromEntries(first.searchParams)).toEqual({ action: "TEMPLATE", text: "Fire & song #1", dates: "20270125/20270127", details: "https://village.example/camp" });
    expect(second.searchParams.get("dates")).toBe("20270131/20270201");
  });
});
