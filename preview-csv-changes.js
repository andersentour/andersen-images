'use strict';

// CSV를 기본 입력으로 읽어 "이번에 실제로 바뀔 행"만 미리 보여준다.
// 브라우저/네트워크를 전혀 건드리지 않는 안전한 미리보기(dry-run)다.
//
//   node preview-csv-changes.js
//   node preview-csv-changes.js 다른파일.csv
//
// 변경값이 채워진 행만 표시하고, 제목이 어떻게 바뀌는지/이미지(Figma) 갱신이
// 필요한지 알려준다. 카탈로그 골격(빈 행)은 자동으로 건너뛴다.

const path = require('path');
const { readRules, computeTitleUpdate, hasPendingChange } = require('./lib/csv-rules');

const DEFAULT_CSV = path.join(__dirname, 'naver-cafe-figma-price-rules-v3-template.csv');

function main() {
  const csvPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_CSV;
  console.log(`[CSV] ${csvPath}`);

  const rules = readRules(csvPath);
  const pending = rules.filter(hasPendingChange);

  console.log(`[요약] 전체 ${rules.length}행 중 이번에 바꿀 행: ${pending.length}개\n`);

  if (pending.length === 0) {
    console.log('변경값이 채워진 행이 없습니다. 런칭/변경할 상품 행에');
    console.log('newFeeText / newDeadlineText / naverNewTitle 등을 채운 뒤 다시 실행하세요.');
    return;
  }

  pending.forEach((rule) => {
    const title = computeTitleUpdate(rule);
    console.log(`■ articleId=${rule.articleId}  (CSV ${rule.__line}행)`);
    console.log(`  URL    : ${rule.naverUrl}`);
    console.log(`  모드   : ${title.mode}`);
    if (title.changed) {
      console.log(`  제목 전: ${rule.currentTitle}`);
      console.log(`  제목 후: ${title.newTitle}`);
    } else {
      console.log(`  제목   : (변경 없음)`);
    }

    const img = [];
    if ((rule.newFeeText || '').trim()) img.push(`참가비 ${rule.currentFeeText || '?'}→${rule.newFeeText}`);
    if ((rule.newDiscountText || '').trim()) img.push(`할인 ${rule.currentDiscountText || '?'}→${rule.newDiscountText}`);
    if ((rule.newDeadlineText || '').trim()) img.push(`마감 ${rule.currentDeadlineText || '?'}→${rule.newDeadlineText}`);
    if (img.length) {
      console.log(`  이미지 : ${img.join(' / ')}  (프레임 ${rule.frameNames || '미지정'})`);
    }

    title.warnings.forEach((w) => console.log(`  ⚠️  ${w}`));
    console.log('');
  });

  console.log('미리보기일 뿐 실제로 수정하지 않았습니다.');
}

try {
  main();
} catch (error) {
  console.error(`[중단] ${error.message}`);
  process.exitCode = 1;
}
