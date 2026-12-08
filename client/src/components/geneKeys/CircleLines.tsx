/**
 * A CIRCLE'S SIX LINES: who holds each, and where the gaps are.
 *
 * Rye, 2026-10-22: "the circle view is great". Each person carries two lines
 * (their profile, say 2/5), so a circle's members together cover some of the
 * six. The words are the Life's Work six, the same ones on every seal.
 *
 * A GAP IS AN INVITATION, NEVER A DEFICIT, and it is common: the six common
 * profiles pair odd lines with odd and even with even, so a random team of
 * three covers all six only about 2% of the time, and of six people about half
 * the time. The open line says so plainly and points at the circle, never at a
 * person.
 *
 * Only members who show their lines are counted. Everyone else in the circle is
 * one number, "1 member keeps their lines private", so a hidden result can never
 * be inferred from who is missing. Nothing renders while the module is off or
 * before anybody in the circle has saved lines.
 */
import { useEffect, useState } from "react";
import { lineWord, type GeneKeysView } from "@shared/geneKeys";
import { useModuleOn } from "@/modules/ModuleProvider";
import { readPeopleGeneKeys } from "@/lib/geneKeysApi";
import { EYEBROW, HINT } from "./ui";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";

export interface CircleHolder {
  id: string;
  name: string;
}

// Keyed by the type's name as the server sends it; the plural is what a count above one says.
const TYPE_PLURAL: Record<string, MessageDescriptor> = {
  Generator: msg({ message: "Generators", context: "circle lines, a Human Design type said in the plural" }),
  "Manifesting Generator": msg({ message: "Manifesting Generators", context: "circle lines, a Human Design type said in the plural" }),
  Projector: msg({ message: "Projectors", context: "circle lines, a Human Design type said in the plural" }),
  Manifestor: msg({ message: "Manifestors", context: "circle lines, a Human Design type said in the plural" }),
  Reflector: msg({ message: "Reflectors", context: "circle lines, a Human Design type said in the plural" }),
};

export default function CircleLines({ holders }: { holders: CircleHolder[] }) {
  const { t } = useLingui();
  const on = useModuleOn("gene-keys");
  const [people, setPeople] = useState<Record<string, GeneKeysView> | null>(null);
  const key = holders.map((h) => h.id).sort().join(",");

  useEffect(() => {
    if (!on || !key) return;
    let live = true;
    readPeopleGeneKeys(key.split(","))
      .then((p) => live && setPeople(p))
      .catch(() => live && setPeople({}));
    return () => {
      live = false;
    };
  }, [on, key]);

  if (!on || !people) return null;
  const shown = holders.filter((h) => people[h.id]);
  if (!shown.length) return null;
  const hidden = holders.length - shown.length;

  const byLine = new Map<number, CircleHolder[]>();
  for (const h of shown) {
    for (const line of Array.from(new Set(people[h.id].lines))) {
      byLine.set(line, [...(byLine.get(line) ?? []), h]);
    }
  }
  const held = [1, 2, 3, 4, 5, 6].filter((n) => byLine.has(n)).length;
  const types = new Map<string, number>();
  for (const h of shown) types.set(people[h.id].type, (types.get(people[h.id].type) ?? 0) + 1);
  const sleepers = shown.filter((h) => people[h.id].authority === "Emotional").length;

  return (
    <section aria-label={t({ message: "This circle's six lines", context: "CircleLines, aria-label" })} className="sheet-night rounded-2xl border border-border bg-card p-5 text-card-foreground">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h4 className="font-display text-2xl text-foreground"><Trans context="CircleLines, h4">Our six lines</Trans></h4>
        <p className={HINT}>
          {hidden > 0
            ? t({ message: `${held} of 6 lines held · ${plural(hidden, { one: "# member keeps their lines private", other: "# members keep their lines private" })}`, context: "CircleLines, how many of the six lines are held and how many members keep theirs private" })
            : t({ message: `${held} of 6 lines held`, context: "CircleLines, how many of the six lines are held" })}
        </p>
      </div>
      <ol className="mt-3 flex flex-col-reverse">
        {[1, 2, 3, 4, 5, 6].map((n) => {
          const who = byLine.get(n) ?? [];
          return (
            <li key={n} className="flex flex-wrap items-center gap-3 border-b border-border py-3 first:border-b-0">
              <span
                aria-hidden="true"
                className={`h-2.5 w-14 shrink-0 rounded-sm ${who.length ? "bg-foreground" : "border-[1.5px] border-dashed border-notice"}`}
              />
              <span className="w-36 shrink-0 font-display text-xl text-foreground">
                {n} · {lineWord(n)}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                {who.length ? (
                  who.map((h) => (
                    <span key={h.id} className="inline-flex items-center gap-2 rounded-full border border-border bg-muted py-1 pl-1 pr-3 text-sm">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-notice font-display text-sm">
                        {h.name.slice(0, 1)}
                      </span>
                      {h.name} <span className="text-muted-foreground">{people[h.id].profile}</span>
                    </span>
                  ))
                ) : (
                  <span className="rounded-full border-[1.5px] border-dashed border-notice px-3 py-1 text-sm text-notice">
                    <Trans context="CircleLines, span">Open · who will hold it?
                  </Trans></span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <p className={`${HINT} mt-3`}><Trans context="CircleLines, p">Lines read from the bottom up. A gap is an invitation for the circle to talk about who might hold it.</Trans></p>
      <div className="mt-4 flex flex-col gap-2 rounded-xl border border-border bg-muted p-4 text-sm">
        <p className={EYEBROW}><Trans context="CircleLines, p">How this circle works best</Trans></p>
        <p className="text-foreground">
          {Array.from(types.entries())
            .map(([type, c]) => `${c} ${c === 1 || !TYPE_PLURAL[type] ? type : i18n._(TYPE_PLURAL[type])}`)
            .join(" · ")}
        </p>
        {types.has("Generator") || types.has("Manifesting Generator") ? (
          <p className="text-foreground">
            <Trans context="CircleLines, p"><span className="font-semibold text-notice">Bring options.</span> Generators do their best work responding to a clear offer.
          </Trans></p>
        ) : null}
        {types.has("Projector") ? (
          <p className="text-foreground">
            <Trans context="CircleLines, p"><span className="font-semibold text-notice">Invite by name.</span> Projectors land best when someone asks for their gift.
          </Trans></p>
        ) : null}
        {types.has("Manifestor") ? (
          <p className="text-foreground">
            <Trans context="CircleLines, p"><span className="font-semibold text-notice">Expect a heads up.</span> Manifestors start things and tell the circle first.
          </Trans></p>
        ) : null}
        {sleepers > 1 ? (
          <p className="text-foreground">
            <Trans context="CircleLines, p"><span className="font-semibold text-notice">Leave big choices open overnight.</span> {sleepers} of you sleep on them.
          </Trans></p>
        ) : null}
        <p className="text-xs text-muted-foreground"><Trans context="CircleLines, p">Type and authority come from Human Design.</Trans></p>
      </div>
    </section>
  );
}
