'use strict';
// 네이버 이미지 URL → 다운로드 → WebP/AVIF 변환 → 용량 비교 (파이프라인 검증)
// 실행: node price-update/fetch-convert-test.js
const https = require('https'), fs = require('fs'), path = require('path');
const sharp = require('sharp');

const URLS = [
  'https://cafeptthumb-phinf.pstatic.net/MjAyNjA1MjdfNjEg/MDAxNzc5ODgwMzUxOTE3.ZWeU9CL3pzDzlFk-Cs3OdaPqdavdSsV3iekGYLBe3K0g.oJJJDaF_p-tzlV8nonrXtDTzMWfBzrDDclTbvqI1ffkg.PNG/6%EC%97%AC_5%EC%9B%94%EB%B8%94%ED%94%84_%EA%B0%80%EC%A1%B1_-_3.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNjA1MjdfMTg0/MDAxNzc5ODgwMzUxMDQy.zyz_chs4bxT6r-UA267zis26ystAxfkxLdNSynmVq1Ag.rrsBMV5KEayrLVMCw2xNdDWL01xJkul8iVB7cyAazmQg.PNG/6%EC%97%AC_5%EC%9B%94%EB%B8%94%ED%94%84_%EA%B0%80%EC%A1%B1_-_4.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNjA0MjFfMjEx/MDAxNzc2NzYxNjk4NTY2.YFp_PTwT6fnEBKYDCsKbsZKyTqySwPvHzzFCud0W3eIg.Hv1un6UAt7Z9HgtglByNlicSiGxpjwSuFwQi27xmgBUg.PNG/6%EC%97%AC_5%EC%9B%94%EB%B8%94%ED%94%84_%EA%B0%80%EC%A1%B1_-_5.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNjA0MjFfMjU1/MDAxNzc2NzYxNjk4NjU4.wVHPcq17OtUj7zvhVLx3wCDXGjZwd7tkL-k_brdj97Qg.wL0r8biqpzbSPR4aEvgzziKmCF3FbRxujTn1d3_bvH4g.PNG/6%EC%97%AC_5%EC%9B%94%EB%B8%94%ED%94%84_%EA%B0%80%EC%A1%B1_-_6.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNjA0MjFfMTc5/MDAxNzc2NzYxNjk4ODUz.OTSieNOUVa7OHEg9ChY5uF8b-VROVbULnnGSkU16GTgg.fIj9nzkNQrziv_KuvO78-HgR1JsO8wVj8kWi7sJuhy8g.PNG/6%EC%97%AC_5%EC%9B%94%EB%B8%94%ED%94%84_%EA%B0%80%EC%A1%B1_-_7.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNjA0MjFfMjc5/MDAxNzc2NzYxNjk4NzE1.LZnECkBbdGVWjyDpqgGpMxWftFakCHSVs77aU5LkxXwg.l-l21t-ho32ejBdZQN4r9jHK3jj8lod4Kd_5Xh3prmog.PNG/6%EC%97%AC_5%EC%9B%94%EB%B8%94%ED%94%84_%EA%B0%80%EC%A1%B1_-_8.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNjA0MjFfMTU3/MDAxNzc2NzYxNjk4ODE0.CFvML8a9-olXC8Z0R43FZM9kBmpF9JtTUzSGqtUhMY4g.1XfrLHhJh4rVi9tz03Yx7kIV6e0DAK9kccKITsS3Ws0g.PNG/6%EC%97%AC_5%EC%9B%94%EB%B8%94%ED%94%84_%EA%B0%80%EC%A1%B1_-_9.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNTEyMTFfMTEy/MDAxNzY1NDQ5NjQxMTcz.WJ9PVoOq1lOlQ0MwBmeX55MOC-JYsKwjp9d_cwkgRTMg.fs0RM4SdqT_bz2WUMVTYHSH3W6GL87MTafHjih5eSh0g.PNG/6%EC%97%AC_5%EC%9B%94%EB%B8%94%ED%94%84_%EA%B0%80%EC%A1%B1_-_10.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNTEyMTFfMjAg/MDAxNzY1NDQ5NjQxMjM1.572tCiSd6x2vHY1o3kGcULDaXv_l59t0vPTsSn1_Fxcg.iA6EHESKXRXqqP9uqOyybMiqRNyAdUwldnRVTZHV_QUg.PNG/6%EC%97%AC_5%EC%9B%94%EB%B8%94%ED%94%84_%EA%B0%80%EC%A1%B1_-_11.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNjAzMTZfOTQg/MDAxNzczNjUyNzE5Nzk2.ppDSD2Poh3DErTfiB5717EE6c2vVYWtWh6GuAHFThdIg.UWSRwIqpFUckhI-4WeuEEBpt4IxHNBux3J2Cagab7qQg.PNG/6%EC%97%AC_5%EC%9B%94%EB%B8%94%ED%94%84_%EA%B0%80%EC%A1%B1_-_12.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNjAzMTdfMjM1/MDAxNzczNzEzMDUzNTA2.ZkrmVP52n2KGvBlXyw320TtGY5oeMwf0g56QmPBcJ8Qg.G6NSUj9jZSI76z9KVZ4tTiEB4oyW-Y13y-STljl-g58g.PNG/%EC%95%88%EB%8D%B0%EB%A5%B4%EC%84%BC_%EC%86%8C%EA%B0%9C_-_1_%EC%B5%9C%EC%A2%85.png?type=w1600',
  'https://cafeptthumb-phinf.pstatic.net/MjAyNjA1MTdfODgg/MDAxNzc4OTc5OTQ1MDk1.Wbq-hr5xA-CTrewIb3qOioGUYtDYZN0wo_GgqB6SfA4g.lwoS4XBDtCnVWqJWcAZe7z6KByE9tztvfE0brjFNZLsg.PNG/%EC%95%88%EB%8D%B0%EB%A5%B4%EC%84%BC_%ED%94%84%EB%9D%BC%EC%9E%84_%EB%A9%A4%EB%B2%84%EC%8B%AD_%EC%A7%81%EC%82%AC%EA%B0%81%ED%98%95_4.png?type=w1600',
];

