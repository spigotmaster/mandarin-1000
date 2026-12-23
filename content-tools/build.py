"""Turns words.txt and questions.txt into the JSON the app uses, and stops if anything is wrong.

pip install pycccedict pypinyin
python3 content-tools/build.py
"""
import json, re, sys, unicodedata
from pathlib import Path
from pycccedict.cccedict import CcCedict
from pypinyin import lazy_pinyin, Style

HERE = Path(__file__).parent
OUT = HERE.parent / 'src' / 'content'
# Permanent ids. Never renumber: saved progress points at them. Add new words at the end of a pack.
BASE = {'transport': 1000, 'food': 2000}
PACK_SIZE = 50
problems, notes = [], []

entries = {}
for e in CcCedict().get_entries():
    entries.setdefault(e['simplified'], []).append(e)

TRADITIONAL = {'检票口': '檢票口', '二等座': '二等座', '下一站': '下一站'}  # not in the dictionary

TONES = {'\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4}

def plain(p):
    """dìtiězhàn -> ditiezhan, with ü kept as v"""
    p = unicodedata.normalize('NFD', p.lower()).replace('u\u0308', 'v')
    p = re.sub(r'u([\u0300-\u036f])\u0308', r'v\1', p)
    return re.sub(r'[^a-z]', '', p)

def tones(p):
    return [TONES[c] for c in unicodedata.normalize('NFD', p) if c in TONES]

def rows(name):
    pack = None
    for line in (HERE / name).read_text(encoding='utf-8').splitlines():
        if not line.strip() or line.startswith('#'): continue
        if line.startswith('@'): pack = line[1:]; continue
        yield pack, line.split('|')

words, count = [], {}
for pack, r in rows('words.txt'):
    if len(r) != 7: problems.append(f'wrong number of fields: {r}'); continue
    zh, py, en, mw, szh, spy, sen = [x.strip() for x in r]
    count[pack] = count.get(pack, 0) + 1
    if not all([zh, py, en, szh, spy, sen]): problems.append(f'{zh}: empty field')
    if zh not in szh: problems.append(f'{zh}: not in its sentence')
    if plain(py) not in plain(spy): problems.append(f'{zh}: pinyin not in its sentence pinyin')
    if any(w['simplified'] == zh and w['pinyin'] == py for w in words): problems.append(f'{zh}: repeated')
    syll = lazy_pinyin(zh, style=Style.TONE3, neutral_tone_with_five=True)
    match = next((e for e in entries.get(zh, []) if
        re.sub(r'[^a-z]', '', e['pinyin'].lower().replace('u:', 'v')) == plain(py)
        and [int(t) for t in re.findall(r'[1-4]', e['pinyin'])] == tones(py)), None)
    if match:
        syll = [s.lower().replace('u:', 'v') for s in match['pinyin'].split()]
        trad = match['traditional']
    else:
        notes.append(f"{zh} {py}: dictionary has {[e['pinyin'] for e in entries.get(zh, [])] or 'no entry'}; pypinyin {syll}")
        trad = TRADITIONAL.get(zh)
        if not trad: problems.append(f'{zh}: add its traditional form to TRADITIONAL')
    auto = lazy_pinyin(szh, style=Style.TONE)
    if plain(''.join(auto)) != plain(spy) or tones(' '.join(auto)) != tones(spy):
        notes.append(f"check: {szh}  mine: {spy}  auto: {' '.join(auto)}")
    words.append(dict(id=BASE[pack] + count[pack], simplified=zh, traditional=trad, pinyin=py, pinyinPlain=plain(py),
        syllables=syll, meaning=en, measureWord=mw or None, source='travel', pack=pack,
        sentence=dict(zh=szh, pinyin=spy, en=sen)))

for pack in BASE:
    if count.get(pack) != PACK_SIZE: problems.append(f'{pack}: {count.get(pack)} words, expected {PACK_SIZE}')
meanings = {}
for w in words:
    if w['meaning'] in meanings: problems.append(f"same meaning: {w['simplified']} and {meanings[w['meaning']]}")
    meanings[w['meaning']] = w['simplified']

byzh = {w['simplified']: w for w in words}
questions, qn = [], {}
for pack, r in rows('questions.txt'):
    if len(r) != 6: problems.append(f'wrong number of fields: {r}'); continue
    pat, py, sit, fills, rzh, ren = [x.strip() for x in r]
    qn[pack] = qn.get(pack, 0) + 1
    fl = []
    for f in fills.split(';'):
        zh, en = f.split('=')
        if zh not in byzh: problems.append(f'question fill not in word list: {zh}'); continue
        fl.append(dict(wordId=byzh[zh]['id'], en=en))
    questions.append(dict(id=BASE[pack] + qn[pack], pack=pack, situation=sit, patternZh=pat, patternPinyin=py,
        fills=fl, reply=dict(zh=rzh, en=ren)))
for pack in BASE:
    if qn.get(pack) != 10: problems.append(f'{pack}: {qn.get(pack)} questions, expected 10')

print('\n'.join(notes))
if problems:
    print('\nSTOPPED:\n' + '\n'.join(problems)); sys.exit(1)
OUT.mkdir(parents=True, exist_ok=True)
for name, data in (('words', words), ('questions', questions)):
    (OUT / f'{name}.json').write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
print(f'\nOK: {len(words)} words, {len(questions)} questions')
