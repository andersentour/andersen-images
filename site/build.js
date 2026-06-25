'use strict';
// site/data/*.json + index.json → site/dist/ (3분할, 반응형, 상단 스티키 CTA, 시기별 그룹)
const fs = require('fs'), path = require('path');
const { CATEGORIES } = require('./lib/categorize');

// ── 설정(나중에 한 줄로 교체) ───────────────────────────────
const CONFIG = {
  siteName: '안데르센 여행',
  r2Base: 'https://pub-5951a247db3c4abd8e351c105b53b9fc.r2.dev/',
  googleForm: 'https://pf.kakao.com/_xbhxcNT/chat', // 신청링크 미지정 시 기본값(우선 카카오 상담)
  kakaoUrl: 'https://pf.kakao.com/_xbhxcNT/chat',   // 안데르센 카카오톡 채널
  origin: 'https://andersen-trip.pages.dev',
};
// ───────────────────────────────────────────────────────────
const SLUG = {
  '1318 자녀와 함께': '1318', '청소년여행': 'teen', '대학생여행': 'univ', '키즈여행': 'kids',
  '가족여행': 'family', '자기계발여행': 'self', '익스플로러여행': 'explorer', '크루즈여행': 'cruise',
  '원위크자유/패키지': 'oneweek', '아시아여행': 'asia', '국내여행': 'domestic', '시니어여행': 'senior',
  '모집종료여행': 'closed',
};
const NAV = [...CATEGORIES, '모집종료여행'];

const DIST = path.join(__dirname, 'dist');
const DATA = path.join(__dirname, 'data');
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function wonFull(txt) {
  const m = String(txt || '').match(/([\d,]+)\s*만원/);
  if (!m) return '';
  return (parseInt(m[1].replace(/,/g, ''), 10) * 10000).toLocaleString('ko-KR') + '원';
}
function placeholder(label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="640"><rect width="100%" height="100%" fill="#f1efe9"/><circle cx="540" cy="288" r="34" fill="none" stroke="#cdc9bf" stroke-width="3"/><circle cx="528" cy="278" r="7" fill="#cdc9bf"/><path d="M512 304 l24 -22 18 16 14 -10 20 16" fill="none" stroke="#cdc9bf" stroke-width="3" stroke-linejoin="round"/><text x="50%" y="372" font-family="sans-serif" font-size="26" fill="#b6b1a6" text-anchor="middle">${label} · 이미지 준비중</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}
const IMAGES_READY = !CONFIG.r2Base.includes('example');

function sidebar(currentCat, counts) {
  const items = NAV.map(cat => `
      <a href="/c/${SLUG[cat]}.html" class="nav-item${cat === currentCat ? ' active' : ''}">
        <span class="nav-label">${esc(cat)}</span><span class="nav-cnt">${counts[cat] || 0}</span>
      </a>`).join('');
  return `<div class="brand"><a href="/">${CONFIG.siteName}</a></div>
    <div class="nav-cap">카테고리</div>
    <nav class="nav">${items}</nav>`;
}

function rowHtml(x, currentId) {
  return `
        <a href="/trip/${x.id}.html" class="row${x.id === currentId ? ' active' : ''}">
          <div class="row-title">${esc(x.shortName)}</div>
          <div class="row-foot">
            <span class="row-price">${esc(x.salePrice || '문의')}</span>
            ${x.deadline ? `<span class="row-dl">~${esc(x.deadline)} 마감</span>` : ''}
          </div>
        </a>`;
}

function listPane(cat, items, currentId) {
  // 여행시기(시즌)별 그룹화
  const groups = [], idx = {};
  for (const x of items) {
    const key = x.seasonLabel || '시기 미정';
    if (idx[key] === undefined) { idx[key] = groups.length; groups.push({ label: key, sk: x.sortKey == null ? 999999 : x.sortKey, arr: [] }); }
    groups[idx[key]].arr.push(x);
  }
  groups.sort((a, b) => a.sk - b.sk);
  const body = groups.map(g => `
        <div class="grp"><span>${esc(g.label)}</span><span class="grp-cnt">${g.arr.length}</span></div>
        ${g.arr.map(x => rowHtml(x, currentId)).join('')}`).join('');
  return `<div class="list-head"><span>${esc(cat)}</span><span class="list-cnt">${items.length}</span></div>
    <div class="rows">${body || '<div class="empty-sm">상품이 없습니다.</div>'}</div>`;
}

