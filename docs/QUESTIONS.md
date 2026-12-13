# How Parisillion's questions are made

This document covers what I learned about what makes a good question for a couples guessing game, and the method the question bank (`src/shared/questions.ts`) now follows. It explains why every question is phrased the way it is, and gives the tests a new question has to pass before it goes in.

---

## Part 1: What I learned

### Couples know each other less well than they think, which is what makes the game work

- **Confidence grows; accuracy doesn't.** As relationships get longer and closer, people become more confident about their partner. They don't consistently become more accurate (Swann & Gill, 1997).
- **Preferences are hard to predict.** In one study, younger couples predicted their partner's preferences correctly 47% of the time and older couples 40%. Both groups expected to do much better (Scheibehenne, Mata & Todd, 2011).
- **People project.** Partners lean on their fixed picture of each other and on their own tastes, assuming the other is like them (Lerouge & Warlop, 2006).
- **Spouses read each other best in the first year of marriage.** After that, accuracy drops, probably because they stop paying close attention (Kilpatrick, Bissonnette & Rusbult, 2002).

So even long-term couples find well-chosen questions genuinely hard. The questions with the most to discover are where the partner's answer is likely to differ from the guesser's own answer and from their settled picture: the partner's past before the relationship, and what they do when nobody is watching.

### What's worth knowing, and what matters about being known

- **Love maps.** Gottman's "love maps" are a partner's detailed knowledge of the other's history, tastes, worries, hopes and dreams, kept up to date as the other changes. Couples who already had detailed love maps stayed steadier through big changes such as a first baby. This is the content the Your people and Growing up slots draw on.
- **Feeling known matters most.** Believing your partner knows you predicts relationship satisfaction more than believing you know them (Schroeder & Fishbach). The emotional peak of the game is therefore the answerer seeing the guesser get it right. That's why the answerer's own words are the centre of every reveal.

### What makes a question engaging

- **Curiosity peaks at a hunch.** People are most curious when they're about half sure of the answer: not when they have no idea, and not when they're certain. A surprising answer after a wrong guess is remembered better (Kang et al., 2009; Fazio & Marsh, 2009). Good questions sit at "I think I know."
- **Past events beat "favourites".** Preferences are often made up at the moment someone is asked, not looked up (Slovic, 1995). "Favourite X" questions get unstable answers. A real past event with one true answer ("Which toy did you beg for until you got it?") is fairer to guess.
- **Concrete is fast.** Concrete, easy-to-picture cue words (a toy, a wall, a shop) bring memories to mind faster and more directly than abstract or emotional ones (Uzer, Lee & Brown, 2012).
- **Narrow, but not overloaded.** Party-game writers sharpen a vague prompt with one specific angle, but stop before it gets cluttered. They also test whether they could answer it quickly themselves (Jackbox's prompt-writing guide).
- **Mostly gettable, some stretches.** Quiz writers aim for players to feel smart: mostly gettable questions, some hard ones, and nothing that nobody could know.
- **Scoreable means short.** A scoreable question has a short answer from a small set (a name, a place, a thing). Questions that need a paragraph turn scoring into an argument.

### What memory makes easy

- **Smell reaches furthest back.** Memories brought back by smell tend to be older, more emotional and more vivid. This is the "Proust phenomenon", fitting for a Paris game.
- **The teens and early twenties are the most vivid years.** Firsts and the forming of identity cluster there (the reminiscence bump). "At sixteen…" and "your first…" questions work well.
- **Music works too.** Music brings back vivid memories, including the songs your parents played.
- **Avoid "earliest memory".** Many reported earliest memories are probably not real.

### Safety

- **A miss can hurt.** Hurt feelings come from signs that someone close doesn't value you (Leary et al., 1998). Questions a partner would be expected to know ("should knows": anniversaries, love languages, what makes you feel loved) turn a miss into an accusation. The bank avoids them.
- **Some knowledge is better left unprobed.** On threatening topics, being accurate can hurt (Simpson & Ickes). The bank has nothing about exes, attraction to others, doubts, comparisons, money worries, health or in-laws.
- **The response to a reveal matters.** Enthusiastic responses when a partner shares something predict intimacy and trust (Gable et al., 2004). Asking follow-up questions makes people like each other more (Huang et al., 2017). Each reveal invites the guesser to ask why.
- **Keep it a shared game, not a test.** Therapists warn against quizzes used to test a partner. Parisillion is symmetric (both answer, both guess), and doing something new together is itself good for couples (Aron et al., 2000).

### Structure

- **Escalate gradually.** Aron's 36 questions build closeness by getting gradually more personal, in sets. Taking turns disclosing builds more liking than one person disclosing while the other listens.
- **End warm.** Advice on couples games consistently says to finish on a sweet question, not a hard one.
- **Paris already played this.** The Proust Questionnaire began as a parlour game in Paris salons in the 1880s.

---

### Added December 13: what makes a guess fair to score

- **The judge needs a reference beyond the words.** "State College" and "Bangalore" are 13,000 km apart on a map and close for a couple where one is where he lives and the other is the home they share. People judge similarity both by kind and by role in a story (Mirman & Graziano, 2012). An AI judge given only the two strings falls back on the map; judges without a grounded reference drift (Krumdick et al., 2025), and the reference answer is the single most useful input (Kim et al., Prometheus).
- **The person who answered knows best.** Personal judgments are where AI judges are least reliable, and their own confidence is a useful warning (Dong et al., 2024). In Hot Seat, the answerer decides near misses ("So True").
- **Keep the scale anchored.** Five or six tiers is at the edge of what an AI judge holds steadily (Deng et al., 2026), so every tier has worked examples, plus rules for lists, hedges and numbers.
- **Some but not all.** Dixit scores a clue only when some players get it and some don't. A question nearly every couple gets "same" on gives free points by projection (partners who just answer for themselves score well where they're alike: Davis et al., 1986; Scheibehenne et al., 2011); one nobody gets is a blind guess.
- **Ask for context briefly and say why.** Short forms keep people and answer quality (Galesic & Bosnjak, 2009); saying why you ask raises willingness to share (Awad & Krishnan, 2006); couples expect what one shares to be visible to both (Petronio).

