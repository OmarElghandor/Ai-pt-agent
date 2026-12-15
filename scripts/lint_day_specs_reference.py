import json,glob,re,sys,collections
root=sys.argv[1]
S={json.load(open(p))['day']:json.load(open(p)) for p in glob.glob(f'{root}/content/v2/spec/pt-PT/day-*.json')}
E=[];W=[]
NUM=r"\b(dois|duas|três|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quinze|vinte|trinta|quarenta|cinquenta|cem|mil)\b"
intro={}; tl_seen={}
def ids_of(i): return [i['id']]+[v['id'] for v in i.get('values',[]) if v.get('id')]
for n,s in sorted(S.items()):
    for i in s['items']:
        for x in ids_of(i):
            if x in intro: E.append(f"day {n}: id {x} already on day {intro[x]}")
            intro.setdefault(x,n)
for n,s in sorted(S.items()):
    it=s['items']; ids={x for i in it for x in ids_of(i)}
    load=sum(len(i.get('values',[])) if i['kind']=='set' and i.get('present')=='cards' else 1 for i in it if i['kind']!='pattern')
    if load+sum(1 for i in it if i['kind']=='pattern')>14: E.append(f"day {n}: load {load}+patterns > 14 (a 'cards' set counts each value)")
    for i in it:
        t=i['tl']; k=i['kind']
        if k in('word','verb') and (' · ' in t or '/' in t or '…' in t or t.count(',')>=2): E.append(f"day {n}: {i['id']} lumps several words in one tl: '{t}' (use a set or tl_f)")
        if k=='phrase' and '/' in t: E.append(f"day {n}: {i['id']} has '/' in tl")
        if k=='set':
            vs=i.get('values') or []
            if not vs: E.append(f"day {n}: {i['id']} set without values")
            if len(vs)>13: E.append(f"day {n}: {i['id']} has {len(vs)} values > 13")
            if not i.get('teach_eg'): E.append(f"day {n}: {i['id']} has no teach_eg")
            if i.get('present')=='cards':
                for v in vs:
                    if not v.get('id') or not v.get('image'): E.append(f"day {n}: {i['id']} value '{v['tl']}' needs id and image (present: cards)")
            for v in vs:
                if not v.get('ar'): E.append(f"day {n}: {i['id']} value '{v['tl']}' has no ar")
                if '·' in v['tl'] or '/' in v['tl'] or '…' in v['tl']: E.append(f"day {n}: {i['id']} value '{v['tl']}' is not a single entry")
        elif k!='pattern':
            key=t.strip().lower()
            if key in tl_seen: E.append(f"day {n}: '{t}' same tl as day {tl_seen[key]}")
            tl_seen.setdefault(key,n)
            if n<8 and re.search(NUM,t.lower()): E.append(f"day {n}: number word before day 8 in '{t}'")
        if k=='pattern':
            if s['kind']=='lesson' and not s['grammar']: E.append(f"day {n}: pattern {i['id']} but no grammar")
            if i.get('examples_tl') and len(i.get('examples_ar') or [])!=len(i['examples_tl']): E.append(f"day {n}: {i['id']} examples_ar missing or not matching")
            if s['grammar'] and not i.get('common_mistakes'): W.append(f"day {n}: {i['id']} has no common_mistakes")
            if s['grammar'] and i['id'] not in s['grammar']['pattern_ids']: E.append(f"day {n}: {i['id']} not in grammar.pattern_ids")
    if s['grammar'] and 'pattern' not in s['pages']: E.append(f"day {n}: grammar but no pattern page")
    for r in s['recycle_ids']:
        if r not in intro: E.append(f"day {n}: recycle {r} unknown")
        elif intro[r]>=n: E.append(f"day {n}: recycle {r} is from day {intro[r]}")
    rw=s.get('real_world') or []
    if s.get('flow'):
        for f in s['flow']:
            if f.startswith('rw:'):
                if int(f[3:])>=len(rw): E.append(f"day {n}: flow {f} out of range")
            elif f not in {i['id'] for i in it}: E.append(f"day {n}: flow ref {f} not an item")
        miss=[i['id'] for i in it if i['kind']!='pattern' and i['id'] not in s['flow']]
        if miss: E.append(f"day {n}: flow misses {miss}")
    if any(i['kind']=='set' for i in it) and not s.get('flow'): W.append(f"day {n}: has a set but no authored flow")
    for m in s['story']['must_cover']:
        if m not in {i['id'] for i in it}: E.append(f"day {n}: must_cover {m} not an item")
    if s['kind']=='lesson':
        c=s['story'].get('cast',[])
        if len(c)!=2 or c[0]!='learner' or c[1] in('learner','yassin'): E.append(f"day {n}: bad cast {c}")
print('ERRORS',len(E)); [print('  E',e) for e in E]
print('WARNINGS',len(W)); [print('  W',w) for w in W]
