/**
 * Why somebody's time in a role ended, as the record says it. A renewal is said in words, with the role's name where the
 * record keeps an application's id: on the morning a season turns, a whole team would have read theirs.
 */
import { useLingui } from "@lingui/react/macro";
import { isRenewal } from "@shared/seatEndings";

export default function EndedReason({ reason, role }: { reason: string; role?: string }) {
  const { t } = useLingui();
  if (!isRenewal(reason)) return <>{reason}</>;
  return (
    <>
      {role
        ? t({ message: `Renewed on new terms for ${role}.`, context: "a role's record: one term ended because the next began" })
        : t({ message: "Renewed on new terms.", context: "a role's record, on the role's own page: one term ended because the next began" })}
    </>
  );
}
