#!/usr/bin/env python3
# Figma 페이지(상품) ↔ CSV articleId 매칭 + rename 계획 생성
import csv, json, re, sys

CSV = "/Users/j/Documents/네이버 카페 글 수정하기/naver-cafe-figma-price-rules-v3-template.csv"
OUT = "/Users/j/Documents/네이버 카페 글 수정하기/figma-rename-plan-6여.csv"

rows = list(csv.DictReader(open(CSV)))

# 페이지명 약어 → CSV 표기 보정
ALIAS = {
    "미아이비": "미국아이비", "미영": "미국영어", "런파": "런던파리",
    "꿈여": "꿈찾기", "꿈대": "여대생", "북동남": "북유럽",
    "파리런던": "파리런던", "1개국": "1개국",
}
STOP = set("6여 _6.25 _6.19 청소년 캠프 여행 기행 코스 편 일주 1기 2기 3기".split())

def norm(s):
    return re.sub(r"\s+", "", s)

def page_tokens(name):
    s = name
    s = re.sub(r"_6\.\d+$", "", s)
    s = re.sub(r"[()/·&,]", " ", s)
    s = s.replace("6여", " ").replace("5겨", " ")
    toks = [t for t in s.split() if len(t) >= 2 and t not in STOP and not t.isdigit()]
    out = []
    for t in toks:
        out.append(t)
        if t in ALIAS:
            out.append(ALIAS[t])
    return out

def price_nums(prlist):
    return set(re.sub(r"만원", "", p) for p in prlist)

data = json.load(open("/tmp/figA.json")) + json.load(open("/tmp/figB.json"))

def match_article(prices, toks):
    pn = price_nums(prices)
    cands = []
    for r in rows:
        title = r["currentTitle"]
        tprices = set(re.findall(r"(\d{2,3})만원", title))
        if not (pn & tprices):
            continue
        score = sum(1 for t in toks if norm(t) in norm(title))
        cands.append((score, r["articleId"], title))
    cands.sort(key=lambda x: -x[0])
    return cands

plan = []
auto = review = skip = 0
for page in data:
    name = page["p"]
    cs = page["c"]
    toks = page_tokens(name)
    # 슬롯별 ~6.25 후보
    s1 = [c for c in cs if c["n"] == 1 and c["ok"] == 1]
    s2 = [c for c in cs if c["n"] == 2 and c["ok"] == 1]
    flags = []
    if len(s1) == 0: flags.append("slot1없음(~6.25아님)")
    elif len(s1) > 1: flags.append(f"slot1중복x{len(s1)}")
    if len(s2) == 0: flags.append("slot2없음(~6.25아님)")
    elif len(s2) > 1: flags.append(f"slot2중복x{len(s2)}")

    allprices = sorted({p for c in cs for p in c["pr"]})
    cands = match_article(allprices, toks)
    art, mtitle, conf = "", "", ""
    if cands:
        top = cands[0]
        ties = [c for c in cands if c[0] == top[0]]
        art, mtitle = top[1], top[2]
        if len(ties) > 1:
            flags.append(f"매칭모호({len(ties)}후보:{','.join(t[1] for t in ties[:4])})")
            conf = "LOW"
        elif top[0] == 0:
            flags.append("키워드0(가격만매칭)")
            conf = "MID"
        else:
            conf = "HIGH"
    else:
        flags.append("CSV매칭없음")

    s1id = s1[0]["id"] if len(s1) == 1 else ""
    s2id = s2[0]["id"] if len(s2) == 1 else ""
    clean = (len(s1) <= 1 and len(s2) <= 1 and (s1id or s2id) and conf == "HIGH"
             and not any("모호" in f or "중복" in f for f in flags))
    status = "AUTO" if clean else ("SKIP" if (not s1id and not s2id) else "REVIEW")
    if status == "AUTO": auto += 1
    elif status == "REVIEW": review += 1
    else: skip += 1

    plan.append({
        "page": name, "articleId": art, "conf": conf, "status": status,
        "matchedTitle": mtitle, "prices": "|".join(allprices),
        "slot1_id": s1id, "slot1_new": f"{art}-1" if (art and s1id) else "",
        "slot2_id": s2id, "slot2_new": f"{art}-2" if (art and s2id) else "",
        "flags": "; ".join(flags),
    })

with open(OUT, "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(plan[0].keys()))
    w.writeheader(); w.writerows(plan)

print(f"총 페이지: {len(data)}")
print(f"  AUTO(적용가능): {auto}  /  REVIEW(검수필요): {review}  /  SKIP(~6.25없음): {skip}")
print(f"저장: {OUT}\n")
print("=== REVIEW/SKIP 사유별 ===")
from collections import Counter
fc = Counter()
for p in plan:
    if p["status"] != "AUTO":
        for fl in p["flags"].split("; "):
            if fl: fc[fl.split("(")[0]] += 1
for k, v in fc.most_common():
    print(f"  {v:3d}  {k}")
