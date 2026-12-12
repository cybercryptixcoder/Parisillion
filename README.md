# Parisillion

![Parisillion on a phone: a question on a Paris street plaque, a revealed answer scored “Ooh là là”, and the Eiffel Tower lit to 219 m](docs/screenshot.png)

A guessing game for couples, set in Paris. You link up with your person and get a couple key. Each round, you both answer the same seven questions about yourselves (the smell that takes you back to childhood, the snack you buy when you're alone, the day together you'd relive first), on your own phones or one shared phone. Then you each guess what the other said, 30 seconds a question. An AI judge scores how close each guess is in meaning, not wording, and every point climbs the Eiffel Tower: 700 points reaches the 330 m tip. I made it after playing Krillion and wanting a version built for two.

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

## The questions

105 questions in seven slots, one per round: Tastes, Growing up, Places, On your own, Inner world, Dreams, and The two of you. Every question has to pass eight tests: a ready answer, one short kind of answer, guessable but not seen every day, no default answer, and safe to miss. `docs/QUESTIONS.md` explains the research behind them and the method for adding more.

## How it's built

- **Front end:** Vite and plain TypeScript, no framework. The street plaques, the love lock and the fallback tower and rooftops are drawn in code.
- **Lights:** the background is a painted Paris whose real lights switch one by one, using the light compositing from my project Living Stills (`src/stills.ts`). The game runs from evening into night. The tower lights up to the height you've climbed, and windows across the city switch on as guesses land. Without WebGL2, a drawn version of the same scene is used.
- **Couples and rounds:** Pages Functions in `functions/api` and `server/`. A couple is reached by an eight-character key. Answers, guesses and the judge's notes are stored in D1, encrypted with AES-GCM. Neither partner can see the other's answers before guessing them. Couples idle for 180 days are deleted, and *Forget us* deletes everything at once.
- **Scoring:** DeepSeek V4.1 Flash through Luminal (thinking off, JSON output) picks a tier and writes a one-line reaction. Blank guesses and exact matches skip the model.
- **Spend guard:** a per-visitor rate limit and a D1 counter of each day's estimated spend, which stops scoring at $3 a day. When scoring is paused, the answer is still revealed and the couple scores it themselves.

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

Cloudflare Pages, built from `main`: build command `npm run build`, output directory `dist`. It needs two secrets, `LUMINAL_API_KEY` and `SEAL_KEY` (any long random string; changing it makes stored answers unreadable), and a D1 binding named `DB`. Tables are created on first use.

## Licence

All rights reserved; see `LICENSE`. Fonts are under the SIL Open Font License; see `THIRD-PARTY-NOTICES.md`.

A project by Shreyas Naik.
