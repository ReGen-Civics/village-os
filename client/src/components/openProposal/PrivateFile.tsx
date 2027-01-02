/**
 * A FILE BEHIND A PRIVATE DOOR, OPENED WITH THE READER'S SIGN-IN. The sign-in rides on a fetch's Authorization header
 * (lib/gameApi.ts, authToken), never on a cookie, so a plain `<a href download>` or `<img src>` to a private door is
 * answered 401 (the Gate lane, 8 Dec 2026). This fetches the file with the header and hands it over as a download.
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { authToken } from "@/lib/gameApi";

export default function PrivateFile({ href, name }: { href: string; name: string }) {
  const { t } = useLingui();
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setFailed(false);
    const token = authToken();
    const res = await fetch(href, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store" }).catch(() => null);
    if (!res?.ok) return setFailed(true);
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  return (
    <span className="min-w-0">
      <button type="button" className="inline-flex min-h-11 max-w-full items-center break-all text-left font-semibold text-foreground underline underline-offset-4" onClick={() => void open()} data-private-file={name}>
        {name}
      </button>
      {failed ? <span role="alert" className="ml-2 text-sm text-destructive">{t({ message: "That file did not open.", context: "a private file failed to open" })}</span> : null}
    </span>
  );
}
