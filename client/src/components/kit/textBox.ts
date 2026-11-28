/**
 * THE KIT'S ONE IMPORT FOR A TEXT BOX AND A COMPOSER.
 *
 * Both are the text box standard's (components/form/textBox.ts, #1935): the growing box, its voice and its rules
 * (about two thirds of the screen when a box stands alone, half of the panel or dialog it sits in; the side panel's
 * slot carries data-text-panel, so a box inside it takes the half rule). A place imports them from here, and only this
 * file knows where they live.
 *
 * Re-exported from the component files themselves, never the standard's barrel, so a page that takes the text box
 * does not also take the voice area and the recorder.
 */
export { default as KitTextBox, type GrowingTextFieldProps as KitTextBoxProps, type PreparedText } from "@/components/form/GrowingTextField";
export { default as KitComposer } from "@/components/chat/ChatComposer";
