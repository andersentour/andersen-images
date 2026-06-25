# 안데르센 여행 — 프로젝트 안내 (Claude Code용)

> 이 파일은 **Claude Code가 자동으로 읽는 프로젝트 설명서**입니다. 사용자는 비전문가일 수 있으니,
> 명령어를 대신 실행해 주고, 결과를 쉬운 말로 설명해 주세요. 위험한 작업(삭제·배포·외부전송)은 먼저 확인하세요.

## 이 프로젝트가 하는 일 (두 가지)

1. **외부 상품 상세 사이트** — 여행상품 ~530개를 보여주는 정적 웹사이트. 네이버 카페 글에서 여기로 링크를 건다.
   - 호스팅: **Cloudflare Pages**(정적), 이미지: **Cloudflare R2**(객체 저장소). 둘 다 무료 등급.
2. **가격 자동 변경** — 구글시트에 새 참가비를 입력 → **Figma 이미지의 가격 텍스트를 스타일 그대로 자동 수정** → 재추출(WebP) → R2 덮어쓰기.

부수적으로 네이버 카페 글 자동수정(Playwright) 스크립트도 있으나, 지금 주력은 위 두 가지다.

---

## 폴더 한눈에

| 위치 | 역할 |
|---|---|
| `site/build.js` | **사이트 생성기**. 맨 위 `CONFIG`(사이트명·r2Base·카카오링크·origin) → `site/dist/` HTML 생성 |
| `site/gen-site-data.js` | 매니페스트 + 가격CSV + `overrides.json`(시트) + `apply-links.json`(신청폼) → `site/data/*.json`, `index.json` |
| `site/lib/categorize.js` | 13개 카테고리, 모집상태(마감일 기준), 시즌 그룹 정렬 |
| `site/real/{id}/{n}.webp` | 로컬 이미지 원본(있으면 사용). **4.3GB라 인계 ZIP엔 제외** — 이미지는 이미 R2에 있음 |
| `site/image-format.json` `image-meta.json` `apply-links.json` `prime-info.json` | 스캔으로 만든 데이터(이미지 포맷·크기, 신청폼 링크, 프라임 이미지 위치) |
| `price-update/` | 가격 자동화 + 이미지 스크랩/업로드 스크립트 (아래 워크플로 참조) |
| `price-update/upload-worker/` | R2 업로드 우회용 Cloudflare Worker (worker.js + wrangler.toml) |
| `lib/csv-rules.js` | CSV 파서 + 제목 생성 엔진 |
| `.env` | **비밀키**(R2·Worker·시트 URL). git/zip 제외. `.env.example`을 복사해 채운다 |
| `.auth/naver-storage.json` | 네이버 로그인 세션(쿠키). **절대 공유 금지** |

---

## 워크플로 1 — 사이트 수정 & 배포

```bash
node site/gen-site-data.js     # 데이터 갱신(시트/스캔 반영 시)
node site/build.js             # site/dist/ 새로 생성
npx wrangler pages deploy site/dist --project-name=<프로젝트명> --branch main --commit-dirty=true
```

