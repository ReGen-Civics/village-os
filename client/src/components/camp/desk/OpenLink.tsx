/**
 * The camp's one open link, for a host: open it, copy it, close it. Whoever has it can add themselves to the guest list
 * once they have proved their email (server/routes/camp.ts). Opened again it is a new link, and the old one stays dead.
 */
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { toast } from "sonner";
import { JOIN_MOST, cameByLink, type DeskView } from "@shared/camp";
import { HINT, TILE } from "@/components/journey/look";
import { copyText } from "@/lib/secretCopy";
import { campCall } from "../campApi";
import { AskTwice, Btn, Panel, ROW, type Act } from "../parts";

export default function OpenLink({ view, act }: { view: DeskView; act: Act }) {
  const { t } = useLingui();
  const link = view.openLink;
  const came = view.people.filter(cameByLink).length;
  const copy = async () => {
    if (await copyText(link!)) toast.success(t({ message: "Copied. Nothing has been sent.", context: "camp desk" }));
    else toast.warning(t({ message: "Copy the text shown below. Nothing has been sent.", context: "camp desk" }));
  };
  return (
    <Panel id="open-link" title={t({ message: "An open link", context: "camp desk" })} note={t({ message: `Whoever has it can add themselves to the guest list and read the camp's page. They prove their email with a code first, and up to ${JOIN_MOST} people can come by it.`, context: "camp desk, about the open link" })}>
      <div className={`${ROW} mt-4`}>
        {link ? (
          <>
            <Btn k="notice" onClick={() => void copy()}>{t({ message: "Copy the link", context: "camp desk, the open link" })}</Btn>
            <AskTwice k="danger" ask={t({ message: "Close the open link? It stops working for everybody who has it. Whoever came by it stays on the list.", context: "camp desk" })} yes={t({ message: "Yes, close it", context: "camp desk, the open link" })} onYes={() => void act(() => campCall("DELETE", "/desk/open-link"), t({ message: "The link is closed.", context: "camp desk, the open link" }))}>
              {t({ message: "Close it", context: "camp desk, the open link" })}
            </AskTwice>
          </>
        ) : (
          <Btn onClick={() => void act(() => campCall("POST", "/desk/open-link"), t({ message: "The link is open. Copy it to share it.", context: "camp desk, the open link" }))}>{t({ message: "Open a link", context: "camp desk, the open link" })}</Btn>
        )}
      </div>
      {link ? <p className={`${TILE} mt-3 break-all text-sm text-foreground`}>{link}</p> : null}
      {link || came ? <p className={`${HINT} mt-3`}>{t({ message: plural(came, { one: "# person came by it.", other: "# people came by it." }), context: "camp desk, the open link" })}</p> : null}
    </Panel>
  );
}
