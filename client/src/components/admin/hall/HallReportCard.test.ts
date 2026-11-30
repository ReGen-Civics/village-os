import { describe, expect, it } from "vitest";
import { reportOf } from "./HallReportCard";

describe("the Hall's report card reads its report from the list's key", () => {
  it("a forum report and a message report", () => {
    expect(reportOf("report:forum:abc-1")).toEqual({ half: "forum", id: "abc-1" });
    expect(reportOf("report:message:m:2")).toEqual({ half: "message", id: "m:2" });
  });
  it("anything else is not a report", () => {
    expect(reportOf("photo:9")).toBeNull();
    expect(reportOf("report:thread:1")).toBeNull();
  });
});
