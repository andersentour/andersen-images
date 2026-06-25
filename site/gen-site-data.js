'use strict';
// 매니페스트 + v3 CSV → 상품별 JSON(site/data/{id}.json) + index.json
// 실행: node site/gen-site-data.js
const fs = require('fs'), path = require('path');
const { parseCsv } = require('../lib/csv-rules');
const { classify } = require('./lib/categorize');

const ROOT = path.join(__dirname, '..');
const man = parseCsv(fs.readFileSync(path.join(ROOT, 'naver-update-manifest.csv'), 'utf8'));
const mh = man[0], mi = n => mh.indexOf(n);
const v3 = parseCsv(fs.readFileSync(path.join(ROOT, 'naver-cafe-figma-price-rules-v3-template.csv'), 'utf8'));
const vh = v3[0], vi = n => vh.indexOf(n);

const price = {};
v3.slice(1).forEach(r => {
  price[r[vi('articleId')]] = {
    regular: r[vi('currentRegularPriceText')] || '',
    fee: r[vi('currentFeeText')] || '',
    deadline: r[vi('currentDeadlineText')] || '',
  };
});

// 구글시트 override (fetch-overrides.js가 생성). {articleId:{salePrice,regularPrice,deadline,applyUrl}}
let overrides = {};
try { overrides = JSON.parse(fs.readFileSync(path.join(__dirname, 'overrides.json'), 'utf8')); } catch (e) {}
// 스캔으로 뽑은 신청폼 링크 (scan-posts.js). 시트 신청링크가 우선, 없으면 이걸 사용
let applyLinks = {};
try { applyLinks = JSON.parse(fs.readFileSync(path.join(__dirname, 'apply-links.json'), 'utf8')); } catch (e) {}

const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const index = [];

for (const r of man.slice(1)) {
  const id = r[mi('articleId')];
  const title = r[mi('title')] || '';
  const file = r[mi('file')] || '';
  // NOTE(P2): 현재 이미지 목록은 가격위치(replacePositions)만. 풀이미지 순서는 export 단계에서 보강.
  const positions = (r[mi('replacePositions')] || '').split('|').filter(Boolean).map(Number);
  const p = price[id] || {};
  const ov = overrides[id] || {};
  const salePrice = ov.salePrice || p.fee;
  const regularPrice = ov.regularPrice || p.regular;
  const deadline = ov.deadline || p.deadline;
  const cls = classify(title, file, deadline);
  const images = positions.map(n => ({ n, avif: `trips/${id}/${n}.avif`, webp: `trips/${id}/${n}.webp` }));

  const data = {
    id, title, file, shortName: cls.shortName,
    category: cls.category, status: cls.status, season: cls.season, seasonLabel: cls.seasonLabel, sortKey: cls.sortKey,
    regularPrice, salePrice, deadline,
    applyUrl: ov.applyUrl || applyLinks[id] || '',
    images,
    naverUrl: r[mi('naverUrl')] || '',
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  fs.writeFileSync(path.join(dataDir, id + '.json'), JSON.stringify(data, null, 2));
  index.push({ id, shortName: cls.shortName, title, category: cls.category, status: cls.status, seasonLabel: cls.seasonLabel, sortKey: cls.sortKey, salePrice, deadline, imgCount: images.length });
}

fs.writeFileSync(path.join(__dirname, 'index.json'), JSON.stringify(index, null, 2));
const dist = {};
index.forEach(x => dist[x.category] = (dist[x.category] || 0) + 1);
console.log('생성 상품:', index.length);
console.log('카테고리 분포:', JSON.stringify(dist));
const noFee = index.filter(x => !x.salePrice).length;
console.log('할인가 누락:', noFee, '/ 이미지0:', index.filter(x => !x.imgCount).length);
