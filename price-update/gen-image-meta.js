'use strict';
// site/real/{id}/{n}.webp 치수 읽어 site/image-meta.json 생성 ({id:[{n,w,h}]})
// 후기(정상비율) vs 디자인(세로 긺) 구분용. 실행: node price-update/gen-image-meta.js
const fs = require('fs'), path = require('path'), sharp = require('sharp');
const REAL = path.join(__dirname, '..', 'site', 'real');

(async () => {
  const ids = fs.readdirSync(REAL).filter(d => { try { return fs.statSync(path.join(REAL, d)).isDirectory(); } catch (e) { return false; } });
  const meta = {}; const ratios = [];
  let done = 0;
  const N = 12, queue = ids.slice();
  async function worker() {
    while (queue.length) {
      const id = queue.shift();
      const dir = path.join(REAL, id);
      const files = fs.readdirSync(dir).filter(f => /^\d+\.webp$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b));
      const arr = [];
      for (const f of files) {
        const n = parseInt(f);
        try { const m = await sharp(path.join(dir, f)).metadata(); arr.push({ n, w: m.width, h: m.height }); ratios.push(m.height / m.width); }
        catch (e) { arr.push({ n, w: 0, h: 0 }); }
      }
      meta[id] = arr; done++;
      if (done % 100 === 0) console.log(done + '/' + ids.length);
    }
  }
  await Promise.all(Array(N).fill(0).map(worker));
  fs.writeFileSync(path.join(__dirname, '..', 'site', 'image-meta.json'), JSON.stringify(meta));
  ratios.sort((a, b) => a - b);
  const pct = p => ratios[Math.floor(ratios.length * p)].toFixed(2);
  const tall = ratios.filter(r => r >= 2).length;
  console.log('총', ratios.length, '장 →', ids.length, '상품');
  console.log('h/w 분포: p10', pct(0.1), 'p30', pct(0.3), 'p50', pct(0.5), 'p70', pct(0.7), 'p90', pct(0.9));
  console.log('h/w>=2(디자인 추정):', tall, '/ <2(후기 추정):', ratios.length - tall);
})();
