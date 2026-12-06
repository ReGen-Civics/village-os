/**
 * THE LIST OF EVERY MESSAGE IN THE BUILT CLIENT (docs/EDIT_WORDS_SPEC.md section 3).
 *
 * BUILD-TIME ONLY, like copySplit.ts: vite.config.ts imports this and nothing in the app does, so it never ships.
 *
 * `precompileEnglish` sees every Lingui message as it compiles it, with the context the macro wrote beside it and the
 * file it is in. This collects them and the build writes `dist/i18n/en.words.json`, outside dist/public, for the
 * server to read at boot (server/lib/uiWords.ts). The words desk edits against this list: a message not in it
 * cannot be changed, and a message that leaves it after an update is one the village's words have lost.
 *
 *   { "version": "<12 hex of sha256 of the body>",
 *     "messages": { "<id>": { "m": <compiled array>, "c": "<context or empty>", "o": ["client/src/pages/Fixes.tsx", ...] } } }
 *
 * One entry for each id, however many files use it, and every one of those files in `o`, sorted. Messages come out
 * in id order and files in path order, so the same source writes the same bytes and the same version.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { protectedEntryFor } from "../../../shared/uiWordsProtected";
import type { WordsListSink } from "./precompileEnglish";

export interface WordsEntry {
  m: unknown;
  c: string;
  o: string[];
  /**
   * The binding screens that draw this message through a component only they use (see shared/uiWordsProtected.ts), when the
   * message's own file is not on the list itself. Absent when there are none. A sentence a vote's page shows through a
   * child component is as binding as one the page writes itself.
   */
  v?: string[];
}
export interface WordsBody {
  messages: Record<string, WordsEntry>;
}

export class WordsCollector implements WordsListSink {
  private readonly byModule = new Map<string, Map<string, { json: string; context: string }>>();
  /** Module id → the binding screens (repository paths) that import it, directly or through other modules. */
  private readonly drawnBy = new Map<string, Set<string>>();

  constructor(private readonly root: string) {}

  /** Whether this module holds any message. */
  hasMessages(moduleId: string): boolean {
    return (this.byModule.get(moduleId)?.size ?? 0) > 0;
  }

  /** Record that a binding screen draws this module. */
  drawnByScreen(moduleId: string, screenFile: string): void {
    let s = this.drawnBy.get(moduleId);
    if (!s) this.drawnBy.set(moduleId, (s = new Set()));
    s.add(screenFile);
  }

  /** The repository path of a module id (see `fileOf`). */
  file(moduleId: string): string {
    return this.fileOf(moduleId);
  }

  record(moduleId: string, id: string, compiledJson: string, context: string): void {
    let m = this.byModule.get(moduleId);
    if (!m) this.byModule.set(moduleId, (m = new Map()));
    m.set(id, { json: compiledJson, context });
  }

  forget(moduleId: string): void {
    this.byModule.delete(moduleId);
  }

  /** A module id as the file a reader would open: from the repository root, forward slashes, no query. */
  private fileOf(moduleId: string): string {
    const clean = moduleId.split("?")[0]!;
    const rel = path.isAbsolute(clean) || /^[A-Za-z]:/.test(clean) ? path.relative(this.root, clean) : clean;
    return rel.split(path.sep).join("/");
  }

  body(): WordsBody {
    const found = new Map<string, { json: string; context: string; files: Set<string>; via: Set<string> }>();
    for (const [moduleId, messages] of Array.from(this.byModule)) {
      const file = this.fileOf(moduleId);
      const via = this.drawnBy.get(moduleId);
      for (const [id, { json, context }] of Array.from(messages)) {
        let seen = found.get(id);
        if (seen) seen.files.add(file);
        else found.set(id, (seen = { json, context, files: new Set([file]), via: new Set() }));
        via?.forEach((s) => seen!.via.add(s));
      }
    }
    const messages: Record<string, WordsEntry> = {};
    for (const id of Array.from(found.keys()).sort()) {
      const { json, context, files, via } = found.get(id)!;
      const entry: WordsEntry = { m: JSON.parse(json), c: context, o: Array.from(files).sort() };
      if (via.size > 0) entry.v = Array.from(via).sort();
      messages[id] = entry;
    }
    return { messages };
  }
}

/** Write the list and return its version. */
export function writeWordsList(collector: WordsCollector, file: string): string {
  const body = collector.body();
  const version = crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 12);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ version, ...body }));
  return version;
}

export interface ModuleGraph {
  ids(): string[];
  /** Every module that imports this one, statically or lazily, resolved. */
  importers(id: string): readonly string[];
}

/**
 * THE COMPONENTS ONLY A BINDING SCREEN DRAWS. A message's own file can be off the list while the sentence appears only on
 * a binding screen: a vote's page shows its objection wording through ObjectionPanel, which the list does not name. A
 * module is BOUND when it has at least one importer and every importer is a binding screen or is bound itself. Its
 * messages carry those screens in `v` and are protected like the screen's own.
 *
 * A module that anything else also imports is not bound: the dialog's "Close", a form field, the menu, the language
 * picker are the app's shared words, and changing them is what the desk is for. That is the same line the list itself
 * draws (a shared sentence is protected only where its own file is named). Only the app's own source counts; a module
 * from node_modules or a virtual module is never bound. Returns what it found, for the build's report and the test.
 */
export function markDrawnByScreens(collector: WordsCollector, graph: ModuleGraph): { screens: number; modules: number } {
  const own = (id: string) => !id.startsWith("\0") && !id.includes("node_modules") && /^client\/src\//.test(collector.file(id));
  const ids = graph.ids().filter(own);
  const screenFile = new Map<string, string>();
  for (const id of ids) if (protectedEntryFor(collector.file(id)) !== null) screenFile.set(id, collector.file(id));
  /** Module id → the binding screens it is drawn by; holds the screens themselves too. */
  const bound = new Map<string, Set<string>>();
  screenFile.forEach((file, id) => bound.set(id, new Set([file])));
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of ids) {
      if (bound.has(id)) continue;
      const from = graph.importers(id);
      if (from.length === 0 || !from.every((f) => bound.has(f))) continue;
      const via = new Set<string>();
      from.forEach((f) => bound.get(f)!.forEach((s) => via.add(s)));
      bound.set(id, via);
      changed = true;
    }
  }
  let modules = 0;
  bound.forEach((via, id) => {
    if (screenFile.has(id) || !collector.hasMessages(id)) return;
    via.forEach((s) => collector.drawnByScreen(id, s));
    modules++;
  });
  if (process.env.WORDS_VIA_REPORT) {
    const names = Array.from(bound.keys()).filter((id) => !screenFile.has(id) && collector.hasMessages(id)).map((id) => collector.file(id)).sort();
    console.log(`[words list] ${screenFile.size} binding screens; ${modules} other modules with words are drawn only by them`);
    console.log(names.join("\n"));
  }
  return { screens: screenFile.size, modules };
}

/** The writing half; the transform half is `precompileEnglish(split, collector)`. */
export function writeWordsListPlugin(collector: WordsCollector, file: string): Plugin {
  return {
    name: "village-write-words-list",
    apply: "build",
    generateBundle() {
      markDrawnByScreens(collector, {
        ids: () => Array.from(this.getModuleIds()),
        importers: (id) => {
          const info = this.getModuleInfo(id);
          return info ? [...info.importers, ...info.dynamicImporters] : [];
        },
      });
    },
    writeBundle() {
      writeWordsList(collector, file);
    },
  };
}
