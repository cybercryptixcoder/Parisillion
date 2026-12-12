// The question bank. docs/QUESTIONS.md explains the method behind every line.
//
// A round takes one question from each slot, in slot order, so every round has the
// same arc: light first, then memory, then the inner world, ending warm on the two
// of you. Each question carries a theme; a round never uses the same theme twice,
// so near-duplicates in different slots can't meet.
//
// `{p}` becomes the partner's name. `kind` is the shape of answer wanted, shown
// with the question and as the placeholder, which keeps answers short and comparable.

export type Slot = 'tastes' | 'childhood' | 'places' | 'habits' | 'inner' | 'dreams' | 'us';

export interface Question {
  id: string;
  slot: Slot;
  q: string;
  kind: string;
  theme: string;
}

export const SLOTS: { slot: Slot; name: string }[] = [
  { slot: 'tastes', name: 'Tastes' },
  { slot: 'childhood', name: 'Growing up' },
  { slot: 'places', name: 'Places' },
  { slot: 'habits', name: 'On your own' },
  { slot: 'inner', name: 'Inner world' },
  { slot: 'dreams', name: 'Dreams' },
  { slot: 'us', name: 'The two of you' },
];

// [slot, question, answer kind, theme]
const bank: [Slot, string, string, string][] = [
  // Tastes: real preferences, chosen so the answer isn't something you share daily.
  ['tastes', 'Which food did you hate as a kid but love now?', 'A food', 'food'],
  ['tastes', 'Which snack do you buy at a gas station when you’re alone?', 'A snack', 'food'],
  ['tastes', 'Which comfort food do you make only when you’re alone?', 'A dish', 'food'],
  ['tastes', 'Which ice cream flavor do you pick when nobody is judging?', 'A flavor', 'food'],
  ['tastes', 'Which song have you quietly had on repeat lately?', 'A song', 'music'],
  ['tastes', 'Which song instantly makes you want to dance?', 'A song', 'music'],
  ['tastes', 'Which album would you take to a desert island?', 'An album', 'music'],
  ['tastes', 'Which smell do you love that most people find strange?', 'A smell', 'smell'],
  ['tastes', 'Which movie could you quote almost word for word?', 'A movie', 'screen'],
  ['tastes', 'Which TV show have you rewatched the most?', 'A show', 'screen'],
  ['tastes', 'Which podcast or YouTuber could you listen to for hours?', 'A name', 'listening'],
  ['tastes', 'Which book have you pushed on the most people?', 'A book', 'books'],
  ['tastes', 'Which game are you secretly very competitive about?', 'A game', 'games'],
  ['tastes', 'Which fictional character would you most like to have dinner with?', 'A character', 'fiction'],
  ['tastes', 'Which sound relaxes you instantly?', 'A sound', 'senses'],

  // Growing up: concrete objects, places and ages, so the memory comes back fast.
  ['childhood', 'Which smell takes you straight back to childhood?', 'A smell', 'smell'],
  ['childhood', 'What did you want to be when you were eight?', 'A job', 'work'],
  ['childhood', 'Which meal from your childhood would you eat again tonight?', 'A dish', 'food'],
  ['childhood', 'Which toy did you beg for until you got it?', 'A toy', 'toys'],
  ['childhood', 'Which cartoon or show did you never miss as a kid?', 'A show', 'screen'],
  ['childhood', 'Which subject did your favorite teacher teach?', 'A subject', 'school'],
  ['childhood', 'Which song or album was always on in your family’s car?', 'A song or album', 'music'],
  ['childhood', 'What did you get in trouble for most as a kid?', 'A thing', 'mischief'],
  ['childhood', 'Which candy did you spend your pocket money on?', 'A candy', 'food'],
  ['childhood', 'What did you do most summers as a kid?', 'An activity', 'summer'],
  ['childhood', 'Where was your best hiding spot as a kid?', 'A place', 'home'],
  ['childhood', 'Whose house did you love visiting as a kid?', 'A person', 'people'],
  ['childhood', 'Which song did you play on repeat at sixteen?', 'A song', 'music'],
  ['childhood', 'What was on your bedroom wall at fourteen?', 'A poster or picture', 'home'],
  ['childhood', 'What was the first thing you bought with your own money?', 'An object', 'money'],

  // Places: real places in your life, many from before the two of you met.
  ['places', 'Which ice cream shop or bakery would you cross town for?', 'A place', 'food'],
  ['places', 'Which city would you move to for a year if work didn’t matter?', 'A city', 'travel'],
  ['places', 'Which place you’ve been to do you think about most?', 'A place', 'travel'],
  ['places', 'Which city you’ve visited disappointed you most?', 'A city', 'travel'],
  ['places', 'Which place you’ve visited felt most like you?', 'A place', 'travel'],
  ['places', 'Where do you go when you need to be alone?', 'A place', 'solitude'],
  ['places', 'What’s your favorite spot in the town where you grew up?', 'A place', 'hometown'],
  ['places', 'Which place do you always take visitors to?', 'A place', 'hometown'],
  ['places', 'Where did you spend most weekends as a teenager?', 'A place', 'teen'],
  ['places', 'Which café or library did you practically live in at some point?', 'A place', 'study'],
  ['places', 'Which shop could you lose an hour in?', 'A shop', 'shopping'],
  ['places', 'Which beach, lake or mountain would you go back to tomorrow?', 'A place', 'nature'],
  ['places', 'Which fictional place would you live in?', 'A place', 'fiction'],
  ['places', 'Which neighborhood would you live in if money were no object?', 'A neighborhood', 'home'],
  ['places', 'Where would you spend a perfect free Saturday afternoon?', 'A place', 'leisure'],

  // On your own: what you do when nobody is watching, so it isn't seen every day.
  ['habits', 'What’s the first thing you do when you have home to yourself?', 'A thing', 'solitude'],
  ['habits', 'What do you always pack, even for one night away?', 'A thing', 'packing'],
  ['habits', 'Which chore would you pay anything never to do again?', 'A chore', 'chores'],
  ['habits', 'Which chore do you secretly not mind?', 'A chore', 'chores'],
  ['habits', 'Which stranger behavior in public irritates you most?', 'A behavior', 'peeves'],
  ['habits', 'What’s your go-to excuse to leave a party early?', 'An excuse', 'social'],
  ['habits', 'Which word or phrase do you catch yourself overusing?', 'A word or phrase', 'speech'],
  ['habits', 'Which emoji do you send the most?', 'An emoji', 'phone'],
  ['habits', 'Which app do you open when you’re bored?', 'An app', 'phone'],
  ['habits', 'Which small purchase made your life noticeably better?', 'A thing', 'stuff'],
  ['habits', 'What’s the oldest thing you still use every week?', 'An object', 'stuff'],
  ['habits', 'What do people ask you for help with most?', 'A thing', 'help'],
  ['habits', 'Which little ritual or superstition do you keep?', 'A ritual', 'ritual'],
  ['habits', 'What do you do to calm down before something big?', 'A habit', 'nerves'],
  ['habits', 'Which song do you play to get yourself going?', 'A song', 'music'],

  // Inner world: love-map questions (people, joys, growth, light worries), all safe to miss.
  ['inner', 'What’s the biggest thing on your to-do list this week?', 'A task', 'week'],
  ['inner', 'Which recent win are you proudest of?', 'A win', 'pride'],
  ['inner', 'Apart from {p}, who knows you best?', 'A person', 'people'],
  ['inner', 'Which friend do you wish you saw more often?', 'A person', 'people'],
  ['inner', 'Whose advice do you still hear in your head?', 'A person', 'people'],
  ['inner', 'Who shaped you the most, apart from your parents?', 'A person', 'people'],
  ['inner', 'What small thing instantly makes your day better?', 'A thing', 'joy'],
  ['inner', 'What helps you most after a hard day?', 'A thing', 'comfort'],
  ['inner', 'What would you love to get better at this year?', 'A skill', 'growth'],
  ['inner', 'Which fictional character do you most see yourself in?', 'A character', 'fiction'],
  ['inner', 'Which fear would you call silly, but still have?', 'A fear', 'fear'],
  ['inner', 'Which book, film or talk changed how you think?', 'A title', 'books'],
  ['inner', 'Which popular thing do you quietly not get?', 'A thing', 'opinions'],
  ['inner', 'At what age did you feel most like yourself?', 'An age', 'identity'],
  ['inner', 'What are you most looking forward to in the next month?', 'An event', 'future'],

  // Dreams: narrow hypotheticals with an answer ready in ten seconds.
  ['dreams', 'Which skill would you master overnight if you could?', 'A skill', 'skills'],
  ['dreams', 'With a free year and enough money, what would you do with it?', 'An activity', 'year'],
  ['dreams', 'Which job would you try for one month, just for fun?', 'A job', 'work'],
  ['dreams', 'Which animal would you adopt tomorrow if there were no downside?', 'An animal', 'pets'],
  ['dreams', 'Which language would you love to speak fluently?', 'A language', 'languages'],
  ['dreams', 'Where would you like to live at seventy?', 'A place', 'later'],
  ['dreams', 'Which city would you fly to this weekend if the ticket were free?', 'A city', 'travel'],
  ['dreams', 'Where would you go on your dream vacation?', 'A place', 'travel'],
  ['dreams', 'Which competition would you secretly love to enter?', 'A competition', 'games'],
  ['dreams', 'What would you do with an extra hour every day?', 'An activity', 'time'],
  ['dreams', 'Which concert, past or present, would you travel in time to see?', 'A concert', 'music'],
  ['dreams', 'You get $100,000 you can only spend on fun. What do you buy?', 'A thing', 'money'],
  ['dreams', 'Which TV show would you love to be a contestant on?', 'A show', 'screen'],
  ['dreams', 'If talent were free, which sport would you go pro in?', 'A sport', 'sport'],
  ['dreams', 'Which historical figure would you want to have dinner with?', 'A person', 'people'],

  // The two of you: sweet, specific, and nothing a partner would be blamed for missing.
  ['us', 'Which day with {p} would you relive first?', 'A day', 'memory'],
  ['us', 'What’s the first thing you remember {p} saying to you?', 'A phrase', 'firsts'],
  ['us', 'Which moment made you realize you really liked {p}?', 'A moment', 'firsts'],
  ['us', 'Which of {p}’s habits secretly charms you?', 'A habit', 'charm'],
  ['us', 'Which of {p}’s talents do you brag about?', 'A talent', 'talent'],
  ['us', 'Which of {p}’s stories do you love hearing again?', 'A story', 'stories'],
  ['us', 'Which word would you use to describe {p} to a stranger?', 'A word', 'describe'],
  ['us', 'Which song makes you think of the two of you?', 'A song', 'music'],
  ['us', 'Which inside joke between you makes you laugh most?', 'A joke', 'humor'],
  ['us', 'What’s the best meal you’ve had together?', 'A meal', 'food'],
  ['us', 'Which movie do the two of you quote at each other?', 'A movie', 'screen'],
  ['us', 'Which fictional couple are the two of you most like?', 'A couple', 'fiction'],
  ['us', 'Which place would you take {p} back to tomorrow?', 'A place', 'travel'],
  ['us', 'Which photo of the two of you would you frame?', 'A photo', 'photo'],
  ['us', 'What would you like to try together this year?', 'An activity', 'future'],
];

