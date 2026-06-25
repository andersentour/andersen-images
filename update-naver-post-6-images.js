const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT_DIR = __dirname;
const LOG_DIR = path.join(ROOT_DIR, 'logs');
const STORAGE_STATE = path.join(ROOT_DIR, '.auth', 'naver-storage.json');
const POST_URL = 'https://cafe.naver.com/reduyxbn/6';
const EDIT_URL =
  'https://cafe.naver.com/ArticleWrite.nhn?clubid=31061919&articleid=6&m=modify&menuid=1';
const IMAGE_FILES = [path.join(ROOT_DIR, 'exports', '6-1.png'), path.join(ROOT_DIR, 'exports', '6-2.png')];
const NEW_TITLE = '[2026.3~12] 원위크유럽 시즌5 319만원 투위크 389만원 (~6.30)';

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

function nowStamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function saveScreenshot(page, label) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const screenshotPath = path.join(LOG_DIR, `${nowStamp()}-${label}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
  console.log(`[스크린샷] ${screenshotPath}`);
}

async function visibleText(page) {
  const chunks = [];
  for (const frame of page.frames()) {
    const text = await frame.locator('body').innerText({ timeout: 1500 }).catch(() => '');
    if (text) chunks.push(text);
  }
  return chunks.join('\n');
}

async function assertNoSecurityBlock(page) {
  const text = await visibleText(page);
  const matched = SECURITY_KEYWORDS.find((keyword) =>
    text.toLowerCase().includes(keyword.toLowerCase())
  );
  if (matched) {
    throw new Error(`보안/인증 화면이 감지되었습니다("${matched}"). 자동 우회하지 않고 중단합니다.`);
  }
}

async function countEditorImages(page) {
  return page
    .locator('.se-component.se-image img.se-image-resource')
    .count()
    .catch(() => 0);
}

async function countEditorImagesAcrossFrames(page) {
  let total = 0;
  for (const frame of page.frames()) {
    total += await frame.locator('.se-component.se-image img.se-image-resource').count().catch(() => 0);
  }
  return total;
}

async function waitForEditor(page) {
  await page.waitForSelector('textarea.textarea_input[placeholder="제목을 입력해 주세요."]', {
    timeout: 60000
  });
  await page.waitForSelector('.se-image-toolbar-button', { timeout: 60000 });
  await page.waitForTimeout(2000);
}

async function setTitle(page) {
  const title = page.locator('textarea.textarea_input[placeholder="제목을 입력해 주세요."]').first();
  await title.fill(NEW_TITLE);
  console.log(`[제목] ${NEW_TITLE}`);
}

async function deleteExistingImages(page) {
  console.log('[본문] 기존 이미지 삭제를 시작합니다.');
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const imageCount = await countEditorImages(page);
    if (imageCount === 0) {
      console.log('[본문] 기존 이미지 삭제 완료');
      return;
    }

    const image = page.locator('.se-component.se-image img.se-image-resource').first();
    await image.scrollIntoViewIfNeeded({ timeout: 10000 }).catch(() => {});
    await image.click({ timeout: 10000, force: true });
    await page.waitForTimeout(500);

    let clickedDeleteButton = false;
    const deleteButtons = page.locator('.se-image-delete-button');
    const deleteButtonCount = await deleteButtons.count().catch(() => 0);
    for (let index = 0; index < deleteButtonCount; index += 1) {
      const button = deleteButtons.nth(index);
      try {
        await button.waitFor({ state: 'visible', timeout: 800 });
        await button.click({ timeout: 5000 });
        clickedDeleteButton = true;
        break;
      } catch {
        // try keyboard deletion below
      }
    }

    if (!clickedDeleteButton) {
      await page.keyboard.press('Backspace').catch(() => {});
      await page.waitForTimeout(500);
      const afterBackspace = await countEditorImages(page);
      if (afterBackspace >= imageCount) {
        await page.keyboard.press('Delete').catch(() => {});
      }
    }

    await page.waitForTimeout(1200);
  }

  const remaining = await countEditorImages(page);
  if (remaining > 0) {
    throw new Error(`기존 이미지를 모두 삭제하지 못했습니다. 남은 이미지 수: ${remaining}`);
  }
}

async function uploadImages(page) {
  console.log(`[업로드] 새 이미지 ${IMAGE_FILES.length}개 업로드를 시작합니다.`);
  for (const file of IMAGE_FILES) {
    if (!fs.existsSync(file)) {
      throw new Error(`이미지 파일을 찾지 못했습니다: ${file}`);
    }
  }

  const chooserPromise = page.waitForEvent('filechooser', { timeout: 15000 });
  await page.locator('[contenteditable="true"]').last().click({ timeout: 5000 }).catch(() => {});
  await page.locator('.se-image-toolbar-button').first().click({ timeout: 10000 });
  const chooser = await chooserPromise;
  await chooser.setFiles(IMAGE_FILES);

  const individualPhotoOption = page.locator('text=/^개별사진$/').first();
  try {
    await individualPhotoOption.waitFor({ state: 'visible', timeout: 15000 });
    await individualPhotoOption.click({ timeout: 10000 });
    console.log('[업로드] 사진 첨부 방식: 개별사진 선택');
  } catch {
    console.log('[업로드] 사진 첨부 방식 선택 모달이 감지되지 않아 계속 진행합니다.');
  }

  await page.waitForFunction(
    (expected) => {
      const mainCount = document.querySelectorAll('.se-component.se-image img.se-image-resource').length;
      const frameCount = Array.from(document.querySelectorAll('iframe')).reduce((sum, iframe) => {
        try {
          return (
            sum +
            iframe.contentDocument.querySelectorAll('.se-component.se-image img.se-image-resource').length
          );
        } catch {
          return sum;
        }
      }, 0);
      return mainCount + frameCount >= expected;
    },
    IMAGE_FILES.length,
    { timeout: 120000 }
  );
  await page.waitForTimeout(8000);

  const after = await countEditorImagesAcrossFrames(page);
  if (after < IMAGE_FILES.length) {
    throw new Error(`이미지 업로드 후 개수가 부족합니다. after=${after}`);
  }
  console.log(`[업로드] 이미지 업로드 확인: ${after}개`);
}

async function clickSave(page) {
  await assertNoSecurityBlock(page);
  console.log('[저장] 등록 버튼을 클릭합니다.');
  await page.locator('button:has-text("등록"), a:has-text("등록"), [role="button"]:has-text("등록")').first().click({
    timeout: 15000
  });
  await page.waitForTimeout(5000);
}

async function verify(page) {
  console.log('[검증] 저장 후 게시글을 확인합니다.');
  await page.goto(POST_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(4000);
  await assertNoSecurityBlock(page);

  const text = await visibleText(page);
  if (!text.includes('319만원') || !text.includes('389만원') || !text.includes('~6.30')) {
    throw new Error('게시글 화면에서 새 가격/마감일 문구를 확인하지 못했습니다.');
  }
  console.log('[검증] 새 가격/마감일 문구를 확인했습니다.');
}

async function main() {
  if (!fs.existsSync(STORAGE_STATE)) {
    throw new Error(`storageState 파일이 없습니다: ${STORAGE_STATE}`);
  }

  let browser;
  try {
    browser = await chromium.launch({ headless: false, slowMo: 120 });
    const context = await browser.newContext({
      storageState: STORAGE_STATE,
      viewport: { width: 1440, height: 1000 },
      locale: 'ko-KR'
    });
    const page = await context.newPage();

    page.on('dialog', async (dialog) => {
      const message = dialog.message() || '';
      console.log(`[확인창] ${message}`);
      if (SECURITY_KEYWORDS.some((keyword) => message.toLowerCase().includes(keyword.toLowerCase()))) {
        await dialog.dismiss().catch(() => {});
        throw new Error(`보안/인증 확인창이 감지되었습니다: ${message}`);
      }
      await dialog.accept().catch(() => {});
    });

    console.log(`[열기] ${EDIT_URL}`);
    await page.goto(EDIT_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitForEditor(page);
    await assertNoSecurityBlock(page);

    await setTitle(page);
    await deleteExistingImages(page);
    await uploadImages(page);
    await saveScreenshot(page, 'post-6-before-save');
    await clickSave(page);
    await verify(page);

    await context.storageState({ path: STORAGE_STATE });
    console.log('[완료] 게시글 6 이미지/제목 수정 완료');
  } catch (error) {
    console.error(`[실패] ${error.message}`);
    if (browser) {
      const contexts = browser.contexts();
      const pages = contexts.flatMap((context) => context.pages());
      const page = pages[0];
      if (page) await saveScreenshot(page, 'post-6-failure');
    }
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
  }
}

main();
