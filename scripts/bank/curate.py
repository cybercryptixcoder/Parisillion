"""The question curation pipeline (docs/QUESTIONS.md, "Method").

Stages, each cached to OUT/<stage>.json so a rerun picks up where it stopped:
  pool      hand-written candidates + the previous bank + LLM brainstorm
  rubric    an LLM curator scores every candidate on the seven criteria
  sim       simulated couples answer and guess every surviving candidate; the real judge scores
  report    merges everything into candidates-scored.json and a markdown table

Run:  LUMINAL_API_KEY=... python3 -I scripts/bank/curate.py OUT_DIR [stage ...]
The key is read from the environment only and never written anywhere.
"""
import json, os, re, sys, random, concurrent.futures as cf
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import luminal  # noqa: E402
from candidates import HAND  # noqa: E402

ROOT = HERE.parent.parent
OUT = Path(sys.argv[1]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
STAGES = sys.argv[2:] or ['pool', 'rubric', 'sim', 'report']
SLOTS = ['tastes', 'childhood', 'places', 'ways', 'people', 'dreams', 'us']
OLD_SLOT = {'habits': 'ways', 'inner': 'ways'}
random.seed(7)


def ask_json(system, user, max_tokens=4000, effort='none', temperature=0.4):
    for attempt in range(3):
        r = luminal.complete({
            'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': user}],
            'max_tokens': max_tokens, 'temperature': temperature,
            'response_format': {'type': 'json_object'},
        }, effort=effort)
        text = r['choices'][0]['message']['content']
        m = re.search(r'\{[\s\S]*\}', text)
        try:
            return json.loads(m.group(0)), r.get('usage') or {}
        except Exception:
            if attempt == 2:
                raise
    raise RuntimeError('unreachable')


def save(name, data):
    (OUT / f'{name}.json').write_text(json.dumps(data, indent=1, ensure_ascii=False))


def load(name):
    p = OUT / f'{name}.json'
    return json.loads(p.read_text()) if p.exists() else None


def pmap(fn, items, workers=4):
    with cf.ThreadPoolExecutor(workers) as ex:
        return list(ex.map(fn, items))


# ---------------------------------------------------------------- pool

RULES = """A good Parisillion question:
- has one real, specific answer the person can give in under ten seconds (no "what would you put in a time capsule");
- asks about past behaviour, observable habits or a named thing (a place, dish, song, person, number), not vague inner states;
- is something a partner could know but often won't for sure: partners probably differ on it, so they can't just guess their own answer;
- has an obvious way to be "close" (same place, same kind of dish, a near number) so a near miss is visible;
- invites a little story when the answer is revealed;
- is kind and safe: never rates the relationship, no trauma, no shaming, works for couples who live together or apart, any culture, any gender;
- has exactly one reading and is under 90 characters. {p} stands for the partner's name."""


def stage_pool():
    pool = []
    for slot, q, kind, theme in HAND:
        pool.append({'slot': slot, 'q': q, 'kind': kind, 'theme': theme, 'src': 'hand'})
    src = (ROOT / 'src/shared/questions-retired.ts').read_text()  # the previous (v2) bank
    for slot, q, kind, theme in re.findall(r"\[\s*'(\w+)',\s*'((?:[^'\\]|\\.)*)',\s*'((?:[^'\\]|\\.)*)',\s*'(\w+)'\s*\]", src):
        pool.append({'slot': OLD_SLOT.get(slot, slot), 'q': q.replace("\\'", "'"), 'kind': kind, 'theme': theme, 'src': 'v2', 'old_slot': slot})

    names = {'tastes': 'Tastes (food, drink, music, screens)', 'childhood': 'Growing up (concrete childhood specifics)',
             'places': 'Places (cities, spots, trips)', 'ways': 'Your ways (routines, habits, what you do when X happens; numbers and times welcome)',
             'people': 'People (friends, family, mentors, famous people; names)', 'dreams': 'Dreams (concrete wants: a trip, a skill, a purchase)',
             'us': 'The two of you (shared history and how you see each other; never rating the relationship)'}

    def brainstorm(slot):
        existing = '\n'.join(f'- {c["q"]}' for c in pool if c['slot'] == slot)
        data, _ = ask_json(
            'You write questions for a couples guessing game. Reply with JSON only.',
            f"{RULES}\n\nSlot: {names[slot]}\n\nAlready written for this slot (don't repeat or rephrase these):\n{existing}\n\n"
            'Write 12 new questions for this slot that meet every rule, each with the kind of answer (2-4 words, like "A dish" or "An age") '
            'and a one-word theme. JSON: {"questions": [{"q": "...", "kind": "...", "theme": "..."}]}',
            temperature=0.9)
        return [{'slot': slot, 'q': x['q'].strip(), 'kind': x['kind'].strip(), 'theme': x.get('theme', 'misc').strip().lower(), 'src': 'llm'}
                for x in data.get('questions', []) if x.get('q')]

    for batch in pmap(brainstorm, SLOTS):
        pool.extend(batch)
    seen, out = set(), []
    for c in pool:
        k = re.sub(r'[^a-z]', '', c['q'].lower())
        if k in seen:
            continue
        seen.add(k)
        c['id'] = f'c{len(out):03d}'
        out.append(c)
    save('pool', out)
    print('pool', len(out), {s: sum(c['src'] == s for c in out) for s in ('hand', 'v2', 'llm')})


