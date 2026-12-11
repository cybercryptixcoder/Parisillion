# Parisillion

![Parisillion on a phone: a question on a Paris street plaque, a revealed answer scored “Ooh là là”, and the Eiffel Tower lit to 219 m](docs/screenshot.png)

A guessing game for couples, set in Paris. You answer seven questions about yourself (your dream trip, what you'd buy with $100,000, the song that plays when you walk into a room), lock the answers, then pass the phone or send a link. Your person gets 30 seconds a question to guess what you said. An AI judge scores how close each guess is in meaning, not wording, and every point climbs the Eiffel Tower: 700 points reaches the 330 m tip. I made it after playing Krillion and wanting a version built for two.

**Play:** https://parisillion.apparentlyworks.com

## How a round scores

| Tier | Points | Meaning |
|---|---|---|
| One in a Parisillion | 100 | Same answer |
| Ooh là là | 85 | Same idea, one detail off |
| Très bien | 60 | Right neighbourhood |
| Comme ci, comme ça | 30 | A loose link |
| Pardon? | 10 | Not quite |
| Zut! | 0 | No guess, or the clock ran out |

Height climbed is `points / 700 × 330 m`, with landmarks at the 1st floor (57 m), 2nd floor (116 m) and summit (276 m).

## How it's built

- **Front end:** Vite and plain TypeScript, no framework. The tower, rooftops, love lock and street plaques are drawn in code from the tower's real proportions.
- **Lights:** the game runs from early evening into night. The tower glows up to the height you've climbed, and the city's windows switch on one by one as guesses land (a blank guess turns one off). The look borrows the glowing, switchable lights of my earlier project Living Stills.
- **Locked answers:** `/api/seal` encrypts the answers with AES-GCM into the share link. Names and questions travel in the clear so the guesser can see them, and they are bound to the ciphertext, so editing them breaks the link. Nothing is stored.
- **Scoring:** `/api/judge` opens the link, then asks DeepSeek V4.1 Flash (through Luminal, thinking off, JSON output) to pick a tier and write a one-line reaction. Blank guesses and exact matches skip the model.
- **Spend guard:** a per-visitor rate limit (30 guesses a minute) and a D1 table that counts each day's estimated spend and stops scoring at $3 a day. Without the counter, the function makes no model calls. When scoring is paused, the answer is still revealed and the couple scores it themselves.

## Run it locally

```sh
npm install
LUMINAL_API_KEY=your-key npm run dev        # http://127.0.0.1:5173, functions run in Node with a local SQLite meter
```

To run the production build in Cloudflare's runtime, put `LUMINAL_API_KEY` and `SEAL_KEY` in `.dev.vars`, then:

```sh
npm run build
npx wrangler pages dev dist --d1 DB=parisillion-meter
```

`npm run check` type-checks the page and the functions.

## Deployment

Cloudflare Pages, built from `main`: build command `npm run build`, output directory `dist`. It needs two secrets, `LUMINAL_API_KEY` and `SEAL_KEY` (any long random string), and a D1 binding named `DB`. The table is created on first use.

## Licence

All rights reserved; see `LICENSE`. Fonts are under the SIL Open Font License; see `THIRD-PARTY-NOTICES.md`.

A project by Shreyas Naik.
