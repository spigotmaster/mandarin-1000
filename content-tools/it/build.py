"""Builds the Italian course: python3 content-tools/it/build.py [path/to/ItalianLearn/data/deck.json]

With the old Parole deck, also refreshes the map from its card codes to this app's words.
"""
import html, json, re, sys, unicodedata
from pathlib import Path

HERE = Path(__file__).parent
OUT = HERE.parent.parent / 'src' / 'content' / 'it'
# Permanent ids. Add new words at the end of a pack, never in the middle.
BASE = {'transport': 1000, 'hotel': 2000, 'food': 3000, 'shopping': 4000, 'directions': 5000, 'health': 6000, 'core': 10000}
SIZE = {'core': 700}
ARTICLE = re.compile(r"^(?:(il|lo|la|i|gli|le) |(l'))(.+)$")
problems = []
bare = lambda s: re.sub(r'[^a-z0-9]', '', ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if not unicodedata.combining(c)))

def rows(*names):
    pack = None
    for name in names:
        for line in (HERE / name).read_text(encoding='utf-8').splitlines():
            if not line.strip() or line.startswith('#'): continue
            if line.startswith('@'): pack = line[1:]
            else: yield pack, [x.strip() for x in line.split('|')]

words, count, seen, meant = [], {}, {}, {}
for pack, r in rows('words.txt'):
    if len(r) != 4: problems.append(f'wrong number of fields: {r}'); continue
    head, en, s, sen = r
    count[pack] = count.get(pack, 0) + 1
    g = re.search(r' \((m|f)\)$', head)
    shown = head[:g.start()] if g else head
    m = ARTICLE.match(shown)
    # Set phrases such as "le scale" are nouns; "a destra" and "in orario" have no article.
    art, text = ((m[1] or m[2]), m[3]) if m else (None, shown)
    if art == "l'" and not g: problems.append(f'{head}: needs (m) or (f)')
    if not re.search(rf'(?<!\w){re.escape(text)}(?!\w)', s, re.I): problems.append(f'{text}: not in "{s}"')
    if bare(text) in seen: problems.append(f'{text}: repeated')
    if en in meant: problems.append(f'same meaning: {text} and {meant[en]} ({en})')
    seen[bare(text)] = text; meant[en] = text
    words.append(dict(id=BASE[pack] + count[pack], simplified=text, traditional=text, pinyin=(shown + (f' ({g[1]})' if g else '')) if art else '',
        pinyinPlain=bare(text), syllables=[], article=art, meaning=en, measureWord=None,
        source='core' if pack == 'core' else 'travel', pack=pack, sentence=dict(zh=s, pinyin='', en=sen)))
for p in BASE:
    if count.get(p) != SIZE.get(p, 50): problems.append(f'{p}: {count.get(p)} words, expected {SIZE.get(p, 50)}')

by, questions, qn = {w['simplified']: w for w in words}, [], {}
for pack, r in rows('questions.txt'):
    if len(r) != 5: problems.append(f'wrong number of fields: {r}'); continue
    qn[pack] = qn.get(pack, 0) + 1; fills = []
    for f in r[2].split(';'):
        key, text, en = f.split('=')
        if key in by: fills.append(dict(wordId=by[key]['id'], text=text, en=en))
        else: problems.append(f'question fill not in word list: {key}')
    questions.append(dict(id=BASE[pack] + qn[pack], pack=pack, situation=r[1], patternZh=r[0], patternPinyin='', fills=fills, reply=dict(zh=r[3], en=r[4])))
for p in BASE:
    if p != 'core' and qn.get(p) != 10: problems.append(f'{p}: {qn.get(p)} questions, expected 10')

files = {'words': words, 'questions': questions}
if len(sys.argv) > 1:
    deck = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    clean = lambda s: html.unescape(re.sub(r'<[^>]+>', ' ', s)).strip()
    index = {}
    for w in words: index.setdefault(w['pinyinPlain'], w['id'])
    # The same spelling with another meaning: these old cards don't match our entry.
    skip = {('potere', 'power'), ('dovere', 'duty'), ('piacere', 'pleasure'), ('resto', 'rest'), ('primo', 'first'), ('messa', 'mass'), ('si', 'Yes'), ('li', 'there'), ('la', 'there'),
            ('ne', 'neither'), ('piano', 'plan'), ('e', 'is'), ('se', 'self'), ('vivo', 'I live'), ('costa', 'it costs')}
    link, left = {}, []
    for n in deck['notes']:
        t, e = clean(n['f'][0]), clean(n['f'][1])
        i = index.get(bare(t))
        if i and (t.lower(), e) not in skip: link[n['g']] = i
        else: left.append(t)
    files['parole'] = link
    print(f'Parole: {len(link)} of {len(deck["notes"])} old notes match; not included: {" ".join(left)}')
if problems: print('\nSTOPPED:\n' + '\n'.join(problems)); sys.exit(1)
OUT.mkdir(parents=True, exist_ok=True)
for name, data in files.items():
    (OUT / f'{name}.json').write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
print(f'OK: {len(words)} words, {len(questions)} questions')
