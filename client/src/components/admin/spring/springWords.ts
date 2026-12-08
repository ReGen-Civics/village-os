/**
 * THE SPRING'S WORDS (design/SPRING.md 2.13 and 2.16), through lingui in one place, so every line says the same thing
 * the same way. A fact names the read it came from; a read that failed says so; a refused read names the power it
 * needs. No word here ever holds a key or any part of one: the Spring's Now reads no key's characters at all.
 */
import { useLingui } from "@lingui/react/macro";
import type { Detail, Fact, Freshness, ReadName, Verdict } from "./springFacts";

export const timeOf = (at: number, locale = "en") => new Date(at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });

export function useSpringWords() {
  const { t, i18n } = useLingui();
  const locale = i18n.locale || "en";

  const where: Record<ReadName, string> = {
    health: t({ message: "the server's own check", context: "the Spring, where a fact was read" }),
    failures: t({ message: "the failures report", context: "the Spring, where a fact was read" }),
    integrations: t({ message: "the connections list", context: "the Spring, where a fact was read" }),
    signing: t({ message: "the signing key", context: "the Spring, where a fact was read" }),
    crashes: t({ message: "the crash list", context: "the Spring, where a fact was read" }),
    letters: t({ message: "the letters waiting", context: "the Spring, where a fact was read" }),
    launch: t({ message: "the launch checklist", context: "the Spring, where a fact was read" }),
    capacity: t({ message: "the server's room", context: "the Spring, where a fact was read" }),
    inbox: t({ message: "the list of what waits", context: "the Spring, where a fact was read" }),
    platform: t({ message: "the platform's own answer", context: "the Spring, where a fact was read" }),
    none: "",
  };

  const span = (seconds: number): string => {
    const s = Math.max(0, Math.round(seconds));
    const days = Math.floor(s / 86400);
    if (days >= 1) return days === 1 ? t({ message: "1 day", context: "the Spring, a length of time" }) : t({ message: `${days} days`, context: "the Spring, a length of time" });
    const hours = Math.floor(s / 3600);
    if (hours >= 1) return hours === 1 ? t({ message: "1 hour", context: "the Spring, a length of time" }) : t({ message: `${hours} hours`, context: "the Spring, a length of time" });
    const minutes = Math.max(1, Math.floor(s / 60));
    return minutes === 1 ? t({ message: "1 minute", context: "the Spring, a length of time" }) : t({ message: `${minutes} minutes`, context: "the Spring, a length of time" });
  };

  const title: Record<Fact["key"], string> = {
    database: t({ message: "The database", context: "the Spring, Now: a fact's name" }),
    failures: t({ message: "What is failing", context: "the Spring, Now: a fact's name" }),
    connections: t({ message: "Connections", context: "the Spring, Now: a fact's name" }),
    sealing: t({ message: "The sealing key", context: "the Spring, Now: a fact's name" }),
    signing: t({ message: "The signing key", context: "the Spring, Now: a fact's name" }),
    crashes: t({ message: "Crashes in members' browsers", context: "the Spring, Now: a fact's name" }),
    agents: t({ message: "Agents", context: "the Spring, Now: a fact's name" }),
    letters: t({ message: "Letters an agent drafted", context: "the Spring, Now: a fact's name" }),
    answers: t({ message: "Two questions only this village can answer", context: "the Spring, Now: a fact's name" }),
    capacity: t({ message: "Room on the server", context: "the Spring, Now: a fact's name" }),
    reports: t({ message: "Notes from members", context: "the Spring, Now: a fact's name" }),
    release: t({ message: "The release", context: "the Spring, Now: a fact's name" }),
  };

  const well: Record<Fact["key"], string> = {
    database: t({ message: "The database answers.", context: "the Spring, Now: a well line" }),
    failures: t({ message: "Nothing is failing.", context: "the Spring, Now: a well line" }),
    connections: t({ message: "Email, payments, the calendar and Sera are working.", context: "the Spring, Now: a well line" }),
    sealing: t({ message: "Keys can be saved sealed.", context: "the Spring, Now: a well line" }),
    signing: t({ message: "The signing key is sealed and signs.", context: "the Spring, Now: a well line" }),
    crashes: t({ message: "No page crashed in members' browsers in the last day.", context: "the Spring, Now: a well line" }),
    agents: "",
    letters: t({ message: "No letter an agent drafted is waiting.", context: "the Spring, Now: a well line" }),
    answers: t({ message: "The timezone and the currency are answered.", context: "the Spring, Now: a well line" }),
    capacity: t({ message: "The server has room.", context: "the Spring, Now: a well line" }),
    reports: t({ message: "No note from a member is waiting.", context: "the Spring, Now: a well line" }),
    release: "",
  };

  const freshness = (f: Freshness): string => {
    switch (f.kind) {
      case "schedulerOffNever":
        return t({ message: "The scheduler is switched off on this server, so the failures report has never run here and nothing has been checked.", context: "the Spring, Now: the failures report is not current" });
      case "schedulerOffStopped":
        return t({ message: "The scheduler is switched off on this server, so the failures report has stopped updating.", context: "the Spring, Now: the failures report is not current" });
      case "lastRunFailed":
        return t({ message: `The failures report's last run failed, so its list may be out of date. It said: ${f.said}`, context: "the Spring, Now: the failures report is not current" });
      case "neverRan":
        return t({ message: "The failures report has not run on this server yet.", context: "the Spring, Now: the failures report is not current" });
      case "firstRunning":
        return t({ message: "The failures report's first run is under way.", context: "the Spring, Now: the failures report is not current" });
      case "outOfTime":
        return t({ message: "The failures report's last run ran out of time, so parts of its list may be out of date.", context: "the Spring, Now: the failures report is not current" });
      case "skipped":
        return t({ message: "The failures report's last run found another run under way, so its list may still be filling in.", context: "the Spring, Now: the failures report is not current" });
      case "late":
        return t({ message: `The failures report last ran ${span(f.seconds)} ago and should run every ${span(f.everyMinutes * 60)}.`, context: "the Spring, Now: the failures report is not current" });
      case "fresh":
        return t({ message: `Checked ${span(f.seconds)} ago.`, context: "the Spring, Now: the failures report is current" });
    }
  };

  const conn = (r: { name: string; state: "needs" | "broken"; keySaved: boolean }): string =>
    r.state === "broken"
      ? t({ message: `${r.name}: its last call failed.`, context: "the Spring, Now: one connection" })
      : r.keySaved
        ? t({ message: `${r.name}: a key is saved and no real call has confirmed it yet.`, context: "the Spring, Now: one connection" })
        : t({ message: `${r.name}: not connected.`, context: "the Spring, Now: one connection" });

  const detail = (d: Detail): string[] => {
    switch (d.kind) {
      case "dbDown":
        return [t({ message: "The database did not answer the server's own check. Members may be seeing errors.", context: "the Spring, Now: not well" })];
      case "failing":
        return [
          d.count === 1 ? t({ message: "1 thing keeps failing.", context: "the Spring, Now: not well" }) : t({ message: `${d.count} things keep failing.`, context: "the Spring, Now: not well" }),
          t({ message: `The oldest: ${d.oldestTitle}, for ${span(d.oldestSeconds)}.`, context: "the Spring, Now: not well" }),
        ];
      case "reportStale":
        return [t({ message: "No item is listed, and the list is not current:", context: "the Spring, Now: not well" }), freshness(d.why)];
      case "connections":
        return d.rows.map(conn);
      case "sealing":
        return [d.problem ?? "", t({ message: "No key can be saved until this is set where the village is hosted.", context: "the Spring, Now: not well" })].filter(Boolean);
      case "signing":
        return [
          d.why === "unreadable"
            ? t({ message: "This deployment cannot open the signing key, so the pages other villages read answer with an error.", context: "the Spring, Now: not well" })
            : d.why === "absent"
              ? t({ message: "The village has no signing key yet, because it never stores one unsealed.", context: "the Spring, Now: not well" })
              : d.why === "plaintext"
                ? t({ message: "The signing key is held unsealed, so it travels in every copy of the database.", context: "the Spring, Now: not well" })
                : t({ message: "The signing key cannot sign right now.", context: "the Spring, Now: not well" }),
        ];
      case "signingWaits":
        return [d.by
          ? t({ message: `A new signing key waits for a second admin, asked by ${d.by} on ${d.since.slice(0, 10)}.`, context: "the Spring, Now: not well, the asker is named" })
          : t({ message: `A new signing key waits for a second admin, asked by an admin on ${d.since.slice(0, 10)}.`, context: "the Spring, Now: not well, the asker is not named" })];
      case "crashes":
        return [
          d.count === 1 ? t({ message: "1 kind of crash in members' browsers in the last day.", context: "the Spring, Now: not well" }) : t({ message: `${d.count} kinds of crash in members' browsers in the last day.`, context: "the Spring, Now: not well" }),
          d.where ? t({ message: `The most seen, on ${d.where}: seen ${d.seen} times.`, context: "the Spring, Now: not well" }) : "",
        ].filter(Boolean);
      case "letters":
        return [d.count === 1 ? t({ message: "1 letter an agent drafted waits for a person to send or drop.", context: "the Spring, Now: not well" }) : t({ message: `${d.count} letters an agent drafted wait for a person to send or drop.`, context: "the Spring, Now: not well" })];
      case "answers":
        return d.items.map((i) => (i.detail ? `${i.detail}.` : i.title));
      case "capacity":
        return [
          d.memoryPct != null ? t({ message: `The server is using ${d.memoryPct}% of its memory.`, context: "the Spring, Now: room on the server" }) : "",
          d.diskPct != null ? t({ message: `The uploads volume is ${d.diskPct}% full.`, context: "the Spring, Now: room on the server" }) : "",
        ].filter(Boolean);
      case "wellCapacity":
        return [
          d.memoryPct != null ? t({ message: `Memory ${d.memoryPct}% used.`, context: "the Spring, Now: room on the server, well" }) : "",
          d.diskPct != null ? t({ message: `Uploads volume ${d.diskPct}% full.`, context: "the Spring, Now: room on the server, well" }) : "",
        ].filter(Boolean);
      case "reports":
        return [d.count === 1 ? t({ message: "1 note or report from a member waits in the Hall.", context: "the Spring, Now: not well" }) : t({ message: `${d.count} notes and reports from members wait in the Hall.`, context: "the Spring, Now: not well" })];
      case "release":
        return [
          d.version
            ? t({ message: `Running Village OS ${d.version}, build ${d.build ?? "unknown"}.`, context: "the Spring, Now: the release" })
            : t({ message: `Build ${d.build ?? "unknown"}.`, context: "the Spring, Now: the release" }),
        ];
      case "agentsDoor":
        return [t({ message: "What agents did, what they may do and how to stop one live in the Macaw Nest.", context: "the Spring, Now: the door to the Macaw Nest" })];
      case "wellFailures":
        return [t({ message: `Checked ${span(d.checkedSecondsAgo)} ago. The report checks every ${span(d.everyMinutes * 60)}.`, context: "the Spring, Now: the failures report is current" })];
    }
  };

  const fixLabel: Record<Fact["key"], string> = {
    database: "",
    failures: t({ message: "Open What is failing", context: "the Spring, Now: a fix's door" }),
    connections: t({ message: "Open its card", context: "the Spring, Now: a fix's door" }),
    sealing: t({ message: "Read what to set", context: "the Spring, Now: a fix's door" }),
    signing: t({ message: "Open the signing key", context: "the Spring, Now: a fix's door" }),
    crashes: t({ message: "See the crashes", context: "the Spring, Now: a fix's door" }),
    agents: t({ message: "Open the Macaw Nest", context: "the Spring, Now: the door to the agents' place" }),
    letters: t({ message: "Open the letters", context: "the Spring, Now: a fix's door" }),
    answers: t({ message: "Answer it", context: "the Spring, Now: a fix's door" }),
    capacity: "",
    reports: t({ message: "Open in the Hall", context: "the Spring, Now: a fix's door" }),
    release: "",
  };

  return {
    locale,
    title,
    well,
    detail,
    fixLabel,
    readFrom: (read: ReadName) => (read === "none" ? "" : t({ message: `From ${where[read]}.`, context: "the Spring, Now: where a fact was read" })),
    readFromAt: (read: ReadName, at: number) => t({ message: `From ${where[read]}, at ${timeOf(at, locale)}.`, context: "the Spring, Now: where and when a fact was read, when it differs from the page's time" }),
    heading: t({ message: "Is the village well?", context: "the Spring, Now: the page heading" }),
    lede: t({ message: "Whether the village is well, read fresh. Each line that needs a look opens its fix.", context: "the Spring, Now: the lede" }),
    verdict: (v: Verdict): string =>
      v.kind === "loading"
        ? t({ message: "Reading the village's health.", context: "the Spring, Now: the verdict while loading" })
        : v.kind === "well"
          ? t({ message: "The village is well.", context: "the Spring, Now: the verdict" })
          : v.kind === "wellAsFarAsRead"
            ? t({ message: "Everything this page could read is well.", context: "the Spring, Now: the verdict when a read was refused" })
            : v.count === 1
              ? t({ message: "1 thing needs a look.", context: "the Spring, Now: the verdict" })
              : t({ message: `${v.count} things need a look.`, context: "the Spring, Now: the verdict" }),
    verdictWell: t({ message: "Nothing here needs you.", context: "the Spring, Now: under the verdict when all is well" }),
    verdictNeeds: t({ message: "The worst comes first.", context: "the Spring, Now: under the verdict" }),
    verdictPartial: t({ message: "Some reads are not open to you, so whether all is well is not known.", context: "the Spring, Now: under the verdict when a read was refused" }),
    nextHeading: t({ message: "The one thing to do next", context: "the Spring, Now: the worst line's heading" }),
    wellHeading: (n: number) =>
      n === 1 ? t({ message: "1 thing is well", context: "the Spring, Now: the quiet lines' fold" }) : t({ message: `${n} things are well`, context: "the Spring, Now: the quiet lines' fold" }),
    // A room's door on a line that is well, so the room stays one press from Now (today's pages reach it in one).
    roomLabel: { failures: t({ message: "Open What is failing", context: "the Spring, Now: a room's door" }), connections: t({ message: "Open Integrations", context: "the Spring, Now: a room's door" }) } as Partial<Record<Fact["key"], string>>,
    readAt: (at: number) => t({ message: `Read at ${timeOf(at, locale)}.`, context: "the Spring, Now: when the page was read" }),
    readAgain: t({ message: "Read again", context: "the Spring, Now: a button that reads every fact again" }),
    unknown: (read: ReadName, status: number) =>
      status === 0
        ? t({ message: `${where[read]} could not be reached, so whether this is well is unknown.`, context: "the Spring, Now: a read that failed" })
        : t({ message: `${where[read]} could not be read (the server answered ${status}), so whether this is well is unknown.`, context: "the Spring, Now: a read that failed" }),
    refused: (power: string | null | undefined) =>
      power === "operator.recover"
        ? t({ message: "Opens to whoever holds the power to recover the village. An admin can pass it on in the Gate.", context: "the Spring, Now: a read refused for a power" })
        : t({ message: "Opens to the village's admins. Ask a founder.", context: "the Spring, Now: a read refused" }),
    loadingLine: t({ message: "Reading.", context: "the Spring, Now: one fact still loading" }),
    noReleaseRead: (status: number) => t({ message: `The release could not be read (the server answered ${status}).`, context: "the Spring, Now: the release read failed" }),
    // The crash list, a page of its own inside the Spring (design 2.7, D5).
    crashesHeading: t({ message: "Pages that crashed in members' browsers", context: "the Spring, the crash list: heading" }),
    crashesLede: t({ message: "Each crash once, with where it happened and how often. Nothing about the person is kept.", context: "the Spring, the crash list: lede" }),
    crashesNone: t({ message: "No page crashed in members' browsers that the village has kept.", context: "the Spring, the crash list: empty" }),
    backToNow: t({ message: "Back to Now", context: "the Spring, the crash list: back to the Spring's first page" }),
  };
}

export type SpringWords = ReturnType<typeof useSpringWords>;
