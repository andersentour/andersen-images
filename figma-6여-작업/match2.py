#!/usr/bin/env python3
import csv, json, re
CSV = "/Users/j/Documents/네이버 카페 글 수정하기/naver-cafe-figma-price-rules-v3-template.csv"
rows = list(csv.DictReader(open(CSV)))
data = json.load(open("/tmp/figC.json"))

ALIAS = {
    "미아이비":"미국아이비","미영":"미국영어","북동남":"스마트","꿈여":"꿈찾기여대생",
    "꿈대":"여대생","폴더유럽":"폴더유럽","프리스타일":"프리스타일","런파":"런던파리",
}
STOP = set("6여 청소년 캠프 여행 기행 코스 편 일주 1기 2기 3기 라이트 프라임 커넥트".split())

def norm(s): return re.sub(r"\s+","",s)
def toks(name):
    s = re.sub(r"_6\.\d+$","",name)
    s = re.sub(r"[()/·&,]"," ",s).replace("6여"," ").replace("5겨"," ")
    out=[]
    for t in s.split():
        if len(t)>=2 and t not in STOP and not t.isdigit():
            out.append(t)
            if t in ALIAS: out.append(ALIAS[t])
    return out

def match(prices, dl, tk):
    pn=set(re.sub("만원","",p) for p in prices)
    cands=[]
    for r in rows:
        title=r["currentTitle"]
        if f"~{dl}" not in title and f"~ {dl}" not in title: continue
        tp=set(re.findall(r"(\d{2,3})만원", title))
        if not (pn & tp): continue
        score=sum(1 for t in tk if norm(t) in norm(title))
        cands.append((score,r["articleId"],title))
    cands.sort(key=lambda x:-x[0])
    return cands

plan=[]
for page in data:
    cs=page["c"]; tk=toks(page["p"])
    dl=cs[0]["d"]
    s1=[c for c in cs if c["n"]==1]; s2=[c for c in cs if c["n"]==2]
    s1id=s1[0]["id"] if s1 else ""   # 중복이면 첫 번째
    s2id=s2[0]["id"] if s2 else ""
    dupflag=[]
    if len(s1)>1: dupflag.append(f"slot1중복{len(s1)}→첫번째선택")
    if len(s2)>1: dupflag.append(f"slot2중복{len(s2)}→첫번째선택")
    allp=sorted({p for c in cs for p in c["pr"]})
    cands=match(allp, dl, tk)
    art=mt=conf=""
    if cands:
        top=cands[0]; ties=[c for c in cands if c[0]==top[0]]
        art,mt=top[1],top[2]
        conf="HIGH" if (len(ties)==1 and top[0]>0) else ("MID" if top[0]>0 else "LOW")
        if len(ties)>1: dupflag.append("매칭모호:"+",".join(t[1] for t in ties[:5]))
    else:
        conf="NONE"; dupflag.append("CSV매칭없음")
    plan.append({"page":page["p"],"dl":dl,"art":art,"conf":conf,"title":mt,
                 "prices":"|".join(allp),"s1":s1id,"s2":s2id,"flags":";".join(dupflag)})

for p in plan:
    mark = "OK " if (p["conf"] in ("HIGH","MID") and "매칭모호" not in p["flags"]) else "?? "
    print(f'{mark}{p["art"] or "-":>6} [{p["conf"]}] {p["dl"]} {p["page"]}')
    print(f'        {p["title"]}')
    if p["flags"]: print(f'        ⚑ {p["flags"]}')
json.dump(plan, open("/tmp/plan2.json","w"), ensure_ascii=False)
