const fs = require('fs');
const { chromium } = require('playwright');

const TARGET_URLS = [
  'https://cafe.naver.com/f-e/cafes/24398622/menus/994?page=1&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/969?page=1&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/969?page=2&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/969?page=3&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/970?page=1&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/971?page=1&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/971?page=2&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/972?page=1&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/972?page=2&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/973?page=1&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/991',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/993?page=1&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/975',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/976?page=1&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/976?page=2&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/976?page=3&size=50',
  'https://cafe.naver.com/f-e/cafes/24398622/menus/718?page=1&size=50'
];

const OUTPUT_CSV = 'naver-cafe-board-article-links.csv';
const OUTPUT_JSON = 'naver-cafe-board-article-links.json';
const STORAGE_STATE = '.auth/naver-storage.json';

const SECURITY_KEYWORDS = [
  '보안문자',
  '자동입력 방지',
  '캡차',
  'captcha',
  '추가 인증',
  '2단계 인증',
  'OTP',
  '비정상적인 접근',
  '접근이 제한',
  '접근 제한',
  '보호조치',
  '본인 확인',
  '휴대전화 인증'
];

function getMenuId(url) {
  return url.match(/\/menus\/(\d+)/)?.[1] || '';
}

function getPage(url) {
  try {
    return new URL(url).searchParams.get('page') || '1';
  } catch {
    return '1';
  }
}

function normalizeArticleUrl(rawUrl) {
  const url = new URL(rawUrl);
  url.hash = '';
  url.searchParams.delete('commentFocus');
  return url.toString();
}

function csvCell(value) {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

async function getPageText(page) {
  const chunks = [];

  for (const frame of page.frames()) {
    try {
      chunks.push(await frame.locator('body').innerText({ timeout: 1500 }));
    } catch {
      // ignore
    }
  }

  return chunks.join('\n');
}

async function assertNoSecurityBlock(page) {
  const pageText = await getPageText(page);
  const matched = SECURITY_KEYWORDS.find((keyword) =>
    pageText.toLowerCase().includes(keyword.toLowerCase())
  );

  if (matched) {
    throw new Error(`보안/인증/접근 제한 문구 감지: ${matched}`);
  }
}

function isArticleLink(item) {
  if (!item.href || !item.text) {
    return false;
  }

  if (!item.href.includes('/articles/')) {
    return false;
  }

  if (item.href.includes('/articles/write') || item.href.includes('commentFocus=true')) {
    return false;
  }

  if (item.text === '댓글수' || /^댓글수(\s|\[|$)/.test(item.text)) {
    return false;
  }

  return /\/articles\/\d+/.test(item.href);
}

async function extractLinksFromPage(page, sourceUrl) {
  await page.goto(sourceUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(8000);
  await assertNoSecurityBlock(page);

  await page.mouse.wheel(0, 1600).catch(() => {});
  await page.waitForTimeout(1000);
  await page.mouse.wheel(0, -1600).catch(() => {});
  await page.waitForTimeout(1000);

  const menuId = getMenuId(sourceUrl);
  const pageNo = getPage(sourceUrl);
  const found = [];

  for (const frame of page.frames()) {
    const links = await frame
      .locator('a[href]')
      .evaluateAll((anchors) =>
        anchors.map((anchor) => ({
          text: (anchor.innerText || anchor.textContent || '').replace(/\s+/g, ' ').trim(),
          href: anchor.href || anchor.getAttribute('href') || ''
        }))
      )
      .catch(() => []);

    for (const link of links) {
      if (!isArticleLink(link)) {
        continue;
      }

      const articleId = link.href.match(/\/articles\/(\d+)/)?.[1];
      if (!articleId) {
        continue;
      }

      found.push({
        sourceUrl,
        menuId,
        page: pageNo,
        articleId,
        title: link.text,
        url: normalizeArticleUrl(link.href)
      });
    }
  }

  return found;
}

async function main() {
  const contextOptions = {
    viewport: { width: 1365, height: 1600 },
    locale: 'ko-KR'
  };

  if (fs.existsSync(STORAGE_STATE)) {
    contextOptions.storageState = STORAGE_STATE;
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  const byMenuAndArticle = new Map();
  const stats = [];

  try {
    for (const url of TARGET_URLS) {
      console.log(`[수집] ${url}`);
      const rows = await extractLinksFromPage(page, url);
      let added = 0;

      for (const row of rows) {
        const key = `${row.menuId}:${row.articleId}`;
        if (!byMenuAndArticle.has(key)) {
          byMenuAndArticle.set(key, row);
          added += 1;
        }
      }

      stats.push({
        menuId: getMenuId(url),
        page: getPage(url),
        found: rows.length,
        added
      });

      console.log(`[수집] 발견 ${rows.length}개, 신규 ${added}개`);
    }
  } finally {
    await browser.close();
  }

  const rows = Array.from(byMenuAndArticle.values()).sort((a, b) => {
    const menuCompare = Number(a.menuId) - Number(b.menuId);
    if (menuCompare !== 0) return menuCompare;
    return Number(b.articleId) - Number(a.articleId);
  });

  const csvLines = [
    ['sourceUrl', 'menuId', 'page', 'articleId', 'title', 'url'].map(csvCell).join(','),
    ...rows.map((row) =>
      [row.sourceUrl, row.menuId, row.page, row.articleId, row.title, row.url].map(csvCell).join(',')
    )
  ];

  fs.writeFileSync(OUTPUT_CSV, `${csvLines.join('\n')}\n`);
  fs.writeFileSync(OUTPUT_JSON, `${JSON.stringify({ stats, rows }, null, 2)}\n`);

  console.log(`[완료] CSV 저장: ${OUTPUT_CSV}`);
  console.log(`[완료] JSON 저장: ${OUTPUT_JSON}`);
  console.log(`[완료] 총 게시글 링크: ${rows.length}개`);
}

main().catch((error) => {
  console.error(`[중단] ${error.message}`);
  process.exitCode = 1;
});