---

## Part 2: The method (version 3, December 13, 2026)

The bank is now made by a repeatable pipeline in `scripts/bank/` instead of by hand alone. Running it again with new candidates gives a new bank by the same rules.

### Slots

Each round takes one question from each slot, in this order:

| Slot | What it covers | Example |
|---|---|---|
| Tastes | Real, specific preferences, ideally ones you don't share every day | What do you order at a coffee shop when it’s just for you? |
| Growing up | Concrete objects, places, people and ages from childhood | Which cartoon or show did you never miss as a kid? |
| Places | Real places: home towns, trips, hideouts | If you could be anywhere for one hour right now, where would you go? |
| Your ways | Routines and "when X happens, you…"; numbers and times welcome | What's the first thing you do when you get home after a long day? |
| Your people | Family, friends, mentors, pets, by name | Who would you call first with big news? |
| Dreams | Concrete wants: a trip, a skill, a purchase | Which skill would you learn if you had a free year? |
| The two of you | Shared history, sweet and specific, never a rating | Which place would you take {p} back to tomorrow? |

"On your own" became "Your ways"; "Inner world" was retired, because inner states are what partners know least and what a judge can least compare. Its people questions moved to "Your people".

### The pipeline

1. **Pool.** Hand-written candidates against the rules below (`scripts/bank/candidates.py`), the previous bank, and twelve new candidates per slot brainstormed by the model under the same rules.
2. **Rubric.** The model scores every candidate 0 to 2 on seven criteria: A answerable in ten seconds, B specific, C a real challenge, D judgeable (an obvious axis of closeness), E revealing, F kind to every couple, G one clear reading. Gate: A at least 1, F exactly 2, G at least 1, total at least 10 of 14.
3. **Simulation.** Four made-up couples with rich profiles (a long-distance couple between Pennsylvania and Bangalore; two women in Manchester; a long-married couple in Ohio; a young couple in Berlin). For every surviving question, each partner answers as themselves, the other guesses from only what they would plausibly know plus the couple map, and the real judge scores it. That is eight plays per question.
4. **Dixit filter.** Retire a question if the simulated couples got it "same" in 75% of plays or more (too easy), "far" in 50% or more (a blind guess), or if answerers had no real answer in 3 of 8 plays or more. Eight plays is a small sample, so the filter only catches the extremes; the rubric and a person's read do the rest.
5. **Rank and vary.** Rank by rubric total, plus a bonus for an average score near the middle of the scale, minus a penalty for low confidence. Keep at most three questions per theme in a slot and drop near-duplicates. Take the top questions per slot.
6. **Read every question.** A person (here, the question stream) reads the whole pick and records any edits in `scripts/bank/edits.json`, which `emit_bank.py` applies.

