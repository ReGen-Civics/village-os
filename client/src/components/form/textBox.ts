/**
 * THE TEXT-BOX STANDARD, ONE IMPORT (docs/TEXT_BOXES.md). The frame's kit points its swap point (kit/textBox.tsx) here,
 * so a builder adopting the standard reads one name.
 *
 *   GrowingTextField  a long box: grows to 2/3 of what is visible, 1/2 of a panel or dialog, then scrolls; voice at the caret
 *   MicInput          a one-line field with the voice button trailing, off where voice does not belong
 *   ChatComposer      a box with Send, for a conversation (companions, guides, Scarlet)
 *   VoiceArea         wraps an existing textarea and brings it up to the standard
 */
export { default as GrowingTextField, useGrowingBox, type GrowingTextFieldProps, type PreparedText } from "./GrowingTextField";
export { default as MicInput, type MicInputProps } from "./MicInput";
export { default as ChatComposer } from "@/components/chat/ChatComposer";
export { default as VoiceArea } from "@/components/voice/VoiceArea";
export { default as LazyMic, preloadMic } from "./LazyMic";
export { voiceBelongs } from "./voiceRule";
export { insertSpoken, speakInto } from "./spoken";
export { MIN_HEIGHT, SHARE, PANEL_SHARE, PANEL_SHARE_NARROW, composerCap, fitTo, visibleRoom } from "./growRoom";
