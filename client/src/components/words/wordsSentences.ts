/**
 * THE SENTENCES A PERSON READS beside the editor's boxes (docs/EDIT_WORDS_SPEC.md 2.3): one plain line for each way the
 * shared rules can refuse, a label for each box, and the example under a plural's boxes. Pure; the words come in through
 * `t` so Spanish reads the same.
 */
import { useLingui } from "@lingui/react/macro";
import { WORDS_MAX, type Compiled, type WordsProblem } from "./wordsApi";

/**
 * The sentences, made where the macro can see them: Lingui's `t` is only read by the build when it comes straight from
 * `useLingui()` in the function that calls it, so these live inside one hook and never take `t` as an argument.
 */
export function useSentences() {
  const { t } = useLingui();

  /** What the shared rules said, as the sentence that tells a person what to fix. */
  function problemSentence(why: WordsProblem, detail?: string): string {
    const part = detail ?? "";
    const max = WORDS_MAX;
    switch (why) {
      case "missing_fixed":
        return part
          ? t({
              message: `Keep ${part} in your words. It fills itself in.`,
              context: "edit words: a fixed part is missing from the box",
            })
          : t({
              message:
                "One of the fixed parts is missing. Keep each of them in your words.",
              context: "edit words: a fixed part is missing, no name",
            });
      case "extra_fixed":
        return part
          ? t({
              message: `${part} is not part of this sentence. Take it out.`,
              context:
                "edit words: a fixed part was added that the sentence does not have",
            })
          : t({
              message:
                "There is a fixed part here that this sentence does not have. Take it out.",
              context: "edit words: a fixed part was added, no name",
            });
      case "broken_tag":
        return t({
          message:
            "A fixed part that opens needs its closing partner. Keep each pair as it was.",
          context: "edit words: a pair of fixed parts is broken",
        });
      case "too_long":
        return t({
          message: `That is too long. Keep each box under ${max} characters.`,
          context: "edit words: the box is too long",
        });
      case "empty":
        return t({
          message: "Write something here, or put the platform's words back.",
          context: "edit words: the box is empty",
        });
      case "unchanged":
        return t({
          message:
            "That matches the platform's own words. Use Put back the platform's words instead.",
          context: "edit words: the new words equal the platform's words",
        });
      case "not_plain":
        return t({
          message: "Words can only be plain text. Take out anything unusual.",
          context: "edit words: the box holds more than plain text",
        });
      case "wrong_branches":
        return t({
          message: "Every box needs words. Fill in each one.",
          context: "edit words: a box of a plural is missing",
        });
    }
  }

  /** The label over a box. The shared rules name a box `text`, or `pre`, `b:<branch>` and `post` around a plural. */
  function boxLabel(key: string, source: Compiled, fallback = ""): string {
    const b = branching(source);
    if (key === "text" || !b)
      return t({
        message: "Your words",
        context: "edit words: the label over the one box",
      });
    if (key === "pre")
      return t({
        message: "The words before",
        context: "edit words: the label over the box before a count's words",
      });
    if (key === "post")
      return t({
        message: "The words after",
        context: "edit words: the label over the box after a count's words",
      });
    const branch = key.startsWith("b:") ? key.slice(2) : key;
    if (b.kind === "select")
      return t({
        message: `When it is "${branch}"`,
        context: "edit words: the label over a box that depends on a choice",
      });
    switch (branch) {
      case "zero":
        return t({
          message: "When there are none",
          context: "edit words: the box for a count of none",
        });
      case "one":
        return t({
          message: "When there is one",
          context: "edit words: the box for a count of one",
        });
      case "two":
        return t({
          message: "When there are two",
          context: "edit words: the box for a count of two",
        });
      case "few":
        return t({
          message: "When there are a few",
          context: "edit words: the box for a small count",
        });
      case "many":
        return t({
          message: "When there are many",
          context: "edit words: the box for a large count",
        });
      case "other":
        return t({
          message: "When there are more",
          context: "edit words: the box for any other count",
        });
      default: {
        const count = /^\d+$/.test(branch) ? branch : "";
        return count
          ? t({
              message: `When there are exactly ${count}`,
              context: "edit words: the box for an exact count",
            })
          : fallback || branch;
      }
    }
  }

  return { problemSentence, boxLabel };
}

/** The part of a message that branches: its argument name and kind, or null. */
export function branching(
  source: Compiled
): { name: string; kind: string } | null {
  for (const p of source)
    if (
      Array.isArray(p) &&
      typeof p[0] === "string" &&
      (p[1] === "plural" || p[1] === "select" || p[1] === "selectordinal")
    )
      return { name: p[0], kind: p[1] };
  return null;
}

/** The number a plural's box is shown with: "1 report", "5 reports". */
const EXAMPLE: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  few: 3,
  many: 11,
  other: 5,
};
export function exampleNumber(branch: string): number | null {
  if (branch in EXAMPLE) return EXAMPLE[branch]!;
  return /^\d+$/.test(branch) ? Number(branch) : null;
}

/**
 * A branch box's words with an example number put in, and the words before and after it: "You have # reports" shows as
 * "You have 5 reports". Only a count's own boxes have one.
 */
export function exampleText(
  fields: ReadonlyArray<{ key: string; text: string }>,
  key: string,
  source: Compiled
): string | null {
  const b = branching(source);
  if (!b || b.kind === "select" || !key.startsWith("b:")) return null;
  const n = exampleNumber(key.slice(2));
  if (n === null) return null;
  const at = (k: string) => fields.find(f => f.key === k)?.text ?? "";
  const whole = at("pre") + at(key) + at("post");
  // The example reads as the page does: its tags (an icon, a link) are not words.
  return whole.split("#").join(String(n)).split(`{${b.name}}`).join(String(n)).replace(/<\/?\d+\/?>/g, "");
}
