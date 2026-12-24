"""Packs the speech recognisers for Drive mode into public/drive/<course>/.

python3 content-tools/drive/listen.py zh path/to/sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01 path/to/byte_utils.py
python3 content-tools/drive/listen.py it path/to/sherpa-onnx-whisper-base

Both come from the asr-models release of k2-fsa/sherpa-onnx. byte_utils.py is icefall/byte_utils.py from k2-fsa/icefall.
"""
import json, os, re, sys, unicodedata
import onnxruntime as ort
from pypinyin import lazy_pinyin

L, src = sys.argv[1], sys.argv[2]
root = os.path.join(os.path.dirname(__file__), '..', '..')
out = os.path.join(root, 'public', 'drive', L)
os.makedirs(out, exist_ok=True)
PART = 40_000_000  # GitHub warns above 50 MB a file

models, parts, info = [], [], {}
def add(name, path):
    data = open(path, 'rb').read(); idx = []
    for i in range(0, len(data), PART):
        f = f'{name}-{i // PART + 1}.bin'
        open(os.path.join(out, f), 'wb').write(data[i:i + PART]); idx.append(len(parts)); parts.append(f)
    models.append([name, idx, len(data)])

words = json.load(open(f'{root}/src/content/{L}/words.json')); questions = json.load(open(f'{root}/src/content/{L}/questions.json'))
if L == 'zh':
    add('model', f'{src}/model.int8.onnx')
    s = ort.InferenceSession(f'{src}/model.int8.onnx')
    info['shapes'] = {i.name: {'type': 'int64' if 'int64' in i.type else 'float32', 'dims': [1 if isinstance(d, str) else d for d in i.shape]} for i in s.get_inputs()[1:]}
    exec(re.search(r'PRINTABLE_BASE_CHARS = \[.*?\]', open(sys.argv[3]).read(), re.S).group(0))
    ids = {}
    for i, t in enumerate(l.rstrip('\n').rsplit(' ', 1)[0] for l in open(f'{src}/tokens.txt', encoding='utf8')):
        if i > 2: ids.setdefault(t.replace('▁', ''), []).append(i)
    def spell(c):
        u = ''.join(chr(PRINTABLE_BASE_CHARS[b]) for b in c.encode()); n = len(u)
        def go(i):
            if i == n: return [[]]
            return [[k] + rest for j in range(i + 1, n + 1) for k in ids.get(u[i:j], []) for rest in go(j)]
        return go(0)
    by = {w['id']: w['simplified'] for w in words}
    phrases = [w['sentence']['zh'] for w in words] + [q['patternZh'].replace('{w}', f.get('text') or by[f['wordId']]) for q in questions for f in q['fills']]
    han = lambda s: re.sub(r'[^\u4e00-\u9fff]', '', s)
    info['say'] = {p: lazy_pinyin(han(p)) for p in phrases}  # how each phrase sounds, without tones
    toneless = lambda s: ''.join(c for c in unicodedata.normalize('NFD', s.lower().replace('ü', 'v')) if c.isalpha() and c.isascii())
    for w in words:  # single words, for flashcards, read the way the app teaches them
        t = han(w['simplified']); own_way = [toneless(x) for x in w['syllables']]
        info['say'].setdefault(w['simplified'], own_way if len(own_way) == len(t) else lazy_pinyin(t))
    phrases += [w['simplified'] for w in words]
    need = {s for v in info['say'].values() for s in v}
    spellings = {s: [] for s in need}
    own = {c for p in phrases for c in han(p)}
    for c in map(chr, range(0x4e00, 0x9fa6)):
        s = lazy_pinyin(c)[0]
        # Characters the model knows as one token are enough for sound-alikes; the phrase's own characters are always in.
        for t in spell(c) if s in need else []:
            if len(t) <= 2 or c in own: spellings[s].append(t)
    for p in phrases:  # characters read differently inside a phrase
        for c, s in zip(han(p), info['say'][p]): spellings[s] += [t for t in spell(c) if t not in spellings[s]]
    info['spellings'] = {k: [list(x) for x in sorted({tuple(t) for t in v})] for k, v in spellings.items()}
    assert all(info['spellings'].values()), [k for k, v in info['spellings'].items() if not v]
else:
    add('encoder', f'{src}/base-encoder.int8.onnx'); add('decoder', f'{src}/base-decoder.int8.onnx')
    info['tokens'] = [l.split(' ')[0] for l in open(f'{src}/base-tokens.txt').read().splitlines()]
info |= {'models': models, 'parts': parts}
json.dump(info, open(f'{out}/listen.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(L, parts, os.path.getsize(f'{out}/listen.json'))
