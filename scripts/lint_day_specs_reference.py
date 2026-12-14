import json,glob,re,sys,collections
root=sys.argv[1]; R=json.load(open(f'{root}/content/v2/spec/rules.json'))
S={}
for p in sorted(glob.glob(f'{root}/content/v2/spec/pt-PT/day-*.json')):
    s=json.load(open(p)); S[s['day']]=s
NUM=r"\b(zero|dois|duas|três|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quinze|vinte|trinta|quarenta|cinquenta|cem|mil)\b"
E=[];W=[]
intro={}
for n,s in S.items():
    for i in s['items']:
        if i['id'] in intro: E.append(f"day {n}: item {i['id']} already introduced on day {intro[i['id']]}")
        intro.setdefault(i['id'],n)
tl_seen={}
gram=collections.defaultdict(list)
for n,s in sorted(S.items()):
    it=s['items']; ids={i['id'] for i in it}
    if len(it)>R['lesson']['max_core_items']: E.append(f"day {n}: {len(it)} items > 14")
    for i in it:
        k=i['tl'].strip().lower()
        if k in tl_seen and i['kind']!='number_set': E.append(f"day {n}: '{i['tl']}' same tl as day {tl_seen[k]}")
        tl_seen.setdefault(k,n)
        if i['kind']=='number_set' and not i.get('values'): E.append(f"day {n}: {i['id']} number_set without values")
        if n<8 and i['kind']!='number_set' and re.search(NUM,i['tl'].lower()): E.append(f"day {n}: number word before day 8 in '{i['tl']}'")
        if i['kind']=='pattern' and s['kind']=='lesson' and not s['grammar']: E.append(f"day {n}: pattern {i['id']} but no grammar")
        if i['kind'] in('word','phrase','verb') and 'image' not in i: W.append(f"day {n}: {i['id']} has no authored image")
    if s['grammar']:
        gram[s['grammar']['id']].append(n)
        if 'pattern' not in s['pages']: E.append(f"day {n}: grammar but no pattern page")
    elif 'pattern' in s['pages']: E.append(f"day {n}: pattern page without grammar")
    for r in s['recycle_ids']:
        if r not in intro: E.append(f"day {n}: recycle {r} unknown")
        elif intro[r]>=n: E.append(f"day {n}: recycle {r} is from day {intro[r]} (not earlier)")
    rw=s.get('real_world') or []
    for j,r in enumerate(rw):
        bad=[u for u in r.get('uses',[]) if u not in ids]
        if bad: W.append(f"day {n}: rw[{j}] uses not today: {bad}")
    if s.get('flow'):
        for f in s['flow']:
            if f.startswith('rw:'):
                if int(f[3:])>=len(rw): E.append(f"day {n}: flow {f} out of range")
            elif f not in ids: E.append(f"day {n}: flow ref {f} not in items")
            elif next(i for i in it if i['id']==f)['kind']=='pattern': E.append(f"day {n}: pattern {f} in flow")
        missing=[i['id'] for i in it if i['kind']!='pattern' and i['id'] not in s['flow']]
        if missing: W.append(f"day {n}: flow misses {missing}")
    for m in s['story']['must_cover']:
        if m not in ids: E.append(f"day {n}: must_cover {m} not in items")
    if any(i['kind']=='number_set' for i in it) and not s.get('flow'): E.append(f"day {n}: has a number_set but no authored flow")
    if s['kind']=='lesson':
        cast=s['story'].get('cast',[])
        if len(cast)!=2 or cast[0]!='learner' or cast[1] in ('learner','yassin'): E.append(f"day {n}: story cast must be ['learner', <one character>], got {cast}")
    for i in it:
        if i['kind']=='number_set' and not i.get('teach_eg'): E.append(f"day {n}: {i['id']} has no teach_eg")
        if i['kind']=='pattern' and i.get('examples_tl') and len(i.get('examples_ar') or [])!=len(i['examples_tl']): E.append(f"day {n}: {i['id']} examples_ar missing or not matching examples_tl")
        if i['kind']=='pattern' and s['grammar'] and not i.get('common_mistakes'): W.append(f"day {n}: {i['id']} has no authored common_mistakes")
    if s['kind']=='lesson' and not s['can_do']: W.append(f"day {n}: no can_do")
# essential recycling
ess=[(n,i['id']) for n,s in S.items() for i in s['items'] if i.get('priority')=='essential']
lessons=[n for n in sorted(S) if S[n]['kind']=='lesson']
miss=0
for n,i in ess:
    nxt=[m for m in lessons if m>n][:3]
    if not any(i in S[m]['recycle_ids'] for m in nxt): miss+=1
if miss: W.append(f"{miss} of {len(ess)} essential items are not recycled in any of the next 3 lessons")
for g,days in gram.items():
    if len(days)>1: E.append(f"grammar {g} on days {days}")
ms=collections.defaultdict(list)
for n,s in S.items():
    m=s.get('micro_step')
    if m: ms[(m['series'],m['step'])].append(n)
for k,v in ms.items():
    if len(v)>1: E.append(f"micro {k} repeated on days {v}")
print(f"ERRORS {len(E)}"); [print('  E',e) for e in E]
print(f"WARNINGS {len(W)}"); [print('  W',w) for w in W[:40]]
if len(W)>40: print(f'  … {len(W)-40} more')
