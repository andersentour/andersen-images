'use strict';

// v3 price-rules CSV의 비어있는 current* 칸을 제목에서 파싱해 채운다.
// - currentFeeText: 할인참가비 (A->B면 B, 단일이면 그 값)
// - currentRegularPriceText: 정가 (A->B의 A. 단일가면 비움)
// - currentDeadlineText: 마감일 (~M.D). 선착순/모집종료/없음 → 비움(manualReview)
// 이미 값이 있는 칸은 덮어쓰지 않는다. lib/csv-rules 파서를 재사용한다.
//
//   node fill-current-values.js

const fs = require('fs');
const path = require('path');
const { parseCsv } = require('./lib/csv-rules');

const CSV = path.join(__dirname, 'naver-cafe-figma-price-rules-v3-template.csv');

function parseFee(title) {
  const arrow = title.match(/([\d.]+)\s*만원\s*(?:->|→|–>|—>)\s*([\d.]+)\s*만원/);
  if (arrow) return { fee: arrow[2] + '만원', original: arrow[1] + '만원' };
  const all = [...title.matchAll(/([\d.]+)\s*만원/g)].map((m) => m[1] + '만원');
  if (all.length === 1) return { fee: all[0], original: '' };
  return { fee: '', original: '' }; // 없음 또는 다중 → 비움(manualReview)
}

function parseDeadline(title) {
  const m = title.match(/~\s*(\d{1,2}\.\d{1,2})/);
  return m ? m[1] : '';
}

const text = fs.readFileSync(CSV, 'utf8');
const rows = parseCsv(text);
const header = rows[0].map((h) => h.trim());
const idx = {};
header.forEach((h, i) => (idx[h] = i));

let feeFilled = 0, feeEmpty = 0, dlFilled = 0, dlEmpty = 0;
const dataLines = [];

for (let r = 1; r < rows.length; r += 1) {
  const cells = rows[r].slice();
  while (cells.length < header.length) cells.push('');

  const title = cells[idx.currentTitle] || '';
  const fee = parseFee(title);
  const dl = parseDeadline(title);

  if (!cells[idx.currentFeeText].trim()) {
    if (fee.fee) { cells[idx.currentFeeText] = fee.fee; feeFilled++; } else feeEmpty++;
  }
  if (fee.original && !cells[idx.currentRegularPriceText].trim()) {
    cells[idx.currentRegularPriceText] = fee.original;
  }
  if (!cells[idx.currentDeadlineText].trim()) {
    if (dl) { cells[idx.currentDeadlineText] = dl; dlFilled++; } else dlEmpty++;
  }

  dataLines.push(cells);
}

const q = (f) => '"' + String(f).replace(/"/g, '""') + '"';
const out = [header.join(',')].concat(dataLines.map((row) => row.map(q).join(',')));
fs.writeFileSync(CSV, out.join('\n') + '\n', 'utf8');

console.log(`data rows      : ${rows.length - 1}`);
console.log(`fee  filled    : ${feeFilled}   (empty/manual: ${feeEmpty})`);
console.log(`deadline filled: ${dlFilled}   (none-선착순등: ${dlEmpty})`);
