'use strict';

// 제목 계산 엔진 자체 검증.
// 사장님이 직접 만든 예시(naver-cafe-figma-price-rules-v3-examples.csv)와
// 추가 케이스로 computeTitleUpdate가 기대대로 동작하는지 확인한다.
//   실행: node test-title-engine.js

const path = require('path');
const { computeTitleUpdate } = require('./lib/csv-rules');

let pass = 0;
let fail = 0;

function check(label, rule, expected) {
  const result = computeTitleUpdate(rule);
  const ok = result.changed === expected.changed && result.newTitle === expected.newTitle;
  if (ok) {
    pass += 1;
    console.log(`  ✅ ${label}`);
  } else {
    fail += 1;
    console.log(`  ❌ ${label}`);
    console.log(`     기대: changed=${expected.changed} title="${expected.newTitle}"`);
    console.log(`     실제: changed=${result.changed} title="${result.newTitle}"`);
  }
  if (result.warnings.length) {
    result.warnings.forEach((w) => console.log(`     ⚠️  ${w}`));
  }
}

console.log('[자체검증] 제목 계산 엔진');

// 1) autoPriceDeadline — 참가비 + 마감일 둘 다 치환
check(
  'autoPriceDeadline: 참가비+마감일 치환',
  {
    titleUpdateMode: 'autoPriceDeadline',
    currentTitle: '[2026.3] 프라임 유럽 조기모집 특가 379만원 (~6.25)',
    currentFeeText: '379만원',
    newFeeText: '389만원',
    currentDeadlineText: '~6.25',
    newDeadlineText: '~6.30'
  },
  { changed: true, newTitle: '[2026.3] 프라임 유럽 조기모집 특가 389만원 (~6.30)' }
);

// 2) autoPriceDeadline — 할인 문구 없는 케이스(참가비/마감일만)
check(
  'autoPriceDeadline: 할인 없이 참가비+마감일',
  {
    titleUpdateMode: 'autoPriceDeadline',
    currentTitle: '[2026.3] 조기모집 특가 449만원 (~6.25)',
    currentFeeText: '449만원',
    newFeeText: '459만원',
    currentDeadlineText: '~6.25',
    newDeadlineText: '~6.30'
  },
  { changed: true, newTitle: '[2026.3] 조기모집 특가 459만원 (~6.30)' }
);

// 3) manual — naverNewTitle 그대로 사용
check(
  'manual: naverNewTitle 사용',
  {
    titleUpdateMode: 'manual',
    currentTitle: '예시: 직접 제목 지정',
    naverNewTitle: '[2026.3] 원위크 파리 319만원 선착순 모집'
  },
  { changed: true, newTitle: '[2026.3] 원위크 파리 319만원 선착순 모집' }
);

// 4) 빈 행(카탈로그 골격) — 새 값 없으면 changed=false (스킵 대상)
check(
  '빈 행: 변경값 없으면 스킵',
  {
    titleUpdateMode: 'autoPriceDeadline',
    currentTitle: '[2026.9] 청소년 목포신안 아일랜드 트레킹 35만원->26.5만원 선착순 모집',
    currentFeeText: '',
    newFeeText: '',
    currentDeadlineText: '',
    newDeadlineText: ''
  },
  { changed: false, newTitle: '[2026.9] 청소년 목포신안 아일랜드 트레킹 35만원->26.5만원 선착순 모집' }
);

// 5) 마감일만 변경
check(
  'autoPriceDeadline: 마감일만 변경',
  {
    titleUpdateMode: 'autoPriceDeadline',
    currentTitle: '[2027.2] 1318 커넥트 일본/중국여행 런칭특가 199만원 (~6.19)',
    currentDeadlineText: '~6.19',
    newDeadlineText: '~6.30'
  },
  { changed: true, newTitle: '[2027.2] 1318 커넥트 일본/중국여행 런칭특가 199만원 (~6.30)' }
);

// 6) 안전장치: 기존 문구가 제목에 없으면 건드리지 않고 경고
check(
  '안전장치: 기존 문구 불일치 시 변경 안 함',
  {
    titleUpdateMode: 'autoPriceDeadline',
    currentTitle: '[2026.3] 특가 449만원 (~6.25)',
    currentFeeText: '999만원',
    newFeeText: '459만원'
  },
  { changed: false, newTitle: '[2026.3] 특가 449만원 (~6.25)' }
);

console.log(`\n[결과] 통과 ${pass} / 실패 ${fail}`);
process.exitCode = fail === 0 ? 0 : 1;
