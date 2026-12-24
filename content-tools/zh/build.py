"""Turns words.txt and questions.txt into the JSON the app uses, and stops if anything is wrong.

pip install pycccedict pypinyin
python3 content-tools/zh/build.py
"""
import json, re, sys, unicodedata
from pathlib import Path
from pycccedict.cccedict import CcCedict
from pypinyin import lazy_pinyin, Style

HERE = Path(__file__).parent
OUT = HERE.parent.parent / 'src' / 'content' / 'zh'
# Permanent ids. Never renumber: saved progress points at them. Add new words at the end of a pack.
BASE = {'transport': 1000, 'food': 2000, 'directions': 3000, 'health': 4000, 'shopping': 5000, 'hotel': 6000, 'core': 10000}
PACK_SIZE = {'core': 700}  # every other pack has 50
problems, notes = [], []

entries = {}
for e in CcCedict().get_entries():
    entries.setdefault(e['simplified'], []).append(e)

TRADITIONAL = {'检票口': '檢票口', '二等座': '二等座', '下一站': '下一站', '直走': '直走', '左转': '左轉', '右转': '右轉',
    '学生票': '學生票', '大床房': '大床房', '手机卡': '手機卡', '无线网': '無線網', '不舒服': '不舒服', '再说一遍': '再說一遍',
    '慢一点': '慢一點', '多少钱': '多少錢', '坏了': '壞了', '洗衣服': '洗衣服', '续住': '續住', '试衣间': '試衣間', '转换插头': '轉換插頭',
    '肚子疼': '肚子疼', '止痛药': '止痛藥', '取款机': '取款機', '单人间': '單人間', '双人间': '雙人間', '收银台': '收銀台', '充电宝': '充電寶',
    '听不懂': '聽不懂', '小号': '小號', '楼上': '樓上', '南边': '南邊', '空房': '空房', '保险箱': '保險箱', '扫码': '掃碼', '救命': '救命', '还给': '還給', '有人': '有人', '试试': '試試', '下载': '下載'}  # not in the dictionary

TONES = {'\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4}

def plain(p):
    """dìtiězhàn -> ditiezhan, with ü kept as v"""
    p = unicodedata.normalize('NFD', p.lower()).replace('u\u0308', 'v')
    p = re.sub(r'u([\u0300-\u036f])\u0308', r'v\1', p)
    return re.sub(r'[^a-z]', '', p)

def tones(p):
    return [TONES[c] for c in unicodedata.normalize('NFD', p) if c in TONES]

def split(p, letters, chars=''):
    """Cuts marked pinyin into syllables with tone numbers, using the expected letters of each one."""
    marked, out, i = [], [], 0
    for c in unicodedata.normalize('NFD', re.sub(r"[^\w\u0300-\u036f]", '', unicodedata.normalize('NFD', p.lower()))):
        if c == '\u0308': marked[-1][0] = 'v'
        elif c in TONES: marked[-1][1] = TONES[c]
        elif c.isalpha(): marked.append([c, 5])
    flat = ''.join(m[0] for m in marked)
    for k, want in enumerate(letters):
        w = want.lower().replace('ü', 'v')
        if chars and chars[k] == '儿' and k and flat[i:i+1] == 'r': w = 'r'
        if flat[i:i+len(w)] != w: return None
        out.append(w + str(min(m[1] for m in marked[i:i+len(w)])))
        i += len(w)
    return out if i == len(flat) else None

def same(mine, other, chars):
    """True unless a tone really differs. Neutral tones and the spoken changes of 一 and 不 are fine."""
    return len(mine) == len(other) and all(
        re.sub(r'\d', '', m) in (re.sub(r'\d', '', o).replace('ü', 'v'), 'r') and (m[-1] == o[-1] or m[-1] == '5' or o[-1] == '5' or c in '一不' or m[:-1] == 'r')
        for m, o, c in zip(mine, other, chars))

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
    want = split(py, lazy_pinyin(zh, style=Style.NORMAL, v_to_u=False))
    match = None
    for e in entries.get(zh, []):
        parts = e['pinyin'].lower().replace('u:', 'v').split()
        mine = split(py, [re.sub(r'[^a-z]', '', x) for x in parts])
        if mine and same(mine, parts, zh): match, want = e, mine; break
    if not want: problems.append(f'{zh}: cannot split {py} into syllables'); want = []
    trad = match['traditional'] if match else TRADITIONAL.get(zh)
    if not match: notes.append(f"{zh} {py}: dictionary has {[e['pinyin'] for e in entries.get(zh, [])] or 'no entry'}")
    if not trad: problems.append(f'{zh}: add its traditional form to TRADITIONAL')
    syll = want
    chars = re.sub(r'[^\u4e00-\u9fff]', '', szh)
    auto = lazy_pinyin(chars, style=Style.TONE3, neutral_tone_with_five=True, v_to_u=False)
    mine = split(spy, [re.sub(r'\d', '', x) for x in auto], chars)
    if not mine: notes.append(f"check: {szh}  {spy}  auto: {' '.join(auto)}")
    elif not same(mine, auto, chars): notes.append('check: ' + szh + '  ' + ' '.join(f'{c} {m} (auto {x})' for c, m, x in zip(chars, mine, auto) if not same([m], [x], c)))
    words.append(dict(id=BASE[pack] + count[pack], simplified=zh, traditional=trad, pinyin=py, pinyinPlain=plain(py),
        syllables=syll, meaning=en, measureWord=mw or None, source='core' if pack == 'core' else 'travel', pack=pack,
        sentence=dict(zh=szh, pinyin=spy, en=sen)))

for pack in BASE:
    if count.get(pack) != PACK_SIZE.get(pack, 50): problems.append(f'{pack}: {count.get(pack)} words, expected {PACK_SIZE.get(pack, 50)}')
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
    if pack != 'core' and qn.get(pack) != 10: problems.append(f'{pack}: {qn.get(pack)} questions, expected 10')

print('\n'.join(notes))
if problems:
    print('\nSTOPPED:\n' + '\n'.join(problems)); sys.exit(1)
OUT.mkdir(parents=True, exist_ok=True)
for name, data in (('words', words), ('questions', questions)):
    (OUT / f'{name}.json').write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
print(f'\nOK: {len(words)} words, {len(questions)} questions')