- **디자인/문구 수정**은 `site/build.js` 안에서: 상단 함수들(sidebar/listPane/detailPane/gallery/shell)과 맨 아래 `const CSS = \`...\`` 블록.
- **현재 디자인**: 깔끔한 표준 스타일(흰 배경 #f5f6f8, 블루 포인트 #2563eb, Pretendard 산세리프, 각진 카드, 파란 "신청하기" + 노란 "카카오톡 상담" 버튼). 3분할 반응형(데스크톱 사이드바|목록|상세, 모바일 드로어+드릴다운).
- **로컬 미리보기**: `node site/build.js` 후 `dist`를 띄워 확인. ⚠️ 한글·공백 경로에서 python http.server가 깨지므로, ASCII 경로(예: `~/andersen-site-preview-dir`)에 복사해서 서빙.
- Cloudflare Pages는 **clean URL**(`.html` → 308 리다이렉트). `CONFIG.origin`은 사이트맵/메타용일 뿐 화면 동작과 무관.

## 워크플로 2 — 가격 자동 변경 (구글시트 → Figma → R2)

자세한 설명: `price-update/README.md`. 요약:

```bash
node price-update/gen-price-lines.js                    # price-lines.csv(채울 양식) 생성
#  → 구글시트에 업로드, newText 열에만 새 가격 입력, "웹에 게시 > CSV"
node price-update/fetch-changes.js "<게시된 CSV URL>"   # → changes.json (바뀐 행만)
#  → apply-prices.figma.js 의 CHANGES에 changes.json을 넣고 use_figma(Figma MCP)로 실행
#     = Figma 가격 텍스트를 스타일 그대로 교체, 바뀐 프레임 목록 반환
#  → 바뀐 프레임만 재export(WebP) → R2 덮어쓰기(아래 업로드)
```

- **안전장치**: 정확매칭(노드 글자 전체가 currentText와 같을 때만 교체 → 약관/위약금 속 숫자 안 건드림) + 스타일 100% 보존(폰트·크기·색·자간·행간). 64048에서 검증됨.
- **다가격 상품**: `price-update/multi-price.json`이 SSOT. 주의 — **64134는 "599"가 단일정가+2코스 할인으로 이중 사용** → 값 단순치환 불가, 위치 기반 필요.
- 시트의 참가비/마감/신청링크를 **사이트에 반영**: `node price-update/fetch-overrides.js`(시트 gviz CSV → `site/overrides.json`) → gen-site-data → build → deploy.

## 워크플로 3 — 이미지 스크랩/업로드 (대량 재처리 시)

```bash
node price-update/build-all-images.js      # 전상품 네이버 스크랩 → sharp WebP(1080w) → site/real (재개가능)
node price-update/upload-via-worker.js      # site/real/*.webp → R2 (Worker 경유, 아래 주의)
```

---

## ⚠️ 반드시 알아야 할 함정·제약 (하드윈 노하우)

- **R2 S3 엔드포인트가 한국망에서 TLS 차단됨** (`r2.cloudflarestorage.com` handshake 실패 — curl·node·rclone 다 실패). → 직접 S3 업로드(`upload-r2.js`)는 한국에서 안 될 수 있음. 우회: **업로드 Worker**(`price-update/upload-worker/`)를 본인 계정에 배포 → `upload-via-worker.js`가 `PUT /{key}` + `x-auth` 헤더로 업로드. (`*.workers.dev`는 차단 안 됨.)
- **AVIF 쓰지 말 것. WebP만.** (카페24/스마트스토어가 https에서 AVIF를 거부함.)
- **네이버 스크랩 동시접속 = 2개** (`CONC=2`). 4개면 네이버가 throttle 걸어 빈 결과가 나옴.
- 네이버 글 본문은 **`ArticleRead.nhn` iframe 안**에 있고, 본문 이미지는 `.se-main-container img.se-image-resource`. `waitForSelector(..., {state:'attached'})` 사용. 대상 카페: **europilote** (`cafe.naver.com/europilote/<글번호>`).
- **이미지 분류 규칙** (`build.js` gallery): jpeg = 후기사진 → 2열 그리드(`.grid2`), png = 디자인/안내 → 풀폭. **단 세로비율 h/w ≥ 2 이면 포맷 무관 풀폭**(긴 홍보 배너).
- **Figma MCP는 Editor(편집) 좌석 필수.** View 좌석이면 읽기조차 막힌다. 페이지 전체 메타 읽기는 타임아웃 → 캔버스/노드 단위로 끊어 읽기. use_figma 쓰기가 무거우면 연결 끊김 → **1페이지/호출**로 진행.
- **프라임 이미지 링크**: 마지막 png(프라임/멤버십)에 프라임 신청폼(forms.gle) 하이퍼링크. 위치는 `prime-info.json`의 `pos`. 스캔은 현재 글 이미지 수 기준이라, 수동 큐레이션된 상품은 pos 보정이 필요할 수 있음.
- **구글시트 읽기**는 gviz CSV(`/gviz/tq?tqx=out:csv&gid=0`) 또는 "웹에 게시 CSV". 공유링크면 충분(별도 게시 불필요한 경우 있음). **시트에 쓰기(write)는 API 없음** → CSV를 만들어 사용자가 "가져오기 > 현재 시트 바꾸기".
- **보안 금지선**: 네이버 보안문자·2단계인증·접근제한은 **절대 자동 우회하지 말고 감지 시 중단.** 본인 권한 글에만 사용.
- **비밀 파일**: `.env`(키), `.auth/`(네이버 세션)는 절대 git/zip/외부전송에 포함하지 말 것.

---

## 계정/비밀값 (`.env`, `.env.example` 참고)

| 변수 | 용도 / 어디서 |
|---|---|
| `R2_ACCOUNT_ID` | Cloudflare 대시보드 우측 Account ID |
| `R2_ACCESS_KEY` / `R2_SECRET_KEY` | R2 > Manage API Tokens 에서 발급(읽기/쓰기) |
| `R2_BUCKET` | `andersen-images` |
| `UPLOAD_WORKER_URL` | 업로드 Worker 배포 후 나오는 `https://...workers.dev` |
| `UPLOAD_SECRET` | 임의 문자열. Worker secret과 동일하게 |
| `SHEET_CSV_URL` | 가격/오버라이드 구글시트 CSV URL |

- **R2 공개 이미지 주소**: `CONFIG.r2Base`(`build.js`)가 `https://pub-XXXX.r2.dev/`. 이미지 경로 규칙 `trips/{글번호}/{n}.webp`.
- 이 프로젝트를 새 사람에게 넘길 때의 전체 절차는 `HANDOVER.md` 참조.

---

## 비용
전부 무료 등급: R2(10GB + egress 무료), Pages, Workers(10만 req/일). 커스텀 도메인 연결은 무료(도메인 구입비만 별도).
