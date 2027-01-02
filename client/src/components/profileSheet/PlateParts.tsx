/**
 * THE PLATE'S TWO SMALL PARTS (B+, the lead's pick, 8 Dec 2026), drawn inside ProfileHero's plate.
 *
 *   PlateKeys    the groups this member is in, "Keys you carry", and the line that tells groups from roles: groups
 *                open powers, and a member's roles are the work they hold (the audit's item 4: the old top card called
 *                the groups "roles" while the role card said "Holds no roles yet")
 *   PlateStats   a few figures, each drawn only once its read has landed: roles held, paths walked, how much you give
 */
import { useLingui } from "@lingui/react/macro";
import { EYEBROW } from "@/components/journey/look";

export function PlateKeys({ groups, admin }: { groups: ReadonlyArray<{ id: string; name: string }>; admin: boolean }) {
  const { t } = useLingui();
  if (!groups.length && !admin) return null;
  const chip = "inline-flex min-h-9 items-center rounded-full border border-dash-gold/50 px-3.5 text-sm text-foreground";
  return (
    <div data-plate-keys="">
      <p className={`${EYEBROW} m-0 mb-2.5 text-center text-dash-gold-lit`}>{t({ message: "Keys you carry", context: "profile plate: the groups this member is in" })}</p>
      <ul className="m-0 flex list-none flex-wrap justify-center gap-2 p-0">
        {groups.map((g) => (
          <li key={g.id} className={chip}>
            {g.name}
          </li>
        ))}
        {admin ? <li className={chip}>{t({ message: "Admin", context: "profile plate: a key this member carries, admin access" })}</li> : null}
      </ul>
      <p className="m-0 mt-2.5 text-center text-sm text-muted-foreground">
        {t({ message: "Groups open powers. Your roles are the work you hold.", context: "profile plate: under the groups, telling groups from roles" })}
      </p>
    </div>
  );
}

export function PlateStats({ roles, paths, give }: { roles: number | null; paths: number; give: number | null }) {
  const { t } = useLingui();
  const none = t({ message: "None yet", context: "profile plate: a figure with nothing in it yet" });
  const tiles = [
    roles !== null ? { key: "roles", figure: roles ? String(roles) : none, words: t({ message: "roles held", context: "profile plate: the figure for work roles held" }) } : null,
    { key: "paths", figure: paths ? String(paths) : none, words: t({ message: "paths walked", context: "profile plate: the figure for paths walked" }) },
    give !== null ? { key: "give", figure: `${give}%`, words: t({ message: "you give, only you see this", context: "profile plate: the figure for how much the member gives" }) } : null,
  ].filter((x): x is { key: string; figure: string; words: string } => x !== null);
  return (
    <div className={`grid gap-2 ${tiles.length === 3 ? "grid-cols-3" : "grid-cols-2"}`} data-plate-stats="">
      {tiles.map((x) => (
        <div key={x.key} className="flex min-h-20 flex-col items-center justify-center rounded-xl border border-border px-2 py-3 text-center">
          <span className="font-display text-2xl leading-none text-foreground">{x.figure}</span>
          <span className="mt-1.5 text-xs leading-snug text-muted-foreground">{x.words}</span>
        </div>
      ))}
    </div>
  );
}