Every stage writes its output to the pipeline folder, so each question's scores and the reason any candidate was dropped can be looked up.

### The rules a candidate is written against

1. One real, specific answer you can give in under ten seconds. If you can't answer it yourself, it's out.
2. Past behaviour and observable specifics beat hypotheticals and inner states: "the last…", "growing up, your…", "when X happens, you…".
3. Topics where partners likely differ: life before you met, what you do alone, family, childhood.
4. One reading only, plain words, under about 90 characters.
5. An obvious axis of closeness: a place, a kind of thing, a person, a number or a time.
6. Kind to any couple: never rates the relationship, nothing about exes, money worries, health or shame, works for couples who live apart.
7. The reveal should start a conversation.

### How scoring works now

- **Couple map ("About you two").** Optional, about a minute, offered before the first round and from the lobby. Each partner writes five short facts about themselves (where you grew up, where you live, who matters most, languages and food you grew up with, what fills your days) and either writes three about the two of you (where you met, your places, how you live). Both see all of it. It is encrypted and deleted with Forget us.
- **"Because…"** An optional reason with each answer. The judge reads it, and the reveal shows it.
- **The judge** judges both the thing itself and what it means to the answerer, and takes the higher. It has worked examples for every tier, and rules for lists (best match, one tier lower), hedges, numbers, broad categories, and "being part of the couple's life is not a link by itself". It also says whether it is sure.
- **The answerer has the last word on near misses.** After the round, on your own answers, "It was closer" lets you raise your partner's score. Raise only, so it can only be generous, and the reveal shows that it was raised.

### How it was tested

- 45 hand-written cases with a real couple map (`scripts/judge-cases.json`), run against the live model with `scripts/judge-calibration.mjs`. Old judge: 37 of 45 in the expected tiers; it scored the teleport case "far". New judge: 86 to 88 of 90 over two runs; the teleport case scores "warm".
- 28 cases with a different couple and new questions (`scripts/judge-cases-heldout.json`). First run 60 of 76 scored calls; the misses showed the judge giving credit just for being part of the couple's life, which one rule fixed (49 of 54 after). The fix was made after seeing those cases, so they are no longer a blind test.
- Full rounds through the game's API with the real judge, including the couple map, a "because", and an answerer raising a score.

### Adding a question

Add it to `scripts/bank/candidates.py`, rerun the pipeline (`curate.py <dir> pool rubric sim report`, then `select_bank.py` and `emit_bank.py`), and read the result. A question still has to pass the ten-second test by a person.

---

## Part 3: The version 3 bank

The pipeline scored 305 candidates (125 written for this version, 96 from version 2, 84 brainstormed by the model). 272 passed the rubric gate and were played by the simulated couples, 2,176 plays in all. The selection kept 118; a read of every one dropped 12 more, leaving **106 questions: 14 to 16 per slot**, enough for 14 rounds with no question repeated.

Hand edits (`scripts/bank/edits.json`):
- Dropped as near-duplicates of a kept question: "What did you want to be when you were ten?", "Which show could you rewatch from episode one tonight?", "Which book would you press into a friend's hands?", "Which chore do you put off the longest?", "Which city would you move to for a year if work didn't matter?", "Which country would you visit first on a round-the-world trip?", "What would you buy first if money suddenly weren't a problem?", "Which historical figure would you want to have dinner with?".
- Dropped for breaking a rule the rubric missed: "At what age did you feel most like yourself?" (an inner state), "Where did you last take a photo you kept?" (two readings), "Which teacher's name can you still recall instantly?" (pure recall), "Which childhood pet's name do you still remember?" (many people had no pet).
- Reworded: "Which pizza topping do you refuse to share?" became "Which pizza topping do you always add?"; "Which film do you always stop on when channel-surfing?" became "Which film do you always stop and watch when it's on TV?".