const counters: Record<string, number> = {};
export const QUESTIONS: Question[] = bank.map(([slot, q, kind, theme]) => {
  counters[slot] = (counters[slot] ?? 0) + 1;
  return { id: `${slot}-${String(counters[slot]).padStart(2, '0')}`, slot, q, kind, theme };
});

export const QUESTION_BY_ID = new Map(QUESTIONS.map((x) => [x.id, x]));

/** The question as it is put to someone whose partner is `partner`. */
export function phrase(q: Question, partner: string): string {
  return q.q.replaceAll('{p}', partner);
}

/**
 * One question per slot, in slot order. Skips questions this couple has played
 * (`used`, starting over when a slot runs dry) and themes already in this round.
 */
export function pickRound(used: Set<string>, rand: () => number = Math.random): string[] {
  const themes = new Set<string>();
  return SLOTS.map(({ slot }) => {
    const all = QUESTIONS.filter((x) => x.slot === slot);
    const fresh = all.filter((x) => !used.has(x.id));
    const pools = [fresh.filter((x) => !themes.has(x.theme)), all.filter((x) => !themes.has(x.theme)), fresh, all];
    const pool = pools.find((p) => p.length)!;
    const q = pool[Math.floor(rand() * pool.length)];
    themes.add(q.theme);
    return q.id;
  });
}
