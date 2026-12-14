import json, glob, re, sys, collections

root = sys.argv[1]
R = json.load(open(f"{root}/content/v2/spec/rules.json"))
S = {}
for p in sorted(glob.glob(f"{root}/content/v2/spec/pt-PT/day-*.json")):
    s = json.load(open(p))
    S[s["day"]] = s

NUM = r"\b(zero|dois|duas|três|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quinze|vinte|trinta|quarenta|cinquenta|cem|mil)\b"
MAX_SET_VALUES = int((R.get("sets") or {}).get("max_values") or 13)
E = []
W = []


def ids_of(i):
    return [i["id"]] + [v["id"] for v in i.get("values", []) if v.get("id")]


intro = {}
for n, s in sorted(S.items()):
    for i in s["items"]:
        for x in ids_of(i):
            if x in intro:
                E.append(f"day {n}: id {x} already on day {intro[x]}")
            intro.setdefault(x, n)

tl_seen = {}
gram = collections.defaultdict(list)
for n, s in sorted(S.items()):
    it = s["items"]
    item_ids = {i["id"] for i in it}
    all_ids = {x for i in it for x in ids_of(i)}
    if len(it) > R["lesson"]["max_core_items"]:
        E.append(f"day {n}: {len(it)} items > 14")
    for i in it:
        t = i["tl"]
        k = i["kind"]
        if k in ("word", "verb") and (
            " · " in t or "/" in t or "…" in t or t.count(",") >= 2
        ):
            E.append(
                f"day {n}: {i['id']} lumps several words in one tl: '{t}' (use a set or tl_f)"
            )
        if k == "phrase" and "/" in t:
            E.append(f"day {n}: {i['id']} has '/' in tl")
        if k == "set":
            vs = i.get("values") or []
            if not vs:
                E.append(f"day {n}: {i['id']} set without values")
            if len(vs) > MAX_SET_VALUES:
                E.append(
                    f"day {n}: {i['id']} has {len(vs)} values > {MAX_SET_VALUES}"
                )
            if not i.get("teach_eg"):
                E.append(f"day {n}: {i['id']} has no teach_eg")
            for v in vs:
                if not v.get("ar"):
                    E.append(f"day {n}: {i['id']} value '{v.get('tl')}' has no ar")
                vtl = v.get("tl") or ""
                if "·" in vtl or "/" in vtl or "…" in vtl:
                    E.append(
                        f"day {n}: {i['id']} value '{vtl}' is not a single entry"
                    )
        elif k != "pattern":
            key = t.strip().lower()
            if key in tl_seen:
                E.append(f"day {n}: '{t}' same tl as day {tl_seen[key]}")
            tl_seen.setdefault(key, n)
            if n < 8 and re.search(NUM, t.lower()):
                E.append(f"day {n}: number word before day 8 in '{t}'")
        if k == "pattern":
            if s["kind"] == "lesson" and not s["grammar"]:
                E.append(f"day {n}: pattern {i['id']} but no grammar")
            if i.get("examples_tl") and len(i.get("examples_ar") or []) != len(
                i["examples_tl"]
            ):
                E.append(
                    f"day {n}: {i['id']} examples_ar missing or not matching examples_tl"
                )
            if s["grammar"] and not i.get("common_mistakes"):
                W.append(f"day {n}: {i['id']} has no authored common_mistakes")
            if s["grammar"] and i["id"] not in s["grammar"].get("pattern_ids", []):
                E.append(f"day {n}: {i['id']} not in grammar.pattern_ids")
        if k in ("word", "phrase", "verb") and "image" not in i:
            W.append(f"day {n}: {i['id']} has no authored image")
    if s["grammar"]:
        gram[s["grammar"]["id"]].append(n)
        if "pattern" not in s["pages"]:
            E.append(f"day {n}: grammar but no pattern page")
    elif "pattern" in s["pages"]:
        E.append(f"day {n}: pattern page without grammar")
    for r in s["recycle_ids"]:
        if r not in intro:
            E.append(f"day {n}: recycle {r} unknown")
        elif intro[r] >= n:
            E.append(f"day {n}: recycle {r} is from day {intro[r]} (not earlier)")
    rw = s.get("real_world") or []
    for j, r in enumerate(rw):
        bad = [u for u in r.get("uses", []) if u not in item_ids and u not in all_ids]
        if bad:
            W.append(f"day {n}: rw[{j}] uses not today: {bad}")
    if s.get("flow"):
        for f in s["flow"]:
            if f.startswith("rw:"):
                if int(f[3:]) >= len(rw):
                    E.append(f"day {n}: flow {f} out of range")
            elif f not in item_ids:
                E.append(f"day {n}: flow ref {f} not in items")
            elif next(i for i in it if i["id"] == f)["kind"] == "pattern":
                E.append(f"day {n}: pattern {f} in flow")
        missing = [
            i["id"]
            for i in it
            if i["kind"] != "pattern" and i["id"] not in s["flow"]
        ]
        if missing:
            W.append(f"day {n}: flow misses {missing}")
    if any(i["kind"] == "set" for i in it) and not s.get("flow"):
        W.append(f"day {n}: has a set but no authored flow")
    for m in s["story"]["must_cover"]:
        if m not in item_ids:
            E.append(f"day {n}: must_cover {m} not in items")
    if s["kind"] == "lesson":
        cast = s["story"].get("cast", [])
        if len(cast) != 2 or cast[0] != "learner" or cast[1] in ("learner", "yassin"):
            E.append(
                f"day {n}: story cast must be ['learner', <one character>], got {cast}"
            )
    if s["kind"] == "lesson" and not s["can_do"]:
        W.append(f"day {n}: no can_do")

# essential recycling
ess = [
    (n, i["id"])
    for n, s in S.items()
    for i in s["items"]
    if i.get("priority") == "essential"
]
lessons = [n for n in sorted(S) if S[n]["kind"] == "lesson"]
miss = 0
for n, i in ess:
    nxt = [m for m in lessons if m > n][:3]
    if not any(i in S[m]["recycle_ids"] for m in nxt):
        miss += 1
if miss:
    W.append(
        f"{miss} of {len(ess)} essential items are not recycled in any of the next 3 lessons"
    )
for g, days in gram.items():
    if len(days) > 1:
        E.append(f"grammar {g} on days {days}")
ms = collections.defaultdict(list)
for n, s in S.items():
    m = s.get("micro_step")
    if m:
        ms[(m["series"], m["step"])].append(n)
for k, v in ms.items():
    if len(v) > 1:
        E.append(f"micro {k} repeated on days {v}")

print(f"ERRORS {len(E)}")
for e in E:
    print(f"  E {e}")
print(f"WARNINGS {len(W)}")
for w in W[:40]:
    print(f"  W {w}")
if len(W) > 40:
    print(f"  … {len(W) - 40} more")
sys.exit(1 if E else 0)
