# Сверка оценщика с транскрипциями лингвистов Speech Accent Archive (accent.gmu.edu, CC BY-NC-SA 4.0).
# python scripts/score-vs-experts.py <папка с <имя>.txt транскрипциями> <result.json> <A|B>
#   A — формат scripts/assess-samples.mts (оценки целевых звуков), B — формат codex.json (heard_ipa по словам).
# «with» не проверяем: [wɪθ] и [wɪð] — оба нормальные варианты.
import json,sys,re,unicodedata
G,F,V=sys.argv[1],sys.argv[2],sys.argv[3]
d=json.load(open(F))
TARGETS={'these':['ð'],'things':['θ'],'with':['w'],'five':['v'],'of':['v'],'thick':['θ'],'brother':['ð'],'we':['w'],'will':['w'],'wednesday':['w'],'three':['θ'],'the':['ð']}
base=lambda s:''.join(c for c in unicodedata.normalize('NFD',s) if not unicodedata.combining(c))
def present(tok,snd):
    full=unicodedata.normalize('NFD',tok)
    if snd=='v': return 'v' in base(tok) and 'v̥' not in full
    if snd=='w': return 'w' in base(tok) or 'ʍ' in tok
    return snd in tok
tot=[0,0,0,0]
for spk in ['english1','kazakh1','russian27']:
    toks=open(f'{G}/{spk}.txt').read().split(); words=d[spk]['words']
    tp=fp=fn=tn=0
    for i,t in enumerate(toks):
        key=re.sub(r'[^a-z]','',(words[i]['text'] if i<len(words) else '').lower())
        if key not in TARGETS: continue
        for snd in TARGETS[key]:
            ok=present(t,snd)
            if V=='A':
                tg=[x for x in words[i]['targets'] if x['ipa'].strip('/')==snd]
                bad=bool(tg) and tg[0]['score']<60
            else:
                bad=not present(words[i]['heard_ipa'],snd)
            if not ok and bad: tp+=1
            elif ok and not bad: tn+=1
            elif not ok: fn+=1
            else: fp+=1
    print(f'{spk}: эксперт {tp+fn} ошибок, нашли {tp}, пропустили {fn}, ложных {fp}')
    for k,v in zip(range(4),[tp,fn,fp,tn]): tot[k]+=v
print('ИТОГО нашли',tot[0],'из',tot[0]+tot[1],'ложных',tot[2])
