# The email look

One setting gives every email a village sends the same look: letters, gathering and path emails,
notices, sign-in codes, housing, invoices, and the alerts to the team.

**Where:** Admin, Look, "Give every email our own look". It is stored as `theme.email` in the `brand` document. It is
off until a village turns it on (the sample letters in Admin, the Tower, then show it), and a village with it off sends exactly the emails it sent before.

## How it reaches every email

| Email | Drawn by |
|---|---|
| Letters written in code (applicants, invitations, joining) | `renderLetterFrame`, `shared/comms/letterFrame.ts` |
| Templated emails (Admin, Words) and newsletters | `composeEmail`, `shared/comms/letterHtml.ts` |
| Everything else | `dressedEmail`, `server/lib/comms/houseDress.ts`, called by `post()` |

All three draw one document, `houseDocument` in `shared/comms/houseMail.ts`. A new sender needs
nothing: write plain paragraphs and post them, and the post office dresses the email.

## Rules

- A blank field follows the site's own colours. The button wears the band's colour.
- What is stored is never trusted: `resolveMailLook` (`shared/comms/mailLook.ts`) drops a colour that
  is not `#rrggbb`, an unsafe font stack, a stylesheet outside Google Fonts and a logo that is not https.
- Text that does not clear 4.5 to 1 on its ground is replaced by a colour that does.
- In a letter, a short first line that ends in a colon ("Next step:") becomes a small label.
- An email has one title, one main button and one signature ("The X team", in the email's language). A second act is a
  link. An alert to the team or a note from one member to another is not signed for the village.
- A link alone on its line becomes the main button. An address offered to paste stays whole, in small print. Any other
  bare address shows its site and page, and still opens the full address.
- Three or more "Name: value" lines become rows, with a form's field names set in words.
- Lines between things are mixed from the paper and the band, so they stay in the village's own colours.
- The plain-text part never changes.
- `server/lib/comms/houseDress.test.ts` draws every default template in English and Spanish and fails on a missing title
  or signature, a font from elsewhere or a colour outside the look.
- The document asks for the light scheme. With a look on, letters no longer switch to night colours.
- If the look cannot be read, the email goes as its sender wrote it.

## A worked example: Amora

```json
{
  "on": true,
  "ground": "#eef3f0",
  "paper": "#ffffff",
  "band": "#14362b",
  "bandText": "#f3ede0",
  "bandAccent": "#e0c79a",
  "ink": "#2b2720",
  "muted": "#5a5248",
  "link": "#15604a",
  "rule": "#b0813c",
  "fontBody": "'Jost','Avenir Next','Helvetica Neue',Helvetica,Arial,sans-serif",
  "fontAccent": "'Fraunces',Georgia,'Times New Roman',serif",
  "fontsUrl": "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght,SOFT@1,9..144,320,100&family=Jost:wght@400;500;600&display=swap",
  "logoUrl": "https://amora.cr/img/email/amora-logo-champagne.png",
  "footerLine": "Dominicalito, Costa Rica"
}
```

Gmail and Outlook ignore web fonts, so each stack ends in faces every device has.