const REAL = path.join(__dirname, 'real');
let META = {}; try { META = JSON.parse(fs.readFileSync(path.join(__dirname, 'image-meta.json'), 'utf8')); } catch (e) {}
let FMT = {}; try { FMT = JSON.parse(fs.readFileSync(path.join(__dirname, 'image-format.json'), 'utf8')); } catch (e) {}
let PRIME = {}; try { PRIME = JSON.parse(fs.readFileSync(path.join(__dirname, 'prime-info.json'), 'utf8')); } catch (e) {}
function realCount(id) { try { return fs.readdirSync(path.join(REAL, id)).filter(f => /\.webp$/.test(f)).length; } catch (e) { return 0; } }
function gallery(d) {
  const rc = realCount(d.id);
  if (rc) { // 후기(jpeg 사진)=2열 masonry / 디자인·안내(png)=풀폭. 포맷 없으면 비율 폴백
    const fmts = FMT[d.id], dims = META[d.id] || [];
    const isReview = n => {
      const m = dims.find(x => x.n === n); const ratio = (m && m.w) ? m.h / m.w : 3;
      if (ratio >= 2) return false;                       // 긴 이미지=홍보/디자인 → 풀폭(포맷 무관)
      return /jpe?g/.test((fmts && fmts[n - 1]) || '');    // 안 긴 jpeg = 후기사진 → 2열
    };
    const prime = PRIME[d.id];
    let html = '', grid = [];
    const flush = () => { if (grid.length) { html += `\n      <div class="grid2">${grid.join('')}</div>`; grid = []; } };
    for (let n = 1; n <= rc; n++) {
      let img = `<img loading="lazy" alt="${esc(d.shortName)} ${n}" src="${CONFIG.r2Base}trips/${d.id}/${n}.webp">`;
      if (prime && prime.pos.includes(n)) img = `<a class="prime-link" href="${esc(prime.url)}" target="_blank" rel="noopener">${img}</a>`; // 프라임 이미지=프라임폼 링크
      if (isReview(n)) grid.push(img); else { flush(); html += `\n      ${img}`; }
    }
    flush();
    return html;
  }
  // 아직 미처리 → placeholder
  return d.images.map(im => `\n        <img class="shot" loading="lazy" alt="${esc(d.shortName)} 상세 이미지 ${im.n}" src="${placeholder(d.shortName)}">`).join('');
}

function detailPane(d) {
  if (!d) return `<div class="empty">왼쪽 목록에서 여행을 선택하세요.</div>`;
  const apply = d.applyUrl || CONFIG.googleForm;
  const reg = wonFull(d.regularPrice), now = wonFull(d.salePrice);
  return `
      <div class="d-head">
        <div class="d-crumb">${esc(d.category)}<span class="sep">·</span>${esc(d.seasonLabel || d.season || '')}</div>
        <h1 class="d-title">${esc(d.shortName)}</h1>
      </div>
      <div class="buybar">
        <div class="bb-left">
          <div class="bb-label">참가비${d.deadline ? `<span class="bb-dl"> · ~${esc(d.deadline)} 마감</span>` : ''}</div>
          <div class="bb-prices">${reg ? `<span class="bb-reg">${reg}</span>` : ''}<span class="bb-now">${now || '문의'}</span></div>
        </div>
        <div class="bb-actions">
          <a class="btn primary" href="${apply}" target="_blank" rel="noopener">신청하기</a>
          <a class="btn kakao" href="${CONFIG.kakaoUrl}" target="_blank" rel="noopener"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.2C6.9 3.2 2.8 6.5 2.8 10.5c0 2.6 1.7 4.9 4.3 6.2-.2.7-.7 2.5-.8 2.9-.1.5.2.5.4.3.2-.1 2.4-1.6 3.3-2.3.6.1 1.2.1 1.9.1 5.1 0 9.2-3.3 9.2-7.3S17.1 3.2 12 3.2z"/></svg>카카오톡 상담</a>
        </div>
      </div>
      <div class="gallery">${gallery(d)}</div>`;
}