# ---------------------------------------------------------------- rubric

RUBRIC = """Score a candidate question for Parisillion, a couples guessing game: one partner answers about themselves in a few words, the other guesses, an AI judge scores closeness.

Score each criterion 0, 1 or 2:
A answerable: the person has one real, stable answer and can give it in under 10 seconds (2) / they'd have to invent or think hard (1) / most people have no answer (0).
B specific: asks for a named, concrete thing or past behaviour (2) / somewhat concrete (1) / vague, abstract or inner-state (0).
C challenge: a partner has some basis to guess but often won't know for sure, and partners likely differ (2) / either too obvious or a blind guess (1) / almost always obvious or almost never knowable (0).
D judgeable: near misses are easy to see: bounded answer space with a clear axis (place, kind, number, person) (2) / possible but fuzzy (1) / closeness is meaningless (0).
E revealing: the answer invites a small story or teaches the partner something they'd value (2) / a little (1) / trivia (0).
F kind: safe for any couple, any culture, any gender, living together or apart; never rates the relationship; no trauma or shame (2) / mostly (1) / risky (0).
G clear: exactly one reading, plain words, under 90 characters (2) / slightly ambiguous or wordy (1) / ambiguous (0).

Be strict. Reply with JSON only."""


def stage_rubric():
    pool = load('pool')
    done = {r['id']: r for r in (load('rubric') or [])}
    todo = [c for c in pool if c['id'] not in done]
    batches = [todo[i:i + 12] for i in range(0, len(todo), 12)]

    def score(batch):
        listing = '\n'.join(f'{c["id"]}: {c["q"]}  (answer kind: {c["kind"]})' for c in batch)
        data, _ = ask_json(RUBRIC, f'Candidates:\n{listing}\n\nJSON: {{"scores": [{{"id": "c000", "A": 2, "B": 2, "C": 1, "D": 2, "E": 1, "F": 2, "G": 2, "fix": "one short note on the main weakness, or empty"}}]}}',
                           temperature=0.1, max_tokens=3000)
        return data.get('scores', [])

    for scores in pmap(score, batches):
        for s in scores:
            if s.get('id') in {c['id'] for c in pool}:
                done[s['id']] = s
    save('rubric', list(done.values()))
    print('rubric', len(done), 'of', len(pool))


# ---------------------------------------------------------------- simulation

COUPLES_BRIEF = [
    'Long-distance couple: he is a computer science grad student in State College, Pennsylvania; she is a UX designer in Bangalore. Both grew up in Bangalore, met at a college fest in 2019.',
    'Two women in their thirties living together in Manchester, UK: one a nurse who grew up in Lagos, Nigeria; one a secondary-school music teacher from Leeds. Together 6 years.',
    'Married couple in their fifties in Columbus, Ohio, together 28 years, two grown kids: she is an accountant from rural Kentucky, he is a high-school football coach from Cleveland.',
    'Couple in their mid-twenties in Berlin, together 2 years, same flat: he is a Brazilian barista from Recife, she is a German PhD student in marine biology from Hamburg.',
]


