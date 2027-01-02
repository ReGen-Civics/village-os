/**
 * ONE DIAL, ONE CARD, used everywhere a dial is shown in the Greenhouse: the one list and its module's leaf
 * (design GREENHOUSE.md, 2.6). Every part is said before any press: its name and key, what it changes, now and the
 * default, when it lands, who may change it, then the control. Nothing is written here: a change waits on the save
 * bar, which writes through the dial's own route.
 *
 * Closed, a card is one row: its name, its value and its path line. Open, it shows the rest and its control.
 */
import { useState } from "react";
import { stalemateWarningFor } from "@shared/ballotSubjects";
import ProposeSlip from "./ProposeSlip";
import { FIELD } from "@/components/journey/look";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";
import { legacyChoice } from "@shared/choiceValue";
import { readRoleIds, roleIdsShort } from "@shared/roleIdsValue";
import RoleIdsList from "@/components/RoleIdsList";
import { useRoleNames } from "@/lib/roleNames";
import type { CardPath, DialRow } from "./dials";
import type { GreenhouseWords } from "./greenhouseWords";

export const dialAnchor = (key: string) => `gh-dial-${key}`;

export interface DialCardProps {
  dial: DialRow;
  /** The value typed and not saved, or undefined. */
  draft: string | undefined;
  onDraft: (key: string, value: string) => void;
  open: boolean;
  onToggle: (key: string) => void;
  path: CardPath;
  /** The names of the modules that own it, where the card is drawn outside their leaf. */
  owners?: string;
  words: GreenhouseWords;
  /** The way forward where the reader may not change it alone: the proposal slip (step 7). */
  propose?: { token: string; supportNeeded: string | null };
  /** The server's refusal of this dial's last save, said beside the field until the value is typed again. */
  refused?: string;
}

