/**
 * THE NEWCOMER'S BUDDY, chosen in the adopt act (the lead, 27 Nov 2026: "The buddy by default will be the Ops role
 * unless I choose someone else"). Left on the default, whoever holds the welcoming role is the buddy; picking a member
 * sends their id with the adoption. The list is the team the walkthrough already offers for reference owners.
 */
import { useLingui } from "@lingui/react/macro";
import { FIELD, HINT, LABEL } from "@/components/journey/look";

export default function BuddyPicker({ members, value, onChange }: { members: ReadonlyArray<{ id: string; name: string }>; value: string; onChange: (id: string) => void }) {
  const { t } = useLingui();
  if (!members.length) return null;
  return (
    <label className="mt-3 block" data-buddy-picker="">
      <span className={LABEL}>{t({ message: "Their buddy for the first week", context: "open proposal: the adopt act's buddy" })}</span>
      <select className={`mt-1 min-h-11 ${FIELD}`} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t({ message: "Whoever holds the welcoming role (the default)", context: "open proposal: the default buddy" })}</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>{m.name}</option>
        ))}
      </select>
      <span className={`block ${HINT}`}>{t({ message: "Their name and role go in the start letter and on their profile.", context: "open proposal: what the buddy choice does" })}</span>
    </label>
  );
}
