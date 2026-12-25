/**
 * WORDS FROM BEFORE WE KNEW THEM, and words past their days. Somebody may write signed out, with no address typed yet or with
 * another one, and then sign in, or type the code of a village's entrance. Nobody we know is handed such words by themselves
 * (unfinished.ts `isTheirs`), because they may be anybody's who sat here. They are shown when asked for, and the one pressed
 * becomes this reader's own.
 *
 * Fetched with the rest of what this browser keeps (keptPieces.ts), so it rides no first view.
 */
import { readStoredJson, removeStored, writeStoredJson } from "@/lib/safeStorage";
import { draftKey } from "./applyDraft";
import { forgetFiles, holdsFiles, keepFiles, readFiles } from "./applyFiles";
import { CARRY_KEY_START, DRAFT_DAYS, DRAFT_KEY_START, keptNames, whose } from "./draftKeyStart";
import { LAST_STONE } from "./stones";
import { unfinishedOnDevice, type Unfinished } from "./unfinished";

/** What nobody we knew wrote here and this reader is not offered: none that bears an address we have known, or may be somebody else's. */
export const writtenBefore = (reader: string): Unfinished[] =>
  unfinishedOnDevice(LAST_STONE, "", new Date(), reader).filter((u) => whose(u.draft.email) !== reader);

/**
 * Make one of them this reader's own, words, files and photo, in the place of any of their own for the same role. It is dated
 * now, because it is the one they chose. False when this browser would not keep it: then everything is as it was. When its
 * files cannot be read just now the old copy stays, and the form asks for them by name.
 */
export async function takeAs(u: Pick<Unfinished, "key" | "roleId" | "link">, reader: string): Promise<boolean> {
  const own = draftKey(u.roleId, u.link, reader);
  const words = readStoredJson("local", u.key);
  const kept = await readFiles(u.key);
  const none = !kept && (await holdsFiles(u.key)) === false;
  if (words.status !== "value" || writeStoredJson("local", own, { ...(words.value as object), savedAt: new Date().toISOString() }).status !== "saved") return false;
  const moved = await keepFiles(own, kept?.files ?? [], kept?.photo ?? null);
  if (none || (kept && moved)) {
    removeStored("local", u.key);
    await forgetFiles([u.key]);
  }
  return true;
}

/** Words past their thirty days leave this browser and not only the page, whoever wrote them, and their files with them. */
export function letGoOfOld(now = Date.now()): void {
  const old = [DRAFT_KEY_START, CARRY_KEY_START, "propose-quest-draft"]
    .flatMap((start) => keptNames(start).map((n) => start + n))
    .filter((key) => {
      const read = readStoredJson("local", key);
      return read.status === "value" && now - Date.parse(String((read.value as { savedAt?: unknown } | null)?.savedAt)) > DRAFT_DAYS * 86_400_000;
    });
  for (const key of old) removeStored("local", key);
  if (old.length) void forgetFiles(old);
}