function shell({ mode, cat, currentId, items, counts, detail, headTitle, headDesc, canonical, backSlug }) {
  return `<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(headTitle)}</title>
<meta name="description" content="${esc(headDesc || '')}">
<meta property="og:title" content="${esc(headTitle)}"><meta property="og:type" content="website">
${canonical ? `<link rel="canonical" href="${canonical}">` : ''}
<link rel="preconnect" href="https://cdn.jsdelivr.net">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css">
<link rel="stylesheet" href="/style.css">
</head>
<body class="${mode}">
  <header class="appbar">
    <button class="icon-btn menu-btn" aria-label="메뉴" onclick="document.body.classList.toggle('drawer')">
      <svg width="20" height="20" viewBox="0 0 20 20"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
    </button>
    ${mode === 'mode-detail' ? `<a class="back" href="/c/${backSlug}.html">‹ 목록</a>` : ''}
    <a class="appbar-brand" href="/">${CONFIG.siteName}</a>
  </header>
  <div class="layout">
    <aside class="sidebar">${sidebar(cat, counts)}</aside>
    <section class="list">${listPane(cat, items, currentId)}</section>
    <main class="detail">${detail}</main>
  </div>
  <div class="scrim" onclick="document.body.classList.remove('drawer')"></div>
</body></html>`;
}

