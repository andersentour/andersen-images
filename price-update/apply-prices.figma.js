// ── 가격 일괄 변경 엔진 (Figma 플러그인 컨텍스트 = use_figma MCP로 실행) ──
// 입력: CHANGES = [{articleId, currentText, newText}]  (해당 fileKey 1개 파일분)
// 보장: ① 정확매칭(노드 글자 === currentText)만 교체 → 약관/문장 속 숫자 안 건드림
//       ② 스타일 100% 보존(폰트·크기·색·자간·행간) — 단일스타일 무손실, 섞인 노드는 숫자만 교체
// 반환: 바뀐 프레임 목록(= 재export 대상)
const CHANGES = []; // ← 실행 시 주입

const re = /^(\d{4,6})-\d+$/;
const T = s => (s || '').trim();

async function loadFonts(segs) {
  const fonts = {}; segs.forEach(s => fonts[s.fontName.family + '|' + s.fontName.style] = s.fontName);
  await Promise.all(Object.values(fonts).map(f => figma.loadFontAsync(f)));
}
async function safeSet(node, txt) {
  const props = ['fontName', 'fontSize', 'fills', 'letterSpacing', 'lineHeight', 'textCase', 'textDecoration'];
  const segs = node.getStyledTextSegments(props);
  await loadFonts(segs);
  if (segs.length === 1) {
    const s = segs[0], L = txt.length;
    node.characters = txt;
    node.setRangeFontName(0, L, s.fontName); node.setRangeFontSize(0, L, s.fontSize);
    node.setRangeFills(0, L, s.fills); node.setRangeLetterSpacing(0, L, s.letterSpacing);
    node.setRangeLineHeight(0, L, s.lineHeight); node.setRangeTextCase(0, L, s.textCase);
    node.setRangeTextDecoration(0, L, s.textDecoration);
  } else {
    // 섞인 노드: 숫자 부분만 교체, 앞뒤(예: "만원") 스타일은 손대지 않음
    const old = node.characters, m = old.match(/[\d,]+/);
    const start = old.indexOf(m[0]), end = start + m[0].length;
    const newNum = (txt.match(/[\d,]+/) || [m[0]])[0];
    const seg = segs.find(s => s.start <= start && start < s.end) || segs[0];
    node.deleteCharacters(start, end);
    node.insertCharacters(start, newNum, 'AFTER');
    const L = newNum.length;
    node.setRangeFontName(start, start + L, seg.fontName); node.setRangeFontSize(start, start + L, seg.fontSize);
    node.setRangeFills(start, start + L, seg.fills); node.setRangeLetterSpacing(start, start + L, seg.letterSpacing);
    node.setRangeLineHeight(start, start + L, seg.lineHeight);
  }
}

async function run() {
  const byId = {};
  for (const c of CHANGES) (byId[c.articleId] = byId[c.articleId] || []).push(c);
  const changed = [], skipped = [];
  for (const page of figma.root.children) {
    await page.loadAsync();
    for (const fr of page.children) {
      if (fr.type !== 'FRAME') continue;
      const mm = T(fr.name).match(re); if (!mm) continue;
      const list = byId[mm[1]]; if (!list) continue;
      for (const t of fr.findAllWithCriteria({ types: ['TEXT'] })) {
        const cur = T(t.characters);
        const hit = list.find(c => c.currentText === cur && c.newText && c.newText !== c.currentText);
        if (hit) { await safeSet(t, hit.newText); changed.push(`${fr.name}  ${hit.currentText}→${hit.newText}`); }
      }
    }
  }
  // 적용 못 한 변경(현재값 노드를 못 찾음) 표시
  const hitVals = new Set(changed.map(s => s.split('  ')[1]));
  for (const c of CHANGES) if (c.newText && !hitVals.has(`${c.currentText}→${c.newText}`)) skipped.push(`${c.articleId} ${c.currentText}→${c.newText}`);
  return { changedCount: changed.length, changedFrames: changed, notFound: skipped };
}
return JSON.stringify(await run());
