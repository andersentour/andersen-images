'use strict';
// 구글시트(웹에 게시한 CSV) → changes.json (newText 채워진 행만, fileKey 붙여서)
// 실행: node price-update/fetch-changes.js "<게시된_CSV_URL>"
//  또는: SHEET_CSV_URL=... node price-update/fetch-changes.js
const https = require('https'), fs = require('fs'), path = require('path');
const { parseCsv } = require('../lib/csv-rules');

const url = process.argv[2] || process.env.SHEET_CSV_URL;
if (!url) { console.error('사용법: node fetch-changes.js "<게시된 시트 CSV URL>"'); process.exit(1); }

https.get(url, res => {
  if (res.statusCode >= 300 && res.headers.location) { // redirect (구글 게시 URL은 리다이렉트함)
    return https.get(res.headers.location, r2 => collect(r2));
  }
  collect(res);
}).on('error', e => { console.error('네트워크 오류:', e.message); process.exit(1); });

function collect(res) {
  let d = ''; res.on('data', c => d += c); res.on('end', () => {
    const rows = parseCsv(d), h = rows[0].map(x => x.trim()), I = {}; h.forEach((x, i) => I[x] = i);
    const man = parseCsv(fs.readFileSync(path.join(__dirname, '..', 'naver-update-manifest.csv'), 'utf8'));
    const mh = man[0], ai = mh.indexOf('articleId'), fi = mh.indexOf('figmaFileKey');
    const key = {}; man.slice(1).forEach(r => key[r[ai]] = r[fi]);
    const changes = [];
    for (const r of rows.slice(1)) {
      const id = r[I.articleId], cur = r[I.currentText], nw = (r[I.newText] || '').trim();
      if (nw && nw !== cur) changes.push({ articleId: id, fileKey: key[id], currentText: cur, newText: nw });
    }
    fs.writeFileSync(path.join(__dirname, 'changes.json'), JSON.stringify(changes, null, 2));
    const byFile = {}; changes.forEach(c => byFile[c.fileKey] = (byFile[c.fileKey] || 0) + 1);
    console.log('변경', changes.length, '건 → price-update/changes.json');
    console.log('파일(fileKey)별:', JSON.stringify(byFile));
  });
}
