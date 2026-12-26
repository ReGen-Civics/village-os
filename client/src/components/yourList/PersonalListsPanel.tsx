/**
 * STEWARD: what is about everybody's personal task lists ("Your list", PR 2): bringing in a member's tasks, and the
 * bridge to Organisational Memory. It folds after the people on Players and loads when that fold opens.
 * One member's own switch is ListSwitch.tsx, in their card.
 *
 * This panel reads ids and names only. A member's tasks, and any journal words a task carries, are never shown here.
 */
import LibraryImportPanel from "./LibraryImportPanel";
import BridgePanel from "./BridgePanel";

export interface PanelPerson {
  id: string;
  name?: string | null;
  email?: string | null;
}

export default function PersonalListsPanel({ password, players }: { password: string; players: PanelPerson[] }) {
  return (
    <>
      <LibraryImportPanel password={password} players={players} />
      <BridgePanel password={password} />
    </>
  );
}