const CSS = `:root{
  --bg:#f5f6f8;--panel:#ffffff;--ink:#202124;--sub:#5f6368;--muted:#9aa0a6;--line:#e6e8eb;--line-2:#eef0f3;
  --accent:#2563eb;--accent-d:#1d4ed8;--soft:#eef3ff;--bar:60px;--side:248px;--listw:336px;
}
*{box-sizing:border-box}html,body{margin:0}
body{font-family:'Pretendard Variable',Pretendard,-apple-system,'Apple SD Gothic Neo',sans-serif;color:var(--ink);background:var(--bg);
  line-height:1.6;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;letter-spacing:-.01em}
a{color:inherit;text-decoration:none}
::selection{background:var(--accent);color:#fff}
.sidebar::-webkit-scrollbar,.list::-webkit-scrollbar{width:8px}
.sidebar::-webkit-scrollbar-thumb,.list::-webkit-scrollbar-thumb{background:#d4d8dd;border-radius:8px}

.appbar{position:sticky;top:0;height:var(--bar);display:flex;align-items:center;gap:14px;padding:0 22px;
  background:#fff;border-bottom:1px solid var(--line);z-index:30}
.appbar-brand{font-weight:800;font-size:18px;color:var(--ink);letter-spacing:-.02em;display:inline-flex;align-items:center;gap:8px}
.appbar-brand::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--accent)}
.icon-btn{display:none;align-items:center;justify-content:center;width:40px;height:40px;border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink);cursor:pointer;transition:.15s}
.icon-btn:hover{background:var(--soft);border-color:var(--accent);color:var(--accent)}
.back{display:none;font-size:15px;color:var(--sub);font-weight:600;padding:6px 4px}
.layout{display:grid;grid-template-columns:var(--side) var(--listw) 1fr;align-items:start}

/* sidebar */
.sidebar{position:sticky;top:var(--bar);height:calc(100vh - var(--bar));overflow:auto;padding:16px 12px;border-right:1px solid var(--line);background:#fff}
.brand{display:none}
.nav-cap{font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--muted);padding:8px 14px 10px}
.nav-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-radius:8px;font-size:14px;font-weight:500;color:var(--sub);transition:.15s}
.nav-item:hover{background:var(--line-2);color:var(--ink)}
.nav-item.active{background:var(--soft);color:var(--accent-d);font-weight:700}
.nav-cnt{font-size:12px;color:var(--muted);font-weight:500;font-variant-numeric:tabular-nums}
.nav-item.active .nav-cnt{color:var(--accent)}

/* list */
.list{position:sticky;top:var(--bar);height:calc(100vh - var(--bar));overflow:auto;border-right:1px solid var(--line);background:#fff}
.list-head{position:sticky;top:0;display:flex;align-items:center;justify-content:space-between;padding:18px 20px 14px;background:#fff;border-bottom:1px solid var(--line);font-size:15px;font-weight:700;color:var(--ink);z-index:2}
.list-cnt{font-size:12px;color:var(--sub);background:var(--line-2);padding:2px 10px;border-radius:999px;font-weight:600}
.rows{padding:8px 10px 28px}
.grp{display:flex;align-items:center;gap:10px;padding:18px 8px 8px;font-size:12.5px;font-weight:700;color:var(--sub)}
.grp::after{content:"";flex:1;height:1px;background:var(--line)}
.grp-cnt{font-size:11px;font-weight:500;color:var(--muted)}
.row{display:block;padding:12px 14px;border-radius:10px;margin-bottom:2px;border:1px solid transparent;transition:.15s}
.row:hover{background:var(--line-2)}
.row.active{background:var(--soft);border-color:#cdddfd}
.row-title{font-size:14px;font-weight:600;color:var(--ink);line-height:1.45}
.row.active .row-title{color:var(--accent-d)}
.row-foot{display:flex;align-items:baseline;gap:10px;margin-top:6px}
.row-price{font-size:14px;font-weight:700;color:var(--ink)}
.row-dl{font-size:11.5px;color:var(--muted);font-weight:500}

/* detail */
.detail{padding:32px 40px 96px;max-width:840px}
.d-head{margin-bottom:2px}
.d-crumb{font-size:12.5px;color:var(--accent);font-weight:600;display:flex;gap:8px;align-items:center}
.d-crumb .sep{color:var(--muted)}
.d-title{font-size:28px;font-weight:800;letter-spacing:-.02em;margin:10px 0 0;line-height:1.3;color:var(--ink)}
.sep{opacity:.6}
.buybar{position:sticky;top:calc(var(--bar) + 14px);z-index:20;display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap;
  background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:18px 22px;margin:20px 0 28px;
  box-shadow:0 4px 16px -8px rgba(20,30,50,.18)}
.bb-label{font-size:12px;font-weight:600;color:var(--sub)}
.bb-dl{color:var(--accent);font-weight:700}
.bb-prices{display:flex;align-items:baseline;gap:10px;margin-top:5px}
.bb-reg{font-size:15px;color:var(--muted);text-decoration:line-through}
.bb-now{font-size:30px;font-weight:800;color:var(--ink);letter-spacing:-.02em;line-height:1}
.bb-actions{display:flex;gap:8px;flex-shrink:0}
.btn{text-align:center;padding:13px 24px;border-radius:10px;font-weight:700;font-size:14.5px;border:1px solid var(--line);background:#fff;color:var(--ink);transition:.15s;white-space:nowrap}
.btn:hover{filter:brightness(.97)}
.btn.primary{background:var(--accent);color:#fff;border-color:var(--accent)}
.btn.primary:hover{background:var(--accent-d);border-color:var(--accent-d);filter:none}
.btn.kakao{background:#FEE500;color:#1a1700;border-color:#FEE500;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.btn.kakao:hover{background:#fada00;filter:none}
.gallery{display:flex;flex-direction:column;gap:0;margin:20px -40px 0}
.gallery>img,.gallery>.prime-link img,.shot{width:100%;height:auto;display:block;background:#eceef1}
.gallery>.prime-link{display:block;cursor:pointer;transition:opacity .2s}
.gallery>.prime-link:hover{opacity:.92}
.grid2{column-count:2;column-gap:10px;padding:10px 40px 0}
.grid2 img{width:100%;height:auto;display:block;margin-bottom:10px;break-inside:avoid;background:#eceef1;border-radius:10px}
.empty{color:var(--muted);padding:80px 12px;font-size:15px}
.empty-sm{color:var(--muted);padding:24px 12px;font-size:13px}
.scrim{display:none}

@media(max-width:980px){
  .appbar{padding:0 14px;gap:10px;height:56px}
  .icon-btn{display:inline-flex}
  .layout{display:block}
  .sidebar{position:fixed;top:0;left:-320px;width:288px;height:100vh;padding-top:18px;background:#fff;transition:left .28s cubic-bezier(.32,.72,0,1);z-index:40;box-shadow:20px 0 60px -24px rgba(20,24,32,.35)}
  .brand{display:flex;align-items:center;gap:8px;padding:6px 16px 16px;font-weight:800;font-size:18px;color:var(--ink)}
  .brand::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--accent)}
  body.drawer .sidebar{left:0}
  body.drawer .scrim{display:block;position:fixed;inset:0;background:rgba(20,24,32,.4);z-index:35}
  .list,.detail{position:static;height:auto;border:none;max-width:none}
  .detail{padding:20px 18px 60px}
  .gallery{margin:16px -18px 0}
  .grid2{padding:10px 18px 0}
  .d-title{font-size:23px}
  body.mode-detail .list{display:none}
  body.mode-detail .back{display:inline-block}
  body.mode-list .detail{display:none}
  .buybar{top:70px;margin:14px 0 18px;padding:16px 18px;border-radius:12px}
  .bb-now{font-size:26px}
  .bb-actions{width:100%}
  .bb-actions .btn{flex:1;padding:13px 10px}
}`;

