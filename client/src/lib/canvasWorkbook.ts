/**
 * THE CANVAS WORKBOOK AS A FILE (2026-09-25).
 *
 * The printable workbook at /canvas/workbook has a second way out: "Save as
 * Markdown" builds the same workbook as one .md file IN THE BROWSER, for a
 * group that would sooner fill it in a text editor or a shared document than
 * on paper. Nothing is fetched and nothing is sent. The only thing the file
 * knows about the village is its name, which is what the page knows too.
 *
 * Kept pure, so a test reads the whole file line by line, and kept to the
 * same line as the Canvas view: every level stands alone. The five levels are
 * a list to tick one from, per block; nothing here adds levels up, counts
 * blocks, or says how far through the canvas a village is.
 * client/src/lib/canvasCopy.test.ts sweeps this file with the view's own
 * rules.
 *
 * The canvas's words come from shared/governanceCanvasText.ts and the credit
 * travels with them, at the top of the file and again at its foot, so a copy
 * that outlives its first page still says whose words it holds.
 */
import { i18n } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";
import {
  CANVAS_FOUNDATIONS,
  CANVAS_LEVELS,
  CANVAS_ORDER,
  type CanvasBlock,
  type CanvasLevel,
} from "@shared/governanceCanvas";
import {
  CANVAS_BLOCK_TEXT,
  CANVAS_CREDIT,
  CANVAS_DECISION_MATRIX_COLUMNS,
  CANVAS_FOUNDATION_TEXT,
  CANVAS_KEY_MOMENTS,
  CANVAS_SCALE_TEXT,
} from "@shared/governanceCanvasText";

export type WorkbookPaper = "a4" | "letter";

export const PAPER_LABELS: Record<WorkbookPaper, string> = {
  a4: "A4", // i18n-ok: an ISO paper size name, the same in every language
  get letter() { return t({ message: "US Letter", context: "canvas workbook, paper size choice" }); },
};

/** The CSS `@page { size }` keyword for each paper. */
export const PAPER_SIZES: Record<WorkbookPaper, string> = { a4: "A4", letter: "letter" };

/**
 * Regions whose printers default to US Letter. Everywhere else prints A4, so
 * an unknown or missing locale lands on A4, the more common sheet.
 */
const LETTER_REGIONS = new Set(["US", "CA", "MX", "PH", "PR", "CL", "CO", "VE", "GT", "CR"]);

/** The paper a reader most likely has in the tray, read from their locale. */
export function defaultPaper(locale?: string): WorkbookPaper {
  const region = (locale ?? "").split(/[-_]/)[1] ?? "";
  return LETTER_REGIONS.has(region.toUpperCase()) ? "letter" : "a4";
}

/** How many empty rows the Decision Matrix offers on paper and in the file. */
export const MATRIX_BLANK_ROWS = 8;

/**
 * Our words: how a group uses the workbook. Shared by the sheet and the file,
 * which differ in one verb: paper is circled, a file is ticked.
 */
export function workbookHowTo(mark: "circle" | "tick"): string {
  return mark === "circle"
    ? t({
        message: "Take one block at a time, together. Read the canvas's question and description, talk through our questions, and write down what you say. Then circle the level that fits today and give the reason in one sentence.",
        context: "canvas workbook, how a group uses the printed sheet",
      })
    : t({
        message: "Take one block at a time, together. Read the canvas's question and description, talk through our questions, and write down what you say. Then tick the level that fits today and give the reason in one sentence.",
        context: "canvas workbook, how a group uses the Markdown file",
      });
}

/**
 * Our words: what on these pages is quoted, ahead of the credit's name. The
 * credit sits over pages that mix the canvas's text with our own prompts, so
 * it says which is which, as the Canvas view's credit does.
 */
export const WORKBOOK_WHAT_IS_QUOTED = msg({
  message: "The canvas's questions, descriptions, foundations, levels, key moments and Decision Matrix columns are quoted from the",
  context: "canvas workbook, credit line: what is quoted, ahead of the credit's name",
});

/** Our words: whose the rest is. "Our" on these pages is the platform's, never the authors'. */
export const WORKBOOK_WHAT_IS_OURS = msg({
  message: 'The questions under "Our questions to talk through" and the notes on using this workbook are written by the platform this village runs on. The canvas\'s authors did not write them.',
  context: "canvas workbook, credit line: whose the rest is",
});

/** Our words: where the readings go once the village has its own instance. */
export const WORKBOOK_AFTER = msg({
  message: "Once your village has its own instance, whoever holds the village's story records each block's level and sentence in the Canvas tab of the Launch Plan, where every reading is kept with its date.",
  context: "canvas workbook, where the readings go",
});

/** Our words, above the five levels. */
export const WORKBOOK_LEVELS_NOTE = msg({
  message: "The canvas reads each block on five levels. Each block gets its own level, and nothing adds them up.",
  context: "canvas workbook, note above the five levels",
});

/** Our words, above the blank Decision Matrix. */
export const WORKBOOK_MATRIX_NOTE = msg({
  message: "One row for each kind of decision: who approves it, who is consulted, who is informed, and the method used.",
  context: "canvas workbook, note above the blank Decision Matrix",
});

/** Our words, above the key moments. */
export const WORKBOOK_MOMENTS_NOTE = msg({ message: "Come back to the canvas at each of these moments.", context: "canvas workbook, note above the key moments" });