export default function DialCard({ dial: d, draft, onDraft, open, onToggle, path, owners, words, propose, refused }: DialCardProps) {
  const [proposing, setProposing] = useState(false);
  const village = path === "village" || path === "held";
  const w = words.dials;
  // A choice saved before the dial became one ("1", "0") shows as the choice it names.
  const value = d.type === "choice" ? legacyChoice(d.choices, draft ?? d.value) : (draft ?? d.value);
  const changed = draft !== undefined && draft !== d.value;
  // A dial that holds role ids reads with the roles' names from the chart, never the ids (the lead, 8 Dec 2026).
  const roleNames = useRoleNames(d.valueKind === "roleIds");
  const roles = d.valueKind === "roleIds" && roleNames ? readRoleIds(value, (id) => roleNames.get(id)) : null;
  // The saved value, said the same way: a role-id dial names its roles, any other dial its value.
  const savedShown = d.valueKind === "roleIds" && roleNames && String(d.value).trim() ? roleIdsShort(readRoleIds(d.value, (id) => roleNames.get(id))) : String(d.value);
  const shown =
    d.type === "boolean" ? (String(value) === "true" ? w.on : w.off)
    : d.type === "choice" ? (d.choices?.find((c) => c.value === value)?.label ?? value)
    : roles ? (String(value).trim() ? roleIdsShort(roles) : "")
    : value;
  const ceiling = stalemateWarningFor(d.key, value);
  const controlId = `${dialAnchor(d.key)}-control`;
  const pathLine = <p className={`text-sm leading-relaxed ${path === "binds" ? "border-l-2 border-notice pl-3 text-foreground" : "text-muted-foreground"}`}>{path === "yours" ? w.yours(d.criticality) : w.path[path]}</p>;

  return (
    <div id={dialAnchor(d.key)} data-greenhouse-dial={d.key} className={`rounded-xl border bg-card ${open ? "border-notice/60" : "border-border"}`}>
      <button type="button" aria-expanded={open} onClick={() => onToggle(d.key)} className="flex min-h-[44px] w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-left">
        <span className="min-w-0 flex-1 font-medium text-foreground">{d.label || d.key}</span>
        <span className={`gh-dial-value truncate text-sm ${changed ? "font-semibold text-notice" : "text-muted-foreground"}`}>
          {d.type === "longtext" ? "" : shown}
          {d.unit && d.type !== "longtext" ? ` ${d.unit}` : ""}
        </span>
      </button>
      {!open && <div className="px-4 pb-2">{pathLine}</div>}
      {open && (
        <div className="flex flex-col gap-2 px-4 pb-4">
          <p className="font-mono text-xs text-muted-foreground">{d.key}</p>
          {d.description && <p className="text-sm leading-relaxed text-muted-foreground">{d.description}</p>}
          {typeof d.min === "number" && typeof d.max === "number" && <p className="text-sm text-muted-foreground" data-dial-range="">{w.range(d.min, d.max, d.unit ?? "")}</p>}
          {owners && <p className="text-xs text-muted-foreground">{w.ownedBy(owners)}</p>}
          <p className="text-sm text-foreground">{d.isDefault ? w.atDefault(String(d.default)) : w.nowDefault(savedShown, String(d.default))}</p>
          <p className="text-sm text-muted-foreground">{d.applyTiming === "cycle-close" ? w.atClose : w.atOnce}</p>
          {pathLine}
          <label htmlFor={controlId} className="sr-only">{d.label || d.key}</label>
          <div className="flex flex-wrap items-center gap-2">
            {d.type === "boolean" ? (
              <select id={controlId} value={String(value)} onChange={(e) => onDraft(d.key, e.target.value)} className={`${FIELD} w-auto`}>
                <option value="true">{w.on}</option>
                <option value="false">{w.off}</option>
              </select>
            ) : d.type === "choice" ? (
              <select id={controlId} value={value} onChange={(e) => onDraft(d.key, e.target.value)} className={`${FIELD} w-auto max-w-full`}>
                {(d.choices ?? []).map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            ) : d.type === "longtext" ? (
              <GrowingTextField id={controlId} value={value} rows={6} onChange={(e) => onDraft(d.key, e.target.value)} className={FIELD} />
            ) : (
              <MicInput
                id={controlId}
                type={d.type === "text" ? "text" : "number"}
                value={value}
                min={d.min}
                max={d.max}
                step={d.type === "decimal" || d.type === "percentage" ? "0.01" : "1"}
                onChange={(e) => onDraft(d.key, e.target.value)}
                className={`${FIELD} ${d.type === "text" ? "" : "w-40"}`}
              />
            )}
            {(!d.isDefault || (draft !== undefined && draft !== String(d.default))) && (
              <button type="button" onClick={() => onDraft(d.key, String(d.default))} className="min-h-[44px] rounded-lg border border-border px-3 text-sm text-muted-foreground hover:text-foreground">
                {w.backToDefault(String(d.default))}
              </button>
            )}
          </div>
          {roles && String(value).trim() !== "" && (
            <div className="rounded-lg border border-border px-3 py-2 text-sm text-foreground" data-greenhouse-dial-roles={d.key}>
              {w.rolesNamed}
              <div className="mt-1">
                <RoleIdsList view={roles} />
              </div>
            </div>
          )}
          {refused && (
            <p role="alert" data-greenhouse-dial-refused={d.key} className="rounded-lg border border-destructive/60 px-3 py-2 text-sm text-foreground">
              {refused}
            </p>
          )}
          {village && propose && (
            <div className="flex flex-col gap-3">
              <button type="button" aria-expanded={proposing} onClick={() => setProposing((p) => !p)} className="min-h-[44px] self-start rounded-lg border border-notice px-4 text-sm font-semibold text-foreground hover:bg-muted" data-greenhouse-propose-door={d.key}>
                {w.proposeDoor}
              </button>
              {proposing && <ProposeSlip dial={d} token={propose.token} supportNeeded={propose.supportNeeded} shown={String(shown)} />}
            </div>
          )}
          {ceiling && (
            <p role="status" className="rounded-lg border border-notice/60 px-3 py-2 text-sm text-foreground">
              {ceiling}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
