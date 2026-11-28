/**
 * THE SHARED KIT'S TEXT BOX AND VOICE (PASS-2, 28 Nov 2026), offered to the text box standard lane
 * (wt/text-box-standard), which builds the one site-wide component.
 */
export {
  KitComposer,
  KitTextBox,
  KitInput,
  KitChat,
  KIT_FIELD_CLASS,
  KIT_SEND_CLASS,
  type KitComposerProps,
  type KitTextBoxProps,
  type KitInputProps,
  type KitChatProps,
  type KitSendResult,
} from "./KitComposer";
export { MicMark, StopMark, MIC_MARKS, VoiceFirstUse, useVoiceFirstUse, useVoiceFirstUseLine, VOICE_TOLD_KEY } from "./KitVoice";
export { voiceAllowed, type VoiceFieldFacts } from "./voiceRule";
export { kitCeiling, measureCeiling, GROW_SHARE, KEEP_SHARE, type CeilingInput } from "./growth";
