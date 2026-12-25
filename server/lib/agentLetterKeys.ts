/**
 * THE KEYS A LETTER THROUGH A PERSON'S OWN AGENT IS FILED UNDER (shared/agentLetters.ts).
 *
 * The nonce is the letter's own words, so the same letter to the same application is one letter whoever asks again and
 * however often: a retry after a lost answer finds the first. It fits `application_steps.subject` (32 characters).
 */
import { createHmac, randomBytes } from "node:crypto";
import { applicantLetterKey } from "../../shared/applicantLetter";
import { identityKey } from "../../shared/openProposals";
import { echoHash } from "./agentTokens";

export const agentLetterNonce = (subject: string, body: string): string => echoHash({ subject, body }).slice(0, 32);

/** An outside applicant's letter is a person's own letter, under the key its story is read by; a member's has its own. */
export const agentLetterKey = (ref: string, nonce: string): string => (ref.startsWith("op-") ? applicantLetterKey(ref, nonce) : `role-application:${ref}:personal:${nonce}`);

/** Made anew by each server process and kept nowhere, so a fingerprint can never be worked back to an address. */
const PROCESS_KEY = randomBytes(32);

/** One person's mailbox as a fingerprint: another case, a +tag or Gmail's dots are the same person. */
export const mailboxPrint = (email: string): string => createHmac("sha256", PROCESS_KEY).update(identityKey(email)).digest("hex").slice(0, 24);
