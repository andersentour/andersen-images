'use strict';

// 네이버 카페 본문 이미지를 "전부 교체"가 아니라 "지정한 위치만" 교체한다.
// 예) 1,2번은 새 이미지로, 3·4번은 그대로 두고, 5·6·7·8번을 새 이미지로.
//
// 동작: 지정한 N번째 이미지를 선택→삭제→그 자리에 새 파일 1장 삽입(커서 위치 유지).
//       나머지 위치는 건드리지 않는다. 전체 이미지 개수는 교체 전후로 동일해야 한다.
//
// 보안문자/2단계 인증/접근제한 등은 절대 자동 우회하지 않고 감지 즉시 중단한다.
//
//   node update-naver-post-selective-images.js            (실제 적용)
//   node update-naver-post-selective-images.js --dry-run  (현재 이미지 수/계획만 출력, 변경 없음)

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT_DIR = __dirname;
const LOG_DIR = path.join(ROOT_DIR, 'logs');
const STORAGE_STATE = path.join(ROOT_DIR, '.auth', 'naver-storage.json');

// ===== 매니페스트 기반 설정 =====
// 사용: node update-naver-post-selective-images.js <articleId> [--dry-run]
//   교체 위치/건너뛸 위치/파일은 naver-update-manifest.csv에서 자동 로드.
const { parseCsv } = require('./lib/csv-rules');
const MANIFEST = path.join(ROOT_DIR, 'naver-update-manifest.csv');
const ARTICLE_ID = process.argv.find((a) => /^\d{4,6}$/.test(a));
const DRY_RUN = process.argv.includes('--dry-run');

function loadConfig(articleId) {
  if (!articleId) throw new Error('articleId 인자 필요. 예: node update-naver-post-selective-images.js 62611 --dry-run');
  const rows = parseCsv(fs.readFileSync(MANIFEST, 'utf8'));
  const h = rows[0].map((x) => x.trim()); const ix = {}; h.forEach((x, i) => (ix[x] = i));
  const row = rows.slice(1).find((r) => r[ix.articleId] === articleId);
  if (!row) throw new Error('매니페스트에 없는 articleId: ' + articleId);
  const positions = row[ix.replacePositions].split('|').filter(Boolean).map(Number);
  const files = row[ix.exportFiles].split('|').filter(Boolean);
  const replacements = {}; positions.forEach((p, i) => { replacements[p] = path.join(ROOT_DIR, files[i]); });
  const url = row[ix.naverUrl]; // 깔끔 URL (cafe.naver.com/europilote/{id}) — clubid/menuid 불필요
  console.log(`[매니페스트] ${articleId} (${row[ix.file]}) 교체위치[${row[ix.replacePositions]}] 건너뜀[${row[ix.skipPositions] || '-'}] 총 ${positions.length}장`);
  return { articleId, postUrl: url, newTitle: null, replacements, verifyContains: [] };
}
const CONFIG = loadConfig(ARTICLE_ID);

const SECURITY_KEYWORDS = [
  '보안문자', '자동입력 방지', '캡차', 'captcha', '추가 인증', '2단계 인증', 'OTP',
  '비정상적인 접근', '접근이 제한', '접근 제한', '보호조치', '본인 확인', '휴대전화 인증'
];

const IMG = '.se-component.se-image img.se-image-resource';

function nowStamp() { return new Date().toISOString().replace(/[:.]/g, '-'); }

async function saveScreenshot(page, label) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const p = path.join(LOG_DIR, `${nowStamp()}-${label}.png`);
  await page.screenshot({ path: p, fullPage: true }).catch(() => {});
  console.log(`[스크린샷] ${p}`);
}

async function visibleText(page) {
  const chunks = [];
  for (const frame of page.frames()) {
    const t = await frame.locator('body').innerText({ timeout: 1500 }).catch(() => '');
    if (t) chunks.push(t);
  }
  return chunks.join('\n');
}

async function assertNoSecurityBlock(page) {
  const text = (await visibleText(page)).toLowerCase();
  const hit = SECURITY_KEYWORDS.find((k) => text.includes(k.toLowerCase()));
  if (hit) throw new Error(`보안/인증 화면 감지("${hit}"). 자동 우회하지 않고 중단합니다.`);
}

async function waitForEditor(page) {
  await page.waitForSelector('textarea.textarea_input[placeholder="제목을 입력해 주세요."]', { timeout: 60000 });
  await page.waitForSelector('.se-image-toolbar-button', { timeout: 60000 });
  await page.waitForTimeout(2000);
}

