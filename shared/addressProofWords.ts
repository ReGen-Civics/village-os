/**
 * WHAT A PERSON READS WHILE THEIR ADDRESS IS NOT CONFIRMED (server/lib/applicantAccount.ts,
 * `provedItsAddress`). An account's address counts as its own once it is proved. Until then an export
 * holds the account's own rows, a closing takes the account's own rows, and these sentences say so.
 *
 * SAID TO EVERYBODY IN THAT PLACE, WHATEVER STANDS AT THE ADDRESS. The words never say whether anything
 * is there, because that is an answer about whoever reads the mailbox. The delete panel says the same
 * before the press, in the client's own words (client/src/components/AddressNotConfirmed.tsx).
 */
import type { MailLanguage } from "./mailLanguage";

export interface AddressProofWords {
  /** On closing: what stays, and how to have it taken away. */
  closed: string;
  /** In the downloaded file: what it leaves out, and how to get it. */
  exported: string;
}

const EN: AddressProofWords = {
  closed:
    "This account's email address was never confirmed. Anything sent from that address without signing in, such as a form, an application, a home request or a guest's place, " +
    "and what the email list holds about it, stays here. To have those removed, write to the village from that address.",
  exported:
    "You have not confirmed your email address yet, so this file holds what is on your account. Anything sent from that address without signing in, and what the email list holds about it, is left out. " +
    "Confirm the address in your profile, under Your email addresses, and download the file again.",
};

const ES: AddressProofWords = {
  closed:
    "La dirección de correo de esta cuenta nunca se confirmó. Lo que se envió desde esa dirección sin iniciar sesión, como un formulario, una postulación, una solicitud de casa o un lugar de invitado, " +
    "y lo que la lista de correo guarda sobre ella, se queda aquí. Para que se elimine, escriba a la aldea desde esa dirección.",
  exported:
    "Usted todavía no ha confirmado su dirección de correo, así que este archivo contiene lo que está en su cuenta. Lo que se envió desde esa dirección sin iniciar sesión, y lo que la lista de correo guarda sobre ella, no está incluido. " +
    "Confirme la dirección en su perfil, en Sus direcciones de correo, y descargue el archivo de nuevo.",
};

export const addressProofWords = (lang: MailLanguage = "en"): AddressProofWords => (lang === "es" ? ES : EN);
