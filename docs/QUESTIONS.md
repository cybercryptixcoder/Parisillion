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

- **Love maps.** Gottman's "love maps" are a partner's detailed knowledge of the other's history, tastes, worries, hopes and dreams, kept up to date as the other changes. Couples who already had detailed love maps stayed steadier through big changes such as a first baby. This is the content the Inner world slot draws on.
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

## Part 2: The method

### The eight tests

Every question must pass all eight.

1. **There's a ready answer.** The answerer already has it, or can give one within ten seconds. Fails: "What would you put in a time capsule?" Passes: "Which smell takes you straight back to childhood?"
2. **The answer is one short thing of a stated kind.** Each question carries a label for the kind of answer it wants ("A place", "A song", "A toy"). The label is shown with the question and inside the answer box. Sentence-shaped answers are out.
3. **Your partner could work it out but hasn't watched it happen.** Avoid what a partner sees daily in a shared home. Prefer framings such as "when you're alone", "as a kid", "at sixteen", "before you met" and "when nobody is judging". Pure recall that can't be reasoned out (a teacher's name) is also out.
4. **There's no default answer.** If most people would give the same answer ("rain", "croissant", "kindness", "the Eiffel Tower"), a correct guess proves nothing. Rewrite until the answer is personal.
5. **Real things before imagined ones.** Prefer past events and lived specifics, which have one true answer. Keep hypotheticals narrow ("Which city would you fly to this weekend if the ticket were free?").
6. **The reveal starts a conversation.** The natural reply should be "wait, why?"
7. **It's safe to miss.** No should-knows, nothing about exes, attraction, money worries, health or in-laws, and nothing whose honest answer could be the partner's own flaw.
8. **It fits its slot.** Each round runs light to deep and ends warm:

| Slot | What it covers | Example |
|---|---|---|
| Tastes | Preferences you don't share every day | Which comfort food do you make only when you're alone? |
| Growing up | Concrete objects, places and ages from childhood and the teens | Which toy did you beg for until you got it? |
| Places | Real places, many from before you met | Which café or library did you practically live in at some point? |
| On your own | What you do when nobody's watching | What's the first thing you do when you have home to yourself? |
| Inner world | People, joys, growth, light worries | Whose advice do you still hear in your head? |
| Dreams | Narrow hypotheticals | Which concert, past or present, would you travel in time to see? |
| The two of you | Sweet and specific, never a should-know | What's the first thing you remember {p} saying to you? |

### How a round is assembled

- Both partners get the same seven questions, one from each slot in order. Both answer, then both guess, so neither is the only one being tested.
- Each question has a theme (food, music, travel, people…), and a round never uses the same theme twice. Near-duplicates in different slots can't meet.
- A couple never sees a question twice until a slot runs out. The bank holds 105 questions, 15 per slot, which is 15 rounds with no repeats.
- `{p}` becomes the partner's name. The guesser sees the question exactly as their partner was asked it, under "<name> was asked".

### How the game supports the questions

- **The answer kind keeps answers clean.** It sits under the question and in the input ("A smell"), so answers come out short and comparable.
- **The judge scores meaning, not wording.** It uses five tiers from "One in a Parisillion" to "Pardon?". Exact matches and blanks skip the model.
- **Each reveal leads with the answerer's words**, then the guess, the tier, a one-line reaction, and a nudge to ask why.
- **Results show both directions**: how high you climbed guessing them, and how high they climbed guessing you. Every answer and guess appears side by side to talk over.

### How the bank was written and checked

1. Draft against the eight tests, one slot at a time.
2. An independent review by a separate agent that hadn't written the questions, checking each one against the tests and the original complaints (too vague, too mundane).
3. A second research pass to fill gaps: which domains couples predict worst, curiosity, safety and memory cues.
4. Rewrite. Version 2 replaced about a third of the bank: food-heavy Tastes questions, Habits questions a partner sees daily, questions with a default answer, recall-only names, questions that could sting, and sentence-shaped answer kinds.
5. A mechanical check. Every slot holds 15 questions, ids are unique, no text repeats, and a simulated 15-round couple sees no repeated question and no repeated theme within a round.

### Adding a question

Write it, run it through the eight tests, give it a slot, an answer kind and a theme, and answer it yourself in under ten seconds. If you can't, it doesn't go in.

---

## Sources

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
