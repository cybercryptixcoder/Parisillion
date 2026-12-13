"""Write the picked bank into src/shared/questions.ts between BANK:START and BANK:END.

Usage: python3 -I scripts/bank/emit_bank.py <pipeline dir> [edits.json]

edits.json (optional) holds hand edits applied on top of the pick, each recorded
in docs/QUESTIONS.md: {"drop": [ids], "reword": {id: "new wording"}, "kind": {id: "A thing"}}.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(sys.argv[1])
SLOTS = ['tastes', 'childhood', 'places', 'ways', 'people', 'dreams', 'us']
picked = json.loads((OUT / 'bank-selected.json').read_text())
edits = json.loads(Path(sys.argv[2]).read_text()) if len(sys.argv) > 2 else {}
drop = set(edits.get('drop', []))
reword = edits.get('reword', {})
kinds = edits.get('kind', {})


# Themes come from three sources with different words for the same thing. A round
# never repeats a theme, so merge the ones that would feel like a repeat.
THEME_MAP = {
    'foodchange': 'food', 'cuisine': 'food', 'homefood': 'food', 'sauce': 'food', 'sweet': 'food',
    'snack': 'food', 'takeaway': 'food', 'cooking': 'food',
    'screens': 'screen', 'tv': 'screen', 'film': 'screen',
    'book': 'books', 'pet': 'pets', 'trip': 'travel', 'hometown': 'home',
}


def lit(s):
    return "'" + s.replace('\\', '\\\\').replace("'", '’') + "'"


lines = ['const bank: [Slot, string, string, string][] = [']
final = []
for slot in SLOTS:
    rows = [r for r in picked if r['slot'] == slot and r['id'] not in drop]
    lines.append(f'  // {slot}')
    for r in rows:
        q = reword.get(r['id'], r['q']).replace("'", '’')
        kind = kinds.get(r['id'], r['kind'])
        theme = THEME_MAP.get(r['theme'], r['theme'])
        lines.append(f'  [{lit(slot)}, {lit(q)}, {lit(kind)}, {lit(theme)}],')
        final.append({'slot': slot, 'q': q, 'kind': kind, 'theme': theme, 'from': r['id'], 'src': r['src'],
                      'rubric': r['rubric_total'], 'sim_same': r['sim_same'], 'sim_far': r['sim_far'], 'sim_mean': r['sim_mean']})
lines.append('];')

p = ROOT / 'src/shared/questions.ts'
s = p.read_text()
a, b = s.index('// BANK:START\n') + len('// BANK:START\n'), s.index('// BANK:END')
p.write_text(s[:a] + '\n'.join(lines) + '\n' + s[b:])
(OUT / 'bank-final.json').write_text(json.dumps(final, indent=1, ensure_ascii=False))
print('wrote', len(final), 'questions')
