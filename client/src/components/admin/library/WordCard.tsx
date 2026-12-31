/**
 * ONE PIECE OF PAGE WORDS, OPEN AS ITS CARD (design LIBRARY.md 2.5; PASS-2: "one line with more" for a page word).
 *
 * Top to bottom: what it is and where members see it, with a door to the page; the platform's words, read only; the
 * village's words in the kit's text box (it grows, takes voice, and keeps a draft per piece of words); who changed it;
 * then the act, with what it does said in one line under Save and in full behind "more", before any press.
 *
 * The save is the Pages editor's own route and rule (pageSave.ts): the whole page document with one key changed, the
 * fingerprint of the words it was opened on, and a refusal when they moved since. Put back is one press while the card
 * is open, and its Undo is one press more. Nothing here saves without a person's press.
 */
import { useId, useState } from "react";
import { KitAct } from "@/components/kit/KitAct";
import { KitTextBox } from "@/components/kit/textBox";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD, HINT, LABEL, LINK } from "@/components/journey/look";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { draftKeyFor, readDraft } from "@/components/chat/chatDraft";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { charCount, contentVersion, fillVars, pageDocumentProblems } from "@shared/pageContent/resolve";
import { pageSectionKey, type PageSpec, type PageVars } from "@shared/pageContent/types";
import type { LibraryWords } from "./libraryWords";
import type { WordEntry } from "@/lib/pageWords/wordIndex";
import { withPlatformWords, withWords, withoutBlanks, wordsAt } from "@/lib/pageWords/pageSave";

type Doc = Record<string, any>;

type Said = { kind: "saved" } | { kind: "putBack"; before: Doc } | { kind: "moved" } | { kind: "error"; text: string } | { kind: "problems"; list: string[] };

export interface WordCardProps {
  entry: WordEntry;
  spec: PageSpec;
  /** The page's stored document, as last read or saved. */
  stored: Doc;
  vars: PageVars;
  token: string;
  words: LibraryWords;
  /** A save went through: the Library's copy of the section follows. */
  onSaved: (section: string, doc: Doc) => void;
  onReload: () => void;
}

/** A page's `**double stars**` drawn as the bold words they become on the page. */
export function Marked({ text }: { text: string }) {
  return <>{text.split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}</>;
}

/** The draft the kit's box kept for this piece of words, read once when the card opens. */
function useKeptDraft(draftKey: string): string | null {
  const userId = useOptionalAuth()?.user?.id;
  const [kept] = useState(() => {
    const key = draftKeyFor(userId, `field:${draftKey}`);
    return key ? readDraft(key) || null : null;
  });
  return kept;
}