async function countImages(page) {
  return page.locator(IMG).count().catch(() => 0);
}

async function setTitle(page, title) {
  const t = page.locator('textarea.textarea_input[placeholder="제목을 입력해 주세요."]').first();
  await t.fill(title);
  console.log(`[제목] ${title}`);
}

// N번째(1-based) 이미지를 선택 후 삭제. 삭제 후 커서는 그 위치에 남는다.
async function deleteImageAt(page, index1) {
  const before = await countImages(page);
  const img = page.locator(IMG).nth(index1 - 1);
  await img.scrollIntoViewIfNeeded({ timeout: 10000 }).catch(() => {});
  await img.click({ timeout: 10000, force: true });
  await page.waitForTimeout(500);

  let clicked = false;
  const delButtons = page.locator('.se-image-delete-button');
  const n = await delButtons.count().catch(() => 0);
  for (let i = 0; i < n; i += 1) {
    try {
      await delButtons.nth(i).waitFor({ state: 'visible', timeout: 800 });
      await delButtons.nth(i).click({ timeout: 5000 });
      clicked = true;
      break;
    } catch { /* try next / fallback */ }
  }
  if (!clicked) await page.keyboard.press('Backspace').catch(() => {});

  await page.waitForFunction(
    (sel, expected) => document.querySelectorAll(sel).length === expected,
    [IMG, before - 1], { timeout: 15000 }
  ).catch(() => {});
  const after = await countImages(page);
  if (after !== before - 1) throw new Error(`${index1}번 이미지 삭제 실패 (before=${before}, after=${after})`);
}

// 현재 커서 위치에 파일 1장 삽입.
async function insertImageAtCursor(page, file) {
  const before = await countImages(page);
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 15000 });
  await page.locator('.se-image-toolbar-button').first().click({ timeout: 10000 });
  const chooser = await chooserPromise;
  await chooser.setFiles([file]);

  const opt = page.locator('text=/^개별사진$/').first();
  try { await opt.waitFor({ state: 'visible', timeout: 6000 }); await opt.click({ timeout: 8000 }); } catch { /* 단일 업로드는 모달이 없을 수 있음 */ }

  await page.waitForFunction(
    (sel, expected) => document.querySelectorAll(sel).length >= expected,
    [IMG, before + 1], { timeout: 120000 }
  );
  await page.waitForTimeout(3000);
}

// N번째 이미지를 새 파일로 교체 (삭제 → 그 자리 삽입). 전체 개수 보존.
async function replaceImageAt(page, index1, file) {
  const total = await countImages(page);
  console.log(`[교체] ${index1}번 → ${path.basename(file)} (현재 총 ${total}장)`);
  await deleteImageAt(page, index1);
  await insertImageAtCursor(page, file);
  const after = await countImages(page);
  if (after !== total) throw new Error(`${index1}번 교체 후 총 개수 불일치 (기대 ${total}, 실제 ${after}) — 삽입 위치 확인 필요`);
}

function validatePlan() {
  const indices = Object.keys(CONFIG.replacements).map(Number).sort((a, b) => a - b);
  if (!indices.length) throw new Error('replacements가 비어 있습니다.');
  for (const i of indices) {
    const f = CONFIG.replacements[i];
    if (!fs.existsSync(f)) throw new Error(`이미지 파일 없음: ${f}`);
  }
  return indices;
}

async function clickSave(page) {
  await assertNoSecurityBlock(page);
  console.log('[저장] 등록 버튼 클릭');
  await page.locator('button:has-text("등록"), a:has-text("등록"), [role="button"]:has-text("등록")')
    .first().click({ timeout: 15000 });
  await page.waitForTimeout(5000);
}

