'use strict';
// 구글시트에 붙여넣을 시드 CSV 생성 (전 상품 + 현재 참가비/정가/마감, 신청링크 빈칸)
// 실행: node price-update/gen-sheet-seed.js
const fs = require('fs'), path = require('path');
const { parseCsv } = require('../lib/csv-rules');
const ROOT = path.join(__dirname, '..');
const man = parseCsv(fs.readFileSync(path.join(ROOT, 'naver-update-manifest.csv'), 'utf8'));
const mh = man[0], mi = n => mh.indexOf(n);
const v3 = parseCsv(fs.readFileSync(path.join(ROOT, 'naver-cafe-figma-price-rules-v3-template.csv'), 'utf8'));
const vh = v3[0], vi = n => vh.indexOf(n);
const fee = {}, reg = {}, dl = {};
v3.slice(1).forEach(r => { const id = r[vi('articleId')]; fee[id] = r[vi('currentFeeText')] || ''; reg[id] = r[vi('currentRegularPriceText')] || ''; dl[id] = r[vi('currentDeadlineText')] || ''; });

const rows = [['articleId', '상품명', '참가비', '정가', '마감', '신청링크']];
for (const r of man.slice(1)) {
  const id = r[mi('articleId')], title = (r[mi('title')] || '').replace(/[",]/g, ' ');
  rows.push([id, title, fee[id] || '', reg[id] || '', dl[id] || '', '']);
}
const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
fs.writeFileSync(path.join(__dirname, 'sheet-seed.csv'), csv + '\n');
console.log('시드 생성:', rows.length - 1, '행 → price-update/sheet-seed.csv (구글시트에 가져오기/붙여넣기)');
