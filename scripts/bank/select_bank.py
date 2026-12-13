"""Pick the final bank from candidates-scored.json (step 5 of docs/QUESTIONS.md).

Usage: python3 -I scripts/bank/select_bank.py <pipeline dir> [per_slot]

Rules, in order:
  1. Gate: passed the rubric gate (A>=1, F=2, G>=1, total>=10) and was simulated
     on at least 6 answer/guess pairs.
  2. Dixit filter: retire if simulated couples got it "same" too often (>=0.75, too
     easy, free points) or "far" too often (>=0.5, a blind guess), or if answerers
     often had no real answer (low confidence in 3 of 8 plays or more). With only 8
     plays per question these are coarse, so they catch extremes only.
  3. Rank: rubric total, plus a bonus for a mean score near the middle of the scale
     (where guessing is a real challenge), minus a penalty for low confidence.
  4. Variety: at most 3 questions per theme in a slot, and no near-duplicate wording.
Writes bank-selected.json and bank-rejected.json with the reason for each.
"""
import json
import re
import sys
from pathlib import Path

OUT = Path(sys.argv[1])
MIN_PLAYS = int(__import__('os').environ.get('MIN_PLAYS', '6'))
PER_SLOT = int(sys.argv[2]) if len(sys.argv) > 2 else 18
SLOTS = ['tastes', 'childhood', 'places', 'ways', 'people', 'dreams', 'us']

rows = json.loads((OUT / 'candidates-scored.json').read_text())


def gate(r):
    rb = r['rubric']
    return rb['A'] >= 1 and rb['F'] == 2 and rb['G'] >= 1 and r['rubric_total'] >= 10


def words(q):
    return set(re.findall(r'[a-z]{4,}', q.lower())) - {'what', 'which', 'your', 'when', 'have', 'would', 'with', 'that', 'there', 'they', 'from', 'were', 'most', 'does', 'just'}


def rank(r):
    mid = 1 - abs(r['sim_mean'] - 55) / 55
    return r['rubric_total'] + 4 * mid - 6 * r['sim_lowconf'] + (0.5 if r['src'] == 'hand' else 0)


picked, rejected = [], []
for slot in SLOTS:
    cands = []
    for r in rows:
        if r['slot'] != slot:
            continue
        why = None
        if not gate(r):
            why = f'rubric gate ({r["rubric_total"]}/14; {r.get("fix", "")})'
        elif r.get('sim_n', 0) < MIN_PLAYS:
            why = 'too few simulated plays'
        elif r['sim_same'] >= 0.75:
            why = f'too easy: same {r["sim_same"]}'
        elif r['sim_far'] >= 0.5:
            why = f'blind guess: far {r["sim_far"]}'
        elif r['sim_lowconf'] >= 0.375:
            why = f'often no real answer: low confidence {r["sim_lowconf"]}'
        if why:
            rejected.append({**r, 'reason': why})
        else:
            cands.append(r)
    cands.sort(key=rank, reverse=True)
    chosen, themes = [], {}
    for r in cands:
        if len(chosen) >= PER_SLOT:
            rejected.append({**r, 'reason': 'slot full (ranked lower)'})
            continue
        if themes.get(r['theme'], 0) >= 3:
            rejected.append({**r, 'reason': f'theme {r["theme"]} already 3 times'})
            continue
        dup = next((c for c in chosen if len(words(c['q']) & words(r['q'])) >= max(2, 0.6 * min(len(words(c['q'])), len(words(r['q']))))), None)
        if dup:
            rejected.append({**r, 'reason': f'near-duplicate of {dup["id"]}'})
            continue
        chosen.append(r)
        themes[r['theme']] = themes.get(r['theme'], 0) + 1
    picked += chosen
    print(f'{slot:10} candidates {len(cands):3}  picked {len(chosen)}')

(OUT / 'bank-selected.json').write_text(json.dumps(picked, indent=1, ensure_ascii=False))
(OUT / 'bank-rejected.json').write_text(json.dumps(rejected, indent=1, ensure_ascii=False))
print('picked', len(picked), 'rejected', len(rejected))
