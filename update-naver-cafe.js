const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { chromium } = require('playwright');

const ROOT_DIR = __dirname;
const POSTS_FILE = path.join(ROOT_DIR, 'posts.json');
const LOG_DIR = path.join(ROOT_DIR, 'logs');
const AUTH_DIR = path.join(ROOT_DIR, '.auth');
const STORAGE_STATE = path.join(AUTH_DIR, 'naver-storage.json');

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

const LOGIN_HOSTS = ['nid.naver.com'];
const SAVE_DIALOG_KEYWORDS = ['등록', '수정', '저장', '작성', '게시글'];
const SUCCESS_DIALOG_KEYWORDS = ['완료', '되었습니다', '처리되었습니다'];
const EDIT_URL_HINTS = ['articlewrite', 'cafearticlewrite', '/modify', 'm=modify'];
const BODY_EDITOR_SELECTORS = [
  '.se-component.se-text .se-text-paragraph',
  '.se-module.se-module-text .se-text-paragraph',
  '.se-main-container [contenteditable="true"]',
  '.se-component.se-text [contenteditable="true"]',
  '.se-component-content[contenteditable="true"]',
  '[aria-label*="본문"][contenteditable="true"]',
  'textarea[name*="content"]',
  'textarea[name*="body"]'
];
const ARTICLE_BODY_SELECTORS = [
  '.article_viewer .se-main-container',
  '.article_viewer .se-viewer',
  '.article_viewer .se-text-paragraph',
  '.content.CafeViewer .se-main-container',
  '.content.CafeViewer .se-text-paragraph',
  '.se-viewer .se-main-container',
  '.se-viewer .se-text-paragraph',
  '.se-main-container',
  '.se-text-paragraph',
  '.article_viewer',
  '.ArticleContentBox .article_container',
  '.ContentRenderer',
  '.se-viewer',
  '#tbody'
];

class SecurityBlockError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SecurityBlockError';
    this.isSecurityBlock = true;
  }
}

function ensureDirs() {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  fs.mkdirSync(AUTH_DIR, { recursive: true });
}

function nowStamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForEnter(message) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    rl.question(message, () => {
      rl.close();
      resolve();
    });
  });
}

