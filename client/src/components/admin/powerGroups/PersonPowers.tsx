/**
 * ONE PERSON: WHAT THEY CAN DO NOW, AND GIVE THEM A POWER (the lead, 1 Dec 2026: "suggestion A with an ability to
 * search a name and see option B come up for what that name holds").
 *
 * What they can do is the gate's own answer for them (`GET /api/admin/members/:id/capabilities`, which reports the
 * deciding source of each power), with each group they hold named. "Give them a power" still lands the power on a
 * group: one of theirs, or a new one made for it, and the page's one confirm asks before anything is sent.
 */
import MicInput from "@/components/form/MicInput";
import GrowingTextField from "@/components/form/GrowingTextField";
import { useEffect, useId, useMemo, useState } from "react";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, EYEBROW, FIELD, H2, HINT, LABEL, QUIET } from "@/components/journey/look";
import { CAPABILITY_LABELS, type Capability } from "@shared/capabilities";
import PowerPicker from "./PowerPicker";
import type { PowerChoice } from "./powerChoices";
import type { PowerGroupsWords } from "./powerGroupsWords";

export interface PersonGroup {
  id: string;
  name: string;
  capabilities: string[];
  holders: Array<{ userId: string }>;
}

/** Where a person's new powers go: one of the groups, or a new group made for them. */
export type GiveTarget = { kind: "group"; groupId: string } | { kind: "new"; name: string; purpose: string };

export interface PersonPowersProps {
  person: { id: string; name: string };
  groups: readonly PersonGroup[];
  choices: readonly PowerChoice[];
  password: string;
  words: PowerGroupsWords;
  /** Bumped by the page after a change, so the read is taken again. */
  version: number;
  onGive: (target: GiveTarget, capabilities: string[]) => void;
  onOpenGroup: (groupId: string) => void;
}

type Row = { capability: string; held: boolean; source: string };

export default function PersonPowers({ person, groups, choices, password, words, version, onGive, onOpenGroup }: PersonPowersProps) {
  const w = words.person;
  const first = person.name.split(/\s+/)[0] || person.name;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [giving, setGiving] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<string>("new");
  const [newName, setNewName] = useState("");
  const [newPurpose, setNewPurpose] = useState("");
  const nameId = useId();
  const purposeId = useId();

  useEffect(() => {
    let live = true;
    setFailed(false);
    fetch(`${API_BASE}/admin/members/${encodeURIComponent(person.id)}/capabilities`, { headers: authHeaders(password) })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const body = await r.json();
        if (live) setRows(Array.isArray(body?.capabilities) ? body.capabilities : []);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [person.id, password, version]);

  const theirs = useMemo(() => groups.filter((g) => g.holders.some((h) => h.userId === person.id)), [groups, person.id]);
  const held = (rows ?? []).filter((r) => r.held);
  const sourceOf = (r: Row): string => {
    if (r.source === "role") {
      const via = theirs.filter((g) => g.capabilities.includes(r.capability)).map((g) => g.name);
      return via.length ? via.join(", ") : w.sourceGroup;
    }
    if (r.source === "admin") return w.sourceAdmin;
    if (r.source.startsWith("badge")) return w.sourceBadge;
    if (r.source.startsWith("stage")) return w.sourceStage;
    return r.source;
  };
  const toggle = (c: string) =>
    setChosen((was) => {
      const next = new Set(was);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });
  const carried = useMemo(() => new Set(held.map((r) => r.capability)), [held]);
  const ready = chosen.size > 0 && (target !== "new" || (newName.trim().length >= 2 && newPurpose.trim().length >= 10));

  return (
    <section className={`pg-person ${CARD}`} aria-label={person.name} data-pg-person={person.id}>
      <p className={EYEBROW}>{w.eyebrow}</p>
      <h2 className={H2}>{person.name}</h2>

      <h3 className="pg-section-title">{w.can}</h3>
      {failed ? <p role="alert" className={HINT}>{w.failed}</p> : null}
      {rows && held.length === 0 ? <p className={HINT}>{w.nothing}</p> : null}
      <ul className="pg-list" data-pg-person-can="">
        {held.map((r) => (
          <li key={r.capability} className={QUIET}>
            <span className="pg-choice-name">{CAPABILITY_LABELS[r.capability as Capability] ?? r.capability}</span>{" "}
            <span className={HINT}>{w.source(sourceOf(r))}</span>
          </li>
        ))}
      </ul>

      <h3 className="pg-section-title">{w.groups}</h3>
      {theirs.length === 0 ? <p className={HINT}>{w.noGroups}</p> : null}
      <div className="pg-row-wrap">
        {theirs.map((g) => (
          <button key={g.id} type="button" className={BTN_SECONDARY} onClick={() => onOpenGroup(g.id)}>{w.openGroup(g.name)}</button>
        ))}
      </div>

      {!giving ? (
        <button type="button" className={BTN_PRIMARY} onClick={() => setGiving(true)} data-pg-give-person="">{w.give(first)}</button>
      ) : (
        <div className="pg-give">
          <PowerPicker choices={choices} carried={carried} chosen={chosen} onToggle={toggle} words={words} />
          <fieldset className="pg-onto">
            <legend className={LABEL}>{w.onto}</legend>
            {theirs.map((g) => (
              <label key={g.id} className="pg-radio">
                <input type="radio" name={`onto-${person.id}`} checked={target === g.id} onChange={() => setTarget(g.id)} />
                <span>{w.groupOf(g.name, g.holders.length)}</span>
              </label>
            ))}
            <label className="pg-radio">
              <input type="radio" name={`onto-${person.id}`} checked={target === "new"} onChange={() => setTarget("new")} />
              <span>{w.newGroupFor}</span>
            </label>
            {target === "new" ? (
              <>
                <label htmlFor={nameId} className={LABEL}>{w.newName}</label>
                <MicInput id={nameId} className={FIELD} value={newName} onChange={(e) => setNewName(e.target.value)} />
                <label htmlFor={purposeId} className={LABEL}>{words.make.purpose}</label>
                <GrowingTextField id={purposeId} className={FIELD} rows={2} value={newPurpose} onChange={(e) => setNewPurpose(e.target.value)} />
                <p className={HINT}>{words.make.purposeHint}</p>
              </>
            ) : null}
          </fieldset>
          <div className="pg-row-wrap">
            <button type="button" className={BTN_SECONDARY} onClick={() => { setGiving(false); setChosen(new Set()); }}>{words.powers.clear}</button>
            <button
              type="button"
              className={BTN_PRIMARY}
              disabled={!ready}
              data-pg-review-person=""
              onClick={() =>
                onGive(
                  target === "new" ? { kind: "new", name: newName.trim(), purpose: newPurpose.trim() } : { kind: "group", groupId: target },
                  Array.from(chosen),
                )
              }
            >
              {words.powers.review}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
