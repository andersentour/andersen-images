const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const STORAGE_STATE = path.join(__dirname, '.auth', 'naver-storage.json');
const POST_URL = 'https://cafe.naver.com/reduyxbn/6';
const EDIT_URL =
  'https://cafe.naver.com/ArticleWrite.nhn?clubid=31061919&articleid=6&m=modify&menuid=1';

async function main() {
  if (!fs.existsSync(STORAGE_STATE)) {
    throw new Error(`storageState 파일이 없습니다: ${STORAGE_STATE}`);
  }

  const browser = await chromium.launch({ headless: false, slowMo: 120 });
  const context = await browser.newContext({
    storageState: STORAGE_STATE,
    viewport: { width: 1440, height: 1000 },
    locale: 'ko-KR'
  });
  const page = await context.newPage();

  console.log(`[열기] ${EDIT_URL}`);
  await page.goto(EDIT_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(10000);

  console.log(`[현재 URL] ${page.url()}`);
  console.log('\n[프레임]');
  for (const frame of page.frames()) {
    console.log(`- ${frame.name() || '(no name)'} | ${frame.url()}`);
  }

  for (const frame of page.frames()) {
    const titleCandidates = await frame
      .locator('input, textarea, [contenteditable="true"]')
      .evaluateAll((nodes) =>
        nodes.slice(0, 80).map((node, index) => ({
          index,
          tag: node.tagName,
          type: node.getAttribute('type'),
          name: node.getAttribute('name'),
          id: node.id,
          className: String(node.className || '').slice(0, 160),
          placeholder: node.getAttribute('placeholder'),
          ariaLabel: node.getAttribute('aria-label'),
          text: (node.innerText || node.value || '').slice(0, 120)
        }))
      )
      .catch(() => []);

    if (titleCandidates.length) {
      console.log(`\n[입력 후보] frame=${frame.name() || '(no name)'}`);
      console.log(JSON.stringify(titleCandidates, null, 2));
    }

    const contentSummary = await frame
      .locator(
        '.se-main-container, .se-component, .se-section, .se-component-content, .se-module, .se-image, .se-text, [contenteditable="true"], img'
      )
      .evaluateAll((nodes) =>
        nodes.slice(0, 220).map((node, index) => ({
          index,
          tag: node.tagName,
          className: String(node.className || '').slice(0, 180),
          contenteditable: node.getAttribute('contenteditable'),
          text: (node.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200),
          src: node.tagName === 'IMG' ? node.getAttribute('src') : null,
          imageCount: node.querySelectorAll ? node.querySelectorAll('img').length : 0
        }))
      )
      .catch(() => []);

    if (contentSummary.length) {
      console.log(`\n[본문 구조 후보] frame=${frame.name() || '(no name)'}`);
      console.log(JSON.stringify(contentSummary, null, 2));
    }

    const uploadSummary = await frame
      .locator('input[type="file"], button, a, [role="button"]')
      .evaluateAll((nodes) =>
        nodes.slice(0, 220).map((node, index) => ({
          index,
          tag: node.tagName,
          type: node.getAttribute('type'),
          role: node.getAttribute('role'),
          className: String(node.className || '').slice(0, 180),
          title: node.getAttribute('title'),
          ariaLabel: node.getAttribute('aria-label'),
          text: (node.innerText || node.value || '').replace(/\s+/g, ' ').trim().slice(0, 160),
          accept: node.getAttribute('accept'),
          multiple: node.hasAttribute('multiple')
        }))
      )
      .catch(() => []);

    if (uploadSummary.length) {
      console.log(`\n[버튼/업로드 후보] frame=${frame.name() || '(no name)'}`);
      console.log(JSON.stringify(uploadSummary, null, 2));
    }
  }

  console.log('\n[안내] 저장/등록은 누르지 않았습니다.');
  await browser.close();
}

main().catch((error) => {
  console.error(`[중단] ${error.message}`);
  process.exitCode = 1;
});
