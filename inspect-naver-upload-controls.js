const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const STORAGE_STATE = path.join(__dirname, '.auth', 'naver-storage.json');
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
  await page.goto(EDIT_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(10000);

  const summary = [];
  for (const frame of page.frames()) {
    const items = await frame
      .locator('input[type="file"], button, a, [role="button"], label')
      .evaluateAll((nodes) =>
        nodes
          .map((node, index) => ({
            index,
            tag: node.tagName,
            type: node.getAttribute('type'),
            role: node.getAttribute('role'),
            forAttr: node.getAttribute('for'),
            id: node.id,
            className: String(node.className || ''),
            title: node.getAttribute('title') || '',
            ariaLabel: node.getAttribute('aria-label') || '',
            text: (node.innerText || node.value || '').replace(/\s+/g, ' ').trim(),
            accept: node.getAttribute('accept') || '',
            multiple: node.hasAttribute('multiple')
          }))
          .filter((item) => {
            const haystack = [
              item.tag,
              item.type,
              item.role,
              item.forAttr,
              item.id,
              item.className,
              item.title,
              item.ariaLabel,
              item.text,
              item.accept
            ]
              .join(' ')
              .toLowerCase();
            return (
              item.type === 'file' ||
              haystack.includes('image') ||
              haystack.includes('photo') ||
              haystack.includes('사진') ||
              haystack.includes('이미지') ||
              haystack.includes('첨부')
            );
          })
      )
      .catch(() => []);

    if (items.length) {
      summary.push({ frame: frame.name() || '(no name)', url: frame.url(), items });
    }
  }

  console.log(JSON.stringify(summary, null, 2));
  await browser.close();
}

main().catch((error) => {
  console.error(`[중단] ${error.message}`);
  process.exitCode = 1;
});
