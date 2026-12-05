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
import type { WordsListSink } from "./precompileEnglish";

export interface WordsEntry {
  m: unknown;
  c: string;
  o: string[];
}
export interface WordsBody {
  messages: Record<string, WordsEntry>;
}

export class WordsCollector implements WordsListSink {
  private readonly byModule = new Map<string, Map<string, { json: string; context: string }>>();

  constructor(private readonly root: string) {}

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
    const found = new Map<string, { json: string; context: string; files: Set<string> }>();
    for (const [moduleId, messages] of Array.from(this.byModule)) {
      const file = this.fileOf(moduleId);
      for (const [id, { json, context }] of Array.from(messages)) {
        const seen = found.get(id);
        if (seen) seen.files.add(file);
        else found.set(id, { json, context, files: new Set([file]) });
      }
    }
    const messages: Record<string, WordsEntry> = {};
    for (const id of Array.from(found.keys()).sort()) {
      const { json, context, files } = found.get(id)!;
      messages[id] = { m: JSON.parse(json), c: context, o: Array.from(files).sort() };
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

/** The writing half; the transform half is `precompileEnglish(split, collector)`. */
export function writeWordsListPlugin(collector: WordsCollector, file: string): Plugin {
  return {
    name: "village-write-words-list",
    apply: "build",
    writeBundle() {
      writeWordsList(collector, file);
    },
  };
}
