'use strict';
// 매처 제안표 + 9개 수동교정 → 최종 page→articleId 맵.
// 추가로 "같은 articleId가 2개 이상 페이지에 배정됨"(=오매칭 의심)을 탐지해 플래그.
//   node build-final-map.js

const fs = require('fs');
const path = require('path');
const { parseCsv } = require('./lib/csv-rules');

const dir = path.join(__dirname, 'figma-6여-작업');

// enum: i(페이지 인덱스) ↔ page name
let enums = [];
fs.readdirSync(dir).filter((f) => /^enum-6gyeo-chunk-.*\.json$/.test(f))
  .forEach((f) => { enums = enums.concat(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); });
enums.sort((a, b) => a.i - b.i);
const nameToIdx = {}; enums.forEach((e) => { nameToIdx[e.p] = e.i; });

// 매처 제안표
const prop = parseCsv(fs.readFileSync(path.join(dir, '6gyeo-match-proposal.csv'), 'utf8'));
const ph = prop[0].map((x) => x.trim()); const pi = {}; ph.forEach((h, i) => (pi[h] = i));
const proposed = {}; // pageName -> {articleId, flag}
prop.slice(1).forEach((r) => { proposed[r[pi.figmaPage]] = { id: r[pi.articleId], flag: r[pi.flag] }; });

// 9개 수동교정 (페이지 인덱스 기준)
const CORRECTIONS = {
  43: '67834', 55: '62321', 56: '65678', 62: '65891', 72: '69949',
  87: '65690', 100: '62610', 111: '70111', 113: '70113',
  9: '62317', 17: '62616', 21: '66360', 40: '67726', 102: '62612'
};

const final = enums.map((e) => {
  const corr = CORRECTIONS[e.i];
  const base = proposed[e.p] || { id: '', flag: 'NO_MATCH' };
  return { i: e.i, page: e.p, articleId: corr || base.id, flag: corr ? 'CORRECTED' : base.flag };
});

// 중복 articleId 탐지
const byId = {};
final.forEach((r) => { if (r.articleId) (byId[r.articleId] = byId[r.articleId] || []).push(r); });
const dups = Object.entries(byId).filter(([, rs]) => rs.length > 1);
dups.forEach(([id, rs]) => rs.forEach((r) => { if (r.flag !== 'CORRECTED') r.flag = 'DUP'; }));

fs.writeFileSync(path.join(dir, '6gyeo-final-map.json'), JSON.stringify(final, null, 0));

const cnt = (f) => final.filter((r) => r.flag === f).length;
console.log(`총 ${final.length}페이지`);
console.log(`CORRECTED ${cnt('CORRECTED')} | OK ${cnt('OK')} | AMBIG ${cnt('AMBIG')} | LOW_KW ${cnt('LOW_KW')} | NO_PRICE ${cnt('NO_PRICE')} | DUP ${cnt('DUP')}`);
console.log('\n=== articleId 중복배정(검수필요) ===');
dups.forEach(([id, rs]) => {
  console.log(`  #${id} ← ${rs.map((r) => `[${r.i}] ${r.page}`).join('  /  ')}`);
});
