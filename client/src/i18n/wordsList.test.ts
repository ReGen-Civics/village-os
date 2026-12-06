import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compileMessage } from "@lingui/message-utils/compileMessage";
import { describe, expect, it } from "vitest";
import { stripMirrorMessages, precompileMessages } from "./precompileEnglish";
import { markDrawnByScreens, WordsCollector, writeWordsList } from "./wordsList";

const ROOT = path.resolve("/repo");
const at = (rel: string) => path.join(ROOT, rel).split(path.sep).join("/");

describe("the words list the build writes (EDIT_WORDS_SPEC section 3)", () => {
  it("hears every message precompile compiles, with its context", () => {
    const heard: Array<[string, string, string]> = [];
    const code = `a({ id: "L2CVk3", message: "Skip to content", context: "skip link" }); b({ id: "WcoXU2", message: "Hello {name}" })`;
    precompileMessages(code, undefined, undefined, false, (id, json, ctx) => heard.push([id, json, ctx]));
    expect(heard).toEqual([
      ["L2CVk3", JSON.stringify(compileMessage("Skip to content")), "skip link"],
      ["WcoXU2", JSON.stringify(compileMessage("Hello {name}")), ""],
    ]);
  });

  it("hears a message the build moves to a part and one it drops for a mirror, and still drops the context", () => {
    const heard: string[] = [];
    const long = "x".repeat(60);
    const code = `mirrorOf(() => [{ id: "Mirr0r", message: "Dropped one", context: "m" }]); y({ id: "Lo0ngg", message: "${long}", context: "c" }); z({ id: "Short1", message: "Short", context: "s" })`;
    const out = stripMirrorMessages(code, () => undefined, true, (id) => heard.push(id));
    expect(heard).toEqual(["Mirr0r", "Lo0ngg", "Short1"]);
    expect(out).not.toContain("context");
  });

  it("hears nothing when nobody listens, and changes nothing", () => {
    const code = `a({ id: "L2CVk3", message: "Skip to content" })`;
    expect(precompileMessages(code)).toBe(precompileMessages(code, undefined, undefined, false, undefined));
  });

  it("writes each id once with every file that uses it, sorted, and a version of the body", () => {
    const c = new WordsCollector(ROOT);
    c.record(at("client/src/pages/B.tsx"), "aaaaaa", '["Open"]', "button");
    c.record(at("client/src/pages/A.tsx"), "aaaaaa", '["Open"]', "button");
    c.record(at("client/src/pages/A.tsx"), "bbbbbb", '["Hi ",["name"]]', "");
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "words-list-")), "en.words.json");
    const version = writeWordsList(c, out);
    const file = JSON.parse(fs.readFileSync(out, "utf8"));
    expect(file.version).toBe(version);
    expect(file.version).toMatch(/^[0-9a-f]{12}$/);
    expect(Object.keys(file.messages)).toEqual(["aaaaaa", "bbbbbb"]);
    expect(file.messages.aaaaaa).toEqual({ m: ["Open"], c: "button", o: ["client/src/pages/A.tsx", "client/src/pages/B.tsx"] });
    expect(file.messages.bbbbbb.c).toBe("");
  });

  it("gives the same version for the same words, and another for another", () => {
    const make = (extra: string) => {
      const c = new WordsCollector(ROOT);
      c.record(at("client/src/A.tsx"), "aaaaaa", '["Open"]', "");
      c.record(at("client/src/A.tsx"), "bbbbbb", JSON.stringify([extra]), "");
      return writeWordsList(c, path.join(fs.mkdtempSync(path.join(os.tmpdir(), "words-list-")), "w.json"));
    };
    expect(make("one")).toBe(make("one"));
    expect(make("one")).not.toBe(make("two"));
  });

  it("forgets a module's messages when it is transformed again", () => {
    const c = new WordsCollector(ROOT);
    c.record(at("client/src/A.tsx"), "aaaaaa", '["Open"]', "");
    c.forget(at("client/src/A.tsx"));
    expect(Object.keys(c.body().messages)).toEqual([]);
  });

  it("names a file relative to the repository with forward slashes, and drops a query suffix", () => {
    const c = new WordsCollector(ROOT);
    c.record(at("shared/x.ts") + "?v=1", "aaaaaa", '["Open"]', "");
    expect(c.body().messages.aaaaaa?.o).toEqual(["shared/x.ts"]);
  });
});

describe("the components only a binding screen draws", () => {
  // Decision.tsx is a vote's page (on the list). ObjectionPanel only it imports; Dialog the vote page and Quests both
  // import; Stance only ObjectionPanel imports; Lazy a binding screen loads lazily, as does an ordinary page.
  const files = {
    decision: "client/src/pages/Decision.tsx",
    objection: "client/src/components/governance/ObjectionPanel.tsx",
    stance: "client/src/components/governance/Stance.tsx",
    dialog: "client/src/components/ui/dialog.tsx",
    quests: "client/src/pages/Quests.tsx",
    lazy: "client/src/components/Lazy.tsx",
    lib: "node_modules/some-lib/index.js",
  };
  const importers: Record<string, string[]> = {
    [files.objection]: [files.decision],
    [files.stance]: [files.objection],
    [files.dialog]: [files.decision, files.quests],
    [files.lazy]: [files.decision, files.quests],
    [files.lib]: [files.decision],
  };
  const build = () => {
    const c = new WordsCollector(ROOT);
    for (const [name, f] of Object.entries(files)) c.record(at(f), name.padEnd(6, "x").slice(0, 6), '["w"]', "");
    const graph = {
      ids: () => Object.values(files).map(at),
      importers: (id: string) => (importers[Object.values(files).find((f) => at(f) === id)!] ?? []).map(at),
    };
    return { c, found: markDrawnByScreens(c, graph) };
  };

  it("lists the screen for a component only it draws, and for that component's own children", () => {
    const { c } = build();
    const m = c.body().messages;
    expect(m.object?.v).toEqual([files.decision]);
    expect(m.stance?.v).toEqual([files.decision]);
  });

  it("leaves a component anything else also imports open, and never touches node_modules or the screen itself", () => {
    const { c, found } = build();
    const m = c.body().messages;
    expect(m.dialog?.v).toBeUndefined();
    expect(m.lazyxx?.v).toBeUndefined();
    expect(m.libxxx?.v).toBeUndefined();
    expect(m.decisi?.v).toBeUndefined();
    expect(found).toEqual({ screens: 1, modules: 2 });
  });
});
