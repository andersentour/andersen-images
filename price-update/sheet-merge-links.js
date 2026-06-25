'use strict';
// 현재 시트(gviz) 읽어 + scan-results의 폼링크를 '신청링크' 빈칸에 채움 → sheet-updated.csv
// (참가비/마감 등 다른 칸은 시트 그대로 보존). 사용자가 시트에 "가져오기 > 현재 시트 바꾸기"로 적용.
// 실행: node price-update/sheet-merge-links.js
const https = require('https'), fs = require('fs'), path = require('path');
const { parseCsv } = require('../lib/csv-rules');
const url = process.env.SHEET_CSV_URL;
if (!url) { console.error('SHEET_CSV_URL 필요(.env)'); process.exit(1); }
const results = JSON.parse(fs.readFileSync(path.join(__dirname, 'scan-results.json'), 'utf8'));

function get(u) {
  return new Promise((res, rej) => {
    https.get(u, r => {
      if (r.statusCode >= 300 && r.headers.location) return get(r.headers.location).then(res, rej);
      const c = []; r.on('data', d => c.push(d)); r.on('end', () => res(Buffer.concat(c).toString('utf8')));
    }).on('error', rej);
  });
}

(async () => {
  const rows = parseCsv(await get(url));
  const h = rows[0].map(x => x.trim()), I = {}; h.forEach((x, i) => I[x] = i);
  if (I.articleId == null || I['신청링크'] == null) { console.error('헤더에 articleId/신청링크 필요:', h.join(' | ')); process.exit(1); }
  let filled = 0;
  for (const r of rows.slice(1)) {
    const id = (r[I.articleId] || '').trim(); if (!id) continue;
    if (!(r[I['신청링크']] || '').trim() && results[id] && results[id].applyUrl) { r[I['신청링크']] = results[id].applyUrl; filled++; }
  }
  const csv = rows.map(r => r.map(c => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\n');
  fs.writeFileSync(path.join(__dirname, 'sheet-updated.csv'), csv + '\n');
  console.log('신청링크 채움:', filled, '행 → price-update/sheet-updated.csv');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
