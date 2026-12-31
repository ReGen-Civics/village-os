/** A part of a quest, under the quest's own title: many are open on one page, and the save bar has to say which is waiting. */
export const named = (quest: string | undefined, part: string): string => (quest ? `${quest}: ${part}` : part);
