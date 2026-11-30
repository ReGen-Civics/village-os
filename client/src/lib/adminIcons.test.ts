/**
 * A NEW LUCIDE ICON IS A COST ON EVERY MEMBER'S FRONT DOOR (28 Nov 2026).
 *
 * vite.config.ts sends every lucide-react icon to one shared "icons" file, and that file is in every member's first
 * view, the home page's included. So an icon that only admin code imports is still paid by every visitor. The guide's
 * dock added one (Maximize2; the living map already had Minimize2), 55 gzipped bytes, and took the front door's first view from 225.9 to 226.0
 * of its 226 KB budget. Admin code now uses only icons a member page already imports, or draws its own marks inside
 * an admin file (the dock's ShapeMark is the pattern).
 *
 * This reads the source, so it needs no build: every icon a file under components/admin/ or pages/Admin* imports
 * must be one a member file imports too, except the ones listed here, which were admin-only on the day this test was
 * written. The list may only shrink.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Admin-only icons on 28 Nov 2026. Remove a name when admin code stops using it or a member page starts. Never add one. */
const ADMIN_ONLY_ICONS_ALREADY = [
  "HandCoins", "HardDrive", "HelpCircle", "LayoutTemplate", "PanelLeftClose", "PanelLeftOpen",
  "ShieldCheck", "Signpost", "ToggleLeft", "TrendingUp", "Users2", "Wrench",
];

const SRC = path.join(process.cwd(), "client", "src");
const IMPORT = /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']lucide-react["']/g;

function scan(): { member: Set<string>; admin: Map<string, string[]> } {
  const member = new Set<string>();
  const admin = new Map<string, string[]>();
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(tsx?|jsx?)$/.test(e.name) && !/\.test\./.test(e.name)) {
        const rel = path.relative(SRC, full).replace(/\\/g, "/");
        const isAdmin = rel.startsWith("components/admin/") || /^pages\/Admin[^/]*\.tsx$/.test(rel);
        for (const m of fs.readFileSync(full, "utf8").matchAll(IMPORT)) {
          for (const raw of m[1].split(",")) {
            const name = raw.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim();
            if (!name) continue;
            if (isAdmin) admin.set(name, [...(admin.get(name) ?? []), rel]);
            else member.add(name);
          }
        }
      }
    }
  };
  walk(SRC);
  return { member, admin };
}

describe("admin code adds no icon to the members' shared icons file", () => {
  it("imports only icons a member page already imports, beyond the ones listed on the day", () => {
    const { member, admin } = scan();
    const added = Array.from(admin.keys()).filter((n) => !member.has(n) && !ADMIN_ONLY_ICONS_ALREADY.includes(n)).map((n) => `${n} (${admin.get(n)!.join(", ")})`);
    expect(added, "Use an icon a member page already imports, or draw the mark inside the admin file (GuideDock's ShapeMark).").toEqual([]);
  });

  it("keeps the day's list honest: each name is still admin-only, so the list can only shrink", () => {
    const { member, admin } = scan();
    expect(ADMIN_ONLY_ICONS_ALREADY.filter((n) => member.has(n) || !admin.has(n))).toEqual([]);
  });

  it("would catch the icons that cost the front door its last bytes (a control on the check)", () => {
    const { member } = scan();
    // Maximize2 was the one icon the dock added (the living map already imports Minimize2).
    expect(member.has("Maximize2")).toBe(false);
    expect(member.has("Minimize2")).toBe(true);
  });
});
