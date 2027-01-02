/**
 * THE SHARED KIT (PASS-2, 28 Nov 2026). Import from the FILES, not from this barrel (README.md): a barrel import once
 * pulled the whole garden onto the members' side. This list is the kit's table of contents.
 */
export { SidePanel, type SidePanelProps } from "./SidePanel";
export { KitPage, KitPageContext, useKitDock, useKitRailCount, useWide, WIDE_QUERY, type KitPageContextValue, type KitPageProps } from "./KitPage";
export { KitTextBox, KitComposer } from "./textBox";
export {
  KitAct,
  KitTells,
  ACT_KINDS,
  showsInFull,
  needsSlip,
  type ActKind,
  type WeightyKind,
  type KitActProps,
  type KitTellsProps,
  type MovesValueAct,
  type WeightyAct,
  type EverydayAct,
} from "./KitAct";
export {
  KitSlip,
  slipFigure,
  slipTotals,
  type KitSlipProps,
  type SlipUnit,
  type SlipHolder,
  type SlipMove,
  type SlipMoves,
  type SlipPerson,
  type SlipTold,
  type SlipUndo,
  type SlipPower,
  type SlipField,
  type SlipRecord,
  type SlipRecordRow,
  type SlipActResult,
} from "./KitSlip";
export {
  KitYourMove,
  KitStones,
  KitFace,
  KitList,
  KitRow,
  initialsOf,
  type KitYourMoveProps,
  type KitStonesProps,
  type KitStone,
  type StoneState,
  type KitFaceProps,
  type KitRowProps,
} from "./KitPieces";
export { KitRooms, KitPlaceName, type KitRoom, type KitRoomsProps, type KitPlaceNameProps } from "./KitRooms";
export { KitTile, KitTiles, meterShare, type KitTileProps, type KitTileState } from "./KitTile";
