'use strict';
// 상품명 + 파일 + 마감 → {category, status, season, shortName} (초안 — 매핑표 쉽게 수정 가능)

// 사이드바 노출 순서 (네이버 메뉴 기준 13개). '모집종료여행'은 status로 처리.
const CATEGORIES = [
  '1318 자녀와 함께', '청소년여행', '대학생여행', '키즈여행', '가족여행',
  '자기계발여행', '익스플로러여행', '크루즈여행', '원위크자유/패키지',
  '아시아여행', '국내여행', '시니어여행',
];

// 우선순위: 지역 > 유형 > 시청자 > 테마 (먼저 매칭되는 것이 1차 분류)
function category(title, file) {
  const t = String(title);
  if (file === '국내' || /산책|트레킹|목포|신안|제주|울릉|남해|국내캠프/.test(t)) return '국내여행';
  if (file === '아시아' || /커넥트아시아/.test(t)) return '아시아여행';
  if (/크루즈/.test(t)) return '크루즈여행';
  if (/익스플로러/.test(t)) return '익스플로러여행';
  if (/원위크|프리스타일|자유여행/.test(t)) return '원위크자유/패키지';
  if (/1318|커넥트/.test(t)) return '1318 자녀와 함께';
  if (/키즈|아이랑|어린이/.test(t)) return '키즈여행';
  if (/청소년|중학생|고등학생|중고등|캠프/.test(t)) return '청소년여행';
  if (/시니어/.test(t)) return '시니어여행';
  if (/대학생|여대생|꿈대|커리어|20대/.test(t)) return '대학생여행';
  if (/가족/.test(t)) return '가족여행';
  if (/도장깨기|뮤지엄|미술관|치유|인문학|미술기행|역사기행|과학기행|미술여행|서양미술/.test(t)) return '자기계발여행';
  return '자기계발여행'; // 기타 테마성 → 자기계발로 흡수(임시)
}

const TODAY = new Date(2026, 5, 20); // 2026-06-20
function status(deadlineText) {
  if (!deadlineText || /선착순/.test(deadlineText)) return '모집중';
  const m = String(deadlineText).match(/(\d{1,2})[.\/](\d{1,2})/);
  if (!m) return '모집중';
  const d = new Date(2026, +m[1] - 1, +m[2]);
  return d < TODAY ? '모집종료' : '모집중';
}

function parseSeason(title) {
  const m = String(title).match(/\[(\d{4})\.(\d{1,2})/);
  if (!m) return { season: null, label: null, sortKey: 999999 };
  const y = +m[1], mo = +m[2];
  const s = (mo === 12 || mo <= 2) ? '겨울' : mo <= 5 ? '봄' : mo <= 8 ? '여름' : '가을';
  // 겨울은 연초(1~2월)면 직전 연도 시즌으로 묶어 정렬 안정화
  return { season: s, label: `${y}년 ${s}`, sortKey: y * 100 + mo };
}

function shortName(title) {
  return String(title)
    .replace(/\[[^\]]*\]\s*/, '')
    .replace(/\s*(조기모집|슈퍼얼리버드|얼리버드|런칭|가정의달|선착순).*$/, '')
    .replace(/\s*특가.*$/, '')
    .replace(/\s*\d[\d,]*\s*만원.*$/, '')
    .replace(/\s*\(~[^)]*\)\s*/, '')
    .replace(/\s+/g, ' ')
    .trim() || String(title);
}

function classify(title, file, deadlineText) {
  const s = parseSeason(title);
  return {
    category: category(title, file),
    status: status(deadlineText),
    season: s.season, seasonLabel: s.label, sortKey: s.sortKey,
    shortName: shortName(title),
  };
}

module.exports = { classify, category, status, parseSeason, shortName, CATEGORIES };
