'use strict';
// 네이버 카페 글의 본문 이미지 URL을 순서대로 추출 + 1장 다운로드 테스트
// 실행: node price-update/scrape-test.js [articleUrl]
const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const url = process.argv[2] || 'https://cafe.naver.com/europilote/61140';
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ storageState: '.auth/naver-storage.json' });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

  const finalUrl = page.url();
  if (/nid\.naver\.com|login/.test(finalUrl)) { console.log('로그인 벽:', finalUrl); await browser.close(); return; }

  // lazy 로딩 트리거: 여러 번 스크롤
  for (let p = 0; p < 3; p++) {
    await page.evaluate(async () => {
      window.scrollTo(0, 0);
      await new Promise(res => { let y = 0; const t = setInterval(() => { window.scrollBy(0, 700); y += 700; if (y > document.body.scrollHeight + 2000) { clearInterval(t); res(); } }, 100); });
    });
    await page.waitForTimeout(1200);
  }

  // 프레임별로 본문 이미지 수집 (본문은 cafe_main iframe 안)
  const CONTENT_RE = '(cafeptthumb|postfiles|cafefiles|blogfiles|mblogthumb)';
  async function collectFrom(fr) {
    try { await fr.evaluate(async () => { await new Promise(r => { let y = 0; const t = setInterval(() => { window.scrollBy(0, 800); y += 800; if (y > document.body.scrollHeight + 1500) { clearInterval(t); r(); } }, 90); }); }); } catch (e) {}
    return fr.evaluate((reSrc) => {
      const C = new RegExp(reSrc + '-?\\w*\\.pstatic\\.net');
      const seen = new Set(), out = [];
      for (const i of document.querySelectorAll('img')) {
        const u = [i.getAttribute('data-src'), i.currentSrc, i.src, i.getAttribute('src')].find(c => c && C.test(c));
        if (!u) continue; const b = u.split('?')[0]; if (seen.has(b)) continue; seen.add(b); out.push(u);
      }
      return out;
    }, CONTENT_RE).catch(() => []);
  }
  console.log('프레임 수:', page.frames().length);
  page.frames().forEach(f => console.log('  frame:', (f.url() || '').slice(0, 80)));
  let imgs = [];
  for (const fr of page.frames()) { const r = await collectFrom(fr); if (r.length > imgs.length) imgs = r; }

  console.log('최종 URL:', finalUrl);
  console.log('본문 이미지 수:', imgs.length);
  imgs.slice(0, 14).forEach((u, i) => console.log(`  [${i + 1}] ${u.slice(0, 115)}`));

  if (imgs.length) {
    const resp = await ctx.request.get(imgs[0], { headers: { referer: url } });
    const buf = await resp.body();
    fs.writeFileSync('/tmp/naver-img-test.bin', buf);
    console.log('1장 다운로드:', resp.status(), buf.length, 'bytes', resp.headers()['content-type']);
  }
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
