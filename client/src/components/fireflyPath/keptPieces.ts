/**
 * What this browser keeps of unsent proposals, in one file: the list of them, the lines over words that came back, the
 * hold on their files and photo, and the Ikigai answers "Why you" can start from. Fetched once there is something to keep or to give back, so it rides no first view; by way
 * of keptDoor.ts, so the form does not carry the names of everything that file needs.
 */
import { lazy } from "react";

type Pieces = typeof import("./UnfinishedProposals");
export const keptPieces = (): Promise<Pieces> => import("./keptDoor").then((m) => m.open());

const nothing = () => null;
/** One of them, to draw. When it cannot be fetched the form goes on without it: a missing line never takes the page down. */
export const keptPiece = <K extends "UnfinishedList" | "RestoredNote" | "KeptFiles" | "IkigaiStart">(name: K) =>
  lazy<Pieces[K]>(() => keptPieces().then((m) => ({ default: m[name] }), () => ({ default: nothing as unknown as Pieces[K] })));