const OUT = path.join(__dirname, 'img-test');
fs.mkdirSync(OUT, { recursive: true });
const KB = n => (n / 1024).toFixed(0) + 'KB';

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { referer: 'https://cafe.naver.com/europilote/61140', 'user-agent': 'Mozilla/5.0' } }, res => {
      if (res.statusCode >= 300 && res.headers.location) return get(res.headers.location).then(resolve, reject);
      if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
      const ch = []; res.on('data', c => ch.push(c)); res.on('end', () => resolve(Buffer.concat(ch)));
    }).on('error', reject);
  });
}

(async () => {
  let tPng = 0, tWebp = 0, tAvif = 0;
  for (let i = 0; i < URLS.length; i++) {
    const n = i + 1;
    const png = await get(URLS[i]);
    const webp = await sharp(png).resize({ width: 1080, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    const avif = await sharp(png).resize({ width: 1080, withoutEnlargement: true }).avif({ quality: 50 }).toBuffer();
    fs.writeFileSync(path.join(OUT, `61140-${n}.webp`), webp);
    fs.writeFileSync(path.join(OUT, `61140-${n}.avif`), avif);
    const meta = await sharp(png).metadata();
    tPng += png.length; tWebp += webp.length; tAvif += avif.length;
    console.log(`[${n}] ${meta.width}x${meta.height}  PNG ${KB(png.length)} → WebP ${KB(webp.length)} / AVIF ${KB(avif.length)}`);
  }
  console.log('─'.repeat(50));
  console.log(`합계 ${URLS.length}장:  PNG ${(tPng/1024/1024).toFixed(1)}MB → WebP ${(tWebp/1024/1024).toFixed(1)}MB (${(100-tWebp/tPng*100).toFixed(0)}%↓) / AVIF ${(tAvif/1024/1024).toFixed(1)}MB (${(100-tAvif/tPng*100).toFixed(0)}%↓)`);
  console.log('→ price-update/img-test/ 에 저장');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
