'use strict';

// 네이버 카페 가격룰 CSV를 읽어 행 단위 규칙으로 변환하고,
// 모드별 분기로 "새 제목"을 계산하는 순수 로직 모음.
// 브라우저/네트워크에 의존하지 않으므로 단독으로 테스트할 수 있다.

const fs = require('fs');

// --- 최소 CSV 파서 (RFC4180: 따옴표 안의 콤마/줄바꿈/이스케이프 처리) ---
function parseCsv(text) {
  const rows = [];
  let field = '';
  let row = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      field = '';
      row = [];
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function readRules(csvPath) {
  const text = fs.readFileSync(csvPath, 'utf8');
  const rows = parseCsv(text);
  if (rows.length === 0) {
    throw new Error(`CSV가 비어 있습니다: ${csvPath}`);
  }

  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cells, index) => {
    const record = {};
    header.forEach((key, col) => {
      record[key] = (cells[col] || '').trim();
    });
    record.__line = index + 2; // 1-based, 헤더 포함
    return record;
  });
}

// --- 제목 계산 ---
// 반환: { changed, newTitle, mode, warnings:[] }
// changed=false 면 "이번에 바꿀 게 없는 행"이라 스킵 대상이다.
function computeTitleUpdate(rule) {
  const mode = (rule.titleUpdateMode || 'autoPriceDeadline').trim();
  const warnings = [];

  if (mode === 'manual') {
    const manual = (rule.naverNewTitle || '').trim();
    if (!manual) {
      return { changed: false, newTitle: rule.currentTitle, mode, warnings };
    }
    return { changed: manual !== rule.currentTitle, newTitle: manual, mode, warnings };
  }

  if (mode === 'autoPriceDeadline') {
    let title = rule.currentTitle || '';
    let changed = false;

    const tryReplace = (curKey, newKey, label) => {
      const cur = (rule[curKey] || '').trim();
      const next = (rule[newKey] || '').trim();
      if (!next) return; // 새 값 없으면 이 항목은 변경 안 함
      if (!cur) {
        warnings.push(`${label}: ${newKey}가 있는데 ${curKey}(찾을 기존 문구)가 비어 있어 건너뜀`);
        return;
      }
      if (!title.includes(cur)) {
        warnings.push(`${label}: 제목에서 기존 문구 "${cur}"를 찾지 못해 건너뜀`);
        return;
      }
      title = title.split(cur).join(next);
      changed = true;
    };

    tryReplace('currentFeeText', 'newFeeText', '참가비');
    tryReplace('currentDeadlineText', 'newDeadlineText', '마감일');

    return { changed, newTitle: title, mode, warnings };
  }

  warnings.push(`알 수 없는 titleUpdateMode: "${mode}" → 제목 변경 안 함`);
  return { changed: false, newTitle: rule.currentTitle, mode, warnings };
}

// 이번 실행에서 실제로 손댈 행만 추린다 (제목 또는 이미지 변경이 있는 행).
function hasPendingChange(rule) {
  const title = computeTitleUpdate(rule);
  if (title.changed) return true;

  // 이미지(Figma)쪽 변경 신호: 참가비/할인/마감일 새 값이 하나라도 있으면 대상.
  const imageSignals = ['newFeeText', 'newDiscountText', 'newDeadlineText'];
  return imageSignals.some((key) => (rule[key] || '').trim() !== '');
}

module.exports = {
  parseCsv,
  readRules,
  computeTitleUpdate,
  hasPendingChange
};
