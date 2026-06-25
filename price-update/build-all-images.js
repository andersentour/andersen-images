'use strict';
// 전 상품: 카페 본문 스크랩 → WebP 변환 → site/real/{id}/{n}.webp (로컬)
// 재개 가능(이미 있는 폴더 skip). R2 업로드는 별도(upload-r2.js).
// 실행: node price-update/build-all-images.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), https = require('https'), sharp = require('sharp');
const { scrape } = require('./scrape-article');

const ROOT = path.join(__dirname, '..');
const REAL = path.join(ROOT, 'site', 'real');
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'index.json'), 'utf8'));
const N = parseInt(process.env.CONC || '4', 10);

function get(u, tries = 2) {
  return new Promise((resolve, reject) => {
    https.get(u, { headers: { referer: 'https://cafe.naver.com/', 'user-agent': 'Mozilla/5.0' } }, res => {
      if (res.statusCode >= 300 && res.headers.location) return get(res.headers.location, tries).then(resolve, reject);
      if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
      const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve(Buffer.concat(c)));
    }).on('error', e => tries > 0 ? get(u, tries - 1).then(resolve, reject) : reject(e));
  });
}

async function processOne(id, browser) {
  const dir = path.join(REAL, id);
  if (fs.existsSync(dir) && fs.readdirSync(dir).some(f => /\.webp$/.test(f))) return 'skip';
  const urls = await scrape(id, browser);
  if (!urls.length) return 'empty';
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < urls.length; i++) {
    const png = await get(urls[i]);
    const webp = await sharp(png).resize({ width: 1080, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    fs.writeFileSync(path.join(dir, (i + 1) + '.webp'), webp);
  }
  return 'ok:' + urls.length;
}

(async () => {
  fs.mkdirSync(REAL, { recursive: true });
  let ids = index.map(x => x.id);
  if (process.env.LIMIT) ids = ids.slice(0, +process.env.LIMIT);
  let i = 0, ok = 0, skip = 0, empty = 0, fail = 0;
  const failed = [];
  async function worker() {
    const browser = await chromium.launch({ headless: true }); // 워커별 독립 브라우저
    while (i < ids.length) {
      const id = ids[i++];
      try {
        const r = await processOne(id, browser);
        if (r === 'skip') skip++; else if (r === 'empty') { empty++; failed.push(id + ':empty'); } else ok++;
      } catch (e) { fail++; failed.push(id + ':' + e.message.slice(0, 30)); }
      const n = ok + skip + empty + fail;
      if (n % 20 === 0) console.log(`${n}/${ids.length}  ok=${ok} skip=${skip} empty=${empty} fail=${fail}`);
    }
    await browser.close();
  }
  await Promise.all(Array(N).fill(0).map(worker));
  fs.writeFileSync(path.join(__dirname, 'scrape-failed.json'), JSON.stringify(failed, null, 2));
  console.log(`\n완료: ok=${ok} skip=${skip} empty=${empty} fail=${fail}  (실패목록 → scrape-failed.json)`);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
