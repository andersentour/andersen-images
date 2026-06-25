'use strict';
// 네이버 카페 본문 이미지 URL을 순서대로 추출
// 본문은 cafe.naver.com/{cafe}/{id} 안의 ArticleRead iframe → img.se-image-resource
// 실행: node price-update/scrape-article.js <articleId>
const { chromium } = require('playwright');
const CAFE = process.env.CAFE || 'europilote';

async function scrape(id, browser) {
  const own = !browser;
  if (own) browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ storageState: '.auth/naver-storage.json' });
  const page = await ctx.newPage();
  try {
    await page.goto(`https://cafe.naver.com/${CAFE}/${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (/nid\.naver\.com\/.*login/.test(page.url())) throw new Error('로그인 필요');
    await page.waitForTimeout(2500);
    const af = page.frames().find(f => /ArticleRead|\/articles\//.test(f.url()));
    if (!af) throw new Error('본문 프레임 없음');
    await af.waitForSelector('img.se-image-resource', { state: 'attached', timeout: 15000 });
    // 모든 이미지 로딩 보장
    for (let i = 0; i < 5; i++) { await af.evaluate(() => window.scrollBy(0, 2500)).catch(() => {}); await page.waitForTimeout(450); }
    let imgs = await af.evaluate(() => {
      const root = document.querySelector('.se-main-container') || document; // 본문만(관련글/댓글 제외)
      const seen = new Set(), out = [];
      for (const i of root.querySelectorAll('img.se-image-resource')) {
        const base = (i.src || i.getAttribute('src') || '').split('?')[0];
        if (!base || seen.has(base)) continue; seen.add(base); out.push(base);
      }
      return out;
    });
    return imgs.map(u => u + '?type=w1600'); // 고해상 원본
  } finally { await ctx.close(); if (own) await browser.close(); }
}

if (require.main === module) {
  const id = (process.argv[2] || '61140').match(/(\d{4,6})/)[1];
  scrape(id).then(imgs => {
    console.log('articleId', id, '· 본문 이미지', imgs.length, '장');
    imgs.forEach((u, i) => console.log(`  [${i + 1}] ${decodeURIComponent((u.split('/').pop() || '')).slice(0, 50)}`));
  }).catch(e => { console.error('ERR', e.message); process.exit(1); });
}
module.exports = { scrape };
