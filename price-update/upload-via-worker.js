'use strict';
// site/real/{id}/*.webp → Worker(PUT) → R2. S3 차단 우회.
// 필요 env: UPLOAD_WORKER_URL, UPLOAD_SECRET
// 실행: node -r dotenv/config price-update/upload-via-worker.js
const fs = require('fs'), path = require('path');
const URL_BASE = process.env.UPLOAD_WORKER_URL, SECRET = process.env.UPLOAD_SECRET;
if (!URL_BASE || !SECRET) { console.error('UPLOAD_WORKER_URL / UPLOAD_SECRET 필요'); process.exit(1); }

const REAL = path.join(__dirname, '..', 'site', 'real');
const tasks = [];
for (const id of fs.readdirSync(REAL)) {
  const dir = path.join(REAL, id); if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir)) if (/\.webp$/.test(f)) tasks.push({ key: `trips/${id}/${f}`, file: path.join(dir, f) });
}

(async () => {
  console.log('업로드 대상:', tasks.length, '개');
  let i = 0, ok = 0, fail = 0; const failed = [];
  const N = 16;
  async function putOne(t) {
    const body = fs.readFileSync(t.file);
    for (let a = 0; a < 3; a++) {
      try {
        const res = await fetch(`${URL_BASE}/${t.key}`, { method: 'PUT', headers: { 'x-auth': SECRET, 'content-type': 'image/webp' }, body });
        if (res.ok) return true;
        if (a === 2) failed.push(t.key + ':' + res.status);
      } catch (e) { if (a === 2) failed.push(t.key + ':' + e.message.slice(0, 30)); }
      await new Promise(r => setTimeout(r, 300 * (a + 1)));
    }
    return false;
  }
  async function worker() {
    while (i < tasks.length) {
      const t = tasks[i++];
      if (await putOne(t)) ok++; else fail++;
      const n = ok + fail; if (n % 300 === 0) console.log(`${n}/${tasks.length} ok=${ok} fail=${fail}`);
    }
  }
  await Promise.all(Array(N).fill(0).map(worker));
  fs.writeFileSync(path.join(__dirname, 'upload-failed.json'), JSON.stringify(failed, null, 2));
  console.log(`완료: ok=${ok} fail=${fail}  (실패 → upload-failed.json)`);
})();
