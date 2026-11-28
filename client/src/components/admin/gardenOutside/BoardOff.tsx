/**
 * THE STAGE WHILE THE VILLAGE BOARD IS NOT SERVED (the Admin Garden). The board (/project-history) is a story page:
 * while the village's story pages are hidden its address answers not found, to admins too, as it does today, because
 * the story-page gate runs in the main chunk before any page code. The Stage draws this instead of a door to a
 * not-found page: one plain line, the two story-page switches (components/admin/pages/PageSwitches.tsx, the Pages
 * tab's own), and the way in once the board is served. Its act is `stage.board.story-pages`.
 */
import { Trans } from "@lingui/react/macro";
import { BrochureSwitch, PageSwitch, useBrochureSwitches } from "@/components/admin/pages/PageSwitches";

/** The board's address, its story page. */
export const BOARD = "/project-history";

export default function BoardOff({ token, path = BOARD }: { token: string; path?: string }) {
  const switches = useBrochureSwitches(token);
  const served = !!switches.state && switches.state.enabled && !switches.state.hidden.includes(path);
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-6" data-garden-board-off="">
      <p className="text-base text-foreground">
        <Trans context="admin garden, the Stage while the story pages are off">The Village board is a story page, and your story pages are hidden. Show them to open the board here.</Trans>
      </p>
      <BrochureSwitch switches={switches} />
      <PageSwitch path={path} switches={switches} />
      {served && (
        // A full load: the story pages' switches apply on the next page load.
        <a href={path} className="inline-flex min-h-[44px] w-fit items-center rounded-lg border border-notice px-3 text-sm font-medium text-foreground">
          <Trans context="admin garden, open the board once its page is served">Open the Village board</Trans>
        </a>
      )}
    </div>
  );
}
