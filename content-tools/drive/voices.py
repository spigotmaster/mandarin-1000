"""Records every Drive mode phrase with Kokoro. Slow: about an hour per language on two cores. Safe to stop and restart.

pip install sherpa-onnx onnxruntime espeakng-loader phonemizer-fork numpy   (and ffmpeg)
python3 content-tools/drive/voices.py zh path/to/kokoro-multi-lang-v1_0 path/to/clips
Then run bundle.py on the clips folder. Delete a clip to have it recorded again after its phrase changes.
"""
import json, os, re, subprocess, sys, time
import numpy as np, onnxruntime as ort, sherpa_onnx as so
D = sys.argv[2].rstrip('/') + '/'
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'content') + '/'
import espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
from phonemizer.backend import EspeakBackend
EspeakWrapper.set_library(espeakng_loader.get_library_path())
try: EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
except Exception: pass
_it=None
def ital(text,sid=35,speed=1.0):
    global _it
    if _it is None:
        ses=ort.InferenceSession(D+'model.onnx');tok={}
        for l in open(D+'tokens.txt',encoding='utf8'):
            l=l.rstrip('\n');a,b=l.rsplit(' ',1);tok[a if a else ' ']=int(b)
        v=np.fromfile(D+'voices.bin',dtype=np.float32).reshape(-1,510,1,256)
        _it=(ses,tok,v,EspeakBackend('it',preserve_punctuation=True,with_stress=True))
    ses,tok,v,be=_it
    p=be.phonemize([text],strip=True)[0]
    for a,b in (('ʲ','j'),('x','k'),('dʒ','ʤ'),('tʃ','ʧ'),('dz','ʣ'),('ts','ʦ'),('ɬ','l'),('-','')): p=p.replace(a,b)
    ids=[tok[c] for c in p if c in tok]
    n=[i.name for i in ses.get_inputs()]
    return ses.run(None,dict(zip(n,[np.array([[0]+ids+[0]],dtype=np.int64),v[sid,len(ids)],np.array([speed],dtype=np.float32)])))[0].reshape(-1),p
L=sys.argv[1];out=f'{sys.argv[3]}/{L}';os.makedirs(out,exist_ok=True)
W=json.load(open(R+L+'/words.json'));Q=json.load(open(R+L+'/questions.json'));byi={w['id']:w for w in W}
one=lambda s:so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(kokoro=so.OfflineTtsKokoroModelConfig(model=D+'model.onnx',voices=D+'voices.bin',tokens=D+'tokens.txt',data_dir=D+'espeak-ng-data',dict_dir=D+'dict',lexicon=s,lang=''),num_threads=1)))
T=one(f'{D}lexicon-gb-en.txt,{D}lexicon-zh.txt')
en_clean=lambda s:re.sub(r'\s+',' ',re.sub(r'\(.*?\)','',s)).replace(' ,',',').strip(' ,') or s.strip('() ')
def wave(kind,s):
    if kind=='en': return np.array(T.generate(s,sid=21,speed=1.0).samples)
    if L=='zh': return np.array(T.generate(s,sid=47,speed=.9).samples)
    return ital(s,35,.9)[0]
jobs=[]
for w in sorted(W,key=lambda w:w['source']!='travel'):
    i=w['id'];m=en_clean(w['meaning'])
    jobs+=[(f'w{i}.m','en',m[0].upper()+m[1:]+'.'),(f'w{i}.w','t',re.sub(r' \([mf]\)$','',w['pinyin']) if w.get('article') else w['simplified']),(f'w{i}.e','en',en_clean(w['sentence']['en'])),(f'w{i}.t','t',w['sentence']['zh'])]
qs=[]
for q in Q:
    for n,f in enumerate(q['fills']):
        qs+=[(f"q{q['id']}-{n}.e",'en',en_clean(q['situation'].replace('{e}',f['en']))),(f"q{q['id']}-{n}.t",'t',q['patternZh'].replace('{w}',f.get('text') or byi[f['wordId']]['simplified']))]
S=[('go','Your turn.'),('again','Once more.'),('ready','Drive mode is listening. When you hear the tone, say the phrase out loud.'),('nomic',"Drive mode is playing without listening. Say each phrase out loud in the pause."),('quiet',"I can't hear you, so I've paused. Say something to carry on."),('bye','Drive mode finished.'),('now','Now say.')]
S+=[(f'score{a}',{0:'Round done. The missed ones will come back.',1:'Round done. One phrase right first time.',10:'All ten right first time. Excellent.'}.get(a,f'Round done. {a} phrases right first time.')) for a in range(11)]
S+=[('readyw','Flashcards. When you hear the tone, say the word out loud.'),('nomicw','Flashcards, without listening. Say each word out loud in the pause.')]
S+=[(f'scorew{a}',{1:'Round done. One word right first time.',0:'Round done. The missed ones will come back.',10:'All ten right first time. Excellent.'}.get(a,f'Round done. {a} words right first time.')) for a in range(11)]
S+=[('test','Sound check. After the tone, repeat this phrase.'),('testok','I can hear you clearly.'),('testno',"I couldn't make that out. Check the volume, or move the phone closer, then try again.")]
jobs=[(f's.{k}','en',v) for k,v in S]+qs+jobs
t=time.time();n=0
for k,kind,s in jobs:
    p=f'{out}/{k}.mp3'
    if os.path.exists(p): continue
    x=wave(kind,s)
    if len(x)<1200: print('EMPTY',k,s,flush=True);continue
    i=np.where(abs(x)>.008)[0];x=x[max(0,i[0]-480):i[-1]+1200];a=abs(x);x=x*min(.95/max(a),.11/np.sqrt(np.mean(x[a>.02]**2)))
    subprocess.run(['ffmpeg','-y','-loglevel','error','-f','f32le','-ar','24000','-ac','1','-i','-','-b:a','40k',p],input=x.astype(np.float32).tobytes(),check=True)
    n+=1
    if n%100==0: print(n,len(jobs),round(time.time()-t),flush=True)
print('DONE',flush=True)
