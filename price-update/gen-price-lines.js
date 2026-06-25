'use strict';
// v3 CSV(단일가) + multi-price.json(다가격) → price-lines.csv (구글시트로 옮겨 채울 양식)
// 실행: node price-update/gen-price-lines.js
const fs = require('fs'), path = require('path');
const { parseCsv } = require('../lib/csv-rules');
const ROOT = path.join(__dirname, '..');

const man = parseCsv(fs.readFileSync(path.join(ROOT, 'naver-update-manifest.csv'), 'utf8'));
const mh = man[0], mi = n => mh.indexOf(n);
const v3 = parseCsv(fs.readFileSync(path.join(ROOT, 'naver-cafe-figma-price-rules-v3-template.csv'), 'utf8'));
const vh = v3[0], vi = n => vh.indexOf(n);
const fee = {};
v3.slice(1).forEach(r => fee[r[vi('articleId')]] = r[vi('currentFeeText')] || '');
const multi = JSON.parse(fs.readFileSync(path.join(__dirname, 'multi-price.json'), 'utf8'));

const rows = [['articleId', 'file', 'title', 'label', 'currentText', 'newText', 'note']];
let single = 0, multiN = 0, confirmN = 0;
for (const r of man.slice(1)) {
  const id = r[mi('articleId')], file = r[mi('file')], title = (r[mi('title')] || '').replace(/[",]/g, ' ');
  if (multi[id] && multi[id].prices) {
    const note = multi[id].confirm ? '다가격·항목확정필요' : '다가격';
    if (multi[id].confirm) confirmN++; else multiN++;
    for (const p of multi[id].prices) rows.push([id, file, title, p.label, p.current, '', note]);
  } else {
    single++;
    rows.push([id, file, title, '할인 참가비', fee[id] || '', '', '']);
  }
}
const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
fs.writeFileSync(path.join(__dirname, 'price-lines.csv'), csv + '\n');
console.log('생성:', rows.length - 1, '줄 |', '단일가', single, '/ 다가격(확정)', multiN, '/ 다가격(확정필요)', confirmN);
console.log('→ price-update/price-lines.csv');