def stage_sim():
    rub = {r['id']: r for r in load('rubric')}
    pool = load('pool')

    def total(c):
        r = rub.get(c['id'], {})
        return sum(int(r.get(k, 0)) for k in 'ABCDEFG')

    def gate(c):
        r = rub.get(c['id'], {})
        return int(r.get('A', 0)) >= 1 and int(r.get('F', 0)) == 2 and int(r.get('G', 0)) >= 1 and total(c) >= 10

    survivors = [c for c in pool if gate(c)]
    print('simulating', len(survivors), 'of', len(pool))

    couples = load('couples')
    if not couples:
        def make(brief):
            data, _ = ask_json(
                'You create realistic, specific, non-stereotyped people for testing a couples game. Reply with JSON only.',
                f'{brief}\n\nInvent this couple in rich, specific detail. For each partner: a first name, and a profile of about 250 words '
                'covering childhood (street, school, friends, food, shows, pets), family and friends with names, places, routines and habits, '
                'tastes (food, music, films, apps), work, dreams, and their shared history. Then, for each partner, "knows": about 150 words on what '
                'their partner knows about them: most everyday things and the big story, but blind spots on childhood details and private habits, '
                'and one or two mistaken beliefs. Then a "map" as the couple would fill it in the game: for each partner grew, home, people, roots, '
                'days (short phrases), and for the couple met, places, setup.\n'
                'JSON: {"names": ["A", "B"], "profiles": ["...", "..."], "knows": ["what B knows about A", "what A knows about B"], '
                '"map": {"0": {"grew": "", "home": "", "people": "", "roots": "", "days": ""}, "1": {...}, "us": {"met": "", "places": "", "setup": ""}}}',
                temperature=0.8, max_tokens=5000)
            return data
        couples = pmap(make, COUPLES_BRIEF)
        save('couples', couples)

    judge_src = (ROOT / 'server/judge.ts').read_text()
    system = re.search(r'export const SYSTEM = `([\s\S]*?)`;', judge_src).group(1)
    sim = {(r['cid'], r['couple'], r['who']): r for r in (load('sim') or [])}

    def phrase(q, partner):
        return q.replace('{p}', partner)

    def answers_for(ci, who):
        c = couples[ci]
        me, them = c['names'][who], c['names'][1 - who]
        todo = [x for x in survivors if (x['id'], ci, who) not in sim]
        out = {}
        for i in range(0, len(todo), 25):
            chunk = todo[i:i + 25]
            listing = '\n'.join(f'{x["id"]}: {phrase(x["q"], them)} ({x["kind"]})' for x in chunk)
            a, _ = ask_json(
                f'You are {me}. Answer as yourself, honestly and specifically, in at most 8 words each, the way you would type into a game. '
                'Stay consistent with your profile; invent specific details where it is silent. If a question has no real answer for you, give your best one and mark confidence 1.',
                f'Your profile:\n{c["profiles"][who]}\n\nQuestions:\n{listing}\n\nJSON: {{"answers": {{"c000": {{"a": "...", "conf": 1-3}}}}}}',
                temperature=0.7, max_tokens=3000)
            listing_g = '\n'.join(f'{x["id"]}: {phrase(x["q"], me)} ({x["kind"]})' for x in chunk)
            g, _ = ask_json(
                f'You are {them}, playing a guessing game with your partner {me}. Guess what {me} answered, in at most 8 words each. '
                'You only know what is written below; reason from it, but never say "idk".',
                f'What you know about {me}:\n{c["knows"][who]}\n\nWhat the two of you wrote in the game:\n{json.dumps(c["map"], ensure_ascii=False)}\n\n'
                f'The questions {me} answered:\n{listing_g}\n\nJSON: {{"guesses": {{"c000": "..."}}}}',
                temperature=0.7, max_tokens=2500)
            for x in chunk:
                ans = (a.get('answers') or {}).get(x['id']) or {}
                out[x['id']] = {'a': str(ans.get('a', '')).strip(), 'conf': ans.get('conf'), 'g': str((g.get('guesses') or {}).get(x['id'], '')).strip()}
        return ci, who, out

    jobs = [(ci, who) for ci in range(len(couples)) for who in (0, 1)]
    ag = pmap(lambda j: answers_for(*j), jobs, workers=4)

    def ctx(c):
        lines = []
        labels = {'grew': 'where they grew up', 'home': 'where they live now', 'people': 'who matters most to them',
                  'roots': 'languages and food they grew up with', 'days': 'what fills their days'}
        for w in ('0', '1'):
            for k, lab in labels.items():
                v = (c['map'].get(w) or {}).get(k)
                if v:
                    lines.append(f'- {c["names"][int(w)]}, {lab}: {json.dumps(v, ensure_ascii=False)}')
        for k, lab in {'met': 'where and how they met', 'places': 'places that are theirs as a couple', 'setup': 'how they live right now'}.items():
            v = (c['map'].get('us') or {}).get(k)
            if v:
                lines.append(f'- The two of them, {lab}: {json.dumps(v, ensure_ascii=False)}')
        return '\n'.join(lines)

    def judge(item):
        ci, who, x, r = item
        c = couples[ci]
        me, them = c['names'][who], c['names'][1 - who]
        user = '\n'.join([f'Answerer: {me}', f'Guesser: {them}', f'About this couple:\n{ctx(c)}',
                          f'Question put to {me}: {json.dumps(phrase(x["q"], them), ensure_ascii=False)}',
                          f'Kind of answer asked for: {json.dumps(x["kind"], ensure_ascii=False)}',
                          f"{me}'s answer: {json.dumps(r['a'], ensure_ascii=False)}",
                          f"{them}'s guess: {json.dumps(r['g'], ensure_ascii=False)}",
                          f'Write the note to {them} as "you", and call {me} by name.'])
        try:
            v, _ = ask_json(system, user, max_tokens=200, temperature=0.2)
            tier = str(v.get('tier', '')).lower()
        except Exception as e:
            tier = 'error'
        return {'cid': x['id'], 'couple': ci, 'who': who, 'a': r['a'], 'conf': r['conf'], 'g': r['g'], 'tier': tier}

    items = []
    for ci, who, out in ag:
        for x in survivors:
            if (x['id'], ci, who) in sim or x['id'] not in out:
                continue
            items.append((ci, who, x, out[x['id']]))
    print('judging', len(items))
    for i in range(0, len(items), 80):
        for res in pmap(judge, items[i:i + 80], workers=5):
            sim[(res['cid'], res['couple'], res['who'])] = res
        save('sim', list(sim.values()))
        print('  judged', min(i + 80, len(items)), 'of', len(items), flush=True)


