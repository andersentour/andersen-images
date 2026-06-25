'use strict';
// 6겨 Figma 페이지 → 네이버 게시글(articleId) 매칭 제안표 생성기 (v2: 겨울시즌 가중치).
//   node match-6gyeo-frames.js

const fs = require('fs');
const path = require('path');
const { parseCsv } = require('./lib/csv-rules');

const num = (s) => (s.match(/[\d.]+\s*만원/g) || []).map((x) => parseFloat(x));
const clean = (s) => s
  .replace(/\[[^\]]*\]/g, '').replace(/\([^)]*\)/g, '')
  .replace(/[\d.]+\s*만원/g, '').replace(/~\s*[\d.\/]+/g, '')
  .replace(/조기모집특가|런칭특가|특가모집|조기모집|슈퍼얼리버드|얼리버드|특별가|런칭|특가|모집|조기/g, '')
  .replace(/[^가-힣A-Za-z0-9]/g, '');
const bigrams = (s) => { const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };
const jac = (a, b) => { let n = 0; a.forEach((x) => { if (b.has(x)) n++; }); return n / ((a.size + b.size - n) || 1); };

const ABBR = { 미아이비: '미국아이비', 미영: '미국영어', 북동남: '북유럽동유럽남유럽', 꿈여: '꿈찾기여대생', 런파: '런던파리', 영영: '영국영어', 서영: '서유럽영국', 서남: '서유럽남유럽' };
const expand = (s) => { for (const k in ABBR) s = s.split(k).join(ABBR[k]); return s; };

// 여름/가을/추석 글은 감점만 (겨울 글에 가점 X — 과보정 방지). 봄방학은 아래 별도 로직.
function seasonScore(title) {
  let s = 0;
  const m = title.match(/\[20\d\d\.(\d{1,2})/);
  if (m) { const mo = +m[1]; if (mo >= 6 && mo <= 11) s -= 0.8; }
  if (/여름방학|추석|가정의달/.test(title)) s -= 0.8;
  return s;
}

const board = parseCsv(fs.readFileSync(path.join(__dirname, 'naver-cafe-board-article-links.csv'), 'utf8'));
const bh = board[0].map((x) => x.trim());
const bi = {}; bh.forEach((h, i) => (bi[h] = i));
const posts = board.slice(1).map((r) => ({ id: r[bi.articleId], title: r[bi.title] }))
  .filter((p) => p.id && p.title)
  .map((p) => ({ ...p, prices: num(p.title), bg: bigrams(clean(p.title)), ss: seasonScore(p.title), bom: /봄방학/.test(p.title) }));

let pages = [];
const dir = path.join(__dirname, 'figma-6여-작업');
fs.readdirSync(dir).filter((f) => /^enum-6gyeo-chunk-.*\.json$/.test(f))
  .forEach((f) => { pages = pages.concat(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); });
pages.sort((a, b) => a.i - b.i);

const rows = [];
for (const pg of pages) {
  const fprices = new Set();
  pg.fr.forEach((f) => f.pr.forEach((x) => { const v = parseFloat(x); if (v >= 300) fprices.add(v); }));
  const rawName = pg.p.replace(/^6겨_?/, '').replace(/[_\s]*\d{1,2}\.\d{1,2}\s*$/, '');
  const isBom = /^\s*봄/.test(rawName);
  const fbg = bigrams(expand(clean(rawName)));
  const scored = posts.map((p) => {
    const overlap = p.prices.filter((x) => fprices.has(x)).length;
    const pm = overlap > 0;
    const kw = jac(fbg, p.bg);
    let score = overlap * 0.7 + 1.2 * kw + p.ss;
    if (isBom) score += p.bom ? 0.4 : -0.3;
    else score += p.bom ? -0.5 : 0;
    return { p, pm, kw, overlap, score };
  }).sort((a, b) => b.score - a.score);
  const top = scored[0], sec = scored[1];
  let flag = 'OK';
  if (!top || !top.pm) flag = 'NO_PRICE';
  else if (top.kw < 0.12) flag = 'LOW_KW';
  else if (sec && sec.pm && (top.score - sec.score) < 0.08) flag = 'AMBIG';
  rows.push({ page: pg.p, id: top ? top.p.id : '', title: top ? top.p.title : '', pm: !!(top && top.pm), kw: top ? top.kw.toFixed(2) : '', flag });
}

const pad = (s, n) => String(s == null ? '' : s).padEnd(n);
console.log(pad('figmaPage', 32), pad('post#', 7), pad('가', 3), pad('kw', 5), pad('flag', 9), 'boardTitle');
console.log('-'.repeat(118));
rows.forEach((r) => console.log(pad(r.page, 32), pad(r.id, 7), pad(r.pm ? 'Y' : 'N', 3), pad(r.kw, 5), pad(r.flag, 9), (r.title || '').slice(0, 46)));
const ok = rows.filter((r) => r.flag === 'OK').length;
console.log(`\n총 ${rows.length}페이지 | OK ${ok} | 검수필요 ${rows.length - ok}`);

const out = ['figmaPage,articleId,flag,boardTitle'];
rows.forEach((r) => out.push(`"${r.page}","${r.id}","${r.flag}","${(r.title || '').replace(/"/g, '""')}"`));
fs.writeFileSync(path.join(dir, '6gyeo-match-proposal.csv'), out.join('\n') + '\n');
