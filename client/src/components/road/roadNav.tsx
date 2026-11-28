/**
 * HOW THE ROAD MOVES BETWEEN ITS PAGES: through the Ceiba's views. Every link on the road (the stone list, the
 * trail, a stone's "back" and "on to", the guide's door) is a `StoneLink`. Its address is the view's own, so a
 * middle click, a copied link and a bookmark all land on the stone; a plain click asks the shell to open the view in
 * place (`go`), which keeps the garden drawn around it.
 */
import { createContext, useContext, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { CEIBA_ROAD_VIEW, ceibaViewPath, type RoadStoneId } from "@shared/roadStones";

/** Open one stone (or the road itself, for null) with the rest of its address. */
export type RoadGo = (stone: RoadStoneId | null, params?: Readonly<Record<string, string>>) => void;

const Go = createContext<RoadGo>(() => undefined);

export function RoadNav({ go, children }: { go: RoadGo; children: ReactNode }) {
  return <Go.Provider value={go}>{children}</Go.Provider>;
}

export function useRoadGo(): RoadGo {
  return useContext(Go);
}

type StoneLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick"> & {
  stone: RoadStoneId | null;
  params?: Readonly<Record<string, string>>;
};

export function StoneLink({ stone, params, children, ...rest }: StoneLinkProps) {
  const go = useContext(Go);
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(stone, params);
  };
  return (
    <a {...rest} href={ceibaViewPath(stone ?? CEIBA_ROAD_VIEW, params)} onClick={onClick}>
      {children}
    </a>
  );
}