Themes from the three sources were merged where they'd feel like a repeat in one round (all food themes are "food", all screen themes are "screen"). When a slot runs low, a round prefers repeating a theme over repeating a question. A check of 14 simulated rounds for five different random seeds found no repeated question and at most three rounds with one theme twice.

Version 2 questions that were not kept stay in `src/shared/questions-retired.ts` under their old ids, so rounds started before the change still show them. They are never picked for a new round.

What the simulation can and can't tell: its couples are made up by the same model that judges, and each question gets only eight plays, so it catches the extremes (questions nearly everyone gets right, nobody gets, or nobody can answer) and little else. The real signal will come from play: per-question hit rates from real rounds are the next step for the Dixit filter.

---

## Part 4: Content for the other game versions (December 13, 2026)

The same method was applied to the cards and prompts of Fréquence, Même Mot, Le Vrai and Qui de nous?:
written rules, a scored rubric, and simulated play through the game's own rules and real AI prompts
(`scripts/bank/variants.py`; full write-up in the project's questions/VARIANTS.md).

- **Fréquence:** 89 of 144 scale cards kept. Out went cards that rate the partner or bodies, yes-or-no
  scales, and scales nobody could place a clue on. The local clue check now refuses position phrases
  ("far left", "halfway", a bare number) but not ordinary clues with a digit or the word "left"; the old
  check refused 33 of 1,152 real clues, the new one none.
- **Même Mot:** 125 of 145 prompts kept, dropping prompts every couple answered identically (popcorn,
  keys, cake). The same-thing check now accepts regional names (fries and chips).
- **Le Vrai:** a rewritten fake-answer prompt. A stranger picks the real answer first 40% of the time
  (was 46%; chance is 25%), the partner 62%. Twelve questions where fakes don't work are skipped.
- **Qui de nous?:** 112 of 145 cards kept; none assume pets, cars, weddings or travel, and none rate
  who is funnier, tidier or the better cook.

## Sources

Added December 13 (full notes in the project's research file):
- Neff & Karney (2005), To know you is to love you: https://www.apa.org/monitor/mar05/newlyweds
- Davis, Hoch & Ragsdale (1986), An anchoring and adjustment model of spousal predictions: https://ideas.repec.org/a/oup/jconrs/v13y1986i1p25-37.html
- Vazire (2010), Who knows what about a person?: https://source.washu.edu/2010/03/others-may-know-us-better-than-we-know-ourselves-study-finds/
- Friesen & Kammrath (2011), What it pays to know about a close other: https://journals.sagepub.com/doi/10.1177/0956797611405676
- Savitsky et al. (2011), The closeness-communication bias: https://faculty.wharton.upenn.edu/wp-content/uploads/2015/02/2.-Savitsky-Comm-Bias.pdf
- Tamir & Mitchell (2012), Disclosing information about the self is intrinsically rewarding: https://pmc.ncbi.nlm.nih.gov/articles/PMC3361411/
- Mirman & Graziano (2012), Taxonomic versus thematic relations: https://pmc.ncbi.nlm.nih.gov/articles/PMC3315601
- Kim et al. (2024), Prometheus: https://arxiv.org/abs/2310.08491
- Krumdick et al. (2025), No free labels: https://arxiv.org/html/2503.05061v1
- Dong et al. (2024), Can LLM be a personalized judge?: https://arxiv.org/abs/2406.11657v1
- Deng et al. (2026), Rubric-conditioned LLM grading: https://arxiv.org/html/2601.08843v1
- Yamauchi, Yano & Oyamada (2025), How design choices impact evaluation reliability: https://arxiv.org/html/2506.13639v1
- Dixit: https://en.wikipedia.org/wiki/Dixit_(board_game)
- Wits & Wagers: https://en.wikipedia.org/wiki/Wits_and_Wagers
- Hot Seat rules: https://ultraboardgames.com/hot-seat/game-rules.php
- Clark et al. (2009), Gambling near-misses: https://pmc.ncbi.nlm.nih.gov/articles/PMC2658737
- Galesic & Bosnjak (2009), Questionnaire length and response quality: https://bvbvf1.bib-bvb.de/vufind/PrimoRecord/cdi_proquest_miscellaneous_61762881
- Awad & Krishnan (2006), The personalization privacy paradox: https://misq.org/the-personalization-privacy-paradox-an-empirical-evaluation-of-information-transparency-and-the-willingness-to-be-profiled-online-for-personalization.html
- Communication privacy management theory (Petronio): https://en.wikipedia.org/wiki/Communication_privacy_management_theory

Earlier sources:

- Gottman Institute, Love Maps: https://www.gottman.com/blog/do-you-truly-know-your-partner/
- Swann & Gill (1997), Confidence and accuracy in person perception, JPSP 73(4): https://core.ac.uk/download/192089815.pdf
- Scheibehenne, Mata & Todd (2011), Older but not wiser, Journal of Consumer Psychology 21(2): https://archive-ouverte.unige.ch/unige:76438
- Lerouge & Warlop (2006), Why it is so hard to predict our partner's product preferences: https://ideas.repec.org/a/oup/jconrs/v33y2006i3p393-402.html
- Kilpatrick, Bissonnette & Rusbult (2002), Empathic accuracy and accommodative behavior: https://faculty.wcas.northwestern.edu/eli-finkel/documents/79_KilpatrickBissonnetteRusbult2002_PersonalRelationships.pdf
- Schroeder & Fishbach, Feeling known predicts relationship satisfaction: https://knowledge.uchicago.edu/record/10074
- Kang et al. (2009), The wick in the candle of learning: https://www.cmu.edu/dietrich/sds/docs/loewenstein/WickCandleLearning.pdf
- Fazio & Marsh (2009), Surprising feedback improves later memory: https://pmc.ncbi.nlm.nih.gov/articles/PMC4036076
- Slovic (1995), The construction of preference: https://scholarsbank.uoregon.edu/items/8bfbe1ef-a008-470a-a730-625bfc00c192
- Uzer, Lee & Brown (2012), On the prevalence of directly retrieved autobiographical memories: https://pubmed.ncbi.nlm.nih.gov/22545602/
- Jackbox, How to write a good Quiplash prompt: https://www.jackboxgames.com/how-to-write-a-good-quiplash-prompt
- Paul O'Brian, Good questions: https://www.superverbose.com/2011/03/09/good-questions-part-1/
- On scoreable questions: https://feelclose.app/blog/newlywed-game-questions
- Willander & Larsson (2006), Smell your way back to childhood: https://pubmed.ncbi.nlm.nih.gov/16892988/
- Reminiscence bump overview: https://www.slate.com/articles/health_and_science/science/2013/01/reminiscence_bump_explanations_why_we_remember_young_adulthood_better_than.html
- Krumhansl & Zupnick (2013), music of parents' youth: https://news.cornell.edu/node/282295
- Akhtar et al. (2018), Fictional first memories: https://www.psychologicalscience.org/news/releases/many-peoples-earliest-memories-may-be-fictional.html
- Leary et al. (1998), The causes, phenomenology and consequences of hurt feelings: https://pure.psu.edu/en/publications/the-causes-phenomenology-and-consequences-of-hurt-feelings/
- Gable et al. (2004), What do you do when things go right?: https://www.sas.rochester.edu/psy/people/faculty/reis_harry/assets/pdf/GableReisImpettAsher_2004.pdf
- Huang et al. (2017), It doesn't hurt to ask: https://www.hks.harvard.edu/centers/cpl/publications/it-doesnt-hurt-ask-question-asking-increases-liking
- Aron et al. (2000), Shared novel activities: https://pubmed.ncbi.nlm.nih.gov/10707334/
- Aron et al. (1997), 36 questions: https://ggia.berkeley.edu/practice/36_questions_for_increasing_closeness
- Kardas, Kumar & Epley (2021), Overly shallow?: https://www.apa.org/news/press/releases/2021/09/deep-conversations-strangers
- Proust Questionnaire: https://en.wikipedia.org/wiki/Proust_Questionnaire