function normalizeText(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function attachDialogHandler(page) {
  if (page.__naverCafeDialogState) {
    return page.__naverCafeDialogState;
  }

  const state = {
    unexpectedError: null,
    messages: []
  };

  page.on('dialog', async (dialog) => {
    const message = dialog.message() || '';
    state.messages.push(message);

    const hasSecurityKeyword = SECURITY_KEYWORDS.some((keyword) =>
      message.toLowerCase().includes(keyword.toLowerCase())
    );

    if (hasSecurityKeyword) {
      state.unexpectedError = new SecurityBlockError(
        `브라우저 확인창에서 보안/인증 관련 문구가 감지되었습니다("${message}"). 자동 우회하지 않고 중단합니다.`
      );
      await dialog.dismiss().catch(() => {});
      return;
    }

    const isExpectedDialog =
      SAVE_DIALOG_KEYWORDS.some((keyword) => message.includes(keyword)) ||
      SUCCESS_DIALOG_KEYWORDS.some((keyword) => message.includes(keyword));
    const action = isExpectedDialog ? '확인' : '닫기';
    console.log(`[확인창] ${action}: ${message || '(빈 메시지)'}`);

    if (isExpectedDialog) {
      await dialog.accept().catch(() => {});
    } else {
      await dialog.dismiss().catch(() => {});
      state.unexpectedError = new Error(
        `예상하지 못한 브라우저 확인창이 표시되었습니다: ${message || '(빈 메시지)'}`
      );
    }
  });

  page.__naverCafeDialogState = state;
  return state;
}

function resetDialogState(page) {
  const state = page.__naverCafeDialogState;
  if (state) {
    state.unexpectedError = null;
    state.messages = [];
  }
}

function assertNoUnexpectedDialog(page) {
  const state = page.__naverCafeDialogState;
  if (state && state.unexpectedError) {
    throw state.unexpectedError;
  }
}

function loadPosts() {
  if (!fs.existsSync(POSTS_FILE)) {
    throw new Error(`posts.json 파일을 찾을 수 없습니다: ${POSTS_FILE}`);
  }

  const posts = JSON.parse(fs.readFileSync(POSTS_FILE, 'utf8'));

  if (!Array.isArray(posts) || posts.length === 0) {
    throw new Error('posts.json은 하나 이상의 게시글 항목 배열이어야 합니다.');
  }

  posts.forEach((post, index) => {
    if (!post.url || !post.body) {
      throw new Error(`posts.json ${index + 1}번째 항목에 url/body가 필요합니다.`);
    }
  });

  return posts;
}

async function saveFailureScreenshot(page, index, reason) {
  const safeReason = reason.replace(/[^\w가-힣-]+/g, '_').slice(0, 60);
  const screenshotPath = path.join(LOG_DIR, `${nowStamp()}-post-${index + 1}-${safeReason}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  console.log(`[실패] 스크린샷 저장: ${screenshotPath}`);
}

async function getVisibleText(page) {
  const chunks = [];

  try {
    chunks.push(await page.locator('body').innerText({ timeout: 3000 }));
  } catch {
    // ignore
  }

  for (const frame of page.frames()) {
    try {
      const text = await frame.locator('body').innerText({ timeout: 1500 });
      chunks.push(text);
    } catch {
      // ignore
    }
  }

  return chunks.join('\n');
}

async function assertNoSecurityBlock(page) {
  const pageText = await getVisibleText(page);
  const matched = SECURITY_KEYWORDS.find((keyword) =>
    pageText.toLowerCase().includes(keyword.toLowerCase())
  );

  if (matched) {
    throw new SecurityBlockError(
      `보안문자/추가 인증/접근 제한 화면이 감지되었습니다("${matched}"). 자동 우회하지 않고 중단합니다. 브라우저에서 직접 처리한 뒤 다시 실행해 주세요.`
    );
  }
}

function isLoginPage(page) {
  try {
    const url = new URL(page.url());
    return LOGIN_HOSTS.includes(url.hostname);
  } catch {
    return false;
  }
}

async function waitForManualLogin(page) {
  console.log('\n[로그인] 네이버 로그인이 필요합니다.');
  console.log('[로그인] 열린 Chromium 창에서 직접 로그인, 2단계 인증, 보안 확인을 완료해 주세요.');
  console.log('[로그인] 보안문자나 접근 제한은 자동 처리하지 않습니다.');

  await waitForEnter('[로그인] 직접 처리를 마친 뒤 이 터미널에서 Enter를 누르세요...');
  await assertNoSecurityBlock(page);
  await page.context().storageState({ path: STORAGE_STATE });
  console.log(`[로그인] storageState 저장 완료: ${STORAGE_STATE}\n`);
}

async function prepareLogin(context) {
  const page = await context.newPage();

  if (fs.existsSync(STORAGE_STATE)) {
    console.log(`[세션] 저장된 로그인 세션을 사용합니다: ${STORAGE_STATE}`);
    await page.close();
    return;
  }

  console.log('[세션] 저장된 로그인 세션이 없어 네이버 로그인 페이지를 엽니다.');
  await page.goto('https://nid.naver.com/nidlogin.login', {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  });
  await waitForManualLogin(page);
  await page.close();
}

async function findCafeFrame(page) {
  await page.waitForLoadState('domcontentloaded', { timeout: 60000 }).catch(() => {});

  const namedFrame = page.frame({ name: 'cafe_main' });
  if (namedFrame) {
    await namedFrame.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
    return namedFrame;
  }

  const frames = page.frames();
  return (
    frames.find((frame) => frame.url().includes('/ArticleRead')) ||
    frames.find((frame) => frame.url().includes('/ca-fe/')) ||
    page.mainFrame()
  );
}

function isProbablyEditUrl(url) {
  const lowerUrl = url.toLowerCase();
  return EDIT_URL_HINTS.some((hint) => lowerUrl.includes(hint));
}

function extractFirstMatch(value, patterns) {
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) {
      return match[1];
    }
  }

  return null;
}

function getArticleIdFromUrl(url) {
  try {
    const parsed = new URL(url);
    return (
      parsed.searchParams.get('articleid') ||
      extractFirstMatch(parsed.pathname, [/\/articles\/(\d+)/i, /\/(\d+)$/])
    );
  } catch {
    return extractFirstMatch(url, [/articleid=(\d+)/i, /\/articles\/(\d+)/i, /\/(\d+)$/]);
  }
}

async function isVisible(locator, timeout = 500) {
  try {
    await locator.waitFor({ state: 'visible', timeout });
    return true;
  } catch {
    return false;
  }
}

async function isInsideCommentArea(locator) {
  try {
    return await locator.evaluate((element) => {
      const structuralWords = ['comment', 'reply', '댓글', '답글'];
      let node = element;
      let depth = 0;

      while (node && node.nodeType === Node.ELEMENT_NODE && depth < 8) {
        const className = String(node.className || '').toLowerCase();
        const id = String(node.id || '').toLowerCase();
        const ariaLabel = String(node.getAttribute('aria-label') || '').toLowerCase();
        const placeholder = String(node.getAttribute('placeholder') || '').toLowerCase();
        const structural = `${className} ${id} ${ariaLabel} ${placeholder}`;

        if (structuralWords.some((word) => structural.includes(word.toLowerCase()))) {
          return true;
        }

        node = node.parentElement;
        depth += 1;
      }

      return false;
    });
  } catch {
    return false;
  }
}

async function findBodyEditorInFrame(frame) {
  for (const selector of BODY_EDITOR_SELECTORS) {
    const locator = frame.locator(selector).first();

    if (!(await isVisible(locator))) {
      continue;
    }

    if (await isInsideCommentArea(locator)) {
      continue;
    }

    return {
      frame,
      selector,
      locator,
      mode: selector.startsWith('textarea') ? 'fill' : 'keyboard'
    };
  }

  return null;
}

async function waitForEditScreen(page, timeoutMs = 30000) {
  console.log('[수정] 수정 화면으로 이동했는지 확인합니다.');
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    await assertNoSecurityBlock(page);
    assertNoUnexpectedDialog(page);

    for (const frame of page.frames()) {
      const editor = await findBodyEditorInFrame(frame);
      if (editor && (isProbablyEditUrl(frame.url()) || isProbablyEditUrl(page.url()))) {
        console.log(`[수정] 수정 화면 확인: ${frame.url() || page.url()}`);
        return editor;
      }
    }

    await page.waitForTimeout(500);
  }

  throw new Error(
    '수정 버튼 클릭 후 수정 화면을 확인하지 못했습니다. 댓글 입력창을 건드리지 않기 위해 중단합니다.'
  );
}

async function getArticleInfo(page, postUrl) {
  const frames = page.frames();
  let clubId = null;
  let menuId = null;
  let articleId = getArticleIdFromUrl(postUrl);

  for (const frame of frames) {
    const frameUrl = frame.url();

    clubId = clubId || extractFirstMatch(frameUrl, [/\/cafes\/(\d+)/i, /clubid=(\d+)/i]);
    articleId = articleId || getArticleIdFromUrl(frameUrl);

    const hrefs = await frame
      .locator('a[href]')
      .evaluateAll((links) => links.map((link) => link.href || link.getAttribute('href') || ''))
      .catch(() => []);

    for (const href of hrefs) {
      clubId = clubId || extractFirstMatch(href, [/\/cafes\/(\d+)/i, /clubid=(\d+)/i]);
      menuId =
        menuId ||
        extractFirstMatch(href, [/\/menus\/(\d+)\/articles\/write/i, /search\.menuid=(\d+)/i]);
      articleId = articleId || getArticleIdFromUrl(href);
    }
  }

  if (!clubId || !articleId) {
    throw new Error(`수정 URL 생성에 필요한 clubId/articleId를 찾지 못했습니다. clubId=${clubId}, articleId=${articleId}`);
  }

  return { clubId, menuId, articleId };
}

function buildEditUrl(articleInfo) {
  const params = new URLSearchParams({
    clubid: articleInfo.clubId,
    articleid: articleInfo.articleId,
    m: 'modify'
  });

  if (articleInfo.menuId) {
    params.set('menuid', articleInfo.menuId);
  }

  return `https://cafe.naver.com/ArticleWrite.nhn?${params.toString()}`;
}

async function gotoEditUrlFallback(page, articleInfo) {
  const editUrl = buildEditUrl(articleInfo);
  console.log(`[수정] 버튼 클릭으로 수정 화면이 열리지 않아 수정 URL로 직접 이동합니다: ${editUrl}`);

  await page.goto(editUrl, {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  });
  await page.waitForTimeout(4000);

  return waitForEditScreen(page, 30000);
}

async function getArticleBodyText(page) {
  const deadline = Date.now() + 20000;

  while (Date.now() < deadline) {
    const frames = page.frames();

    for (const frame of frames) {
      for (const selector of ARTICLE_BODY_SELECTORS) {
        const locators = frame.locator(selector);
        const count = Math.min(await locators.count().catch(() => 0), 10);

        for (let index = 0; index < count; index += 1) {
          const locator = locators.nth(index);

          if (!(await isVisible(locator, 1000))) {
            continue;
          }

          if (await isInsideCommentArea(locator)) {
            continue;
          }

          const text = await locator.innerText({ timeout: 3000 }).catch(() => '');
          if (normalizeText(text)) {
            return text;
          }
        }
      }
    }

    await page.waitForTimeout(500);
  }

  throw new Error('게시글 본문 영역을 찾지 못했습니다. 댓글과 혼동하지 않기 위해 검증을 중단합니다.');
}

async function clickFirstVisible(frameOrPage, selectors, label, options = {}) {
  for (const selector of selectors) {
    const locator = frameOrPage.locator(selector);
    const count = Math.min(await locator.count().catch(() => 0), 20);

    for (let index = 0; index < count; index += 1) {
      const candidate = locator.nth(index);

      try {
        await candidate.waitFor({ state: 'visible', timeout: 1000 });

        if (options.skipCommentArea && (await isInsideCommentArea(candidate))) {
          continue;
        }

        await candidate.click({ timeout: 10000 });
        return selector;
      } catch {
        // try next candidate
      }
    }

    const fallback = locator.first();
    try {
      await fallback.waitFor({ state: 'visible', timeout: 5000 });

      if (options.skipCommentArea && (await isInsideCommentArea(fallback))) {
        continue;
      }

      await fallback.click({ timeout: 10000 });
      return selector;
    } catch {
      // try next selector
    }
  }

  throw new Error(`${label} 버튼을 찾지 못했습니다.`);
}

async function clickEditButton(page, post) {
  const frame = await findCafeFrame(page);
  await assertNoSecurityBlock(page);
  const articleInfo = await getArticleInfo(page, post.url);

  const editSelectors = [
    'a:has-text("수정")',
    'button:has-text("수정")',
    '[role="button"]:has-text("수정")',
    'text=/^수정$/'
  ];

  console.log('[수정] 게시글의 수정 버튼을 찾는 중입니다.');
  const selector = await clickFirstVisible(frame, editSelectors, '수정');
  console.log(`[수정] 수정 버튼 클릭: ${selector}`);

  await page.waitForLoadState('domcontentloaded', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2000);
  await assertNoSecurityBlock(page);

  try {
    return await waitForEditScreen(page, 8000);
  } catch (error) {
    console.log(`[수정] 클릭 후 수정 화면 미감지: ${error.message}`);
    return gotoEditUrlFallback(page, articleInfo);
  }
}

async function replaceEditorBody(page, editor, body) {
  console.log('[본문] 본문 에디터를 찾는 중입니다.');

  try {
    if (await isInsideCommentArea(editor.locator)) {
      throw new Error('감지된 에디터가 댓글 영역 안에 있습니다. 게시글 본문 수정을 중단합니다.');
    }

    await editor.locator.waitFor({ state: 'visible', timeout: 5000 });
    await editor.locator.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});

    if (editor.mode === 'fill') {
      await editor.locator.fill(body, { timeout: 5000 });
    } else {
      await editor.locator.click({ timeout: 5000 });
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await page.waitForTimeout(300);
      await page.keyboard.press('Backspace');
      await page.waitForTimeout(300);
      await page.keyboard.insertText(body);
    }

    await page.waitForTimeout(800);

    const editorText =
      editor.mode === 'fill'
        ? await editor.locator.inputValue({ timeout: 3000 })
        : await editor.locator.innerText({ timeout: 3000 });

    if (!normalizeText(editorText).includes(normalizeText(body))) {
      throw new Error(`입력 후 에디터 본문에서 새 문구를 확인하지 못했습니다: ${editor.selector}`);
    }

    console.log(`[본문] 기존 내용을 새 문구로 교체했습니다: ${editor.selector}`);
  } catch (error) {
    throw new Error(`본문 에디터 입력 실패: ${error.message}`);
  }
}

