"""Bundles recordings by pack and lists every Drive mode file with its size and a hash.

python3 content-tools/drive/bundle.py path/to/clips   (clips/<course>/<name>.mp3, made by voices.py)
"""
import glob, hashlib, json, os, struct, sys
root = os.path.join(os.path.dirname(__file__), '..', '..')
manifest = {}
for L in ('zh', 'it'):
    out = f'{root}/public/drive/{L}'; src = f'{sys.argv[1]}/{L}'
    words = json.load(open(f'{root}/src/content/{L}/words.json')); questions = json.load(open(f'{root}/src/content/{L}/questions.json'))
    packs = {'speech': [os.path.basename(p)[2:-4] for p in sorted(glob.glob(f'{src}/s.*.mp3'))]}
    names = {('speech', n): f's.{n}' for n in packs['speech']}
    core = 0
    for w in words:
        p = w['pack']
        if p == 'core': p = f'core{core // 100 + 1}'; core += 1
        packs.setdefault(p, []).extend(f"w{w['id']}.{k}" for k in 'mwet')
    for q in questions:
        for n in range(len(q['fills'])): packs[q['pack']] += [f"q{q['id']}-{n}.e", f"q{q['id']}-{n}.t"]
    for p, keys in packs.items():
        index, blob = {}, b''
        for k in keys:
            d = open(f"{src}/{names.get((p, k), k)}.mp3", 'rb').read(); index[k] = [len(blob), len(d)]; blob += d
        head = json.dumps(index, separators=(',', ':')).encode()
        open(f'{out}/{p}.bin', 'wb').write(struct.pack('<I', len(head)) + head + blob)
    manifest[L] = [{'name': f, 'size': os.path.getsize(f'{out}/{f}'), 'hash': hashlib.sha256(open(f'{out}/{f}', 'rb').read()).hexdigest()[:10]} for f in sorted(os.listdir(out))]
    print(L, len(manifest[L]), 'files', sum(f['size'] for f in manifest[L]) // 1_000_000, 'MB')
json.dump(manifest, open(f'{root}/src/drive/manifest.json', 'w'), indent=1)
