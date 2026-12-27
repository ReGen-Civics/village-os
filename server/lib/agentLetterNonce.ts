/**
 * The nonce a letter through a person's own agent is filed under: the letter's own words, so the same letter to the same
 * application is one letter whoever asks again and however often. It fits `application_steps.subject` (32 characters).
 */
import { echoHash } from "./agentTokens";

export const agentLetterNonce = (subject: string, body: string): string => echoHash({ subject, body }).slice(0, 32);