async function clickSaveButton(page, editor) {
  await assertNoSecurityBlock(page);
  assertNoUnexpectedDialog(page);

  const saveSelectors = [
    'a.BaseButton:text-is("등록")',
    'button.BaseButton:text-is("등록")',
    '[role="button"]:text-is("등록")',
    'text=/^등록$/',
    'a.BaseButton:text-is("저장")',
    'button.BaseButton:text-is("저장")',
    '[role="button"]:text-is("저장")',
    'text=/^저장$/',
    '.BaseButton:has-text("등록")',
    '.BaseButton:has-text("저장")',
    'button[class*="BaseButton"]:has-text("등록")',
    'button[class*="BaseButton"]:has-text("저장")',
    'button:has-text("등록")',
    'a:has-text("등록")',
    '[role="button"]:has-text("등록")',
    'button:has-text("저장")',
    'a:has-text("저장")',
    '[role="button"]:has-text("저장")',
    'text=/^(등록|저장)$/'
  ];

  console.log('[저장] 저장/등록 버튼을 찾는 중입니다.');

  const selector = await clickFirstVisible(editor.frame, saveSelectors, '저장/등록', {
    skipCommentArea: true
  });
  console.log(`[저장] 수정 화면의 저장/등록 버튼 클릭: ${selector}`);
  await page.waitForTimeout(2000);
  assertNoUnexpectedDialog(page);
}

