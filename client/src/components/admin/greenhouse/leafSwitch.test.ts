/**
 * THE GREENHOUSE'S MODULE SWITCH IS THE STEWARD PANEL'S, WORD FOR WORD (leafSwitch.ts).
 *
 * Everything from the first import down must equal components/modules/useModuleSwitch.ts, read as text, so a change to
 * the switch on /modules/:id that is not made here too fails by name.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../../../..");
const code = (rel: string) => {
  const s = fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
  return s.slice(s.indexOf("import { useCallback"));
};

describe("the Greenhouse's copy of the module switch", () => {
  it("is the steward panel's switch, word for word", () => {
    const library = code("client/src/components/modules/useModuleSwitch.ts");
    expect(library.length).toBeGreaterThan(500);
    expect(code("client/src/components/admin/greenhouse/leafSwitch.ts")).toBe(library);
  });
});
