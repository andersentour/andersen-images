// R2 업로드 프록시 Worker — S3 엔드포인트 차단 우회용.
// PUT /{key}  (헤더 x-auth: 시크릿, body: 파일) → R2 bucket.put
export default {
  async fetch(req, env) {
    if (req.method !== 'PUT') return new Response('PUT only', { status: 405 });
    if (req.headers.get('x-auth') !== env.UPLOAD_SECRET) return new Response('unauthorized', { status: 401 });
    const key = decodeURIComponent(new URL(req.url).pathname.replace(/^\/+/, ''));
    if (!key) return new Response('no key', { status: 400 });
    await env.BUCKET.put(key, req.body, {
      httpMetadata: { contentType: req.headers.get('content-type') || 'application/octet-stream' },
    });
    return new Response('ok ' + key);
  },
};