async function verifyPostBody(page, post) {
  console.log('[검증] 저장 후 게시글 본문을 다시 확인합니다.');

  await page.goto(post.url, {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  });
  await page.waitForTimeout(2500);

  if (isLoginPage(page)) {
    await waitForManualLogin(page);
    await page.goto(post.url, {
      waitUntil: 'domcontentloaded',
      timeout: 60000
    });
    await page.waitForTimeout(2500);
  }

  await assertNoSecurityBlock(page);
  assertNoUnexpectedDialog(page);

  const pageText = normalizeText(await getArticleBodyText(page));
  const expectedBody = normalizeText(post.body);

  if (!pageText.includes(expectedBody)) {
    throw new Error(
      `저장 후 게시글에서 새 본문을 확인하지 못했습니다. 기대 문구: "${post.body}"`
    );
  }

  console.log('[검증] 게시글 본문에서 새 문구를 확인했습니다.');
}

async function updatePost(page, post, index) {
  resetDialogState(page);
  console.log(`\n[시작] ${index + 1}번째 게시글: ${post.url}`);

  await page.goto(post.url, {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  });
  await page.waitForTimeout(2000);

  if (isLoginPage(page)) {
    await waitForManualLogin(page);
    await page.goto(post.url, {
      waitUntil: 'domcontentloaded',
      timeout: 60000
    });
    await page.waitForTimeout(2000);
  }

  await assertNoSecurityBlock(page);
  const editor = await clickEditButton(page, post);
  await replaceEditorBody(page, editor, post.body);
  await clickSaveButton(page, editor);

  await verifyPostBody(page, post);

  console.log(`[성공] ${index + 1}번째 게시글 수정 완료: ${post.url}`);
}