# ---------------------------------------------------------------- report

POINTS = {'same': 100, 'close': 85, 'warm': 60, 'lukewarm': 30, 'far': 10}


def stage_report():
    pool, rub, sim = load('pool'), {r['id']: r for r in load('rubric')}, load('sim') or []
    by = {}
    for s in sim:
        by.setdefault(s['cid'], []).append(s)
    rows = []
    for c in pool:
        r = rub.get(c['id'], {})
        ss = [s for s in by.get(c['id'], []) if s['tier'] in POINTS]
        n = len(ss)
        row = dict(c)
        row['rubric'] = {k: int(r.get(k, 0)) for k in 'ABCDEFG'}
        row['rubric_total'] = sum(row['rubric'].values())
        row['fix'] = r.get('fix', '')
        if n:
            row['sim_n'] = n
            row['sim_same'] = round(sum(s['tier'] == 'same' for s in ss) / n, 2)
            row['sim_far'] = round(sum(s['tier'] == 'far' for s in ss) / n, 2)
            row['sim_mean'] = round(sum(POINTS[s['tier']] for s in ss) / n)
            row['sim_lowconf'] = round(sum((s.get('conf') or 3) <= 1 for s in ss) / n, 2)
            row['sim_examples'] = [f'{s["a"]} / {s["g"]} -> {s["tier"]}' for s in ss[:4]]
        rows.append(row)
    save('candidates-scored', rows)
    lines = ['| id | src | slot | question | rubric | same | far | mean | lowconf |', '|---|---|---|---|---|---|---|---|---|']
    for r in sorted(rows, key=lambda r: (SLOTS.index(r['slot']) if r['slot'] in SLOTS else 9, -(r.get('sim_mean') or 0))):
        lines.append(f'| {r["id"]} | {r["src"]} | {r["slot"]} | {r["q"]} | {r["rubric_total"]} | {r.get("sim_same", "")} | {r.get("sim_far", "")} | {r.get("sim_mean", "")} | {r.get("sim_lowconf", "")} |')
    (OUT / 'candidates-scored.md').write_text('\n'.join(lines) + '\n')
    print('report', len(rows))


for st in STAGES:
    {'pool': stage_pool, 'rubric': stage_rubric, 'sim': stage_sim, 'report': stage_report}[st]()
