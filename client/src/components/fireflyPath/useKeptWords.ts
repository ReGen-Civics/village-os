/**
 * THE FORM'S HOLD ON SOMEBODY'S WORDS, for every role opened on this page. applyStart.ts says which words a role opens with;
 * this says what happens to them after:
 *
 *   - A role's words are its own once somebody changes one here, or when it opened on its own draft or its private link.
 *     Words brought from another role, and a role only looked at, make no proposal: they are not kept and not listed.
 *   - Its own words are kept in this browser while "Remember my answers" is ticked, dated by their last change, and held on
 *     this page as long as it is open, so looking at another role never loses them.
 *   - Each role's files and photo wait on this page beside its words, so no role is ever handed another's.
 *   - Nothing at all is kept once the reader it was written by is gone (useReader.ts `useFreshPageFor`).
 */
import { useEffect, useRef, useState } from "react";
import { readStored, writeStoredJson } from "@/lib/safeStorage";
import { draftKey, type ApplyDraft } from "./applyDraft";
import { remembersByDefault } from "./applyRemember";
import { isOwn, look, NOTHING_OPEN, openedOn, wordsOf, type Start } from "./applyStart";
import { keptPieces } from "./keptPieces";
import { forgetDraft, hasWords } from "./unfinished";
import { useFreshPageFor } from "./useReader";

export interface WordsHold {
  link: string;
  /** Who is reading (draftKeyStart.ts `whose`). */
  reader: string;
  /** The role open, once its words are read back; null before that and on the list of roles. */
  role: string | null;
  /** Its words, files and photo as the page holds them now. */
  draft: ApplyDraft;
  files: File[];
  photo: File | null;
  /** Nothing is kept: it was just sent, or a sent one is being changed. */
  off: boolean;
}

export function useKeptWords(h: WordsHold) {
  const { link, reader, role, draft } = h;
  /** Their own choice for this browser (applyRemember.ts): ticked to start, unless it was unticked here before. */
  const [remember, setRemember] = useState(remembersByDefault);
  const [refused, setRefused] = useState(false);
  /** Somebody changed something in the open role since it opened. */
  const [changed, setChanged] = useState(false);
  const [filled, setFilled] = useState(0);
  /** Somebody typed or ticked in the form since the last look. */
  const hand = useRef(false);
  const open = useRef(NOTHING_OPEN);
  /** Each role's own words, held when they look at another. */
  const held = useRef(new Map<string, ApplyDraft>());
  /** The words each role's saved copy holds. */
  const copied = useRef(new Map<string, string>());
  const files = useRef(new Map<string, Pick<WordsHold, "files" | "photo">>());
  const left = useFreshPageFor(reader);

  const words = wordsOf(draft);
  // A draft names its files and never its photo, and a second file may bear the first one's name.
  const seenFiles = [...h.files, h.photo].map((f) => f && `${f.name}:${f.size}:${f.lastModified}`).join();
  const step = `${draft.step}/${draft.reached}`;
  const dated = (): ApplyDraft => ({ ...draft, savedAt: open.current.at || draft.savedAt });
  const keep = (id: string, d: ApplyDraft) => left || setRefused(writeStoredJson("local", draftKey(id, link, reader), d).status !== "saved");
  const ownNow = () => !!role && isOwn(open.current, changed);

  useEffect(() => {
    if (!role || h.off) return;
    const seen = look(open.current, words + seenFiles, step, filled, hand.current);
    hand.current = false;
    // Opened from a private link: the saved copy holds these very words.
    if (open.current.filled !== filled && open.current.kind === "server" && !changed && !seen.changed) copied.current.set(role, words);
    open.current = seen.open;
    if (seen.changed) setChanged(true);
    // A step walked with nothing changed is kept too, in a draft that is here already, under the time its words have.
    if (remember && (seen.changed || changed || (seen.moved && seen.open.kind === "draft"))) keep(role, dated());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, h.off, words, seenFiles, step, filled, remember, changed]);

  return {
    left,
    remember,
    refused,
    words,
    /** This browser holds the open role's words as they stand. */
    keeps: remember && !refused && (changed || open.current.kind === "draft"),
    changed,
    held: held.current,
    dated,
    /**
     * A role opens on these words. Answers the files and photo it opens with when another role was open here before, and null
     * on the first: a role from one already sent keeps the photo.
     */
    openOn(id: string, start: Start | null): Pick<WordsHold, "files" | "photo"> | null {
      const before = open.current.at !== "";
      // Something this browser already keeps reads as ticked, so they see what is kept and can forget it.
      if (start && start.kind !== "server" && readStored("local", start.from?.key ?? draftKey(id, link, reader)).status === "value") setRemember(true);
      held.current.delete(id);
      open.current = openedOn(start);
      setChanged(false);
      setFilled((n) => n + 1);
      const theirs = files.current.get(start?.from?.roleId ?? id) ?? { files: [], photo: null };
      return !before ? null : start?.kind === "carry" ? { files: [], photo: h.photo } : theirs;
    },
    /** The page is filling something in by itself: files read back, or the split a card handed over. */
    fills: () => setFilled((n) => n + 1),
    /** Something on the page was typed or ticked by hand, in the form or on the short one before it. */
    byHand: () => void (hand.current = true),
    /** They wrote it here, so it is kept again. */
    keepAgain: () => setChanged(true),
    /** They are looking at another role: this one's own words wait on this page, and in this browser when it keeps them. */
    putAside() {
      if (!role) return;
      hand.current = false;
      files.current.set(role, { files: h.files, photo: h.photo });
      if (!ownNow()) return;
      held.current.set(role, dated());
      if (remember) keep(role, dated());
    },
    /** The box. Ticked again, the words of every role on this page are kept again. */
    setRemember(on: boolean) {
      setRemember(on);
      if (!on) return;
      held.current.forEach((d, id) => keep(id, d));
      if (ownNow()) setChanged(true);
    },
    /** A role's saved copy now holds these words. */
    savedAs: (id: string, saved: string) => void copied.current.set(id, saved),
    /** It was sent, and its saved copy with it: gone from this page and this browser, its words at once and then its files and photo. */
    forget(id: string) {
      held.current.delete(id);
      copied.current.delete(id);
      const keys = forgetDraft(id, link, reader);
      if (keys.length) void keptPieces().then((m) => m.forgetFiles(keys)).catch(() => undefined);
    },
    /** A role has been open here, so the page itself may hold somebody's words. */
    opened: () => open.current.at !== "",
    /** Words that only this open page holds: this browser keeps none, and no saved copy holds them as they stand. */
    onlyHere(): boolean {
      if (remember && !refused) return false;
      const all = new Map(held.current);
      if (role && ownNow()) all.set(role, draft);
      return Array.from(all).some(([id, d]) => hasWords(d) && copied.current.get(id) !== wordsOf(d));
    },
  };
}
