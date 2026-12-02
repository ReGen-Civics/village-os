/**
 * The applicants spreadsheet's file rules (shared/applicantsExport.ts): exactly eight columns, a byte order mark so a
 * Spanish name opens as written, every cell quoted, and a cell that starts like a formula made text.
 */
import { describe, expect, it } from "vitest";
import { APPLICANTS_EXPORT_COLUMNS, applicantsCsv, csvCell, exportFileName, exportRoleOf, joiningStepWords, stageWords, type ApplicantExportRow } from "./applicantsExport";

const ROW: ApplicantExportRow = { name: "Inés Peña", email: "ines@example.test", proposedFor: "Spring Keeper", kind: "role", stage: "Received", proposedOn: "2026-11-30", letters: true, alreadyMember: false };

describe("the applicants file", () => {
  it("starts with a byte order mark and has exactly the eight columns, then one line per row", () => {
    const csv = applicantsCsv([ROW, { ...ROW, name: "Ben", letters: false, alreadyMember: true }]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe('"name","email","proposed_for","kind","stage","proposed_on","letters","already_member"');
    expect(APPLICANTS_EXPORT_COLUMNS).toHaveLength(8);
    expect(lines[1]).toBe('"Inés Peña","ines@example.test","Spring Keeper","role","Received","2026-11-30","yes","no"');
    expect(lines[2]).toMatch(/"no","yes"$/);
    expect(lines).toHaveLength(4); // header, two rows, and the final line end
    expect(lines[3]).toBe("");
  });

  it("makes every formula-shaped cell text, and doubles quotes after", () => {
    for (const start of ["=", "+", "-", "@", "\t", "\r"]) expect(csvCell(`${start}SUM(A1)`)).toBe(`"'${start}SUM(A1)"`);
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    // Control: an ordinary cell is only quoted.
    expect(csvCell('Ana "the gardener"')).toBe('"Ana ""the gardener"""');
    expect(csvCell("a-b")).toBe('"a-b"');
  });

  it("says the stage in the Gate's words, and how a proposal ended", () => {
    expect(stageWords("received")).toBe("Received");
    expect(stageWords("final_interview")).toBe("Final conversation");
    expect(stageWords("start")).toBe("Start");
    expect(stageWords("declined")).toBe("Declined");
    expect(stageWords("withdrawn")).toBe("Withdrawn");
    expect(joiningStepWords("in-conversation")).toBe("In conversation");
    expect(joiningStepWords(null)).toBe("New");
  });

  it("takes a role filter only as an id, and names the file by the day", () => {
    expect(exportRoleOf(undefined)).toEqual({ roleId: null });
    expect(exportRoleOf("role-springs")).toEqual({ roleId: "role-springs" });
    expect(exportRoleOf("role springs; DROP")).toBeNull();
    expect(exportRoleOf(["a"])).toBeNull();
    expect(exportFileName(new Date("2026-12-02T20:00:00Z"))).toBe("applicants-2026-12-02.csv");
  });
});
