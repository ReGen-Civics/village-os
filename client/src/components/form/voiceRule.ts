/**
 * Where voice does not belong: the rule lives in MicInput.tsx, beside the one field that reads it, so the two ship in
 * one chunk (a file of its own cost a whole 4 KB block of the dist). This name stays for the tests and the kit.
 */
export { voiceBelongs } from "./MicInput";
