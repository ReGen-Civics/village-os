import { describe, expect, it } from "vitest";
import { buildGatheringIcs, calendarLinks } from "./ics";

/**
 * THE ENGLISH OF CODE-BUILT EMAIL TEXT, PINNED FROM UNTOUCHED MAIN (the email-words work, PR 4, group 1). The Spanish work changes how
 * these lines are chosen, never what an English reader gets, so the English is recorded here first and every later change must leave
 * it byte for byte. The values are the exact output of main at 35df3ae58, before any change.
 */
const GATHERING = {
  eventId: "ev1",
  occurrenceKey: "2026-12-20",
  title: "Circle night",
  startsAt: new Date("2026-12-20T02:00:00Z"),
  endsAt: new Date("2026-12-20T04:00:00Z"),
  allDay: false,
  timezone: "America/Costa_Rica",
  location: "The hall",
  url: "https://v.example/events",
  description: "Bring a dish.",
  joinUrl: "https://v.example/api/events/ev1/join",
};
const INVITE = {
  method: "REQUEST" as const,
  sequence: 2,
  host: "v.example",
  organizer: { name: "Village", email: "hello@v.example" },
  attendee: { name: "Ana", email: "ana@x.org" },
  now: new Date("2026-12-01T00:00:00Z"),
};

describe("the calendar file's English, pinned from main", () => {
  it("writes the online room as 'Join online: <link>' in the description", () => {
    expect(buildGatheringIcs(GATHERING, INVITE)).toBe(
      "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//village comms//gathering//EN\r\nCALSCALE:GREGORIAN\r\nMETHOD:REQUEST\r\nBEGIN:VEVENT\r\nUID:ev1-2026-12-20@v.example\r\nDTSTAMP:20261201T000000Z\r\nSEQUENCE:2\r\nDTSTART:20261220T020000Z\r\nDTEND:20261220T040000Z\r\nSUMMARY:Circle night\r\nLOCATION:The hall\r\nURL:https://v.example/events\r\nDESCRIPTION:Bring a dish.\\n\\nJoin online: https://v.example/api/events/ev1/\r\n join\\n\\nhttps://v.example/events\r\nORGANIZER;CN=\"Village\":mailto:hello@v.example\r\nATTENDEE;CN=\"Ana\";ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:\r\n ana@x.org\r\nSTATUS:CONFIRMED\r\nTRANSP:OPAQUE\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
    );
  });

  it("is the same with no online room: no 'Join online' line at all", () => {
    const ics = buildGatheringIcs({ ...GATHERING, joinUrl: null }, INVITE);
    expect(ics).not.toContain("Join online");
    expect(ics).toContain("DESCRIPTION:Bring a dish.\\n\\nhttps://v.example/events\r\n");
  });
});

describe("the add-to-calendar links' English, pinned from main", () => {
  it("carries the same 'Join online:' line in the event details, byte for byte", () => {
    expect(calendarLinks(GATHERING)).toEqual([
      {
        label: "Google Calendar",
        href: "https://calendar.google.com/calendar/render?action=TEMPLATE&text=Circle%20night&dates=20261220T020000Z%2F20261220T040000Z&details=Bring%20a%20dish.%0A%0AJoin%20online%3A%20https%3A%2F%2Fv.example%2Fapi%2Fevents%2Fev1%2Fjoin%0A%0Ahttps%3A%2F%2Fv.example%2Fevents&location=The%20hall",
      },
      {
        label: "Outlook",
        href: "https://outlook.live.com/calendar/0/deeplink/compose?path=%2Fcalendar%2Faction%2Fcompose&rru=addevent&subject=Circle%20night&startdt=2026-12-20T02%3A00%3A00.000Z&enddt=2026-12-20T04%3A00%3A00.000Z&body=Bring%20a%20dish.%0A%0AJoin%20online%3A%20https%3A%2F%2Fv.example%2Fapi%2Fevents%2Fev1%2Fjoin%0A%0Ahttps%3A%2F%2Fv.example%2Fevents&location=The%20hall",
      },
    ]);
    expect(calendarLinks(GATHERING, "en")).toEqual(calendarLinks(GATHERING));
  });
});

describe("the same files in Spanish", () => {
  it("writes the online room's label in Spanish in the file and in both links, and nothing else changes", () => {
    const unfold = (t: string) => t.replace(/\r\n[ \t]/g, "");
    const es = unfold(buildGatheringIcs(GATHERING, { ...INVITE, lang: "es" }));
    const en = unfold(buildGatheringIcs(GATHERING, INVITE));
    expect(es).toContain("En línea: https://v.example/api/events/ev1/");
    expect(es).not.toContain("Join online");
    expect(es.replace("En línea:", "Join online:")).toBe(en);
    for (const link of calendarLinks(GATHERING, "es")) {
      expect(decodeURIComponent(link.href)).toContain("En línea: https://v.example/api/events/ev1/join");
      expect(decodeURIComponent(link.href)).not.toContain("Join online");
    }
  });
});