export default function WordCard({ entry, spec, stored, vars, token, words, onSaved, onReload }: WordCardProps) {
  const w = words.card;
  const id = useId();
  const draftKey = `admin:library:${entry.id}`;
  const kept = useKeptDraft(draftKey);
  // A kept draft that differs from the stored words is the person's own unsaved typing: it comes back, and says so.
  const [draftBack] = useState(() => kept !== null && kept !== entry.now);
  const [value, setValue] = useState(() => (draftBack && kept !== null ? kept : entry.now));
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const page = entry.pageLabel;
  const section = pageSectionKey(spec);
  const max = entry.field.max;
  const changed = value !== entry.now;

  const put = async (doc: Doc, from: Doc): Promise<boolean> => {
    const problems = pageDocumentProblems(spec, doc);
    if (problems.length) {
      setSaid({ kind: "problems", list: problems });
      return false;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/admin/content/${section}`, {
        method: "PUT",
        headers: authHeaders(token, { "Content-Type": "application/json", "x-content-was": contentVersion(from) }),
        body: JSON.stringify(doc),
      });
      if (res.status === 409) {
        setSaid({ kind: "moved" });
        return false;
      }
      if (!res.ok) {
        setSaid({ kind: "error", text: refusal(await res.json().catch(() => ({})), w.failed) });
        return false;
      }
      onSaved(section, doc);
      return true;
    } catch {
      setSaid({ kind: "error", text: w.failed });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const next = withoutBlanks(spec, withWords(spec, stored, entry.at, value));
    if (await put(next, stored)) {
      setValue(wordsAt(spec, next, entry.at));
      setSaid({ kind: "saved" });
    }
  };
  const putBack = async () => {
    const next = withoutBlanks(spec, withPlatformWords(stored, entry.at));
    if (await put(next, stored)) {
      setValue(wordsAt(spec, next, entry.at));
      setSaid({ kind: "putBack", before: stored });
    }
  };
  const undo = async (before: Doc) => {
    if (await put(before, stored)) {
      setValue(wordsAt(spec, before, entry.at));
      setSaid({ kind: "saved" });
    }
  };

  const box =
    entry.field.kind === "link" ? (
      // An address takes no voice: a plain field, as the kit's plain fields are.
      <input id={id} type="text" inputMode="url" value={value} onChange={(e) => setValue(e.target.value)} maxLength={max} className={FIELD} />
    ) : (
      <KitTextBox
        id={id}
        value={value}
        onChange={(e) => setValue(Array.from(e.target.value).slice(0, max).join(""))}
        draftKey={draftKey}
        rows={entry.field.kind === "long" ? 3 : 1}
        className={FIELD}
      />
    );

  return (
    <article className="library-card" data-library-card={entry.id} aria-labelledby={`${id}-name`}>
      <header className="library-card-head">
        <span className={CHIP_SOFT}>{w.chip}</span>
        <h3 id={`${id}-name`} className="library-card-name">
          {entry.field.label}
        </h3>
      </header>
      <p className={HINT}>
        {w.shows(page, entry.shows)}
        {entry.listLabel ? ` ${w.inList(entry.listLabel, entry.rowLabel ?? "")}` : ""}{" "}
        <a href={entry.path} target="_blank" rel="noopener noreferrer" className={LINK}>
          {w.seeIt}
        </a>
      </p>
      {entry.hidden ? <p className={HINT}>{w.hidden}</p> : null}

      <div className="library-platform">
        <p className={LABEL}>{w.platform}</p>
        <p className="library-quote">{entry.platform ? <Marked text={fillVars(entry.platform, vars)} /> : w.noPlatform}</p>
      </div>

      <div className="library-box">
        <div className="library-box-head">
          <label htmlFor={id} className={LABEL}>
            {w.village}
          </label>
          <span className={HINT} aria-live="polite">
            {w.count(charCount(value), max)}
          </span>
        </div>
        {box}
        {entry.field.help ? <p className={HINT}>{entry.field.help}</p> : null}
        {draftBack && changed ? <p className={HINT}>{w.draftBack}</p> : null}
        <p className={HINT}>
          {entry.own ? w.own : w.platformsNow} {w.notRecorded}
        </p>
      </div>

      <KitAct kind="everyday" does={w.does(page)} told={w.told(page)} line={w.line(page)}>
        <button type="button" className={BTN_PRIMARY} onClick={save} disabled={busy || !changed} data-library-save="">
          {busy ? w.saving : w.save}
        </button>
        {entry.own ? (
          <button type="button" className={BTN_SECONDARY} onClick={putBack} disabled={busy} data-library-put-back="">
            {entry.listLabel ? w.putBackList(entry.listLabel) : w.putBack}
          </button>
        ) : null}
        {changed ? (
          <button type="button" className={BTN_SECONDARY} onClick={() => { setValue(entry.now); setSaid(null); }} disabled={busy}>
            {w.cancel}
          </button>
        ) : null}
      </KitAct>
      {entry.own && entry.listLabel ? <p className={HINT}>{w.putBackListLine(entry.listLabel)}</p> : null}

      <div role="status" aria-live="polite" className="library-said">
        {said?.kind === "saved" ? <p>{w.saved(page)}</p> : null}
        {said?.kind === "putBack" ? (
          <p>
            {w.putBackDone(page)}{" "}
            <button type="button" className={LINK} onClick={() => undo(said.before)} disabled={busy} data-library-undo="">
              {w.undo}
            </button>
          </p>
        ) : null}
      </div>
      {said?.kind === "moved" || said?.kind === "error" || said?.kind === "problems" ? (
        <div role="alert" className="library-alert">
          {said.kind === "moved" ? (
            <p>
              {w.moved}{" "}
              <button type="button" className={LINK} onClick={onReload}>
                {w.reload}
              </button>
            </p>
          ) : said.kind === "error" ? (
            <p>{said.text}</p>
          ) : (
            <ul>
              {said.list.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </article>
  );
}