async function verify(page) {
  if (!CONFIG.verifyContains.length) return;
  await page.goto(CONFIG.postUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(4000);
  await assertNoSecurityBlock(page);
  const text = await visibleText(page);
  for (const needle of CONFIG.verifyContains) {
    if (!text.includes(needle)) throw new Error(`검증 실패: 본문에서 "${needle}"를 찾지 못함`);
  }
  console.log('[검증] 통과');
}

// 글 보기 화면에서 "수정"을 눌러 편집 모드 진입 (clubid/menuid 불필요).
// ※ f-e 카페 DOM에 따라 "수정" 위치가 다를 수 있어 첫 테스트 실행 때 셀렉터 확정 권장.
async function enterEditMode(page) {
  console.log('[편집] "수정" 진입 시도');
  // 본인 글의 더보기(⋯) 메뉴가 있으면 먼저 펼친다
  const more = page.locator('button:has-text("더보기"), [class*="more"] button, button[aria-label*="더보기"]').first();
  try { if (await more.isVisible({ timeout: 2500 })) { await more.click({ timeout: 4000 }); await page.waitForTimeout(800); } } catch { /* 없으면 통과 */ }
  const edit = page.locator('a:has-text("수정"), button:has-text("수정"), [role="menuitem"]:has-text("수정")').first();
  await edit.waitFor({ state: 'visible', timeout: 15000 });
  await edit.click({ timeout: 10000 });
  await page.waitForTimeout(3000);
}

async function main() {
  if (!fs.existsSync(STORAGE_STATE)) throw new Error(`storageState 없음: ${STORAGE_STATE}`);
  const indices = validatePlan();

  let browser;
  try {
    browser = await chromium.launch({ headless: false, slowMo: 120 });
    const context = await browser.newContext({ storageState: STORAGE_STATE, viewport: { width: 1440, height: 1000 }, locale: 'ko-KR' });
    const page = await context.newPage();

    page.on('dialog', async (dialog) => {
      const msg = dialog.message() || '';
      console.log(`[확인창] ${msg}`);
      if (SECURITY_KEYWORDS.some((k) => msg.toLowerCase().includes(k.toLowerCase()))) {
        await dialog.dismiss().catch(() => {});
        throw new Error(`보안/인증 확인창 감지: ${msg}`);
      }
      await dialog.accept().catch(() => {});
    });

    console.log(`[열기] ${CONFIG.postUrl}`);
    await page.goto(CONFIG.postUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await assertNoSecurityBlock(page);
    await enterEditMode(page);
    await waitForEditor(page);
    await assertNoSecurityBlock(page);

    const total = await countImages(page);
    console.log(`[현황] 본문 이미지 ${total}장. 교체 대상 위치: ${indices.join(', ')} / 유지: ${
      Array.from({ length: total }, (_, i) => i + 1).filter((i) => !indices.includes(i)).join(', ') || '없음'}`);

    const bad = indices.filter((i) => i > total);
    if (bad.length) throw new Error(`이미지 ${total}장인데 존재하지 않는 위치 교체 요청: ${bad.join(', ')}`);

    if (DRY_RUN) {
      // 편집화면 실제 요소 탐지 리포트 (셀렉터 확정용)
      const titleEl = page.locator('textarea[placeholder*="제목"], input[placeholder*="제목"], textarea.textarea_input').first();
      let titleVal = await titleEl.inputValue().catch(() => null);
      if (titleVal == null) titleVal = await titleEl.textContent().catch(() => null);
      const photoBtn = await page.locator('button:has-text("사진"), [class*="image" i] button, .se-toolbar-item-image, .se-image-toolbar-button').count().catch(() => 0);
      const delBtn = await page.locator('.se-image-delete-button, button[class*="delete" i]').count().catch(() => 0);
      const imgCount = await countImages(page);
      console.log('\n[DRY-RUN] 편집화면 탐지 결과 (셀렉터 확정용):');
      console.log('  제목 필드 값 :', JSON.stringify(titleVal));
      console.log('  본문 이미지 수:', imgCount, '(매니페스트 교체위치 최대값 이상이어야 함)');
      console.log('  "사진" 업로드 버튼 후보:', photoBtn);
      console.log('  이미지 삭제버튼 후보   :', delBtn);
      console.log('  → 위 값들이 정상이면 셀렉터 확정, 실제 교체 진행 가능');
      await saveScreenshot(page, 'selective-dryrun');
      return;
    }

    if (CONFIG.newTitle) await setTitle(page, CONFIG.newTitle);

    // 오름차순으로 한 위치씩 교체 (각 교체는 전체 개수 보존)
    for (const i of indices) await replaceImageAt(page, i, CONFIG.replacements[i]);

    await saveScreenshot(page, 'selective-before-save');
    await clickSave(page);
    await verify(page);

    await context.storageState({ path: STORAGE_STATE });
    console.log(`[완료] 선택 교체 ${indices.length}장 (${indices.join(',')}) 완료`);
  } catch (error) {
    console.error(`[실패] ${error.message}`);
    if (browser) {
      const p = browser.contexts().flatMap((c) => c.pages())[0];
      if (p) await saveScreenshot(p, 'selective-failure');
    }
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
  }
}

main();
