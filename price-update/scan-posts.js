'use strict';
// 글 1회 스캔: ①이미지 포맷+프라임여부 ②"참가신청 바로가기"=여행신청링크 ③"프라임"=프라임폼링크
// → scan-results.json {id:{imgs:[{fmt,prime}],applyUrl,primeUrl}} (재개가능)
// → site/image-format.json, site/apply-links.json, site/prime-info.json
// 실행: node price-update/scan-posts.js  (테스트: LIMIT=6 ...)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'index.json'), 'utf8'));
const CAFE = 'europilote';
const N = parseInt(process.env.CONC || '2', 10);
const OUT = path.join(__dirname, 'scan-results.json');
let results = {}; try { results = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) {}

async function scanOne(id, browser) {
  const ctx = await browser.newContext({ storageState: path.join(ROOT, '.auth', 'naver-storage.json') });
  const page = await ctx.newPage();
  try {
    await page.goto(`https://cafe.naver.com/${CAFE}/${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(1800);
    const af = page.frames().find(f => /ArticleRead|\/articles\//.test(f.url()));
    if (!af) return null;
    await af.waitForSelector('img.se-image-resource', { state: 'attached', timeout: 15000 }).catch(() => {});
    const data = await af.evaluate(() => {
      const root = document.querySelector('.se-main-container') || document.body;
      const seen = new Set(), imgs = [];
      for (const i of root.querySelectorAll('img.se-image-resource')) {
        const base = (i.src || '').split('?')[0]; if (!base || seen.has(base)) continue; seen.add(base);
        let name = ''; try { name = decodeURIComponent(base.split('/').pop() || ''); } catch (e) {}
        const m = base.match(/\.([a-z0-9]+)$/i);
        imgs.push({ fmt: m ? m[1].toLowerCase() : 'png', prime: /프라임|멤버십|prime/i.test(name) });
      }
      const A = [...root.querySelectorAll('a')].map(a => ({ t: (a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim(), h: a.href || '', img: !!a.querySelector('img') }));
      return { imgs, anchors: A };
    });
    const ext = data.anchors.filter(a => a.h && !/cafe\.naver\.com|\/articles\/|ArticleRead|blog\.naver|post\.naver|pf\.kakao/.test(a.h));
    const FORMISH = /m\.site\.naver|naver\.me|docs\.google\.com\/(forms|document)|forms\.office|form\.naver|booking|festa|onoffmix|bit\.ly/i;
    // 여행 신청링크: "참가신청" 텍스트 앵커 우선, 없으면 폼같은 href의 이미지앵커(이미지에 링크된 경우)
    let applyUrl = (ext.find(a => /참가\s*신청/.test(a.t)) || {}).h || '';
    if (!applyUrl) { const im = ext.find(a => a.img && FORMISH.test(a.h) && !/forms\.gle/.test(a.h)); if (im) applyUrl = im.h; }
    const primeUrl = (ext.find(a => /forms\.gle/.test(a.h)) || {}).h || '';
    return { imgs: data.imgs, applyUrl, primeUrl };
  } finally { await ctx.close(); }
}

(async () => {
  let ids = index.map(x => x.id).filter(id => !(results[id] && results[id].imgs));
  if (process.env.LIMIT) ids = index.map(x => x.id).slice(0, +process.env.LIMIT);
  console.log('스캔 대상:', ids.length);
  let i = 0, ok = 0, apply = 0, prime = 0, fail = 0;
  async function worker() {
    const browser = await chromium.launch({ headless: true });
    while (i < ids.length) {
      const id = ids[i++];
      try { const r = await scanOne(id, browser); if (r) { results[id] = r; ok++; if (r.applyUrl) apply++; if (r.primeUrl) prime++; } else fail++; }
      catch (e) { fail++; }
      if ((ok + fail) % 25 === 0) { console.log(`${ok + fail}/${ids.length} ok=${ok} 신청${apply} 프라임${prime} fail=${fail}`); fs.writeFileSync(OUT, JSON.stringify(results)); }
    }
    await browser.close();
  }
  await Promise.all(Array(N).fill(0).map(worker));
  fs.writeFileSync(OUT, JSON.stringify(results));
  const fmt = {}, apl = {}, prm = {};
  for (const id in results) {
    const r = results[id]; if (!r.imgs) continue;
    fmt[id] = r.imgs.map(x => x.fmt);
    if (r.applyUrl) apl[id] = r.applyUrl;
    const pos = r.imgs.map((x, k) => x.prime ? k + 1 : 0).filter(Boolean);
    if (r.primeUrl && pos.length) prm[id] = { url: r.primeUrl, pos };
  }
  fs.writeFileSync(path.join(ROOT, 'site', 'image-format.json'), JSON.stringify(fmt));
  fs.writeFileSync(path.join(ROOT, 'site', 'apply-links.json'), JSON.stringify(apl));
  fs.writeFileSync(path.join(ROOT, 'site', 'prime-info.json'), JSON.stringify(prm));
  console.log(`완료: ok=${ok} 신청링크=${Object.keys(apl).length} 프라임=${Object.keys(prm).length} fail=${fail}`);
})();