/** A block's heading, the same on paper and in the file. */
export function blockHeading(block: CanvasBlock): string {
  const { number, name } = block;
  return t({ message: `Block ${number}: ${name}`, context: "canvas workbook, heading of one block" });
}

/** A foundation as one line: its name, then the canvas's description of it. */
export function foundationLine(name: string, description: string): string {
  return `${name}: ${description}`;
}

/** A level as it is circled or ticked: its numeral, its word, and the canvas's meaning. */
export function levelLine(level: CanvasLevel): string {
  return `${level} ${CANVAS_SCALE_TEXT[level].word}: ${CANVAS_SCALE_TEXT[level].meaning}`;
}

/** A file name a desktop will accept, carrying the village's name when it has one. */
export function workbookFilename(villageName: string): string {
  const slug = villageName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug ? `governance-canvas-workbook-${slug}.md` : "governance-canvas-workbook.md";
}

/**
 * One Markdown table row. A pipe inside a cell would split it, so it is
 * escaped, and a backslash is escaped first, or one already in the cell would
 * cancel the pipe's escape (CodeQL js/incomplete-sanitization).
 */
export function markdownRow(cells: readonly string[]): string {
  return `| ${cells.map((c) => c.replace(/\\/g, "\\\\").replace(/\|/g, "\\|")).join(" | ")} |`;
}

const row = markdownRow;

/** The whole workbook as Markdown, for the village of that name. */
export function workbookMarkdown(villageName: string): string {
  const credit = `${i18n._(WORKBOOK_WHAT_IS_QUOTED)} ${CANVAS_CREDIT.text}: ${CANVAS_CREDIT.url}`;
  const out: string[] = [
    `# ${t({ message: `Governance Canvas workbook for ${villageName}`, context: "canvas workbook, Markdown file title" })}`,
    "",
    credit,
    "",
    i18n._(WORKBOOK_WHAT_IS_OURS),
    "",
    t({ message: "Filled in by:", context: "canvas workbook, Markdown file: who filled it in" }),
    "",
    t({ message: "On:", context: "canvas workbook, Markdown file: the date it was filled in" }),
    "",
    `## ${t({ message: "How to use this workbook", context: "canvas workbook, Markdown file heading" })}`,
    "",
    workbookHowTo("tick"),
    "",
    i18n._(WORKBOOK_AFTER),
    "",
    `## ${t({ message: "The five levels", context: "canvas workbook, Markdown file heading" })}`,
    "",
    i18n._(WORKBOOK_LEVELS_NOTE),
    "",
    ...CANVAS_LEVELS.map((level) => `- ${levelLine(level)}`),
    "",
    `## ${t({ message: "The four foundations", context: "canvas workbook, Markdown file heading" })}`,
    "",
    ...CANVAS_FOUNDATIONS.map((f) => `- **${CANVAS_FOUNDATION_TEXT[f].name}**: ${CANVAS_FOUNDATION_TEXT[f].description}`),
    "",
    `## ${t({ message: "The twelve blocks", context: "canvas workbook, Markdown file heading" })}`,
    "",
  ];

  for (const block of CANVAS_ORDER) {
    const canvas = CANVAS_BLOCK_TEXT[block.id];
    const foundationNames = block.foundations.map((f) => CANVAS_FOUNDATION_TEXT[f].name).join(", ");
    out.push(
      `### ${blockHeading(block)}`,
      "",
      `**${t({ message: "The canvas asks:", context: "canvas workbook, Markdown file: label before the canvas's question" })}** ${canvas.question}`,
      "",
      `> ${canvas.description}`,
      "",
      `**${t({ message: "Our questions to talk through", context: "canvas workbook, Markdown file: label before the group's own questions" })}**`,
      "",
      block.question,
      "",
      ...block.prompts.map((p) => `- ${p}`),
      "",
      t({ message: `Foundations: ${foundationNames}`, context: "canvas workbook, Markdown file: the foundations a block rests on" }),
      "",
      `**${t({ message: "What we say", context: "canvas workbook, Markdown file: label above the space for what the group says" })}**`,
      "",
      "",
      "",
      `**${t({ message: "Where it stands today", context: "canvas workbook, Markdown file: label above the levels" })}** ${t({ message: "(tick one)", context: "canvas workbook, Markdown file: choose one level" })}`,
      "",
      ...CANVAS_LEVELS.map((level) => `- [ ] ${levelLine(level)}`),
      "",
      `**${t({ message: "Why, in one sentence:", context: "canvas workbook, Markdown file: label above the space for the reason" })}**`,
      "",
      "",
      "---",
      "",
    );
  }

  out.push(
    `## ${t({ message: "Decision Matrix", context: "canvas workbook, Markdown file heading" })}`,
    "",
    i18n._(WORKBOOK_MATRIX_NOTE),
    "",
    row(CANVAS_DECISION_MATRIX_COLUMNS),
    row(CANVAS_DECISION_MATRIX_COLUMNS.map(() => "---")),
    ...Array.from({ length: MATRIX_BLANK_ROWS }, () => row(CANVAS_DECISION_MATRIX_COLUMNS.map(() => " "))),
    "",
    `## ${t({ message: "Key moments", context: "canvas workbook, Markdown file heading" })}`,
    "",
    i18n._(WORKBOOK_MOMENTS_NOTE),
    "",
    ...CANVAS_KEY_MOMENTS.map((m) => `- ${m}`),
    "",
    "---",
    "",
    credit,
    "",
    i18n._(WORKBOOK_WHAT_IS_OURS),
    "",
  );
  return out.join("\n");
}
