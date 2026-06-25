'use strict';
// 게시된 구글시트 CSV → site/overrides.json (참가비/정가/마감/신청링크)
// 시트 헤더: articleId, 상품명, 참가비, 정가, 마감, 신청링크  (빈칸은 기존값 유지)
// 실행: node price-update/fetch-overrides.js "<웹에 게시한 CSV URL>"
const https = require('https'), fs = require('fs'), path = require('path');
const { parseCsv } = require('../lib/csv-rules');

const url = process.argv[2] || process.env.SHEET_CSV_URL;
if (!url) { console.error('사용법: node fetch-overrides.js "<게시된 시트 CSV URL>"'); process.exit(1); }

function get(u) {
  return new Promise((res, rej) => {
    https.get(u, r => {
      if (r.statusCode >= 300 && r.headers.location) return get(r.headers.location).then(res, rej);
      if (r.statusCode !== 200) return rej(new Error('HTTP ' + r.statusCode + ' (시트가 "웹에 게시" 되어 있나요?)'));
      const c = []; r.on('data', d => c.push(d)); r.on('end', () => res(Buffer.concat(c).toString('utf8')));
    }).on('error', rej);
  });
}

(async () => {
  const rows = parseCsv(await get(url));
  const h = rows[0].map(x => x.trim()), I = {}; h.forEach((x, i) => I[x] = i);
  if (I.articleId == null) { console.error('시트에 articleId 열이 없습니다. 헤더:', h.join(' | ')); process.exit(1); }
  const ov = {}; let n = 0;
  for (const r of rows.slice(1)) {
    const id = (r[I.articleId] || '').trim(); if (!id) continue;
    const o = {};
    const set = (k, name) => { const c = I[name]; if (c != null) { const v = (r[c] || '').trim(); if (v) o[k] = v; } };
    set('salePrice', '참가비'); set('regularPrice', '정가'); set('deadline', '마감'); set('applyUrl', '신청링크');
    if (Object.keys(o).length) { ov[id] = o; n++; }
  }
  fs.writeFileSync(path.join(__dirname, '..', 'site', 'overrides.json'), JSON.stringify(ov, null, 2));
  console.log('override 적용 상품:', n, '→ site/overrides.json');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