async function main() {
  ensureDirs();
  const posts = loadPosts();
  const hasStorageState = fs.existsSync(STORAGE_STATE);
  let browser;

  try {
    browser = await chromium.launch({
      headless: false,
      slowMo: 120
    });

    const contextOptions = {
      viewport: { width: 1365, height: 900 },
      locale: 'ko-KR'
    };

    if (hasStorageState) {
      contextOptions.storageState = STORAGE_STATE;
    }

    const context = await browser.newContext(contextOptions);
    await prepareLogin(context);

    const page = await context.newPage();
    attachDialogHandler(page);

    for (let index = 0; index < posts.length; index += 1) {
      const post = posts[index];

      try {
        await updatePost(page, post, index);
      } catch (error) {
        console.error(`[실패] ${index + 1}번째 게시글 수정 실패: ${post.url}`);
        console.error(`[실패] 이유: ${error.message}`);
        await saveFailureScreenshot(page, index, 'failure').catch((screenshotError) => {
          console.error(`[실패] 스크린샷 저장 실패: ${screenshotError.message}`);
        });

        if (error.isSecurityBlock) {
          throw error;
        }
      }

      if (index < posts.length - 1) {
        const delaySeconds = randomInt(5, 10);
        console.log(`[대기] 다음 게시글까지 ${delaySeconds}초 대기합니다.`);
        await wait(delaySeconds * 1000);
      }
    }

    await context.storageState({ path: STORAGE_STATE });
    console.log(`\n[완료] 최신 storageState 저장: ${STORAGE_STATE}`);
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

main().catch((error) => {
  console.error(`[중단] ${error.message}`);
  process.exitCode = 1;
});