// ── 빌드 ───────────────────────────────────────────────────
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'trip'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'c'), { recursive: true });
fs.writeFileSync(path.join(DIST, 'style.css'), CSS);

const index = JSON.parse(fs.readFileSync(path.join(__dirname, 'index.json'), 'utf8'));

// 정상 카테고리=모집중만, 모집종료여행=종료 전부. 시기순 정렬.
function itemsOf(cat) {
  const arr = cat === '모집종료여행'
    ? index.filter(x => x.status === '모집종료')
    : index.filter(x => x.category === cat && x.status === '모집중');
  return arr.slice().sort((a, b) => (a.sortKey == null ? 999999 : a.sortKey) - (b.sortKey == null ? 999999 : b.sortKey) || a.shortName.localeCompare(b.shortName, 'ko'));
}
const counts = {};
NAV.forEach(c => counts[c] = itemsOf(c).length);

for (const cat of NAV) {
  const items = itemsOf(cat);
  const first = items[0] ? JSON.parse(fs.readFileSync(path.join(DATA, items[0].id + '.json'), 'utf8')) : null;
  fs.writeFileSync(path.join(DIST, 'c', SLUG[cat] + '.html'), shell({
    mode: 'mode-list', cat, currentId: first && first.id, items, counts, detail: detailPane(first),
    headTitle: `${cat} | ${CONFIG.siteName}`, headDesc: `${cat} 여행 상품`, canonical: `${CONFIG.origin}/c/${SLUG[cat]}`,
  }));
}
for (const x of index) {
  const d = JSON.parse(fs.readFileSync(path.join(DATA, x.id + '.json'), 'utf8'));
  fs.writeFileSync(path.join(DIST, 'trip', d.id + '.html'), shell({
    mode: 'mode-detail', cat: d.category, currentId: d.id, items: itemsOf(d.category), counts,
    detail: detailPane(d), backSlug: SLUG[d.category],
    headTitle: `${d.shortName} | ${CONFIG.siteName}`, headDesc: `${d.category} · ${d.seasonLabel || ''} · ${d.salePrice || ''}`,
    canonical: `${CONFIG.origin}/trip/${d.id}`,
  }));
}
const top = NAV.filter(c => c !== '모집종료여행').sort((a, b) => counts[b] - counts[a])[0];
fs.writeFileSync(path.join(DIST, 'index.html'),
  `<!doctype html><meta charset=utf-8><meta http-equiv=refresh content="0;url=/c/${SLUG[top]}.html"><a href="/c/${SLUG[top]}.html">상품 목록</a>`);

console.log('빌드 완료: 상세', index.length, '+ 카테고리', NAV.length, '| 카운트(모집중):', JSON.stringify(counts));
