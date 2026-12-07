/**
 * THE HALL'S RAIL (design/HALL.md 2.3): Find by code, the ways in, and the order the list keeps.
 *
 * Find writes the code into the address (`find=`), which the list reads and answers under its heading. A way in is a
 * kind with something waiting in the Hall, by its own name, with its number: pressing it shows only that kind
 * (`tags=`), pressing it again shows everything. The numbers are the plaque's own (hallCount.ts). Applications are
 * never among them: they light the Gate, and no number about applicants is said in the Hall.
 */
import { useState, type FormEvent } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { useSearch } from "wouter";
import { sourceText } from "@/components/reviewInbox/sourceWords";
import { hallCount } from "./hallCount";
import { useHallRead } from "./useHallRead";
import "./hall.css";

type OpenView = (view: string, params?: Readonly<Record<string, string>>) => void;

/** The view's own parameters now, beside place and view. */
function paramsOf(search: string): Record<string, string> {
  const out: Record<string, string> = {};
  new URLSearchParams(search).forEach((v, k) => {
    if (k !== "place" && k !== "view") out[k] = v;
  });
  return out;
}

export default function HallRail({ view, onOpenView }: { view: string | null; onOpenView: OpenView }) {
  const { t, i18n } = useLingui();
  const params = paramsOf(useSearch());
  const [code, setCode] = useState(params.find ?? "");
  const count = hallCount(useHallRead());
  const shown = (params.tags ?? "").split(",").filter(Boolean);
  const here = view && view !== "page" ? view : "waiting";
  const listOrdered = here === "waiting" && count.known && count.here + count.elsewhere > 0;

  const find = (e: FormEvent) => {
    e.preventDefault();
    const next = { ...params };
    if (code.trim()) next.find = code.trim();
    else delete next.find;
    onOpenView(here, next);
  };
  const way = (source: string) => {
    const next = { ...params };
    delete next.kind;
    if (shown.length === 1 && shown[0] === source) delete next.tags;
    else next.tags = source;
    onOpenView("waiting", next);
  };

  return (
    <div className="hall-rail">
      <form onSubmit={find} role="search" className="kit-field">
        <label htmlFor="hall-find" className="kit-label">
          <Trans context="admin garden, the Hall's rail: find a decision by its code">Find by code</Trans>
        </label>
        <div className="hall-find">
          {/* A code, never words: a plain field with no voice (the text box standard). */}
          <input // textbox-ok: a decision code such as B-71, never words
            id="hall-find"
            className="kit-control"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={t({ message: "B-71", context: "admin garden, the Hall's rail: an example code" })}
            autoCapitalize="characters"
            autoComplete="off"
          />
          <button type="submit" className="kit-control">
            <Trans context="admin garden, the Hall's rail: find">Find</Trans>
          </button>
        </div>
      </form>
      {count.kinds.length ? (
        <nav aria-label={t({ message: "Ways in", context: "admin garden, the Hall's rail: each kind with something waiting" })}>
          <p className="kit-eyebrow">
            <Trans context="admin garden, the Hall's rail">Ways in</Trans>
          </p>
          <ul className="hall-ways">
            {count.kinds.map((k) => (
              <li key={k.source}>
                <button type="button" className="hall-way" aria-pressed={shown.length === 1 && shown[0] === k.source} onClick={() => way(k.source)} data-hall-way={k.source}>
                  <span>{sourceText(k.source, i18n).title}</span>
                  <span>{k.count}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {/* The order is said only over a waiting list that has decisions in it: never over an empty room, nor over Held,
          Decided or Batches, which keep orders of their own. Proposals listed apart keep the order they arrived in. */}
      {listOrdered ? (
        <p className="hall-order" data-hall-rail-order="">
          <Trans context="admin garden, the Hall's rail: the order the list keeps">Blocked comes first, then what lapses soonest, then the oldest.</Trans>
        </p>
      ) : null}
    </div>
  );
}
