'use strict';
// 각 글의 본문 이미지 원본 포맷(png/jpeg)을 순서대로 기록 → site/image-format.json {id:[fmt,...]}
// 다운로드 없이 URL만 (가벼움). jpeg=후기사진 / png=디자인·안내 구분용.
// 실행: node price-update/gen-image-format.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const CAFE = 'europilote';
const ROOT = path.join(__dirname, '..');
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'index.json'), 'utf8'));
const N = parseInt(process.env.CONC || '3', 10);

async function formatsOf(id, browser) {
  const ctx = await browser.newContext({ storageState: path.join(ROOT, '.auth', 'naver-storage.json') });
  const page = await ctx.newPage();
  try {
    await page.goto(`https://cafe.naver.com/${CAFE}/${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(1800);
    const af = page.frames().find(f => /ArticleRead|\/articles\//.test(f.url()));
    if (!af) return [];
    await af.waitForSelector('img.se-image-resource', { state: 'attached', timeout: 15000 });
    const urls = await af.evaluate(() => {
      const root = document.querySelector('.se-main-container') || document;
      const seen = new Set(), out = [];
      for (const i of root.querySelectorAll('img.se-image-resource')) {
        const base = (i.src || i.getAttribute('src') || '').split('?')[0];
        if (!base || seen.has(base)) continue; seen.add(base); out.push(base);
      }
      return out;
    });
    return urls.map(u => { const m = u.match(/\.([a-z0-9]+)$/i); return m ? m[1].toLowerCase() : 'png'; });
  } finally { await ctx.close(); }
}

(async () => {
  let out = {}; try { out = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'image-format.json'), 'utf8')); } catch (e) {}
  let ok = 0, fail = 0, i = 0;
  const ids = index.map(x => x.id).filter(id => !(out[id] && out[id].length)); // 이미 된 건 skip(재개)
  console.log('남은(미수집):', ids.length, '개');
  async function worker() {
    const browser = await chromium.launch({ headless: true });
    while (i < ids.length) {
      const id = ids[i++];
      try { const f = await formatsOf(id, browser); if (f.length) { out[id] = f; ok++; } else fail++; }
      catch (e) { fail++; }
      if ((ok + fail) % 25 === 0) console.log(`${ok + fail}/${ids.length} ok=${ok} fail=${fail}`);
    }
    await browser.close();
  }
  await Promise.all(Array(N).fill(0).map(worker));
  fs.writeFileSync(path.join(ROOT, 'site', 'image-format.json'), JSON.stringify(out));
  console.log(`완료: ok=${ok} fail=${fail} → site/image-format.json`);
})();
