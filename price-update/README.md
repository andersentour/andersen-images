# 가격 자동 변경 (price-update)

피그마 가격 텍스트를 **스타일 그대로** 일괄 변경하는 파이프라인. 다가격(조합형) 상품도 지원.

## 파일
| 파일 | 역할 |
|---|---|
| `multi-price.json` | 다가격 상품(64048 등) 항목 정의. 단일가 상품은 자동(v3 할인가) |
| `gen-price-lines.js` | v3 + multi-price.json → `price-lines.csv` (채울 양식) 생성 |
| `price-lines.csv` | **양식** — 구글시트로 옮겨 `newText`만 채움 |
| `fetch-changes.js` | 게시된 구글시트 CSV → `changes.json`(바뀐 행만) |
| `apply-prices.figma.js` | Figma 적용 엔진(스타일 보존·정확매칭) — use_figma로 실행 |

## 어디에 값을 채우나 — 구글 스프레드시트
1. 구글 시트 새로 만들기 → **파일 > 가져오기 > 업로드** → `price-lines.csv` 올리기
2. **`newText` 열에만** 새 참가비 입력 (안 바뀌는 행은 비워둠). 예: 할인가 469→499면 그 행 newText에 `499만원`
   - `currentText`/`label`/`title`은 보기용, 건드리지 않음
   - 다가격 상품(예: 64048)은 항목이 여러 줄 — 바뀌는 줄만 채움
   - `note=다가격·항목확정필요`인 7개는 내가 figma 재확인 후 라벨 정리 예정
3. **파일 > 공유 > 웹에 게시 > (해당 시트) CSV** → 나오는 URL 복사 (가격은 비밀 아니라 공개 읽기 OK)

## 마감 때마다 (반복)
1. 시트에서 `newText` 갱신
2. `node price-update/fetch-changes.js "<게시 CSV URL>"` → `changes.json`
3. **Figma 적용**: `apply-prices.figma.js`의 `CHANGES`에 changes.json(파일별)을 넣어 use_figma 실행 → 바뀐 프레임 목록 반환
4. (P2) 바뀐 프레임만 재export → WebP/AVIF → R2 덮어쓰기 → 캐시버전 갱신

## 안전장치
- **정확매칭**: 노드 글자 전체가 `currentText`와 같을 때만 교체 → 약관/문장 속 숫자·위약금 안 건드림
- **스타일 보존**: 폰트·크기(소수점)·색·자간·행간 캡처→재적용. 단일스타일 무손실, 섞인 노드는 숫자만 교체
- **검증됨**: 64048에서 469→499 변경 시 스타일 100% 동일 + 가역 확인
- `changes.json`의 `notFound`에 "현재값 노드를 못 찾은" 변경이 표시됨 → currentText 오타/이미 변경 점검
