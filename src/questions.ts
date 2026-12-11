// Subjective questions: no single right answer, only what your person would say.
export const QUESTIONS: string[] = [
  'Where would you go on your dream vacation?',
  'You get $100,000 to spend on one thing. What do you buy?',
  'If you could live in any city for a year, which one?',
  'What would your last meal be?',
  'What do you eat after a bad day?',
  'What skill would you love to master overnight?',
  'What does your perfect lazy Sunday look like?',
  'Which fictional world would you move into?',
  'What would you name your boat?',
  'If you opened a small shop, what would it sell?',
  'Everyone is safe. What one thing do you grab from a fire?',
  'Which decade would you visit for a week?',
  'What would you do for work if money didn’t matter?',
  'What smell makes you instantly happy?',
  'What would make a perfect birthday?',
  'Who would you have dinner with, living or dead?',
  'What song plays when you walk into a room?',
  'What small thing ruins your whole mood?',
  'What’s your guilty-pleasure show or film?',
  'Which animal would you be for a day?',
  'What’s your karaoke song?',
  'What’s the first thing you’d do after winning the lottery?',
  'What hobby would you pick up with more free time?',
  'What’s the best gift you could get for under $50?',
  'What’s your dream car?',
  'Which language would you love to speak fluently?',
  'Which superpower would you choose?',
  'What would your dream home have that most homes don’t?',
  'What food could you happily never eat again?',
  'What’s your idea of a perfect date night?',
  'What would you call your autobiography?',
  'If you were famous, what would it be for?',
  'What’s at the top of your bucket list?',
  'Whose life would you swap with for a day?',
  'Which dessert would you pick for every celebration?',
  'What’s your ideal breakfast?',
  'With no rules at all, what pet would you get?',
  'What’s the most “you” thing you own?',
  'Where would you go for a spontaneous weekend away?',
  'Which film could you watch again and again?',
  'If you taught a class, what would it be about?',
  'Which era’s fashion would you wear forever?',
  'Free plane ticket, leaving today. Where to?',
  'How would you spend a whole week alone?',
  'What’s your secret talent?',
  'What would you cook to impress someone?',
  'What would your restaurant be called?',
  'What’s the surest way to cheer you up?',
  'What place from your childhood would you go back to?',
  'What’s your perfect rainy-day activity?',
  'If you could eat only one cuisine forever, which?',
  'Who would play you in a film about your life?',
  'What habit would you love to drop?',
  'What room would you add to your home?',
  'How would you spend a surprise day off?',
  'What’s your perfect road-trip snack?',
  'Which invention would you un-invent?',
  'What’s the most overrated thing in the world?',
  'What small luxury would you never give up?',
  'If you were a dish, what would you be?',
  'What would your made-up holiday celebrate?',
  'What would your superhero name be?',
  'What would you order at a café in Paris?',
  'What’s the first thing you’d do on a trip to Paris?',
  'What souvenir would you bring home from Paris?',
  'What would you write on a love lock?',
  'What would you be famous for in a small village?',
  'What’s your idea of the perfect holiday morning?',
  'What would you spend a year learning?',
  'Which season suits you best, and where would you spend it?',
  'What’s your go-to order at a bakery?',
  'What would you put in a time capsule?',
  'What’s the best compliment someone could give you?',
  'What would you do with an extra hour every day?',
  'Which album would you take to a desert island?',
  'What would your dream garden grow?',
  'What’s a tiny thing that makes your day?',
  'What would you never pay for, no matter how rich?',
];

const RECENT_KEY = 'parisillion:recent';

function recent(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : [];
  } catch {
    return [];
  }
}

function remember(ids: number[]) {
  try {
    const merged = [...ids, ...recent().filter((x) => !ids.includes(x))].slice(0, 42);
    localStorage.setItem(RECENT_KEY, JSON.stringify(merged));
  } catch {
    /* storage can be unavailable; the game works without it */
  }
}

/** Picks `n` question ids, avoiding recently played ones and `exclude`. */
export function pickQuestions(n: number, exclude: number[] = []): number[] {
  const seen = new Set([...recent(), ...exclude]);
  let pool = QUESTIONS.map((_, i) => i).filter((i) => !seen.has(i));
  if (pool.length < n) pool = QUESTIONS.map((_, i) => i).filter((i) => !exclude.includes(i));
  const out: number[] = [];
  while (out.length < n && pool.length) {
    const k = Math.floor(Math.random() * pool.length);
    out.push(pool.splice(k, 1)[0]);
  }
  remember(out);
  return out;
}

export function swapQuestion(current: number[], index: number): number[] {
  const [fresh] = pickQuestions(1, current);
  if (fresh === undefined) return current;
  const next = [...current];
  next[index] = fresh;
  return next;
}
