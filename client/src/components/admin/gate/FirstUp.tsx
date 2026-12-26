/**
 * THE PEOPLE, BEFORE THE TOOLS (23 Dec 2026). A founder with ten minutes opens the Gate on a phone to see who needs them.
 * Under the title stand the people with something due from the reader now, oldest first, each one press from where it is
 * done (the lead, 30 Nov 2026: "Open the next"). With nobody due, the first ones by people's votes and who moves next on
 * each, so the page never opens on counts alone.
 *
 * At most three: the rest of what is due is on My next steps, and everybody is on the board below. It orders nothing there.
 */
import "./gate.css";
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import type { Door } from "./cardDoor";
import type { CardFaceFacts } from "./CardFace";
import { shortRole, SmallFace } from "./CompactCard";

/** How many stand there. */
export const FIRST_UP = 3;

export interface FirstPerson {
  ref: string;
  name: string;
  roles: readonly string[];
  face: CardFaceFacts | null;
  yours: boolean;
  door: Door;
  /** What happens next with them: the board's own status line. */
  next: ReactNode;
}

export default function FirstUp({ people }: { people: readonly FirstPerson[] }) {
  const { t } = useLingui();
  if (!people.length) return null;
  const yours = people.some((p) => p.yours);
  return (
    <ul className="gate-first" aria-label={yours ? t({ message: "Waiting on you", context: "admin gate board, the first people on the page: something is due from the reader for each" }) : t({ message: "Who moves next", context: "admin gate board, the first people on the page when nothing is due from the reader" })} data-gate-first-up={yours ? "yours" : "others"}>
      {people.map((p) => (
        <li key={p.ref}>
          <a className="gate-card gate-first-card" {...p.door} data-gate-first={p.ref} data-yours={p.yours ? "" : undefined}>
            <span className="gate-compact-head">
              <SmallFace name={p.name} face={p.face} />
              <span className="gate-first-who">
                <span className="gate-card-name">{p.name}</span>
                <span className="gate-card-line">{p.roles.map(shortRole).join(", ")}</span>
              </span>
            </span>
            {p.next}
          </a>
        </li>
      ))}
    </ul>
  );
}
