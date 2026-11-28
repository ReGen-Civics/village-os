/**
 * THE PAGE THE TOWER'S DOOR OPENS, in the garden's way of naming it (gardenMount/groundTabs.ts reads every place's
 * `door.ts`; a name here wins over GROUND_FIRST and the menu's order, and groundTabs.test.ts refuses a name that is
 * not one of the place's tabs in shared/adminTabs.ts).
 *
 * The desk, `?tab=tower`, is not in the shared tab table (towerMount.ts says why), so naming it here fails that test.
 * Until the shell lets a place own pages of its own, this names the tab the door opens today, the Letters room, and
 * the desk is one press away as the first pill of the Tower's row. Then this becomes `"tower"` and the row handed
 * through Admin.tsx goes.
 */
export const DOOR_FIRST = "comms-letters";
