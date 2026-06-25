'use strict';
// site/real/{id}/*.webp → R2 trips/{id}/{n}.webp (S3 호환 API, 병렬)
// 필요 env: R2_ACCOUNT_ID, R2_ACCESS_KEY, R2_SECRET_KEY, (R2_BUCKET 기본 andersen-images)
// 실행: node -r dotenv/config price-update/upload-r2.js   (또는 env 직접 export 후 node ...)
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const fs = require('fs'), path = require('path');

const ACCOUNT = process.env.R2_ACCOUNT_ID || '914479d40a2e0191bc5ab2f8f9d3f989';
const BUCKET = process.env.R2_BUCKET || 'andersen-images';
if (!process.env.R2_ACCESS_KEY || !process.env.R2_SECRET_KEY) { console.error('R2_ACCESS_KEY / R2_SECRET_KEY 환경변수 필요'); process.exit(1); }

const r2 = new S3Client({
  region: 'auto',
  endpoint: `https://${ACCOUNT}.r2.cloudflarestorage.com`,
  forcePathStyle: true, // 버킷을 경로로(인증서 *.r2... 와 호스트 일치)
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY, secretAccessKey: process.env.R2_SECRET_KEY },
});

const REAL = path.join(__dirname, '..', 'site', 'real');
const tasks = [];
for (const id of fs.readdirSync(REAL)) {
  const dir = path.join(REAL, id); if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir)) { if (/\.webp$/.test(f)) tasks.push({ key: `trips/${id}/${f}`, file: path.join(dir, f) }); }
}

(async () => {
  console.log('업로드 대상:', tasks.length, '개');
  let done = 0, fail = 0, i = 0;
  const N = 16;
  async function worker() {
    while (i < tasks.length) {
      const t = tasks[i++];
      try {
        await r2.send(new PutObjectCommand({ Bucket: BUCKET, Key: t.key, Body: fs.readFileSync(t.file), ContentType: 'image/webp' }));
        done++;
      } catch (e) { fail++; if (fail <= 5) console.error('FAIL', t.key, e.message); }
      if ((done + fail) % 200 === 0) console.log(`${done + fail}/${tasks.length}`);
    }
  }
  await Promise.all(Array(N).fill(0).map(worker));
  console.log(`완료: 업로드 ${done} / 실패 ${fail}`);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
